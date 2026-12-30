import { Code2 } from 'lucide-react';
import type { NavSectionId, OperatingMode } from '../types/drivemedic';

interface HealthViewProps {
  mode: OperatingMode;
  onOpenCode: (path: string) => void;
  onNavigate: (id: NavSectionId) => void;
}

const ATTRIBUTE_SPECS = [
  { name: 'Temperature', nvme: 'Log Page 0x02 (Kelvin - 273)', ata: 'SMART ID 0xC2 / 0xBE', note: 'Monitors thermal throttling risk against configurable threshold.' },
  { name: 'Power-On Hours', nvme: 'Log Page 0x02 (PowerOnHours)', ata: 'SMART ID 0x09', note: 'Cumulative operating time reported by the drive controller.' },
  { name: 'Power Cycle Count', nvme: 'Log Page 0x02 (PowerCycle)', ata: 'SMART ID 0x0C', note: 'Total full power-on cycles.' },
  { name: 'Percentage Used / Wear', nvme: 'Log Page 0x02 (PercentageUsed)', ata: 'SMART ID 0xE7 (100 - life left)', note: 'Manufacturer-estimated endurance consumption.' },
  { name: 'Available Spare & Threshold', nvme: 'Log Page 0x02', ata: 'Not standardized', note: 'Flags when spare NAND blocks drop to replacement threshold.' },
  { name: 'Media & Data Integrity Errors', nvme: 'Log Page 0x02 (MediaErrors)', ata: 'SMART ID 0xC6 (when exposed)', note: 'Device-reported unrecovered data integrity failures.' },
  { name: 'Critical Warning Flags', nvme: 'Log Page 0x02 (CriticalWarning)', ata: 'IOCTL_STORAGE_PREDICT_FAILURE', note: 'Explicit controller-reported failure warnings.' },
  { name: 'Host Reads & Host Writes', nvme: 'Log Page 0x02 (512K units)', ata: 'Vendor-specific', note: 'Lifetime host I/O volume.' },
];

export function HealthView({ mode, onOpenCode, onNavigate }: HealthViewProps) {
  return (
    <div className="space-y-4">
      <div className="rounded border border-[#D8DEE6] bg-[#FFFBEB] border-l-0 px-4 py-3 text-[12.5px] text-[#78350F]">
        <span className="font-semibold text-[#92400E]">Honest Telemetry Notice: </span>
        Direct NVMe Log Page 0x02 and ATA SMART attribute queries require running the compiled{' '}
        <span className="font-semibold">DriveMedic.App.exe</span> on Windows 10/11 x64 (Administrator recommended).
        No simulated drive temperatures or health percentages are shown in this Linux sandbox.
      </div>

      <div className="rounded border border-[#D8DEE6] bg-white overflow-x-auto">
        <div className="flex items-center justify-between border-b border-[#D8DEE6] bg-[#F4F6F9] px-4 py-2.5">
          <span className="text-[13px] font-semibold text-[#1F2937]">
            Supported SMART &amp; NVMe Health Contract ({mode === 'simple' ? 'Simple Mode' : 'Advanced Mode'})
          </span>
          <button
            type="button"
            onClick={() => {
              onOpenCode('src/DriveMedic.Native/src/smart_nvme_reader.cpp');
              onNavigate('solution');
            }}
            className="inline-flex items-center gap-1.5 rounded border border-[#C4CCD6] bg-white px-2.5 py-1 text-[11.5px] font-medium text-[#1F2937] hover:border-[#1A6FD4] hover:text-[#1A6FD4] cursor-pointer whitespace-nowrap"
          >
            <Code2 className="h-3.5 w-3.5" />
            Inspect C++ Reader
          </button>
        </div>
        <table className="w-full text-left border-collapse text-[12.5px]">
          <thead>
            <tr className="bg-[#F8FAFC] border-b border-[#D8DEE6] text-[#374151] font-semibold text-[11.5px]">
              <th className="px-3.5 py-2.5 border-r border-[#E6EBF1]">Attribute</th>
              <th className="px-3.5 py-2.5 border-r border-[#E6EBF1]">NVMe Source</th>
              <th className="px-3.5 py-2.5 border-r border-[#E6EBF1]">ATA / SATA Source</th>
              <th className="px-3.5 py-2.5">{mode === 'simple' ? 'Plain-Language Meaning' : 'Technical Notes'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E6EBF1]">
            {ATTRIBUTE_SPECS.map((row) => (
              <tr key={row.name} className="hover:bg-[#F0F6FC]">
                <td className="px-3.5 py-2 font-medium text-[#1F2937]">{row.name}</td>
                <td className="px-3.5 py-2 font-mono text-[12px] text-[#1A6FD4]">{row.nvme}</td>
                <td className="px-3.5 py-2 font-mono text-[12px] text-[#374151]">{row.ata}</td>
                <td className="px-3.5 py-2 text-[#5F6B7A]">{row.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
