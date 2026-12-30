import { Download, Trash2 } from 'lucide-react';
import type { HistoryEntry } from '../types/drivemedic';

interface ReportsViewProps {
  entries: HistoryEntry[];
  onClearHistory: () => void;
}

export function ReportsView({ entries, onClearHistory }: ReportsViewProps) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-[#D8DEE6] bg-[#F8FAFC] px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/api/reports/export?format=pdf"
            className="inline-flex items-center gap-1.5 rounded bg-[#1A6FD4] px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-[#155BB0] whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Export PDF
          </a>
          <a
            href="/api/reports/export?format=csv"
            className="inline-flex items-center gap-1.5 rounded border border-[#C4CCD6] bg-white px-3 py-1.5 text-[12px] font-medium text-[#1F2937] hover:bg-[#F0F4F8] whitespace-nowrap"
          >
            Export CSV
          </a>
          <a
            href="/api/reports/export?format=txt"
            className="inline-flex items-center gap-1.5 rounded border border-[#C4CCD6] bg-white px-3 py-1.5 text-[12px] font-medium text-[#1F2937] hover:bg-[#F0F4F8] whitespace-nowrap"
          >
            Export TXT
          </a>
          <a
            href="/api/reports/export?format=json"
            className="inline-flex items-center gap-1.5 rounded border border-[#C4CCD6] bg-white px-3 py-1.5 text-[12px] font-medium text-[#1F2937] hover:bg-[#F0F4F8] whitespace-nowrap"
          >
            Export JSON
          </a>
        </div>
        <button
          type="button"
          onClick={onClearHistory}
          className="inline-flex items-center gap-1.5 rounded border border-[#FCA5A5] bg-white px-3 py-1.5 text-[12px] font-medium text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer whitespace-nowrap"
        >
          <Trash2 className="h-3.5 w-3.5" />
          Clear History
        </button>
      </div>

      <div className="rounded border border-[#D8DEE6] bg-white overflow-x-auto">
        <table className="w-full text-left border-collapse text-[12.5px]">
          <thead>
            <tr className="bg-[#F1F4F8] border-b border-[#D8DEE6] text-[#374151] font-semibold text-[11.5px]">
              <th className="px-3.5 py-2.5 border-r border-[#E6EBF1]">Timestamp (UTC)</th>
              <th className="px-3.5 py-2.5 border-r border-[#E6EBF1]">Operation</th>
              <th className="px-3.5 py-2.5 border-r border-[#E6EBF1]">Outcome</th>
              <th className="px-3.5 py-2.5 border-r border-[#E6EBF1]">Mode</th>
              <th className="px-3.5 py-2.5">Summary</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E6EBF1]">
            {entries.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-[#5F6B7A]">
                  No diagnostic records yet. Run a drive scan, ABI check, or benchmark to populate history.
                </td>
              </tr>
            ) : (
              entries.map((e) => (
                <tr key={e.id} className="hover:bg-[#F0F6FC]">
                  <td className="px-3.5 py-2 font-mono text-[11.5px] text-[#5F6B7A] whitespace-nowrap tabular-nums">
                    {new Date(e.timestampUtc).toISOString().replace('T', ' ').slice(0, 19)}
                  </td>
                  <td className="px-3.5 py-2 font-medium text-[#1F2937] whitespace-nowrap">{e.operationType}</td>
                  <td className="px-3.5 py-2 whitespace-nowrap font-medium">
                    <span
                      className={
                        e.outcome === 'Succeeded'
                          ? 'text-[#15803D]'
                          : e.outcome === 'Failed'
                            ? 'text-[#B91C1C]'
                            : 'text-[#B45309]'
                      }
                    >
                      {e.outcome}
                    </span>
                  </td>
                  <td className="px-3.5 py-2 text-[#5F6B7A] whitespace-nowrap">
                    {e.wasReadOnly ? 'Read-Only' : 'Temp Write'}
                  </td>
                  <td className="px-3.5 py-2 text-[#374151]">{e.summary}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
