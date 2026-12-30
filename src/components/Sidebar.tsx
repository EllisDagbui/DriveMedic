import {
  Activity,
  Code2,
  Copy,
  FileText,
  Gauge,
  Grid2x2,
  HardDrive,
  HeartPulse,
  LayoutDashboard,
  Layers,
  RotateCcw,
  Settings,
  ShieldCheck,
  Wrench,
  X,
} from 'lucide-react';
import type { NavSectionId, OperatingMode } from '../types/drivemedic';

export interface NavItemDef {
  id: NavSectionId;
  label: string;
  group: 'Overview' | 'Diagnostics' | 'Repair & Recovery' | 'System';
  icon: typeof LayoutDashboard;
}

export const NAV_ITEMS: NavItemDef[] = [
  { id: 'dashboard', label: 'Dashboard', group: 'Overview', icon: LayoutDashboard },
  { id: 'devices', label: 'Device Manager', group: 'Overview', icon: HardDrive },
  { id: 'health', label: 'SMART & Health', group: 'Diagnostics', icon: HeartPulse },
  { id: 'performance', label: 'Performance Test', group: 'Diagnostics', icon: Gauge },
  { id: 'capacity', label: 'Capacity & Integrity', group: 'Diagnostics', icon: ShieldCheck },
  { id: 'surface', label: 'Surface Scan', group: 'Diagnostics', icon: Grid2x2 },
  { id: 'fs-repair', label: 'File System Repair', group: 'Repair & Recovery', icon: Wrench },
  { id: 'recovery', label: 'Data Recovery', group: 'Repair & Recovery', icon: RotateCcw },
  { id: 'partitions', label: 'Partition Tools', group: 'Repair & Recovery', icon: Layers },
  { id: 'imaging', label: 'Disk Imaging & Clone', group: 'Repair & Recovery', icon: Copy },
  { id: 'reports', label: 'Reports & History', group: 'System', icon: FileText },
  { id: 'solution', label: 'Solution Code', group: 'System', icon: Code2 },
  { id: 'settings', label: 'Settings', group: 'System', icon: Settings },
];

const GROUPS: NavItemDef['group'][] = ['Overview', 'Diagnostics', 'Repair & Recovery', 'System'];

interface SidebarProps {
  activeSection: NavSectionId;
  onSelect: (id: NavSectionId) => void;
  mode: OperatingMode;
  onModeChange: (mode: OperatingMode) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

function SidebarContent({
  activeSection,
  onSelect,
  mode,
  onModeChange,
  onCloseMobile,
}: Omit<SidebarProps, 'mobileOpen'>) {
  return (
    <div className="flex h-full flex-col bg-[#F4F6F9] text-[#1F2937]">
      <div className="flex items-center justify-between border-b border-[#D8DEE6] px-4 py-3.5 bg-white">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-7 w-7 items-center justify-center rounded bg-[#1A6FD4] text-white shrink-0">
            <Activity className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="text-[15px] font-bold tracking-tight text-[#1A6FD4] leading-tight whitespace-nowrap">
              DriveMedic
            </div>
            <div className="text-[11px] text-[#5F6B7A] leading-tight whitespace-nowrap">
              Storage Utility Suite
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden rounded p-1 text-[#5F6B7A] hover:bg-[#E6ECF3] hover:text-[#1F2937] cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav aria-label="Primary navigation" className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4">
        {GROUPS.map((group) => (
          <div key={group}>
            <div className="px-2.5 pb-1 text-[11px] font-semibold text-[#5F6B7A]">
              {group}
            </div>
            <div className="space-y-0.5">
              {NAV_ITEMS.filter((item) => item.group === group).map((item) => {
                const Icon = item.icon;
                const active = item.id === activeSection;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelect(item.id);
                      onCloseMobile();
                    }}
                    className={`w-full flex items-center gap-2.5 rounded px-2.5 py-2 text-[12.5px] transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[#EBF3FC] text-[#1A6FD4] font-semibold'
                        : 'text-[#374151] hover:bg-[#E6ECF3] hover:text-[#1F2937]'
                    }`}
                  >
                    <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#1A6FD4]' : 'text-[#5F6B7A]'}`} />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-[#D8DEE6] p-3 bg-white">
        <div className="mb-1.5 text-[11px] font-medium text-[#5F6B7A]">Operating Mode</div>
        <div className="grid grid-cols-2 gap-1 rounded border border-[#D8DEE6] bg-[#F4F6F9] p-0.5">
          <button
            type="button"
            onClick={() => onModeChange('simple')}
            className={`rounded-[3px] py-1.5 text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
              mode === 'simple'
                ? 'bg-[#1A6FD4] text-white'
                : 'text-[#5F6B7A] hover:text-[#1F2937]'
            }`}
          >
            Simple
          </button>
          <button
            type="button"
            onClick={() => onModeChange('advanced')}
            className={`rounded-[3px] py-1.5 text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
              mode === 'advanced'
                ? 'bg-[#1A6FD4] text-white'
                : 'text-[#5F6B7A] hover:text-[#1F2937]'
            }`}
          >
            Advanced
          </button>
        </div>
      </div>
    </div>
  );
}

export function Sidebar(props: SidebarProps) {
  return (
    <>
      <aside className="hidden lg:flex lg:w-[236px] lg:shrink-0 lg:flex-col border-r border-[#D8DEE6] sticky top-0 h-screen">
        <SidebarContent
          activeSection={props.activeSection}
          onSelect={props.onSelect}
          mode={props.mode}
          onModeChange={props.onModeChange}
          onCloseMobile={props.onCloseMobile}
        />
      </aside>

      {props.mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/30"
            onClick={props.onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[260px] max-w-[82vw] h-full border-r border-[#D8DEE6] shadow-lg">
            <SidebarContent
              activeSection={props.activeSection}
              onSelect={props.onSelect}
              mode={props.mode}
              onModeChange={props.onModeChange}
              onCloseMobile={props.onCloseMobile}
            />
          </aside>
        </div>
      )}
    </>
  );
}
