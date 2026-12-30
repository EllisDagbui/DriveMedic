import { useState } from 'react';
import { Code2, Play } from 'lucide-react';
import { formatBytes } from '../utils/storageFormatters';
import type {
  BenchmarkRunResponse,
  HistoryEntry,
  IntegrityRunResponse,
  NavSectionId,
  OperatingMode,
  StorageProbeResponse,
} from '../types/drivemedic';
import { DiskLayoutVisualizer } from './DiskLayoutVisualizer';

interface InteractiveToolViewProps {
  section: NavSectionId;
  mode: OperatingMode;
  storage: StorageProbeResponse | null;
  onHistoryAdded: (entry: HistoryEntry) => void;
  onOpenCode: (path: string) => void;
  onNavigate: (id: NavSectionId) => void;
}

export function InteractiveToolView({
  section,
  mode,
  storage,
  onHistoryAdded,
  onOpenCode,
  onNavigate,
}: InteractiveToolViewProps) {
  const [benchSizeMb, setBenchSizeMb] = useState(16);
  const [benchWrite, setBenchWrite] = useState(true);
  const [benchLoading, setBenchLoading] = useState(false);
  const [benchResult, setBenchResult] = useState<BenchmarkRunResponse | null>(null);
  const [benchError, setBenchError] = useState<string | null>(null);

  const [verifySizeMb, setVerifySizeMb] = useState(8);
  const [verifyLoading, setVerifyLoading] = useState(false);
  const [verifyResult, setVerifyResult] = useState<IntegrityRunResponse | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  const runBenchmark = async () => {
    setBenchLoading(true);
    setBenchError(null);
    try {
      const res = await fetch('/api/benchmark/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sizeMb: benchSizeMb, includeWrite: benchWrite }),
      });
      if (!res.ok) throw new Error('Benchmark endpoint failed.');
      const data = (await res.json()) as BenchmarkRunResponse;
      setBenchResult(data);
      if (data.historyEntry) onHistoryAdded(data.historyEntry);
    } catch (err) {
      setBenchError(err instanceof Error ? err.message : 'Benchmark failed.');
    } finally {
      setBenchLoading(false);
    }
  };

  const runIntegrity = async () => {
    setVerifyLoading(true);
    setVerifyError(null);
    try {
      const res = await fetch('/api/integrity/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sizeMb: verifySizeMb }),
      });
      if (!res.ok) throw new Error('Integrity endpoint failed.');
      const data = (await res.json()) as IntegrityRunResponse;
      setVerifyResult(data);
      if (data.historyEntry) onHistoryAdded(data.historyEntry);
    } catch (err) {
      setVerifyError(err instanceof Error ? err.message : 'Integrity verification failed.');
    } finally {
      setVerifyLoading(false);
    }
  };

  if (section === 'performance') {
    const samples = benchResult?.samples ?? [];
    const maxVal = Math.max(10, ...samples.map((s) => s.throughputMBps));
    const width = 620;
    const height = 160;

    return (
      <div className="space-y-4">
        <div className="rounded border border-[#D8DEE6] bg-[#F8FAFC] p-4 space-y-3">
          <div className="text-[13.5px] font-semibold text-[#1F2937]">
            Non-Destructive Temporary-File Speed Benchmark
          </div>
          <p className="text-[12px] text-[#5F6B7A]">
            Creates a temporary file in the container&apos;s <code className="font-mono">/tmp</code> filesystem, measures real sequential throughput and latency, and deletes the file immediately. Never touches user data.
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-[12px] text-[#374151]">
              Test Size:
              <select
                value={benchSizeMb}
                onChange={(e) => setBenchSizeMb(Number(e.target.value))}
                className="rounded border border-[#C4CCD6] bg-white px-2.5 py-1 text-[12px] text-[#1F2937]"
              >
                <option value={8}>8 MiB</option>
                <option value={16}>16 MiB</option>
                <option value={32}>32 MiB</option>
                <option value={64}>64 MiB</option>
              </select>
            </label>
            <label className="inline-flex items-center gap-1.5 text-[12px] text-[#374151] cursor-pointer">
              <input
                type="checkbox"
                checked={benchWrite}
                onChange={(e) => setBenchWrite(e.target.checked)}
                className="accent-[#1A6FD4]"
              />
              Measure sequential write speed
            </label>
            <button
              type="button"
              onClick={() => void runBenchmark()}
              disabled={benchLoading}
              className="inline-flex items-center gap-1.5 rounded bg-[#1A6FD4] px-3.5 py-1.5 text-[12px] font-semibold text-white hover:bg-[#155BB0] disabled:opacity-50 cursor-pointer"
            >
              <Play className="h-3.5 w-3.5" />
              {benchLoading ? 'Benchmarking…' : 'Run Benchmark'}
            </button>
            <button
              type="button"
              onClick={() => {
                onOpenCode('src/DriveMedic.Infrastructure/Services/BenchmarkService.cs');
                onNavigate('solution');
              }}
              className="inline-flex items-center gap-1.5 rounded border border-[#C4CCD6] bg-white px-3 py-1.5 text-[12px] font-medium text-[#1F2937] hover:border-[#1A6FD4] cursor-pointer"
            >
              <Code2 className="h-3.5 w-3.5" />
              Windows Service Code
            </button>
          </div>
          {benchError && <div className="text-[12px] text-[#B91C1C]">{benchError}</div>}
        </div>

        {benchResult && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded border border-[#D8DEE6] bg-white p-3.5">
                <div className="text-[11.5px] text-[#5F6B7A]">Sequential Read</div>
                <div className="mt-1 text-[20px] font-semibold text-[#1A6FD4] tabular-nums">
                  {benchResult.seqReadMBps} MB/s
                </div>
              </div>
              <div className="rounded border border-[#D8DEE6] bg-white p-3.5">
                <div className="text-[11.5px] text-[#5F6B7A]">Sequential Write</div>
                <div className="mt-1 text-[20px] font-semibold text-[#1F2937] tabular-nums">
                  {benchResult.seqWriteMBps !== null ? `${benchResult.seqWriteMBps} MB/s` : 'Skipped'}
                </div>
              </div>
              <div className="rounded border border-[#D8DEE6] bg-white p-3.5">
                <div className="text-[11.5px] text-[#5F6B7A]">Avg Read Latency</div>
                <div className="mt-1 text-[20px] font-semibold text-[#1F2937] tabular-nums">
                  {benchResult.avgLatencyMs} ms
                </div>
              </div>
              <div className="rounded border border-[#D8DEE6] bg-white p-3.5">
                <div className="text-[11.5px] text-[#5F6B7A]">Temp File Cleanup</div>
                <div className="mt-1 text-[16px] font-semibold text-[#15803D]">
                  {benchResult.cleanedUp ? 'Deleted cleanly' : 'Check /tmp'}
                </div>
              </div>
            </div>

            {samples.length > 1 && (
              <div className="rounded border border-[#D8DEE6] bg-white p-4">
                <div className="mb-2 text-[12.5px] font-semibold text-[#1F2937]">
                  Throughput Timeline (Write &amp; Read MB/s)
                </div>
                <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-40 overflow-visible">
                  <line x1="0" y1={height - 20} x2={width} y2={height - 20} stroke="#D8DEE6" />
                  <polyline
                    fill="none"
                    stroke="#1A6FD4"
                    strokeWidth="2"
                    points={samples
                      .map((s, idx) => {
                        const x = (idx / Math.max(1, samples.length - 1)) * width;
                        const y = height - 22 - (s.throughputMBps / maxVal) * (height - 32);
                        return `${x.toFixed(1)},${y.toFixed(1)}`;
                      })
                      .join(' ')}
                  />
                </svg>
                <div className="mt-2 text-[11.5px] text-[#5F6B7A]">{benchResult.note}</div>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  if (section === 'capacity') {
    return (
      <div className="space-y-4">
        <div className="rounded border border-[#D8DEE6] bg-[#F8FAFC] p-4 space-y-3">
          <div className="text-[13.5px] font-semibold text-[#1F2937]">
            Non-Destructive Data Integrity &amp; Fake Capacity Verifier
          </div>
          <p className="text-[12px] text-[#5F6B7A]">
            Writes uniquely generated 1 MiB blocks to a temporary file, flushes to storage, reads every block back, and performs byte-for-byte verification with SHA-256 digesting.
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-[12px] text-[#374151]">
              Verification Size:
              <select
                value={verifySizeMb}
                onChange={(e) => setVerifySizeMb(Number(e.target.value))}
                className="rounded border border-[#C4CCD6] bg-white px-2.5 py-1 text-[12px] text-[#1F2937]"
              >
                <option value={4}>4 MiB</option>
                <option value={8}>8 MiB</option>
                <option value={16}>16 MiB</option>
                <option value={32}>32 MiB</option>
              </select>
            </label>
            <button
              type="button"
              onClick={() => void runIntegrity()}
              disabled={verifyLoading}
              className="inline-flex items-center gap-1.5 rounded bg-[#1A6FD4] px-3.5 py-1.5 text-[12px] font-semibold text-white hover:bg-[#155BB0] disabled:opacity-50 cursor-pointer"
            >
              <Play className="h-3.5 w-3.5" />
              {verifyLoading ? 'Verifying…' : 'Verify Test Blocks'}
            </button>
            <button
              type="button"
              onClick={() => {
                onOpenCode('src/DriveMedic.Core/Services/CapacityPatternCodec.cs');
                onNavigate('solution');
              }}
              className="inline-flex items-center gap-1.5 rounded border border-[#C4CCD6] bg-white px-3 py-1.5 text-[12px] font-medium text-[#1F2937] hover:border-[#1A6FD4] cursor-pointer"
            >
              <Code2 className="h-3.5 w-3.5" />
              Pattern Codec Code
            </button>
          </div>
          {verifyError && <div className="text-[12px] text-[#B91C1C]">{verifyError}</div>}
        </div>

        {verifyResult && (
          <div className="rounded border border-[#D8DEE6] bg-white p-4 space-y-3">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <div className="text-[11.5px] text-[#5F6B7A]">Verified Capacity</div>
                <div className="text-[18px] font-semibold text-[#15803D] tabular-nums">
                  {formatBytes(verifyResult.verifiedBytes)}
                </div>
              </div>
              <div>
                <div className="text-[11.5px] text-[#5F6B7A]">Mismatch Blocks</div>
                <div className={`text-[18px] font-semibold tabular-nums ${verifyResult.mismatchBlocks === 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'}`}>
                  {verifyResult.mismatchBlocks}
                </div>
              </div>
              <div>
                <div className="text-[11.5px] text-[#5F6B7A]">SHA-256 Digest</div>
                <div className="text-[14px] font-mono text-[#1F2937]">{verifyResult.sha256Prefix}…</div>
              </div>
              <div>
                <div className="text-[11.5px] text-[#5F6B7A]">Cleanup</div>
                <div className="text-[14px] font-semibold text-[#15803D]">
                  {verifyResult.cleanedUp ? 'Deleted cleanly' : 'Pending'}
                </div>
              </div>
            </div>
            <div className="text-[12px] text-[#5F6B7A] border-t border-[#E6EBF1] pt-2.5">
              {verifyResult.note}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (section === 'partitions') {
    return (
      <div className="space-y-4">
        <DiskLayoutVisualizer volumes={storage?.volumes ?? []} physicalDevices={storage?.physicalDevices ?? []} />
        <div className="rounded border border-[#D8DEE6] bg-white p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[13.5px] font-semibold text-[#1F2937]">
              GPT &amp; MBR Partition Table Analyzer (Windows Native Engine)
            </div>
            <button
              type="button"
              onClick={() => {
                onOpenCode('src/DriveMedic.Native/src/win32_partition_and_io.cpp');
                onNavigate('solution');
              }}
              className="inline-flex items-center gap-1.5 rounded border border-[#C4CCD6] bg-white px-2.5 py-1 text-[11.5px] font-medium text-[#1F2937] hover:border-[#1A6FD4] cursor-pointer"
            >
              <Code2 className="h-3.5 w-3.5" />
              Inspect IOCTL_DISK_GET_DRIVE_LAYOUT_EX
            </button>
          </div>
          <p className="text-[12.5px] text-[#5F6B7A]">
            The compiled Windows x64 application reads real GPT/MBR layouts via <code className="font-mono text-[#1A6FD4]">IOCTL_DISK_GET_DRIVE_LAYOUT_EX</code>, calculates unallocated space gaps, decodes standard GPT GUIDs and MBR types, and never auto-modifies partition tables without explicit confirmation.
          </p>
        </div>
      </div>
    );
  }

  const meta: Record<string, { title: string; file: string; summary: string; safety: string }> = {
    'fs-repair': {
      title: 'File System Diagnostics & Repair',
      file: 'src/DriveMedic.Infrastructure/Services/FileSystemService.cs',
      summary: 'Inspects NTFS, FAT32, exFAT, and RAW volumes using DriveInfo and launches Windows chkdsk.exe in read-only mode or explicitly confirmed /f repair mode with captured logs.',
      safety: 'Never automatically formats, initializes, or runs destructive repair flags.',
    },
    recovery: {
      title: 'Read-Only Data Recovery Engine',
      file: 'src/DriveMedic.Infrastructure/Services/DataRecoveryService.cs',
      summary: 'Performs header/footer magic-byte signature scanning (JPG, PNG, PDF, ZIP/DOCX/XLSX, GIF, BMP, MP4, RIFF) via strictly read-only sector reads.',
      safety: 'Source devices are opened read-only. Accounts for SSD TRIM limitations and enforces recovery output to a separate drive.',
    },
    surface: {
      title: 'Read-Only Surface Scanner',
      file: 'src/DriveMedic.Infrastructure/Services/SurfaceScanService.cs',
      summary: 'Times read-only sector block reads across the physical disk to classify Readable, Slow, Unreadable, and Not Tested regions into a visual block map.',
      safety: 'Never performs write-based sector remapping or automatic stress scans on failing drives.',
    },
    imaging: {
      title: 'Disk Imaging & Cloning',
      file: 'src/DriveMedic.Infrastructure/Services/DiskImagingService.cs',
      summary: 'Creates raw read-only disk images (.img) with incremental SHA-256 verification and explicit unreadable-region logging. Disk cloning is locked behind Advanced Mode safeguards.',
      safety: 'Never silently skips read errors or reverses source and destination drives.',
    },
  };

  const info = meta[section] ?? meta['fs-repair'];
  return (
    <div className="rounded border border-[#D8DEE6] bg-white p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-[15px] font-semibold text-[#1F2937]">{info.title}</div>
        <button
          type="button"
          onClick={() => {
            onOpenCode(info.file);
            onNavigate('solution');
          }}
          className="inline-flex items-center gap-1.5 rounded border border-[#C4CCD6] bg-white px-3 py-1.5 text-[12px] font-medium text-[#1F2937] hover:border-[#1A6FD4] hover:text-[#1A6FD4] cursor-pointer"
        >
          <Code2 className="h-3.5 w-3.5" />
          View Implemented C# Service
        </button>
      </div>
      <p className="text-[13px] text-[#374151] leading-relaxed">{info.summary}</p>
      <div className="rounded border border-[#D8DEE6] bg-[#F8FAFC] px-3.5 py-2.5 text-[12px] text-[#5F6B7A]">
        <span className="font-semibold text-[#1F2937]">Safety Guarantee ({mode === 'simple' ? 'Simple Mode' : 'Advanced Mode'}): </span>
        {info.safety}
      </div>
      <div className="text-[12px] text-[#5F6B7A]">
        Direct execution against physical Windows drives is active inside the compiled <span className="font-semibold text-[#1F2937]">DriveMedic.App.exe</span> Windows x64 application.
      </div>
    </div>
  );
}
