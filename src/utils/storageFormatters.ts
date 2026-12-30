import type {
  DriveMedicSettings,
  NavSectionId,
  OperatingMode,
  ToolStatus,
} from '../types/drivemedic';

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex++;
  }
  const formatted = value >= 100 ? value.toFixed(0) : value >= 10 ? value.toFixed(1) : value.toFixed(2);
  return `${Number(formatted)} ${units[unitIndex]}`;
}

export function formatBytesDecimal(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1000 && unitIndex < units.length - 1) {
    value /= 1000;
    unitIndex++;
  }
  return `${Number(value.toFixed(value >= 100 ? 0 : 1))} ${units[unitIndex]}`;
}

export function maskIdentifier(value: string | null | undefined, maskEnabled: boolean): string {
  if (!value || value.trim().length === 0) return 'Unavailable';
  const trimmed = value.trim();
  if (!maskEnabled) return trimmed;
  if (trimmed.length <= 4) return '****';
  return `${'*'.repeat(Math.min(10, trimmed.length - 4))}${trimmed.slice(-4)}`;
}

export function summarizeToolchain(tools: ToolStatus[]): {
  requiredTotal: number;
  requiredInstalled: number;
  missingRequired: string[];
  readyForWindowsBuild: boolean;
} {
  const required = tools.filter((t) => t.requiredForWindowsBuild);
  const installed = required.filter((t) => t.installed);
  const missingRequired = required.filter((t) => !t.installed).map((t) => t.name);
  return {
    requiredTotal: required.length,
    requiredInstalled: installed.length,
    missingRequired,
    readyForWindowsBuild: missingRequired.length === 0 && required.length > 0,
  };
}

export function isDestructiveSection(section: NavSectionId): boolean {
  return (
    section === 'capacity' ||
    section === 'fs-repair' ||
    section === 'partitions' ||
    section === 'imaging'
  );
}

export function canRunDestructiveInMode(mode: OperatingMode, settings: Pick<DriveMedicSettings, 'confirmBeforeAnyWrite'>): boolean {
  if (mode === 'simple') return false;
  return settings.confirmBeforeAnyWrite;
}

export function formatUtcTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Unknown';
  return date.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
}

export function inferLanguageFromPath(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.cpp') || lower.endsWith('.cc')) return 'C++';
  if (lower.endsWith('.h') || lower.endsWith('.hpp')) return 'C/C++ Header';
  if (lower.endsWith('.cs')) return 'C#';
  if (lower.endsWith('.xaml')) return 'XAML';
  if (lower.endsWith('.csproj') || lower.endsWith('.vcxproj') || lower.endsWith('.manifest')) return 'XML';
  if (lower.endsWith('.sln')) return 'Solution';
  if (lower.endsWith('.ps1')) return 'PowerShell';
  if (lower.endsWith('.sh')) return 'Shell';
  if (lower.endsWith('.md')) return 'Markdown';
  return 'Text';
}

export function isSafeRelativeSolutionPath(input: string): boolean {
  if (!input || input.includes('\0') || input.startsWith('/') || input.startsWith('\\')) {
    return false;
  }
  const segments = input.replace(/\\/g, '/').split('/');
  return segments.every((s) => s.length > 0 && s !== '.' && s !== '..');
}
