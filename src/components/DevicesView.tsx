import { RefreshCw } from 'lucide-react';
import { formatBytes } from '../utils/storageFormatters';
import { DiskLayoutVisualizer } from './DiskLayoutVisualizer';
import type { OperatingMode, StorageProbeResponse } from '../types/drivemedic';

interface DevicesViewProps {
  storage: StorageProbeResponse | null;
  mode: OperatingMode;
  maskSerials: boolean;
  onToggleMaskSerials: () => void;
  probing: boolean;
  onRefresh: () => void;
}

export function DevicesView({
  storage,
  mode,
  maskSerials,
  onToggleMaskSerials,
  probing,
  onRefresh,
}: DevicesViewProps) {
  const volumes = storage?.volumes ?? [];
  const physical = storage?.physicalDevices ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-[#D8DEE6] bg-[#F8FAFC] px-4 py-3">
        <div className="text-[12.5px] text-[#374151]">
          Inspecting real mounted volumes from <code className="font-mono text-[#1A6FD4]">df -B1 -T -P</code> and{' '}
          <code className="font-mono text-[#1A6FD4]">/proc/mounts</code>.
        </div>
        <div className="flex items-center gap-3">
          <label className="inline-flex items-center gap-1.5 text-[12px] text-[#374151] cursor-pointer">
            <input type="checkbox" checked={maskSerials} onChange={onToggleMaskSerials} className="accent-[#1A6FD4]" />
            Mask serial numbers
          </label>
          <button
            type="button"
            onClick={onRefresh}
            disabled={probing}
            className="inline-flex items-center gap-1.5 rounded bg-[#1A6FD4] px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-[#155BB0] disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${probing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      <DiskLayoutVisualizer volumes={volumes} physicalDevices={physical} />

      <div className="rounded border border-[#D8DEE6] bg-white overflow-x-auto">
        <table className="w-full text-left border-collapse text-[12.5px]">
          <thead>
            <tr className="bg-[#F1F4F8] border-b border-[#D8DEE6] text-[#374151] font-semibold text-[11.5px]">
              <th className="px-3.5 py-2.5 border-r border-[#E6EBF1]">Mount Point</th>
              <th className="px-3.5 py-2.5 border-r border-[#E6EBF1]">Source</th>
              <th className="px-3.5 py-2.5 border-r border-[#E6EBF1]">File System</th>
              <th className="px-3.5 py-2.5 border-r border-[#E6EBF1] text-right">Total</th>
              <th className="px-3.5 py-2.5 border-r border-[#E6EBF1] text-right">Used</th>
              <th className="px-3.5 py-2.5 border-r border-[#E6EBF1] text-right">Available</th>
              <th className="px-3.5 py-2.5">Access</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E6EBF1]">
            {volumes.map((v) => (
              <tr key={`${v.source}-${v.mountPoint}`} className="hover:bg-[#F0F6FC]">
                <td className="px-3.5 py-2 font-mono font-medium text-[#1F2937]">{v.mountPoint}</td>
                <td className="px-3.5 py-2 font-mono text-[#5F6B7A] truncate max-w-[200px]">{v.source}</td>
                <td className="px-3.5 py-2 font-mono text-[#374151]">{v.fsType}</td>
                <td className="px-3.5 py-2 text-right tabular-nums text-[#1F2937]">{formatBytes(v.totalBytes)}</td>
                <td className="px-3.5 py-2 text-right tabular-nums text-[#1F2937]">
                  {formatBytes(v.usedBytes)} ({v.usedPercent}%)
                </td>
                <td className="px-3.5 py-2 text-right tabular-nums text-[#15803D]">{formatBytes(v.availableBytes)}</td>
                <td className="px-3.5 py-2 text-[12px] text-[#374151]">
                  {v.isReadOnly ? 'Read-Only' : 'Read/Write'}
                  {mode === 'advanced' && (
                    <span className="ml-2 text-[#5F6B7A] font-mono text-[11px]">{v.mountOptions}</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
