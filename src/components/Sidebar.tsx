import {
  Activity,
  Copy,
  Database,
  FileCode2,
  FileText,
  Gauge,
  HardDrive,
  HeartPulse,
  LayoutDashboard,
  Layers,
  Settings,
  ShieldCheck,
  Wrench,
  X,
} from 'lucide-react';
import type { NavSectionId, OperatingMode } from '../types/drivemedic';

interface NavItem {
  id: NavSectionId;
  label: string;
  milestone?: string;
  icon: typeof LayoutDashboard;
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'devices', label: 'My Devices', icon: HardDrive },
  { id: 'health', label: 'Health Diagnostics', icon: HeartPulse },
  { id: 'performance', label: 'Performance', milestone: 'M2', icon: Gauge },
  { id: 'capacity', label: 'Capacity & Integrity', milestone: 'M2', icon: ShieldCheck },
  { id: 'fs-repair', label: 'File System Repair', milestone: 'M3', icon: Wrench },
  { id: 'recovery', label: 'Data Recovery', milestone: 'M4', icon: Database },
  { id: 'partitions', label: 'Partition Tools', milestone: 'M3', icon: Layers },
  { id: 'imaging', label: 'Disk Imaging & Cloning', milestone: 'M5', icon: Copy },
  { id: 'solution', label: 'Solution Explorer', icon: FileCode2 },
  { id: 'reports', label: 'Reports', icon: FileText },
  { id: 'settings', label: 'Settings', icon: Settings },
];

interface SidebarProps {
  activeSection: NavSectionId;
  onSelect: (id: NavSectionId) => void;
  mode: OperatingMode;
  onModeChange: (mode: OperatingMode) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  activeSection,
  onSelect,
  mode,
  onModeChange,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const navContent = (
    <div className="flex h-full flex-col bg-[#13161B] border-r border-[#262B34] select-none">
      <div className="flex h-14 items-center justify-between px-4 border-b border-[#262B34]">
        <div className="flex items-center gap-2.5 min-w-0">
          <Activity className="h-4.5 w-4.5 text-[#3B82F6] shrink-0" aria-hidden="true" />
          <span className="text-[15px] font-semibold tracking-tight text-[#F0F2F5] whitespace-nowrap">
            DriveMedic
          </span>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden rounded p-1.5 text-[#94A0B2] hover:bg-[#1E232C] hover:text-[#E6E9EE] transition-colors"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-0.5" aria-label="Primary modules">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelect(item.id);
                onCloseMobile();
              }}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full flex items-center justify-between gap-2 rounded px-3 py-2 text-[13px] font-medium transition-colors text-left cursor-pointer ${
                isActive
                  ? 'bg-[#1D2533] text-[#F0F2F5]'
                  : 'text-[#9AA6B8] hover:bg-[#1B1F27] hover:text-[#E6E9EE]'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon
                  className={`h-4 w-4 shrink-0 ${isActive ? 'text-[#60A5FA]' : 'text-[#6E7B8F]'}`}
                  aria-hidden="true"
                />
                <span className="truncate whitespace-nowrap">{item.label}</span>
              </span>
              {item.milestone && (
                <span className="text-[11px] font-mono tabular-nums text-[#647082] shrink-0">
                  {item.milestone}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="border-t border-[#262B34] p-3 space-y-2.5">
        <div className="text-[11px] font-medium text-[#7C8798] px-1">
          Operating Mode
        </div>
        <div
          className="grid grid-cols-2 gap-1 rounded bg-[#0D0F12] p-1 border border-[#262B34]"
          role="group"
          aria-label="Operating mode"
        >
          <button
            type="button"
            onClick={() => onModeChange('simple')}
            aria-pressed={mode === 'simple'}
            className={`rounded px-2 py-1.5 text-[12px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
              mode === 'simple'
                ? 'bg-[#2563EB] text-white'
                : 'text-[#94A0B2] hover:text-[#E6E9EE]'
            }`}
          >
            Simple
          </button>
          <button
            type="button"
            onClick={() => onModeChange('advanced')}
            aria-pressed={mode === 'advanced'}
            className={`rounded px-2 py-1.5 text-[12px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
              mode === 'advanced'
                ? 'bg-[#2563EB] text-white'
                : 'text-[#94A0B2] hover:text-[#E6E9EE]'
            }`}
          >
            Advanced
          </button>
        </div>
        <p className="text-[11px] leading-relaxed text-[#7A8596] px-1">
          {mode === 'simple'
            ? 'Guided read-only view. Technical details and destructive tools hidden.'
            : 'Technician view showing Win32 IOCTL, ABI struct sizes, and mount flags.'}
        </p>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-[256px] shrink-0 h-screen sticky top-0">
        {navContent}
      </aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <button
            type="button"
            aria-label="Dismiss navigation overlay"
            className="fixed inset-0 bg-black/70"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 w-[268px] max-w-[85vw] h-full">{navContent}</aside>
        </div>
      )}
    </>
  );
}
