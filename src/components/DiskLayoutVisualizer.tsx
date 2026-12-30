import { formatBytes } from '../utils/storageFormatters';
import type { MountedVolume, PhysicalBlockDevice } from '../types/drivemedic';

interface DiskLayoutVisualizerProps {
  volumes: MountedVolume[];
  physicalDevices: PhysicalBlockDevice[];
}

export function DiskLayoutVisualizer({ volumes, physicalDevices }: DiskLayoutVisualizerProps) {
  const displayVolumes = volumes.filter((v) => v.totalBytes > 0);

  return (
    <div className="rounded border border-[#D8DEE6] bg-white">
      <div className="flex items-center justify-between gap-4 border-b border-[#D8DEE6] bg-[#F4F6F9] px-4 py-2.5">
        <div className="text-[13px] font-semibold text-[#1F2937]">
          Graphical Disk &amp; Volume Layout
        </div>
        <div className="text-[12px] text-[#5F6B7A] tabular-nums whitespace-nowrap">
          {physicalDevices.length > 0
            ? `${physicalDevices.length} physical disk(s)`
            : `${displayVolumes.length} mounted volume(s)`}
        </div>
      </div>

      <div className="p-4 space-y-3">
        {displayVolumes.length === 0 ? (
          <div className="rounded border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-5 text-[13px] text-[#5F6B7A]">
            No mounted volumes with reported capacity were detected.
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row gap-2 items-stretch">
            {displayVolumes.slice(0, 6).map((vol) => {
              const totalSum = displayVolumes
                .slice(0, 6)
                .reduce((acc, item) => acc + Math.max(item.totalBytes, 1), 0);
              const flexGrow = Math.max(12, Math.round((vol.totalBytes / totalSum) * 100));
              const usedPct = Math.min(100, Math.max(0, vol.usedPercent));
              const barColor =
                usedPct >= 90 ? '#B91C1C' : usedPct >= 75 ? '#B45309' : vol.isReadOnly ? '#64748B' : '#1A6FD4';

              return (
                <div
                  key={`${vol.source}-${vol.mountPoint}`}
                  style={{ flexGrow }}
                  className="min-w-[140px] rounded border border-[#CBD5E1] bg-[#FFFFFF] overflow-hidden flex flex-col justify-between"
                >
                  <div className="h-2 w-full bg-[#E5E9F0]">
                    <div
                      className="h-full transition-opacity"
                      style={{ width: `${usedPct}%`, backgroundColor: barColor }}
                    />
                  </div>
                  <div className="p-2.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12.5px] font-semibold text-[#1F2937] truncate">
                        {vol.mountPoint}
                      </span>
                      <span className="text-[11px] font-mono text-[#5F6B7A] shrink-0">
                        {vol.fsType}
                      </span>
                    </div>
                    <div className="text-[11.5px] text-[#5F6B7A] tabular-nums">
                      {formatBytes(vol.totalBytes)} total
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
                      <span className="text-[#1F2937]">{usedPct}% used</span>
                      <span className={vol.isReadOnly ? 'text-[#5F6B7A]' : 'text-[#15803D]'}>
                        {vol.isReadOnly ? 'Read-Only' : 'Read/Write'}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 pt-1 text-[11.5px] text-[#5F6B7A]">
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-[2px] bg-[#1A6FD4]" /> Normal Usage
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-[2px] bg-[#B45309]" /> High Usage (75%+)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-[2px] bg-[#B91C1C]" /> Critical (90%+)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-[2px] bg-[#64748B]" /> Read-Only Mount
          </span>
          {physicalDevices.length === 0 && (
            <span className="text-[#5F6B7A]">
              Showing live container volumes (physical GPT/MBR partitions appear on Windows 10/11 x64).
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
