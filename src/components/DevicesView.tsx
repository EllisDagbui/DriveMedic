import { useMemo, useState } from 'react';
import { Eye, EyeOff, HardDrive, RefreshCw, Search } from 'lucide-react';
import type { OperatingMode, StorageProbeResponse } from '../types/drivemedic';
import { formatBytes, formatBytesDecimal, maskIdentifier } from '../utils/storageFormatters';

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
  const [query, setQuery] = useState('');

  const filteredVolumes = useMemo(() => {
    const rows = storage?.volumes ?? [];
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (v) =>
        v.mountPoint.toLowerCase().includes(q) ||
        v.fsType.toLowerCase().includes(q) ||
        v.source.toLowerCase().includes(q),
    );
  }, [storage, query]);

  return (
    <div className="space-y-6">
      {/* Physical Block Devices Section — strictly honest */}
      <section className="rounded border border-[#262B34] bg-[#13161B]">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-[#262B34] px-5 py-4">
          <div>
            <h2 className="text-[15px] font-semibold text-[#F0F2F5]">
              Physical Storage Devices (SATA / NVMe / HDD / USB / SD)
            </h2>
            <p className="text-[12px] text-[#8491A4] mt-0.5">
              Queried read-only. Never populated with simulated or placeholder drives.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleMaskSerials}
              className="inline-flex items-center gap-1.5 rounded border border-[#323946] bg-[#191D24] px-3 py-1.5 text-[12px] font-medium text-[#CBD2DC] hover:bg-[#222833] transition-colors cursor-pointer whitespace-nowrap"
            >
              {maskSerials ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              {maskSerials ? 'Serials Masked' : 'Serials Visible'}
            </button>
            <button
              type="button"
              onClick={onRefresh}
              disabled={probing}
              className="inline-flex items-center gap-1.5 rounded bg-[#2563EB] px-3 py-1.5 text-[12px] font-medium text-white hover:bg-[#1D4ED8] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${probing ? 'animate-spin' : ''}`} />
              Rescan
            </button>
          </div>
        </div>

        <div className="p-5">
          {storage && storage.physicalDevices.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px]">
                <thead>
                  <tr className="border-b border-[#262B34] text-[12px] text-[#8491A4]">
                    <th className="py-2 pr-4 font-medium">Device</th>
                    <th className="py-2 pr-4 font-medium">Model</th>
                    <th className="py-2 pr-4 font-medium">Transport</th>
                    <th className="py-2 pr-4 font-medium">Serial</th>
                    <th className="py-2 text-right font-medium">Capacity</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E232B]">
                  {storage.physicalDevices.map((d) => (
                    <tr key={d.name} className="hover:bg-[#181C23]">
                      <td className="py-2.5 pr-4 font-mono text-[12px] text-[#E6E9EE]">{d.name}</td>
                      <td className="py-2.5 pr-4 text-[#CBD2DC]">{d.model || 'Unknown'}</td>
                      <td className="py-2.5 pr-4 text-[#94A0B2]">{d.transport || 'Unknown'}</td>
                      <td className="py-2.5 pr-4 font-mono text-[12px] text-[#94A0B2]">
                        {maskIdentifier(null, maskSerials)}
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-[#E6E9EE]">
                        {formatBytesDecimal(d.sizeBytes)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="flex flex-col items-start gap-2 rounded border border-dashed border-[#323946] bg-[#0F1216] p-5">
              <div className="flex items-center gap-2 text-[14px] font-medium text-[#E6E9EE]">
                <HardDrive className="h-4 w-4 text-[#7A8596]" aria-hidden="true" />
                No physical block devices exposed on this host
              </div>
              <p className="text-[13px] leading-relaxed text-[#8D99AB] max-w-3xl">
                {storage?.explanation ??
                  'Waiting for host storage probe. On Windows 10/11 x64, DriveMedic.Native enumerates physical drives via SetupDiGetClassDevsW(GUID_DEVINTERFACE_DISK) and DeviceIoControl.'}
              </p>
              {mode === 'advanced' && (
                <p className="font-mono text-[12px] text-[#7A8596] pt-1">
                  Native API path: win32_storage_enumerator.cpp → IOCTL_STORAGE_QUERY_PROPERTY / IOCTL_DISK_GET_DRIVE_GEOMETRY_EX
                </p>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Live Host Mounted Filesystems */}
      <section className="rounded border border-[#262B34] bg-[#13161B]">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-[#262B34] px-5 py-4">
          <div>
            <h2 className="text-[15px] font-semibold text-[#F0F2F5]">
              Active Host Filesystem Mounts
            </h2>
            <p className="text-[12px] text-[#8491A4] mt-0.5">
              Live output from <span className="font-mono">df -B1 -T -P</span>{' '}and{' '}<span className="font-mono">/proc/mounts</span>.
            </p>
          </div>
          <label className="relative block w-full sm:w-64">
            <span className="sr-only">Filter mounts</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6E7B8F]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter mount or type…"
              className="w-full rounded border border-[#2F3643] bg-[#0D0F12] py-1.5 pl-8 pr-3 text-[12px] text-[#E6E9EE] placeholder:text-[#647082] focus:border-[#3B82F6] focus:outline-none"
            />
          </label>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="border-b border-[#262B34] text-[12px] text-[#8491A4] bg-[#101318]">
                <th className="py-2.5 pl-5 pr-4 font-medium">Mount Point</th>
                <th className="py-2.5 pr-4 font-medium">Type</th>
                <th className="py-2.5 pr-4 font-medium">Access</th>
                <th className="py-2.5 pr-4 text-right font-medium">Used</th>
                <th className="py-2.5 pr-4 text-right font-medium">Available</th>
                <th className="py-2.5 pr-5 text-right font-medium">Total</th>
                {mode === 'advanced' && (
                  <th className="py-2.5 pr-5 font-medium">Mount Flags</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E232B]">
              {filteredVolumes.map((vol) => (
                <tr key={`${vol.mountPoint}-${vol.source}`} className="hover:bg-[#171B22]">
                  <td className="py-2.5 pl-5 pr-4 font-mono text-[12px] text-[#E6E9EE]">
                    {vol.mountPoint}
                  </td>
                  <td className="py-2.5 pr-4 text-[#9AA6B8]">
                    {vol.fsType}
                    {vol.isVirtualOrOverlay ? ' (virtual)' : ''}
                  </td>
                  <td className="py-2.5 pr-4 text-[#9AA6B8]">
                    {vol.isReadOnly ? 'Read-Only' : 'Read/Write'}
                  </td>
                  <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-[#CBD2DC]">
                    {formatBytes(vol.usedBytes)}
                  </td>
                  <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-[#CBD2DC]">
                    {formatBytes(vol.availableBytes)}
                  </td>
                  <td className="py-2.5 pr-5 text-right font-mono tabular-nums text-[#E6E9EE]">
                    {formatBytes(vol.totalBytes)}
                  </td>
                  {mode === 'advanced' && (
                    <td className="py-2.5 pr-5 font-mono text-[11px] text-[#7A8596] max-w-[260px] truncate">
                      {vol.mountOptions}
                    </td>
                  )}
                </tr>
              ))}
              {filteredVolumes.length === 0 && (
                <tr>
                  <td
                    colSpan={mode === 'advanced' ? 7 : 6}
                    className="px-5 py-8 text-center text-[13px] text-[#7A8596]"
                  >
                    No mounted filesystems match “{query}”.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {storage?.dfWarnings && storage.dfWarnings.length > 0 && mode === 'advanced' && (
          <div className="border-t border-[#262B34] px-5 py-3 text-[12px] font-mono text-amber-400/90 bg-[#101318]">
            df warnings: {storage.dfWarnings.join(' · ')}
          </div>
        )}
      </section>
    </div>
  );
}
