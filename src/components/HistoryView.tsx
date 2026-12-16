import { useMemo, useState } from 'react';
import { Download, Search, Trash2 } from 'lucide-react';
import { HistoryItem } from '../types/voxbot';

interface HistoryViewProps {
  items: HistoryItem[];
  onClear: () => void;
}

type StatusFilter = 'ALL' | 'SIMULATED' | 'EXECUTED' | 'QUEUED' | 'REJECTED' | 'EMERGENCY';

export function HistoryView({ items, onClear }: HistoryViewProps) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (statusFilter === 'EMERGENCY' && !item.is_emergency) return false;
      if (statusFilter !== 'ALL' && statusFilter !== 'EMERGENCY' && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.raw_input.toLowerCase().includes(q) ||
        item.interpreted_command.toLowerCase().includes(q) ||
        item.reason.toLowerCase().includes(q) ||
        (item.command_id ?? '').toLowerCase().includes(q)
      );
    });
  }, [items, query, statusFilter]);

  const exportCsv = () => {
    const header = 'timestamp,command_id,source,raw_input,command,confidence,speed,duration_ms,mode,status,reason\n';
    const rows = filtered
      .map((r) =>
        [
          r.created_at,
          r.command_id ?? '',
          r.source,
          `"${r.raw_input.replace(/"/g, '""')}"`,
          r.interpreted_command,
          r.confidence.toFixed(2),
          r.speed,
          r.duration_ms,
          r.execution_mode,
          r.status,
          `"${r.reason.replace(/"/g, '""')}"`,
        ].join(',')
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `voxbot-history-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const statusTone = (status: string, isEmergency: boolean) => {
    if (isEmergency || status === 'AUTO_STOP') return 'text-[#EF4444]';
    if (status === 'EXECUTED') return 'text-[#22C55E]';
    if (status === 'SIMULATED') return 'text-[#F59E0B]';
    if (status === 'QUEUED' || status === 'DISPATCHED') return 'text-[#06B6D4]';
    if (status === 'REJECTED' || status === 'DUPLICATE' || status === 'EXPIRED' || status === 'FAILED') {
      return 'text-[#EF4444]';
    }
    return 'text-[#9BA5B1]';
  };

  return (
    <div className="bg-[#12161B] border border-[#1F262E] rounded-xl p-5 flex flex-col gap-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[#E6EDF3]">Command Execution History</h2>
          <p className="text-xs text-[#9BA5B1] mt-1 font-mono tabular-nums">
            {filtered.length} shown · {items.length} total logged
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={exportCsv}
            className="px-3 py-2 text-xs font-medium rounded-lg bg-[#171C22] hover:bg-[#1F262E] border border-[#26303B] text-[#E6EDF3] disabled:opacity-40 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            disabled={items.length === 0}
            onClick={onClear}
            className="px-3 py-2 text-xs font-medium rounded-lg bg-[#171C22] hover:bg-[#EF4444]/15 border border-[#26303B] hover:border-[#EF4444]/40 text-[#9BA5B1] hover:text-[#EF4444] disabled:opacity-40 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear</span>
          </button>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#0B0E11] border border-[#1F262E] rounded-lg overflow-x-auto">
          {(['ALL', 'SIMULATED', 'EXECUTED', 'QUEUED', 'REJECTED', 'EMERGENCY'] as StatusFilter[]).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                statusFilter === tab ? 'bg-[#1F262E] text-[#E6EDF3]' : 'text-[#9BA5B1] hover:text-[#E6EDF3]'
              }`}
            >
              {tab === 'ALL' ? 'All' : tab.charAt(0) + tab.slice(1).toLowerCase()}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-3.5 h-3.5 text-[#6E7885] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search voice input or command…"
            className="w-full bg-[#0B0E11] border border-[#1F262E] focus:border-[#06B6D4] rounded-lg pl-9 pr-3 py-2 text-xs text-[#E6EDF3] placeholder:text-[#6E7885] focus:outline-none"
          />
        </div>
      </div>

      {/* Dense Data Table */}
      <div className="overflow-x-auto border border-[#1F262E] rounded-lg">
        {filtered.length === 0 ? (
          <div className="py-12 px-4 text-center">
            <p className="text-sm text-[#9BA5B1]">No command entries match this view.</p>
            <p className="text-xs text-[#6E7885] mt-1">
              Use Voice Control or Manual D-Pad on the Control tab to issue commands.
            </p>
          </div>
        ) : (
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#0B0E11] border-b border-[#1F262E] text-[#6E7885] font-medium">
                <th className="py-2.5 px-3 whitespace-nowrap">Time</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Input</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Command</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Confidence</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">PWM</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Mode</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1F262E]">
              {filtered.map((item) => (
                <tr key={item.id} className="hover:bg-[#171C22]/70 transition-colors">
                  <td className="py-2.5 px-3 font-mono tabular-nums text-[#9BA5B1] whitespace-nowrap">
                    {new Date(item.created_at).toLocaleTimeString()}
                  </td>
                  <td className="py-2.5 px-3 text-[#E6EDF3] max-w-[260px] truncate" title={item.raw_input}>
                    {item.raw_input}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[#E6EDF3] whitespace-nowrap">
                    {item.interpreted_command}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#9BA5B1] whitespace-nowrap">
                    {`${Math.round(item.confidence * 100)}%`}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#9BA5B1] whitespace-nowrap">
                    {item.speed}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[#9BA5B1] whitespace-nowrap">
                    {item.execution_mode === 'SIMULATION' ? 'Simulation' : 'Hardware'}
                  </td>
                  <td className={`py-2.5 px-3 font-mono font-medium whitespace-nowrap ${statusTone(item.status, item.is_emergency)}`}>
                    {item.status}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
