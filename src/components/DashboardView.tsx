import {
  CheckCircle2,
  Download,
  FileCode2,
  HardDrive,
  Play,
  RefreshCw,
  ShieldAlert,
  Terminal,
  XCircle,
} from 'lucide-react';
import type {
  EnvironmentReport,
  NativeAbiTestResult,
  NavSectionId,
  OperatingMode,
  StorageProbeResponse,
} from '../types/drivemedic';
import { formatBytes, formatUtcTimestamp, summarizeToolchain } from '../utils/storageFormatters';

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
  const toolchain = environment ? summarizeToolchain(environment.tools) : null;
  const physicalCount = storage?.physicalDevices.length ?? 0;
  const mountCount = storage?.volumes.length ?? 0;

  return (
    <div className="space-y-6">
      {/* Operational Readiness Overview */}
      <section className="rounded border border-[#262B34] bg-[#13161B] p-5">
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div className="space-y-1.5 max-w-3xl">
            <h2 className="text-[18px] font-semibold tracking-tight text-[#F0F2F5]">
              Milestone 1 Foundation Status
            </h2>
            <p className="text-[13px] leading-relaxed text-[#9AA6B8]">
              {mode === 'simple'
                ? 'This host is a sandboxed Linux environment without physical hard drives or Windows build tools. The complete DriveMedic Windows desktop solution (C# WPF, C++ native engine, SQLite database, and tests) has been generated for download and build on Windows 10/11.'
                : 'Running inside Debian 12 (gVisor) container. Win32 SetupDi/DeviceIoControl enumeration and MSVC/.NET 8 compilation require a Windows 10/11 x64 host; the portable C ABI layer in DriveMedic.Native compiles and passes self-tests directly via g++ 12.2.'}
            </p>
            {environment && (
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 pt-1 text-[12px] text-[#7A8596]">
                <span>{environment.osPrettyName}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{environment.cpuCores} vCPU</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {formatBytes(environment.memoryAvailableBytes)} free / {formatBytes(environment.memoryTotalBytes)}
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">Last probe {formatUtcTimestamp(environment.capturedAtUtc)}</span>
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onRunProbe}
              disabled={probing}
              className="inline-flex items-center gap-2 rounded bg-[#2563EB] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#1D4ED8] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${probing ? 'animate-spin' : ''}`} />
              {probing ? 'Probing Host…' : 'Run Host Probe'}
            </button>
            <a
              href="/api/download-solution"
              className="inline-flex items-center gap-2 rounded border border-[#323946] bg-[#191D24] px-3.5 py-2 text-[13px] font-medium text-[#E6E9EE] hover:bg-[#222833] transition-colors whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5 text-[#60A5FA]" />
              Download Solution
            </a>
          </div>
        </div>
      </section>

      {/* Honest Summary Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 border border-[#262B34] rounded bg-[#13161B] divide-y sm:divide-y-0 sm:divide-x divide-[#262B34]">
        <div className="p-4 space-y-1">
          <div className="text-[12px] text-[#8491A4]">Physical Block Devices</div>
          <div className="text-[22px] font-semibold font-mono tabular-nums text-[#F0F2F5]">
            {storage ? physicalCount : '—'}
          </div>
          <div className="text-[12px] text-[#7A8596]">
            {physicalCount === 0 ? 'None exposed by container' : 'Reported by lsblk'}
          </div>
        </div>

        <div className="p-4 space-y-1">
          <div className="text-[12px] text-[#8491A4]">Mounted Filesystems</div>
          <div className="text-[22px] font-semibold font-mono tabular-nums text-[#F0F2F5]">
            {storage ? mountCount : '—'}
          </div>
          <div className="text-[12px] text-[#7A8596]">Live df &amp; /proc/mounts</div>
        </div>

        <div className="p-4 space-y-1">
          <div className="text-[12px] text-[#8491A4]">Windows Build Toolchain</div>
          <div className="text-[22px] font-semibold font-mono tabular-nums text-[#F0F2F5]">
            {toolchain ? `${toolchain.requiredInstalled}/${toolchain.requiredTotal}` : '—'}
          </div>
          <div className="text-[12px] text-amber-400">
            {toolchain && toolchain.missingRequired.length > 0
              ? `Missing: ${toolchain.missingRequired.join(', ')}`
              : 'Ready'}
          </div>
        </div>

        <div className="p-4 space-y-1">
          <div className="text-[12px] text-[#8491A4]">C++ Native ABI Test</div>
          <div className="text-[22px] font-semibold font-mono tabular-nums text-[#F0F2F5]">
            {nativeCheck ? `${nativeCheck.passedCount}/${nativeCheck.checks.length}` : '—'}
          </div>
          <div className={`text-[12px] ${nativeCheck?.succeeded ? 'text-emerald-400' : 'text-[#7A8596]'}`}>
            {nativeCheck?.succeeded ? 'Compiled cleanly with g++' : 'Pending verification'}
          </div>
        </div>
      </section>

      {/* Main Split: Native C++ ABI Verification + Environment Toolchain */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <section className="xl:col-span-7 rounded border border-[#262B34] bg-[#13161B] flex flex-col">
          <div className="flex items-center justify-between gap-4 border-b border-[#262B34] px-5 py-3.5">
            <div className="flex items-center gap-2 min-w-0">
              <Terminal className="h-4 w-4 text-[#60A5FA] shrink-0" aria-hidden="true" />
              <h3 className="text-[14px] font-semibold text-[#F0F2F5] truncate">
                DriveMedic.Native C ABI Verification
              </h3>
            </div>
            <button
              type="button"
              onClick={onRunNativeCheck}
              disabled={runningNative}
              className="inline-flex items-center gap-1.5 rounded border border-[#323946] bg-[#191D24] px-3 py-1.5 text-[12px] font-medium text-[#E6E9EE] hover:bg-[#222833] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Play className="h-3 w-3 text-[#60A5FA]" />
              {runningNative ? 'Compiling…' : 'Run ABI Self-Test'}
            </button>
          </div>

          <div className="p-5 flex-1 flex flex-col gap-4">
            {nativeCheck ? (
              <>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[#8D99AB]">
                  <span className="font-mono">{nativeCheck.compiler}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Outcome:{' '}
                    <strong className={nativeCheck.succeeded ? 'text-emerald-400' : 'text-red-400'}>
                      {nativeCheck.succeeded ? 'Passed' : 'Failed'}
                    </strong>
                  </span>
                  {mode === 'advanced' && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono text-[#94A0B2]">{nativeCheck.flags}</span>
                    </>
                  )}
                </div>

                {mode === 'advanced' && (
                  <div className="grid grid-cols-3 border border-[#262B34] rounded divide-x divide-[#262B34] bg-[#0F1216]">
                    <div className="px-3.5 py-2.5">
                      <div className="text-[11px] text-[#7A8596]">DmAbiInfo</div>
                      <div className="text-[14px] font-mono tabular-nums text-[#E6E9EE]">
                        {nativeCheck.structSizes.DmAbiInfo ?? '—'} bytes
                      </div>
                    </div>
                    <div className="px-3.5 py-2.5">
                      <div className="text-[11px] text-[#7A8596]">DmDeviceInfo</div>
                      <div className="text-[14px] font-mono tabular-nums text-[#E6E9EE]">
                        {nativeCheck.structSizes.DmDeviceInfo ?? '—'} bytes
                      </div>
                    </div>
                    <div className="px-3.5 py-2.5">
                      <div className="text-[11px] text-[#7A8596]">DmHealthInfo</div>
                      <div className="text-[14px] font-mono tabular-nums text-[#E6E9EE]">
                        {nativeCheck.structSizes.DmHealthInfo ?? '—'} bytes
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex-1 max-h-[410px] overflow-y-auto divide-y divide-[#1E232B] border border-[#262B34] rounded bg-[#0D0F12]">
                  {nativeCheck.checks.map((check) => (
                    <div key={check.name} className="flex items-center gap-2.5 px-3.5 py-2 text-[12px]">
                      {check.passed ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5 text-red-400 shrink-0" aria-hidden="true" />
                      )}
                      <span className="text-[#CBD2DC]">{check.name}</span>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <p className="text-[13px] text-[#8491A4]">
                Click “Run ABI Self-Test” to compile and verify the C++ native export contract on this host.
              </p>
            )}
          </div>
        </section>

        <section className="xl:col-span-5 rounded border border-[#262B34] bg-[#13161B] flex flex-col">
          <div className="flex items-center justify-between border-b border-[#262B34] px-5 py-3.5">
            <h3 className="text-[14px] font-semibold text-[#F0F2F5]">Toolchain &amp; Runtime Audit</h3>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="text-[12px] font-medium text-[#60A5FA] hover:text-[#93C5FD] transition-colors cursor-pointer"
            >
              View All
            </button>
          </div>
          <div className="divide-y divide-[#1F242D] flex-1">
            {(environment?.tools ?? []).slice(0, 8).map((tool) => (
              <div key={tool.name} className="flex items-center justify-between gap-3 px-5 py-2.5 text-[13px]">
                <div className="min-w-0">
                  <div className="font-mono text-[12px] text-[#E6E9EE] truncate">{tool.name}</div>
                  <div className="text-[11px] text-[#7A8596] truncate">
                    {tool.category}
                    {tool.requiredForWindowsBuild ? ' · Required for Windows build' : ''}
                  </div>
                </div>
                <span
                  className={`text-[12px] font-medium whitespace-nowrap shrink-0 ${
                    tool.installed
                      ? 'text-emerald-400'
                      : tool.requiredForWindowsBuild
                        ? 'text-amber-400'
                        : 'text-[#7A8596]'
                  }`}
                >
                  {tool.installed ? 'Installed' : 'Missing'}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Quick Actions to Genuine Modules */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('devices')}
          className="rounded border border-[#262B34] bg-[#13161B] p-4 text-left hover:border-[#3A4352] hover:bg-[#171B22] transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2 text-[14px] font-semibold text-[#F0F2F5]">
            <HardDrive className="h-4 w-4 text-[#60A5FA]" aria-hidden="true" />
            Inspect Live Mounts
          </div>
          <p className="mt-1.5 text-[12px] leading-relaxed text-[#8D99AB]">
            View real host filesystems from df and /proc/mounts and confirm why physical block devices are absent.
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('solution')}
          className="rounded border border-[#262B34] bg-[#13161B] p-4 text-left hover:border-[#3A4352] hover:bg-[#171B22] transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2 text-[14px] font-semibold text-[#F0F2F5]">
            <FileCode2 className="h-4 w-4 text-[#60A5FA]" aria-hidden="true" />
            Browse Windows Solution
          </div>
          <p className="mt-1.5 text-[12px] leading-relaxed text-[#8D99AB]">
            Open DriveMedic.sln, C++ Win32 enumerator, NVMe health reader, SQLite repository, WPF XAML, and tests.
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('health')}
          className="rounded border border-[#262B34] bg-[#13161B] p-4 text-left hover:border-[#3A4352] hover:bg-[#171B22] transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2 text-[14px] font-semibold text-[#F0F2F5]">
            <ShieldAlert className="h-4 w-4 text-[#60A5FA]" aria-hidden="true" />
            Verify Safety Policy
          </div>
          <p className="mt-1.5 text-[12px] leading-relaxed text-[#8D99AB]">
            Read-only diagnostics enforced by default. Missing SMART/NVMe fields always display as unavailable.
          </p>
        </button>
      </section>
    </div>
  );
}
