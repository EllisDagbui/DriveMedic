import { Download, Play, RefreshCw } from 'lucide-react';
import { formatBytes } from '../utils/storageFormatters';
import { DiskLayoutVisualizer } from './DiskLayoutVisualizer';
import type {
  EnvironmentReport,
  NativeAbiTestResult,
  NavSectionId,
  OperatingMode,
  StorageProbeResponse,
} from '../types/drivemedic';

interface DashboardViewProps {
  environment: EnvironmentReport | null;
  storage: StorageProbeResponse | null;
  nativeCheck: NativeAbiTestResult | null;
  mode: OperatingMode;
  probing: boolean;
  runningNative: boolean;
  onRunProbe: () => void;
  onRunNativeCheck: () => void;
  onNavigate: (id: NavSectionId) => void;
}

export function DashboardView({
  environment,
  storage,
  nativeCheck,
  mode,
  probing,
  runningNative,
  onRunProbe,
  onRunNativeCheck,
  onNavigate,
}: DashboardViewProps) {
  const volumes = storage?.volumes ?? [];
  const totalVolBytes = volumes.reduce((s, v) => s + v.totalBytes, 0);
  const availVolBytes = volumes.reduce((s, v) => s + v.availableBytes, 0);
  const usedVolBytes = volumes.reduce((s, v) => s + v.usedBytes, 0);
  const physicalCount = storage?.physicalDevices.length ?? 0;

  return (
    <div className="space-y-5">
      {/* Compact Commercial Toolbar Summary */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded border border-[#D8DEE6] bg-[#F8FAFC] px-4 py-3">
        <div className="min-w-0">
          <div className="text-[14px] font-semibold text-[#1F2937]">
            System Storage Overview
          </div>
          <div className="text-[12px] text-[#5F6B7A]">
            {environment ? `${environment.osPrettyName} · ${environment.arch}` : 'Inspecting host environment…'}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onRunProbe}
            disabled={probing}
            className="inline-flex items-center gap-1.5 rounded bg-[#1A6FD4] px-3.5 py-2 text-[12px] font-semibold text-white hover:bg-[#155BB0] disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${probing ? 'animate-spin' : ''}`} />
            {probing ? 'Scanning…' : 'Refresh Drives'}
          </button>
          <a
            href="/api/download-solution"
            className="inline-flex items-center gap-1.5 rounded border border-[#C4CCD6] bg-white px-3.5 py-2 text-[12px] font-medium text-[#1F2937] hover:bg-[#F0F4F8] cursor-pointer whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5 text-[#1A6FD4]" />
            Download Windows Solution
          </a>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded border border-[#D8DEE6] bg-white p-3.5">
          <div className="text-[11.5px] text-[#5F6B7A]">Connected Storage</div>
          <div className="mt-1 text-[20px] font-semibold text-[#1F2937] tabular-nums">
            {physicalCount > 0 ? `${physicalCount} disks` : `${volumes.length} mounts`}
          </div>
          <div className="mt-0.5 text-[11px] text-[#5F6B7A]">
            {physicalCount > 0 ? 'Physical devices via lsblk' : 'No raw block disks exposed'}
          </div>
        </div>
        <div className="rounded border border-[#D8DEE6] bg-white p-3.5">
          <div className="text-[11.5px] text-[#5F6B7A]">Total Reported Space</div>
          <div className="mt-1 text-[20px] font-semibold text-[#1F2937] tabular-nums">
            {formatBytes(totalVolBytes)}
          </div>
          <div className="mt-0.5 text-[11px] text-[#5F6B7A] tabular-nums">
            Used: {formatBytes(usedVolBytes)}
          </div>
        </div>
        <div className="rounded border border-[#D8DEE6] bg-white p-3.5">
          <div className="text-[11.5px] text-[#5F6B7A]">Available Free Space</div>
          <div className="mt-1 text-[20px] font-semibold text-[#15803D] tabular-nums">
            {formatBytes(availVolBytes)}
          </div>
          <div className="mt-0.5 text-[11px] text-[#5F6B7A]">Read from df / statfs</div>
        </div>
        <div className="rounded border border-[#D8DEE6] bg-white p-3.5">
          <div className="text-[11.5px] text-[#5F6B7A]">Native C++ Engine ABI</div>
          <div className="mt-1 text-[20px] font-semibold text-[#1A6FD4] tabular-nums">
            {nativeCheck?.succeeded ? `${nativeCheck.passedCount}/${nativeCheck.checks.length}` : 'Pending'}
          </div>
          <div className="mt-0.5 text-[11px] text-[#5F6B7A]">
            {nativeCheck?.succeeded ? 'Self-test checks passed' : 'Run native check below'}
          </div>
        </div>
      </div>

      {/* Graphical Disk & Partition / Volume Layout */}
      <DiskLayoutVisualizer volumes={volumes} physicalDevices={storage?.physicalDevices ?? []} />

      {/* Split Grid: Quick Actions + Native ABI Verification */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-stretch">
        <div className="rounded border border-[#D8DEE6] bg-white flex flex-col">
          <div className="border-b border-[#D8DEE6] bg-[#F4F6F9] px-4 py-2.5 text-[13px] font-semibold text-[#1F2937]">
            Diagnostic &amp; Maintenance Tools
          </div>
          <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5 flex-1">
            {[
              { id: 'devices' as NavSectionId, title: 'Device Manager', desc: 'Inspect volume geometry and mount options.' },
              { id: 'health' as NavSectionId, title: 'SMART & Health', desc: 'Review NVMe/ATA attribute support & safety.' },
              { id: 'performance' as NavSectionId, title: 'Performance Test', desc: 'Run safe temporary-file read/write speed tests.' },
              { id: 'capacity' as NavSectionId, title: 'Capacity & Integrity', desc: 'Verify written test blocks byte-for-byte.' },
              { id: 'partitions' as NavSectionId, title: 'Partition Tools', desc: 'Explore GPT/MBR layout analyzer & Windows API.' },
              { id: 'reports' as NavSectionId, title: 'Reports & History', desc: 'Export live reports in PDF, CSV, TXT, or JSON.' },
            ].map((tool) => (
              <button
                key={tool.id}
                type="button"
                onClick={() => onNavigate(tool.id)}
                className="text-left rounded border border-[#D8DEE6] bg-[#F8FAFC] p-3 hover:border-[#1A6FD4] hover:bg-[#EBF3FC] transition-colors cursor-pointer"
              >
                <div className="text-[12.5px] font-semibold text-[#1F2937]">{tool.title}</div>
                <div className="mt-0.5 text-[11.5px] text-[#5F6B7A]">{tool.desc}</div>
              </button>
            ))}
          </div>
        </div>

        <div className="rounded border border-[#D8DEE6] bg-white flex flex-col">
          <div className="flex items-center justify-between gap-2 border-b border-[#D8DEE6] bg-[#F4F6F9] px-4 py-2.5">
            <span className="text-[13px] font-semibold text-[#1F2937]">Native C++ Engine Verification</span>
            <button
              type="button"
              onClick={onRunNativeCheck}
              disabled={runningNative}
              className="inline-flex items-center gap-1.5 rounded border border-[#C4CCD6] bg-white px-2.5 py-1 text-[11.5px] font-medium text-[#1F2937] hover:border-[#1A6FD4] hover:text-[#1A6FD4] disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <Play className="h-3 w-3" />
              {runningNative ? 'Running…' : 'Run ABI Test'}
            </button>
          </div>
          <div className="p-4 flex-1 flex flex-col gap-3">
            {nativeCheck && (
              <>
                <div className="text-[11px] text-[#5F6B7A] font-mono tabular-nums whitespace-nowrap overflow-x-auto">
                  DmAbiInfo={nativeCheck.structSizes.DmAbiInfo ?? '—'}B · DmDeviceInfo={nativeCheck.structSizes.DmDeviceInfo ?? '—'}B · DmHealthInfo={nativeCheck.structSizes.DmHealthInfo ?? '—'}B · DmPartitionInfo={nativeCheck.structSizes.DmPartitionInfo ?? '—'}B
                </div>
                <div className="max-h-56 overflow-y-auto border border-[#E6EBF1] rounded divide-y divide-[#E6EBF1]">
                  {nativeCheck.checks.map((chk) => (
                    <div key={chk.name} className="flex items-center justify-between gap-3 px-3 py-1.5 text-[12px]">
                      <span className="text-[#1F2937] truncate">{chk.name}</span>
                      <span className={`font-semibold shrink-0 ${chk.passed ? 'text-[#15803D]' : 'text-[#B91C1C]'}`}>
                        {chk.passed ? 'PASS' : 'FAIL'}
                      </span>
                    </div>
                  ))}
                </div>
                {mode === 'advanced' && nativeCheck.lastErrorMessage && (
                  <div className="text-[11.5px] font-mono text-[#5F6B7A] bg-[#F4F6F9] border border-[#D8DEE6] rounded px-3 py-2">
                    {nativeCheck.lastErrorMessage}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Host Sandbox Transparency Notice */}
      {storage && (
        <div className="rounded border border-[#D8DEE6] bg-[#F8FAFC] px-4 py-3 text-[12.5px] text-[#374151]">
          <span className="font-semibold text-[#1F2937]">Hardware Environment Note: </span>
          {storage.explanation}
        </div>
      )}
    </div>
  );
}
