import { ShieldCheck } from 'lucide-react';
import type { NavSectionId, OperatingMode } from '../types/drivemedic';
import { isDestructiveSection } from '../utils/storageFormatters';

interface ModuleSpec {
  title: string;
  milestone: string;
  status: string;
  description: string;
  plannedCapabilities: string[];
  safetyRules: string[];
}

const MODULE_SPECS: Partial<Record<NavSectionId, ModuleSpec>> = {
  performance: {
    title: 'Performance Testing',
    milestone: 'Milestone 2',
    status: 'Planned — Not Yet Implemented',
    description:
      'Sequential and random read/write throughput testing using native C++ asynchronous unbuffered I/O on user-selected dedicated test files.',
    plannedCapabilities: [
      'Sequential read/write and random 4K IOPS measurement',
      'Explicitly scoped temporary test files (no silent raw-disk writes)',
      'Temperature monitoring during sustained runs when hardware supports it',
    ],
    safetyRules: [
      'Requires explicit user initiation and free-space verification',
      'Automatically cleans up temporary test files on completion or cancel',
    ],
  },
  capacity: {
    title: 'Storage Capacity & Data Integrity Verification',
    milestone: 'Milestone 2',
    status: 'Planned — Not Yet Implemented',
    description:
      'Controlled write-and-verify engine designed to detect counterfeit USB/SD capacity, misreported sizes, unreadable sectors, and silent data corruption.',
    plannedCapabilities: [
      'Dedicated non-destructive test file mode on a selected volume',
      'Deterministic pseudo-random block pattern generation & SHA/CRC verification',
      'Clear distinction between filesystem-available space and physical capacity',
    ],
    safetyRules: [
      'Never overwrites existing user files',
      'Warns clearly before writing any test data and supports safe cancellation',
      'Blocked as a one-click action in Simple Mode for raw-device operations',
    ],
  },
  'fs-repair': {
    title: 'File System Repair',
    milestone: 'Milestone 3',
    status: 'Planned — Not Yet Implemented',
    description:
      'Read-only inspection and guided repair planning for NTFS, FAT32, exFAT, and RAW volumes.',
    plannedCapabilities: [
      'Separate read-only check phase before proposing any modifying action',
      'Clear explanation of detected logical errors and recommended backups',
      'Non-destructive reporting for damaged boot sectors and metadata tables',
    ],
    safetyRules: [
      'Never automatically executes destructive CHKDSK repair flags',
      'Never formats or initializes a drive without explicit multi-step confirmation',
    ],
  },
  recovery: {
    title: 'Data Recovery',
    milestone: 'Milestone 4',
    status: 'Planned — Not Yet Implemented',
    description:
      'Read-only file carving, deleted entry discovery, lost partition scanning, and recovery from saved disk images.',
    plannedCapabilities: [
      'Read-only signature scanning for common document, image, and archive formats',
      'Disk image recovery workflow to protect unstable physical hardware',
      'Transparent reporting when data has been overwritten or TRIMmed',
    ],
    safetyRules: [
      'Source drive is opened strictly read-only',
      'Recovered files must be written to a different physical storage device whenever possible',
    ],
  },
  partitions: {
    title: 'Partition Manager',
    milestone: 'Milestone 3',
    status: 'Planned — Not Yet Implemented',
    description:
      'GPT/MBR partition table inspector with read-only backup export and lost partition discovery.',
    plannedCapabilities: [
      'Inspect protective MBR, GPT header, and partition entries',
      'Export partition table metadata snapshot prior to any proposed repair',
      'Identify misaligned partitions and unallocated gaps',
    ],
    safetyRules: [
      'No destructive partition edits exposed in Simple Mode',
      'Requires explicit physical drive verification and backup confirmation',
    ],
  },
  imaging: {
    title: 'Disk Imaging & Cloning',
    milestone: 'Milestone 5',
    status: 'Planned — Not Yet Implemented',
    description:
      'Sector-level disk imaging, SHA verification, bad-sector retry policies, and guided drive cloning.',
    plannedCapabilities: [
      'Byte-accurate image creation with unreadable-sector map logging',
      'Configurable read retry policy for degrading media',
      'Explicit source/destination verification preventing accidental reversal',
    ],
    safetyRules: [
      'Never silently overwrites an existing image file or destination drive',
      'Halts unsafe operations if device communication becomes unreliable',
    ],
  },
};

interface PlannedModuleViewProps {
  section: NavSectionId;
  mode: OperatingMode;
}

export function PlannedModuleView({ section, mode }: PlannedModuleViewProps) {
  const spec = MODULE_SPECS[section];
  if (!spec) return null;
  const destructive = isDestructiveSection(section);

  return (
    <div className="space-y-6">
      <section className="rounded border border-[#262B34] bg-[#13161B] p-6 space-y-4">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-[#8491A4]">
          <span>{spec.milestone}</span>
          <span aria-hidden="true">·</span>
          <span>{spec.status}</span>
          {destructive && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-amber-400">
                {mode === 'simple'
                  ? 'Write actions locked in Simple Mode'
                  : 'Guarded by explicit confirmation in Advanced Mode'}
              </span>
            </>
          )}
        </div>
        <h2 className="text-[19px] font-semibold tracking-tight text-[#F0F2F5]">{spec.title}</h2>
        <p className="text-[13px] leading-relaxed text-[#9AA6B8] max-w-3xl">{spec.description}</p>
        <p className="text-[12px] text-[#7A8596]">
          No simulated actions or placeholder scan buttons are shown here. This module will be enabled once its native C++ engine routines and safety verification suite are implemented.
        </p>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <section className="rounded border border-[#262B34] bg-[#13161B] p-5 space-y-3">
          <h3 className="text-[14px] font-semibold text-[#F0F2F5]">Planned Capabilities</h3>
          <ul className="space-y-2 text-[13px] text-[#9AA6B8] list-disc pl-5">
            {spec.plannedCapabilities.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>

        <section className="rounded border border-[#262B34] bg-[#13161B] p-5 space-y-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#60A5FA]" aria-hidden="true" />
            <h3 className="text-[14px] font-semibold text-[#F0F2F5]">Enforced Safety Rules</h3>
          </div>
          <ul className="space-y-2 text-[13px] text-[#9AA6B8] list-disc pl-5">
            {spec.safetyRules.map((rule) => (
              <li key={rule}>{rule}</li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
