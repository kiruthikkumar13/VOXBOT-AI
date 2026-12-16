"""Text normalization, negation detection, and rule-based intent classification."""

import re
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Tuple

from .confidence_engine import ConfidenceEngine
from .safety_rules import CONFLICTING_INTENT_PAIRS
from .synonym_dictionary import (
    EMERGENCY_STOP_PHRASES,
    FILLER_PHRASES,
    INTENT_PHRASES,
    MOVEMENT_INTENTS,
    NEGATION_TOKENS,
)

# Contraction map applied before punctuation stripping so "don't" -> "dont"
CONTRACTIONS: Dict[str, str] = {
    "don't": "dont",
    "doesn't": "doesnt",
    "didn't": "didnt",
    "can't": "cant",
    "won't": "wont",
    "shouldn't": "shouldnt",
    "wouldn't": "wouldnt",
    "isn't": "isnt",
    "aren't": "arent",
    "i'm": "im",
    "let's": "lets",
}


@dataclass
class ClassificationResult:
    """Structured output returned by IntentClassifier.classify()."""

    raw_text: str
    normalized_text: str
    intent: str
    confidence: float
    is_emergency: bool
    is_negated: bool
    is_ambiguous: bool
    matched_phrase: Optional[str] = None
    alternatives: List[Tuple[str, float]] = field(default_factory=list)
    reason: str = ""


