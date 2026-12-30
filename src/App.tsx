/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import { Menu } from 'lucide-react';
import { NAV_ITEMS, Sidebar } from './components/Sidebar';
import { DashboardView } from './components/DashboardView';
import { DevicesView } from './components/DevicesView';
import { HealthView } from './components/HealthView';
import { PlannedModuleView } from './components/PlannedModuleView';
import { SolutionExplorerView } from './components/SolutionExplorerView';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import type {
  DriveMedicSettings,
  EnvironmentReport,
  HistoryEntry,
  NativeAbiTestResult,
  NavSectionId,
  OperatingMode,
  StorageProbeResponse,
} from './types/drivemedic';

const FALLBACK_SETTINGS: DriveMedicSettings = {
  mode: 'simple',
  maskSerialNumbers: true,
  confirmBeforeAnyWrite: true,
  recommendImagingBeforeRepair: true,
  minimumLogLevel: 'Information',
};

export default function App() {
  const [activeSection, setActiveSection] = useState<NavSectionId>('dashboard');
  const [mobileOpen, setMobileOpen] = useState(false);

  const [environment, setEnvironment] = useState<EnvironmentReport | null>(null);
  const [storage, setStorage] = useState<StorageProbeResponse | null>(null);
  const [nativeCheck, setNativeCheck] = useState<NativeAbiTestResult | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [settings, setSettings] = useState<DriveMedicSettings>(FALLBACK_SETTINGS);
  const [selectedSolutionFile, setSelectedSolutionFile] = useState<string | null>(null);

  const [loadingInitial, setLoadingInitial] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [probing, setProbing] = useState(false);
  const [runningNative, setRunningNative] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);

  const loadAll = useCallback(async () => {
    setLoadingInitial(true);
    setLoadError(null);
    try {
      const [envRes, storageRes, abiRes, histRes, settingsRes] = await Promise.all([
        fetch('/api/environment'),
        fetch('/api/storage/volumes'),
        fetch('/api/native-check'),
        fetch('/api/history'),
        fetch('/api/settings'),
      ]);

      if (!envRes.ok || !storageRes.ok) {
        throw new Error('Backend inspection endpoint unavailable.');
      }

      const [envData, storageData, abiData, histData, settingsData] = await Promise.all([
        envRes.json(),
        storageRes.json(),
        abiRes.json(),
        histRes.json(),
        settingsRes.json(),
      ]);

      setEnvironment(envData);
      setStorage(storageData);
      setNativeCheck(abiData);
      setHistory(Array.isArray(histData.entries) ? histData.entries : []);
      setSettings(settingsData);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to connect to DriveMedic backend.');
    } finally {
      setLoadingInitial(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSaveSettings = async (next: DriveMedicSettings) => {
    setSavingSettings(true);
    try {
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(next),
      });
      if (res.ok) {
        const updated = await res.json();
        setSettings(updated);
        const histRes = await fetch('/api/history');
        if (histRes.ok) {
          const histData = await histRes.json();
          setHistory(Array.isArray(histData.entries) ? histData.entries : []);
        }
      }
    } finally {
      setSavingSettings(false);
    }
  };

  const handleModeChange = (mode: OperatingMode) => {
    void handleSaveSettings({ ...settings, mode });
  };

  const handleToggleMaskSerials = () => {
    void handleSaveSettings({ ...settings, maskSerialNumbers: !settings.maskSerialNumbers });
  };

  const handleRunProbe = async () => {
    setProbing(true);
    try {
      const res = await fetch('/api/probe', { method: 'POST' });
      if (res.ok) {
        const data = await res.json();
        setEnvironment(data.environment);
        setStorage(data.storage);
        if (data.historyEntry) {
          setHistory((prev) => [data.historyEntry, ...prev]);
        }
      }
    } finally {
      setProbing(false);
    }
  };

  const handleRunNativeCheck = async () => {
    setRunningNative(true);
    try {
      const res = await fetch('/api/native-check/run', { method: 'POST' });
      if (res.ok) {
        const data = await res.json();
        setNativeCheck(data.result);
        if (data.historyEntry) {
          setHistory((prev) => [data.historyEntry, ...prev]);
        }
      }
    } finally {
      setRunningNative(false);
    }
  };

  const handleClearHistory = async () => {
    const res = await fetch('/api/history', { method: 'DELETE' });
    if (res.ok) {
      setHistory([]);
    }
  };

  const activeNavItem = NAV_ITEMS.find((i) => i.id === activeSection);
  const isPlannedSection =
    activeSection === 'performance' ||
    activeSection === 'capacity' ||
    activeSection === 'fs-repair' ||
    activeSection === 'recovery' ||
    activeSection === 'partitions' ||
    activeSection === 'imaging';

  return (
    <div className="min-h-screen bg-[#0D0F12] text-[#E6E9EE] flex">
      <Sidebar
        activeSection={activeSection}
        onSelect={setActiveSection}
        mode={settings.mode}
        onModeChange={handleModeChange}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-14 sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-[#262B34] bg-[#13161B] px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden rounded p-1.5 text-[#9AA6B8] hover:bg-[#1E232B] hover:text-[#E6E9EE] transition-colors cursor-pointer"
            >
              <Menu className="h-4.5 w-4.5" />
            </button>
            <h1 className="text-[16px] font-semibold tracking-tight text-[#F0F2F5] truncate whitespace-nowrap">
              {activeNavItem?.label ?? 'Dashboard'}
            </h1>
          </div>
          <div className="text-[12px] text-[#8D99AB] whitespace-nowrap shrink-0">
            Read-Only · {settings.mode === 'simple' ? 'Simple Mode' : 'Advanced Mode'}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1320px] w-full mx-auto">
          {loadError && (
            <div className="mb-6 rounded border border-red-500/40 bg-red-950/30 px-4 py-3 text-[13px] text-red-200 flex items-center justify-between gap-4">
              <span>{loadError}</span>
              <button
                type="button"
                onClick={() => void loadAll()}
                className="rounded border border-red-400/40 px-3 py-1 text-[12px] hover:bg-red-900/40 cursor-pointer shrink-0"
              >
                Retry
              </button>
            </div>
          )}

          {loadingInitial ? (
            <div className="space-y-4">
              <div className="h-28 rounded border border-[#262B34] bg-[#13161B] animate-pulse" />
              <div className="h-24 rounded border border-[#262B34] bg-[#13161B] animate-pulse" />
              <div className="h-72 rounded border border-[#262B34] bg-[#13161B] animate-pulse" />
            </div>
          ) : (
            <>
              {activeSection === 'dashboard' && (
                <DashboardView
                  environment={environment}
                  storage={storage}
                  nativeCheck={nativeCheck}
                  mode={settings.mode}
                  probing={probing}
                  runningNative={runningNative}
                  onRunProbe={() => void handleRunProbe()}
                  onRunNativeCheck={() => void handleRunNativeCheck()}
                  onNavigate={setActiveSection}
                />
              )}
              {activeSection === 'devices' && (
                <DevicesView
                  storage={storage}
                  mode={settings.mode}
                  maskSerials={settings.maskSerialNumbers}
                  onToggleMaskSerials={handleToggleMaskSerials}
                  probing={probing}
                  onRefresh={() => void handleRunProbe()}
                />
              )}
              {activeSection === 'health' && (
                <HealthView
                  mode={settings.mode}
                  onOpenCode={setSelectedSolutionFile}
                  onNavigate={setActiveSection}
                />
              )}
              {isPlannedSection && (
                <PlannedModuleView section={activeSection} mode={settings.mode} />
              )}
              {activeSection === 'solution' && (
                <SolutionExplorerView
                  selectedPath={selectedSolutionFile}
                  onSelectPath={setSelectedSolutionFile}
                />
              )}
              {activeSection === 'reports' && (
                <ReportsView entries={history} onClearHistory={() => void handleClearHistory()} />
              )}
              {activeSection === 'settings' && (
                <SettingsView
                  settings={settings}
                  environment={environment}
                  saving={savingSettings}
                  onSave={handleSaveSettings}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
