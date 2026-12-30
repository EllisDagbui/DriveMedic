import { AlertTriangle, FileCode2 } from 'lucide-react';
import type { NavSectionId, OperatingMode } from '../types/drivemedic';

interface HealthViewProps {
  mode: OperatingMode;
  onOpenCode: (path: string) => void;
  onNavigate: (id: NavSectionId) => void;
}

const HEALTH_ATTRIBUTES = [
  { name: 'Temperature (°C)', source: 'NVMe Log 0x02 / ATA 0xC2', mask: 'DM_HEALTH_HAS_TEMPERATURE' },
  { name: 'Power-On Hours', source: 'NVMe Log 0x02 / ATA 0x09', mask: 'DM_HEALTH_HAS_POWER_ON_HOURS' },
  { name: 'Power Cycle Count', source: 'NVMe Log 0x02 / ATA 0x0C', mask: 'DM_HEALTH_HAS_POWER_CYCLES' },
  { name: 'Percentage Used', source: 'NVMe Log 0x02', mask: 'DM_HEALTH_HAS_PERCENTAGE_USED' },
  { name: 'Available Spare (%)', source: 'NVMe Log 0x02', mask: 'DM_HEALTH_HAS_AVAILABLE_SPARE' },
  { name: 'Spare Threshold (%)', source: 'NVMe Log 0x02', mask: 'DM_HEALTH_HAS_SPARE_THRESHOLD' },
  { name: 'Media & Data Integrity Errors', source: 'NVMe Log 0x02', mask: 'DM_HEALTH_HAS_MEDIA_ERRORS' },
  { name: 'Critical Warnings', source: 'NVMe Log 0x02', mask: 'DM_HEALTH_HAS_CRITICAL_WARNING' },
  { name: 'Total Host Reads (512K units)', source: 'NVMe Log 0x02', mask: 'DM_HEALTH_HAS_HOST_READ_UNITS' },
  { name: 'Total Host Writes (512K units)', source: 'NVMe Log 0x02', mask: 'DM_HEALTH_HAS_HOST_WRITE_UNITS' },
  { name: 'SMART Predict Failure', source: 'IOCTL_STORAGE_PREDICT_FAILURE', mask: 'DM_HEALTH_HAS_SMART_PREDICTION' },
];

export function HealthView({ mode, onOpenCode, onNavigate }: HealthViewProps) {
  return (
    <div className="space-y-6">
      <section className="rounded border border-[#262B34] bg-[#13161B] p-5 space-y-3">
        <div className="flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1.5">
            <h2 className="text-[16px] font-semibold text-[#F0F2F5]">
              SMART &amp; NVMe Health Diagnostics Unavailable in This Host
            </h2>
            <p className="text-[13px] leading-relaxed text-[#9AA6B8] max-w-3xl">
              {mode === 'simple'
                ? 'Reading real drive health (temperature, wear percentage, spare blocks, and error counters) requires Windows running directly on physical storage hardware. DriveMedic never displays invented health scores or fake temperatures.'
                : 'No Win32 handle to \\\\.\\PhysicalDriveN is accessible from this sandboxed Linux host, and neither smartctl nor nvme-cli are installed. On Windows 10/11 x64, DriveMedic.Native issues read-only IOCTL_STORAGE_QUERY_PROPERTY (NVMe Log Page 0x02) and IOCTL_STORAGE_PREDICT_FAILURE queries.'}
            </p>
            <div className="pt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  onOpenCode('src/DriveMedic.Native/src/smart_nvme_reader.cpp');
                  onNavigate('solution');
                }}
                className="inline-flex items-center gap-1.5 rounded border border-[#323946] bg-[#191D24] px-3 py-1.5 text-[12px] font-medium text-[#E6E9EE] hover:bg-[#222833] transition-colors cursor-pointer"
              >
                <FileCode2 className="h-3.5 w-3.5 text-[#60A5FA]" />
                Inspect smart_nvme_reader.cpp
              </button>
            </div>
          </div>
        </div>
      </section>

      <section className="rounded border border-[#262B34] bg-[#13161B]">
        <div className="border-b border-[#262B34] px-5 py-4">
          <h3 className="text-[14px] font-semibold text-[#F0F2F5]">
            Implemented Native Health Attribute Contract
          </h3>
          <p className="text-[12px] text-[#8491A4] mt-0.5">
            Each attribute is tracked by an explicit availability flag; unsupported fields remain null/unavailable.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="border-b border-[#262B34] bg-[#101318] text-[12px] text-[#8491A4]">
                <th className="py-2.5 pl-5 pr-4 font-medium">Attribute</th>
                <th className="py-2.5 pr-4 font-medium">Protocol / Source</th>
                {mode === 'advanced' && <th className="py-2.5 pr-4 font-medium">ABI Availability Flag</th>}
                <th className="py-2.5 pr-5 text-right font-medium">Current Host Reading</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E232B]">
              {HEALTH_ATTRIBUTES.map((attr) => (
                <tr key={attr.name} className="hover:bg-[#171B22]">
                  <td className="py-2.5 pl-5 pr-4 text-[#E6E9EE]">{attr.name}</td>
                  <td className="py-2.5 pr-4 text-[#94A0B2]">{attr.source}</td>
                  {mode === 'advanced' && (
                    <td className="py-2.5 pr-4 font-mono text-[11px] text-[#7A8596]">{attr.mask}</td>
                  )}
                  <td className="py-2.5 pr-5 text-right font-mono text-[12px] text-[#7A8596]">
                    Unavailable
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded border border-[#262B34] bg-[#13161B] p-5 space-y-2">
        <h3 className="text-[14px] font-semibold text-[#F0F2F5]">USB Bridge Limitation Handling</h3>
        <p className="text-[13px] leading-relaxed text-[#9AA6B8] max-w-3xl">
          External SSDs and HDDs connected via USB-to-SATA or USB-to-NVMe bridges frequently block SMART or NVMe log page passthrough. When detected, the native engine sets <span className="font-mono text-[#CBD2DC]">is_usb_bridge_blocked = 1</span> and reports the exact reason instead of substituting blank or fabricated metrics.
        </p>
      </section>
    </div>
  );
}