class IntentClassifier:
    """Deterministic, local NLP intent classifier for robot commands."""

    def __init__(self, confidence_threshold: float = 0.65) -> None:
        self.confidence_threshold = confidence_threshold
        self.confidence_engine = ConfidenceEngine()

    def normalize(self, text: str) -> str:
        """Lowercase, expand contractions, remove punctuation, and strip wake/filler words."""
        if not text:
            return ""

        cleaned = text.strip().lower()
        for contraction, replacement in CONTRACTIONS.items():
            cleaned = cleaned.replace(contraction, replacement)

        cleaned = re.sub(r"[^a-z0-9\s]", " ", cleaned)
        cleaned = re.sub(r"\s+", " ", cleaned).strip()

        # Remove wake/polite phrases carefully (longest first)
        for filler in sorted(FILLER_PHRASES, key=len, reverse=True):
            pattern = rf"\b{re.escape(filler)}\b"
            cleaned = re.sub(pattern, " ", cleaned)

        cleaned = re.sub(r"\s+", " ", cleaned).strip()
        return cleaned

    def _detect_emergency_stop(self, text: str) -> Optional[str]:
        padded = f" {text} "
        for phrase in EMERGENCY_STOP_PHRASES:
            if f" {phrase} " in padded:
                return phrase
        return None

    def _detect_negation(self, raw_lower: str, normalized: str) -> Tuple[bool, Optional[str]]:
        """Detect negated commands like 'don't move forward' or 'do not turn left'."""
        padded_raw = f" {raw_lower} "
        padded_norm = f" {normalized} "

        # Explicit "stop moving / stop going / stop turning" are valid STOP commands, not rejected negations
        for stop_verb in ("stop moving", "stop going", "stop turning", "stop driving"):
            if f" {stop_verb} " in padded_raw or f" {stop_verb} " in padded_norm:
                return False, None

        for neg in ("dont", "do not", "doesnt", "didnt", "never", "cannot", "cant", "wont", "shouldnt", "avoid", "not"):
            if f" {neg} " in padded_raw or f" {neg} " in padded_norm:
                return True, neg

        if padded_norm.startswith(" no "):
            return True, "no"

        return False, None

    def _detect_conflict(self, candidate_scores: Dict[str, float]) -> Optional[str]:
        strong = {intent for intent, score in candidate_scores.items() if score >= 0.65}
        for first, second in CONFLICTING_INTENT_PAIRS:
            if first in strong and second in strong:
                return f"Conflicting commands detected: {first} and {second}."
        return None

    def classify(self, text: str) -> ClassificationResult:
        raw_text = (text or "").strip()
        if not raw_text:
            return ClassificationResult(
                raw_text=raw_text,
                normalized_text="",
                intent="UNKNOWN",
                confidence=0.0,
                is_emergency=False,
                is_negated=False,
                is_ambiguous=False,
                reason="Empty command text received.",
            )

        raw_lower = raw_text.lower()
        for contraction, replacement in CONTRACTIONS.items():
            raw_lower = raw_lower.replace(contraction, replacement)
        raw_lower = re.sub(r"[^a-z0-9\s]", " ", raw_lower)
        raw_lower = re.sub(r"\s+", " ", raw_lower).strip()

        normalized = self.normalize(raw_text)

        # Priority 1: Emergency stop always wins immediately
        emergency_phrase = self._detect_emergency_stop(normalized) or self._detect_emergency_stop(raw_lower)
        if emergency_phrase:
            return ClassificationResult(
                raw_text=raw_text,
                normalized_text=normalized,
                intent="STOP",
                confidence=0.99,
                is_emergency=True,
                is_negated=False,
                is_ambiguous=False,
                matched_phrase=emergency_phrase,
                alternatives=[("STOP", 0.99)],
                reason="Emergency stop override triggered with highest priority.",
            )

        # Priority 2: Negation safety check — never execute negated movement
        is_negated, neg_token = self._detect_negation(raw_lower, normalized)
        if is_negated:
            # Check if the utterance references a movement or speed action being negated
            negated_match = None
            for intent in MOVEMENT_INTENTS:
                for phrase, _ in INTENT_PHRASES[intent]:
                    if f" {phrase} " in f" {normalized} " or f" {phrase} " in f" {raw_lower} ":
                        negated_match = intent
                        break
                if negated_match:
                    break

            reason = (
                f"Negated command rejected ('{neg_token}' paired with {negated_match})."
                if negated_match
                else f"Negated instruction ('{neg_token}') rejected for safety."
            )
            return ClassificationResult(
                raw_text=raw_text,
                normalized_text=normalized,
                intent="UNKNOWN",
                confidence=0.0,
                is_emergency=False,
                is_negated=True,
                is_ambiguous=False,
                matched_phrase=neg_token,
                reason=reason,
            )

        # Priority 3: Score every intent using real synonym/coverage/fuzzy scoring
        candidate_scores: Dict[str, float] = {}
        matched_phrases: Dict[str, str] = {}

        for intent, phrases in INTENT_PHRASES.items():
            best_for_intent = 0.0
            best_phrase = ""
            for phrase, weight in phrases:
                score = self.confidence_engine.score_phrase_match(normalized, phrase, weight)
                if score > best_for_intent:
                    best_for_intent = score
                    best_phrase = phrase
            if best_for_intent > 0.0:
                candidate_scores[intent] = best_for_intent
                matched_phrases[intent] = best_phrase

        # Priority 4: Reject conflicting compound directives unless STOP is also present
        conflict = self._detect_conflict(candidate_scores)
        if conflict and candidate_scores.get("STOP", 0.0) < 0.85:
            ranked = sorted(candidate_scores.items(), key=lambda x: x[1], reverse=True)[:4]
            return ClassificationResult(
                raw_text=raw_text,
                normalized_text=normalized,
                intent="UNKNOWN",
                confidence=round(min(0.45, ranked[0][1] * 0.5), 4),
                is_emergency=False,
                is_negated=False,
                is_ambiguous=True,
                alternatives=ranked,
                reason=conflict,
            )

        # Priority 5: STOP always takes priority over movement if explicitly uttered
        if candidate_scores.get("STOP", 0.0) >= 0.88:
            return ClassificationResult(
                raw_text=raw_text,
                normalized_text=normalized,
                intent="STOP",
                confidence=candidate_scores["STOP"],
                is_emergency=False,
                is_negated=False,
                is_ambiguous=False,
                matched_phrase=matched_phrases.get("STOP"),
                alternatives=sorted(candidate_scores.items(), key=lambda x: x[1], reverse=True)[:4],
                reason="Stop instruction recognized.",
            )

        best_intent, confidence, ranked, is_ambiguous, note = self.confidence_engine.evaluate_candidates(
            candidate_scores, self.confidence_threshold
        )

        # Special rule: bare "no" or filler-only utterances produce empty normalized text
        if not normalized:
            return ClassificationResult(
                raw_text=raw_text,
                normalized_text="",
                intent="UNKNOWN",
                confidence=0.0,
                is_emergency=False,
                is_negated=False,
                is_ambiguous=True,
                reason="Only wake words or filler phrases were detected. Please specify a command.",
            )

        return ClassificationResult(
            raw_text=raw_text,
            normalized_text=normalized,
            intent=best_intent,
            confidence=confidence,
            is_emergency=False,
            is_negated=False,
            is_ambiguous=is_ambiguous,
            matched_phrase=matched_phrases.get(best_intent),
            alternatives=ranked,
            reason=note,
        )
