import { useMemo, useState } from 'react';
import { Download, Search, Trash2 } from 'lucide-react';
import type { HistoryEntry } from '../types/drivemedic';
import { formatUtcTimestamp } from '../utils/storageFormatters';

interface ReportsViewProps {
  entries: HistoryEntry[];
  onClearHistory: () => void;
}

export function ReportsView({ entries, onClearHistory }: ReportsViewProps) {
  const [query, setQuery] = useState('');
  const [outcomeFilter, setOutcomeFilter] = useState<'all' | 'Succeeded' | 'Unavailable' | 'Failed'>('all');
  const [confirmClear, setConfirmClear] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((item) => {
      if (outcomeFilter !== 'all' && item.outcome !== outcomeFilter) return false;
      if (!q) return true;
      return (
        item.operationType.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.target.toLowerCase().includes(q)
      );
    });
  }, [entries, query, outcomeFilter]);

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(entries, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `drivemedic-report-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportMarkdown = () => {
    const lines = [
      '# DriveMedic Diagnostic History Report',
      '',
      `Generated: ${new Date().toISOString()}`,
      '',
      '| Timestamp | Operation | Target | Outcome | Read-Only | Summary |',
      '| --- | --- | --- | --- | --- | --- |',
      ...entries.map(
        (e) =>
          `| ${formatUtcTimestamp(e.timestampUtc)} | ${e.operationType} | ${e.target} | ${e.outcome} | ${e.wasReadOnly ? 'Yes' : 'No'} | ${e.summary.replace(/\|/g, '\\|')} |`,
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `drivemedic-report-${new Date().toISOString().slice(0, 10)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h2 className="text-[16px] font-semibold text-[#F0F2F5]">
            Scan &amp; Operation History ({entries.length})
          </h2>
          <p className="text-[12px] text-[#8491A4]">
            Persisted server-side for every host probe, native C++ ABI test, settings update, and export.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={exportJson}
            disabled={entries.length === 0}
            className="inline-flex items-center gap-1.5 rounded border border-[#323946] bg-[#191D24] px-3 py-1.5 text-[12px] font-medium text-[#E6E9EE] hover:bg-[#222833] disabled:opacity-50 transition-colors cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 text-[#60A5FA]" />
            Export JSON
          </button>
          <button
            type="button"
            onClick={exportMarkdown}
            disabled={entries.length === 0}
            className="inline-flex items-center gap-1.5 rounded border border-[#323946] bg-[#191D24] px-3 py-1.5 text-[12px] font-medium text-[#E6E9EE] hover:bg-[#222833] disabled:opacity-50 transition-colors cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 text-[#60A5FA]" />
            Export Markdown
          </button>
          {confirmClear ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onClearHistory();
                  setConfirmClear(false);
                }}
                className="rounded bg-red-600 px-3 py-1.5 text-[12px] font-medium text-white hover:bg-red-700 cursor-pointer"
              >
                Confirm Clear
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="rounded border border-[#323946] px-2.5 py-1.5 text-[12px] text-[#CBD2DC] hover:bg-[#1E232B] cursor-pointer"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              disabled={entries.length === 0}
              className="inline-flex items-center gap-1.5 rounded border border-[#323946] bg-[#191D24] px-3 py-1.5 text-[12px] text-[#9AA6B8] hover:text-red-400 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear Log
            </button>
          )}
        </div>
      </div>

      <section className="rounded border border-[#262B34] bg-[#13161B]">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-[#262B34] px-5 py-3">
          <div className="flex items-center gap-1 rounded bg-[#0D0F12] p-1 border border-[#262B34] self-start">
            {(['all', 'Succeeded', 'Unavailable', 'Failed'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setOutcomeFilter(status)}
                className={`rounded px-2.5 py-1 text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  outcomeFilter === status
                    ? 'bg-[#2563EB] text-white'
                    : 'text-[#94A0B2] hover:text-[#E6E9EE]'
                }`}
              >
                {status === 'all' ? 'All' : status}
              </button>
            ))}
          </div>
          <label className="relative block w-full sm:w-64">
            <span className="sr-only">Filter history</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6E7B8F]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search log…"
              className="w-full rounded border border-[#2F3643] bg-[#0D0F12] py-1.5 pl-8 pr-3 text-[12px] text-[#E6E9EE] placeholder:text-[#647082] focus:border-[#3B82F6] focus:outline-none"
            />
          </label>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="border-b border-[#262B34] bg-[#101318] text-[12px] text-[#8491A4]">
                <th className="py-2.5 pl-5 pr-4 font-medium">Timestamp</th>
                <th className="py-2.5 pr-4 font-medium">Operation</th>
                <th className="py-2.5 pr-4 font-medium">Target</th>
                <th className="py-2.5 pr-4 font-medium">Outcome</th>
                <th className="py-2.5 pr-5 font-medium">Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E232B]">
              {filtered.map((item) => (
                <tr key={item.id} className="hover:bg-[#171B22]">
                  <td className="py-2.5 pl-5 pr-4 font-mono text-[11px] tabular-nums text-[#8D99AB] whitespace-nowrap">
                    {formatUtcTimestamp(item.timestampUtc)}
                  </td>
                  <td className="py-2.5 pr-4 font-mono text-[12px] text-[#E6E9EE] whitespace-nowrap">
                    {item.operationType}
                  </td>
                  <td className="py-2.5 pr-4 text-[#9AA6B8] whitespace-nowrap">{item.target}</td>
                  <td
                    className={`py-2.5 pr-4 font-medium whitespace-nowrap ${
                      item.outcome === 'Succeeded'
                        ? 'text-emerald-400'
                        : item.outcome === 'Failed'
                          ? 'text-red-400'
                          : 'text-amber-400'
                    }`}
                  >
                    {item.outcome}
                  </td>
                  <td className="py-2.5 pr-5 text-[#CBD2DC] min-w-[260px]">{item.summary}</td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-5 py-8 text-center text-[13px] text-[#7A8596]">
                    No history records match your filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
