import { useEffect, useState } from 'react';
import { Check, Copy, Download, FileCode2, FileText } from 'lucide-react';
import { voxbotApi } from '../services/api';

interface DocsAndEsp32ViewProps {
  backendUrl: string;
}

export function DocsAndEsp32View({ backendUrl }: DocsAndEsp32ViewProps) {
  const [files, setFiles] = useState<string[]>([]);
  const [selected, setSelected] = useState<string>('esp32/protocol_examples/voxbot_esp32_client.ino');
  const [content, setContent] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    voxbotApi
      .listProjectFiles(backendUrl)
      .then((res) => {
        if (!active) return;
        setFiles(res.files);
        if (res.files.length && !res.files.includes(selected)) {
          setSelected(res.files[0]);
        }
      })
      .catch(() => {
        if (!active) return;
        setError('Repository file preview is available when connected to the preview server.');
      });
    return () => {
      active = false;
    };
  }, [backendUrl]);

  useEffect(() => {
    if (!selected) return;
    let active = true;
    setLoading(true);
    setError(null);
    voxbotApi
      .readProjectFile(backendUrl, selected)
      .then((res) => {
        if (!active) return;
        setContent(res.content);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load file.');
        setContent('');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [backendUrl, selected]);

  const copyContent = async () => {
    if (!content) return;
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard refusal
    }
  };

  const downloadFile = () => {
    if (!content || !selected) return;
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = selected.split('/').pop() || 'voxbot-file.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  const grouped = {
    'ESP32 Hardware': files.filter((f) => f.startsWith('esp32/')),
    Documentation: files.filter((f) => f.startsWith('docs/') || f === 'README.md'),
    'Python Backend': files.filter((f) => f.startsWith('backend/') || f.startsWith('scripts/')),
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Compact Protocol Overview */}
      <div className="bg-[#12161B] border border-[#1F262E] rounded-xl p-5 grid grid-cols-1 md:grid-cols-3 gap-5">
        <div>
          <div className="text-xs font-mono text-[#06B6D4]">1 · Poll Command</div>
          <p className="text-xs text-[#E6EDF3] font-mono mt-1.5 break-all">
            GET /api/v1/robot/command
          </p>
          <p className="text-xs text-[#9BA5B1] mt-1">
            Header: <span className="font-mono">X-API-Key</span>. Returns 200 JSON command or 204 idle.
          </p>
        </div>
        <div>
          <div className="text-xs font-mono text-[#22C55E]">2 · Acknowledge Execution</div>
          <p className="text-xs text-[#E6EDF3] font-mono mt-1.5 break-all">
            POST /api/v1/robot/acknowledge
          </p>
          <p className="text-xs text-[#9BA5B1] mt-1">
            Confirms <span className="font-mono">command_id</span> with <span className="font-mono">EXECUTED</span>, preventing duplicate runs.
          </p>
        </div>
        <div>
          <div className="text-xs font-mono text-[#F59E0B]">3 · Optional Telemetry</div>
          <p className="text-xs text-[#E6EDF3] font-mono mt-1.5 break-all">
            POST /api/v1/robot/telemetry
          </p>
          <p className="text-xs text-[#9BA5B1] mt-1">
            Sends only real attached sensor readings (distance, battery, RSSI).
          </p>
        </div>
      </div>

      {/* Repository Browser */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <aside className="lg:col-span-4 xl:col-span-3 bg-[#12161B] border border-[#1F262E] rounded-xl p-4 flex flex-col gap-4">
          {Object.entries(grouped).map(([groupName, groupFiles]) =>
            groupFiles.length > 0 ? (
              <div key={groupName} className="flex flex-col gap-1">
                <div className="text-xs font-semibold text-[#9BA5B1] px-2 pb-1">{groupName}</div>
                {groupFiles.map((filePath) => {
                  const isActive = selected === filePath;
                  const isDoc = filePath.endsWith('.md');
                  return (
                    <button
                      key={filePath}
                      type="button"
                      onClick={() => setSelected(filePath)}
                      className={`w-full text-left px-2.5 py-2 rounded-lg text-xs font-mono flex items-center gap-2 transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#1F262E] text-[#E6EDF3]'
                          : 'text-[#9BA5B1] hover:bg-[#171C22] hover:text-[#E6EDF3]'
                      }`}
                    >
                      {isDoc ? (
                        <FileText className="w-3.5 h-3.5 shrink-0 text-[#06B6D4]" />
                      ) : (
                        <FileCode2 className="w-3.5 h-3.5 shrink-0 text-[#22C55E]" />
                      )}
                      <span className="truncate">{filePath.split('/').pop()}</span>
                    </button>
                  );
                })}
              </div>
            ) : null
          )}
        </aside>

        <section className="lg:col-span-8 xl:col-span-9 bg-[#12161B] border border-[#1F262E] rounded-xl flex flex-col overflow-hidden min-h-[460px]">
          <div className="px-4 py-3 border-b border-[#1F262E] flex items-center justify-between gap-3 bg-[#0B0E11]/60">
            <span className="text-xs font-mono text-[#E6EDF3] truncate">{selected}</span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={copyContent}
                disabled={!content}
                className="px-2.5 py-1.5 text-xs font-medium rounded-md bg-[#171C22] hover:bg-[#1F262E] border border-[#26303B] text-[#E6EDF3] flex items-center gap-1.5 whitespace-nowrap disabled:opacity-40 cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-[#22C55E]" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
              <button
                type="button"
                onClick={downloadFile}
                disabled={!content}
                className="px-2.5 py-1.5 text-xs font-medium rounded-md bg-[#171C22] hover:bg-[#1F262E] border border-[#26303B] text-[#E6EDF3] flex items-center gap-1.5 whitespace-nowrap disabled:opacity-40 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download</span>
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-auto p-4 bg-[#0B0E11]">
            {loading ? (
              <div className="text-xs font-mono text-[#6E7885]">Loading file…</div>
            ) : error ? (
              <div className="text-xs text-[#F59E0B]">{error}</div>
            ) : (
              <pre className="text-xs font-mono leading-relaxed text-[#E6EDF3] whitespace-pre-wrap break-words">
                {content}
              </pre>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
