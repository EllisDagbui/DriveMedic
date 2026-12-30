export type OperatingMode = 'simple' | 'advanced';

export type NavSectionId =
  | 'dashboard'
  | 'devices'
  | 'health'
  | 'performance'
  | 'capacity'
  | 'fs-repair'
  | 'recovery'
  | 'partitions'
  | 'surface'
  | 'imaging'
  | 'solution'
  | 'reports'
  | 'settings';

export interface ToolStatus {
  name: string;
  category: 'Windows Target' | 'Native C++' | 'Database' | 'Diagnostics' | 'Host Runtime';
  requiredForWindowsBuild: boolean;
  installed: boolean;
  path: string | null;
  version: string | null;
}

export interface EnvironmentReport {
  capturedAtUtc: string;
  hostname: string;
  platform: string;
  arch: string;
  kernel: string;
  osPrettyName: string;
  cpuCores: number;
  memoryTotalBytes: number;
  memoryAvailableBytes: number;
  isWindowsHost: boolean;
  isSandboxedContainer: boolean;
  tools: ToolStatus[];
}

export interface MountedVolume {
  source: string;
  mountPoint: string;
  fsType: string;
  totalBytes: number;
  usedBytes: number;
  availableBytes: number;
  usedPercent: number;
  mountOptions: string;
  isReadOnly: boolean;
  isVirtualOrOverlay: boolean;
}

export interface PhysicalBlockDevice {
  name: string;
  type: string;
  sizeBytes: number;
  model: string;
  vendor: string;
  transport: string;
  rotational: boolean | null;
  fsType: string;
  mountPoint: string;
}

export interface StorageProbeResponse {
  capturedAtUtc: string;
  volumes: MountedVolume[];
  physicalDevices: PhysicalBlockDevice[];
  dfWarnings: string[];
  win32ApiAvailable: boolean;
  smartPassthroughAvailable: boolean;
  explanation: string;
}

export interface NativeAbiTestResult {
  executedAtUtc: string;
  compiler: string;
  flags: string;
  succeeded: boolean;
  exitCode: number;
  passedCount: number;
  structSizes: {
    DmAbiInfo: number | null;
    DmDeviceInfo: number | null;
    DmHealthInfo: number | null;
    DmPartitionInfo: number | null;
  };
  checks: { name: string; passed: boolean }[];
  lastErrorMessage: string;
  rawOutput: string;
}

export interface SolutionFileEntry {
  path: string;
  name: string;
  category: string;
  sizeBytes: number;
  language: string;
}

export interface HistoryEntry {
  id: string;
  timestampUtc: string;
  operationType:
    | 'EnvironmentProbe'
    | 'StorageEnumeration'
    | 'NativeAbiTest'
    | 'SettingsUpdated'
    | 'SolutionExport'
    | 'Benchmark'
    | 'IntegrityVerify';
  target: string;
  outcome: 'Succeeded' | 'Unavailable' | 'Failed';
  wasReadOnly: boolean;
  summary: string;
}

export interface DriveMedicSettings {
  mode: OperatingMode;
  maskSerialNumbers: boolean;
  confirmBeforeAnyWrite: boolean;
  recommendImagingBeforeRepair: boolean;
  minimumLogLevel: 'Information' | 'Warning' | 'Error';
  temperatureWarningCelsius: number;
}

export interface BenchmarkSample {
  elapsedSec: number;
  throughputMBps: number;
  phase: 'Write' | 'Read';
}

export interface BenchmarkRunResponse {
  executedAtUtc: string;
  targetPath: string;
  sizeMb: number;
  seqWriteMBps: number | null;
  seqReadMBps: number;
  avgLatencyMs: number;
  cleanedUp: boolean;
  samples: BenchmarkSample[];
  note: string;
  historyEntry?: HistoryEntry;
}

export interface IntegrityRunResponse {
  executedAtUtc: string;
  targetPath: string;
  testedBytes: number;
  verifiedBytes: number;
  mismatchBlocks: number;
  cleanedUp: boolean;
  sha256Prefix: string;
  note: string;
  historyEntry?: HistoryEntry;
}
