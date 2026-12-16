"""Confidence scoring engine for rule-based NLP command classification.

Computes an actual calibrated score using:
1. Exact or substring phrase salience from synonym_dictionary
2. Token coverage (how much of the cleaned utterance matched the phrase)
3. Fuzzy similarity bonus for minor speech-to-text transcription errors
4. Margin penalty when a rival intent scores closely
5. Short-utterance / filler ambiguity penalty
"""

from difflib import SequenceMatcher
from typing import Dict, List, Tuple


class ConfidenceEngine:
    """Calculates real confidence scores from lexical and structural evidence."""

    def score_phrase_match(self, utterance: str, phrase: str, base_weight: float) -> float:
        if not utterance or not phrase:
            return 0.0

        # Exact normalized match
        if utterance == phrase:
            return round(min(0.99, base_weight + 0.03), 4)

        u_tokens = utterance.split()
        p_tokens = phrase.split()
        u_len = len(u_tokens)
        p_len = len(p_tokens)

        # Whole-phrase containment check with token boundaries
        padded_u = f" {utterance} "
        padded_p = f" {phrase} "
        if padded_p in padded_u:
            coverage = p_len / max(u_len, 1)
            # Reward phrases that explain most of the utterance; penalize stray words
            coverage_factor = 0.78 + (0.22 * min(1.0, coverage))
            raw = base_weight * coverage_factor
            return round(min(0.98, max(0.0, raw)), 4)

        # Ordered token overlap + fuzzy SequenceMatcher for slight STT drift
        overlap = len(set(p_tokens) & set(u_tokens))
        token_recall = overlap / max(p_len, 1)
        token_precision = overlap / max(u_len, 1)
        similarity = SequenceMatcher(None, utterance, phrase).ratio()

        if token_recall >= 0.5 or similarity >= 0.76:
            blended = (0.45 * similarity) + (0.35 * token_recall) + (0.20 * token_precision)
            # Discount partial/fuzzy matches so exact phrases always rank higher
            raw = base_weight * blended * 0.90
            return round(min(0.91, max(0.0, raw)), 4)

        return 0.0

    def evaluate_candidates(
        self, candidate_scores: Dict[str, float], threshold: float
    ) -> Tuple[str, float, List[Tuple[str, float]], bool, str]:
        """Return (best_intent, confidence, ranked_list, is_ambiguous, note)."""
        ranked = sorted(
            ((intent, score) for intent, score in candidate_scores.items() if score > 0.0),
            key=lambda item: item[1],
            reverse=True,
        )

        if not ranked:
            return (
                "UNKNOWN",
                0.0,
                [],
                False,
                "No recognized robot command matched your instruction.",
            )

        best_intent, best_score = ranked[0]

        if len(ranked) > 1:
            second_intent, second_score = ranked[1]
            margin = best_score - second_score
            # Penalize closely competing intents unless STOP is the top intent
            if best_intent != "STOP" and second_score >= threshold * 0.85 and margin < 0.12:
                adjusted = round(max(0.0, best_score - (0.18 - margin)), 4)
                return (
                    best_intent,
                    adjusted,
                    ranked[:4],
                    True,
                    f"Ambiguous instruction between {best_intent} and {second_intent}. Please repeat clearly.",
                )

        if best_score < threshold:
            return (
                best_intent,
                round(best_score, 4),
                ranked[:4],
                True,
                f"Low confidence ({best_score:.2f} < {threshold:.2f}). Please repeat clearly.",
            )

        return (best_intent, round(best_score, 4), ranked[:4], False, "Matched cleanly.")
