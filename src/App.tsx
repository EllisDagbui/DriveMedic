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
import { InteractiveToolView } from './components/InteractiveToolView';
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
  temperatureWarningCelsius: 60,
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

      if (!envRes.ok || !storageRes.ok || !abiRes.ok || !histRes.ok || !settingsRes.ok) {
        throw new Error('One or more backend inspection endpoints returned an error.');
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
      setSettings({ ...FALLBACK_SETTINGS, ...settingsData });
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
        setSettings({ ...FALLBACK_SETTINGS, ...updated });
        const histRes = await fetch('/api/history');
        if (histRes.ok) {
          const histData = await histRes.json();
          setHistory(Array.isArray(histData.entries) ? histData.entries : []);
        }
      } else {
        setLoadError('Failed to save settings.');
      }
    } catch {
      setLoadError('Unable to reach settings endpoint.');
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
    try {
      const res = await fetch('/api/history', { method: 'DELETE' });
      if (res.ok) {
        setHistory([]);
      } else {
        setLoadError('Failed to clear diagnostic history.');
      }
    } catch {
      setLoadError('Unable to reach history endpoint.');
    }
  };

  const activeNavItem = NAV_ITEMS.find((i) => i.id === activeSection);
  const isToolSection =
    activeSection === 'performance' ||
    activeSection === 'capacity' ||
    activeSection === 'fs-repair' ||
    activeSection === 'recovery' ||
    activeSection === 'partitions' ||
    activeSection === 'surface' ||
    activeSection === 'imaging';

  return (
    <div className="min-h-screen bg-[#FFFFFF] text-[#1F2937] flex">
      <Sidebar
        activeSection={activeSection}
        onSelect={setActiveSection}
        mode={settings.mode}
        onModeChange={handleModeChange}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-13 sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-[#D8DEE6] bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden rounded p-1.5 text-[#5F6B7A] hover:bg-[#F4F6F9] hover:text-[#1F2937] transition-colors cursor-pointer"
            >
              <Menu className="h-4.5 w-4.5" />
            </button>
            <h1 className="text-[15.5px] font-semibold tracking-tight text-[#1F2937] truncate whitespace-nowrap">
              {activeNavItem?.label ?? 'Dashboard'}
            </h1>
          </div>
          <div className="text-[12px] text-[#5F6B7A] whitespace-nowrap shrink-0">
            Read-Only Default · {settings.mode === 'simple' ? 'Simple Mode' : 'Advanced Mode'}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1360px] w-full mx-auto">
          {loadError && (
            <div className="mb-4 rounded border border-[#FCA5A5] bg-[#FEF2F2] px-4 py-3 text-[13px] text-[#B91C1C] flex items-center justify-between gap-4">
              <span>{loadError}</span>
              <button
                type="button"
                onClick={() => void loadAll()}
                className="rounded border border-[#FCA5A5] bg-white px-3 py-1 text-[12px] font-medium hover:bg-[#FEE2E2] cursor-pointer shrink-0"
              >
                Retry
              </button>
            </div>
          )}

          {loadingInitial ? (
            <div className="space-y-3">
              <div className="h-16 rounded border border-[#D8DEE6] bg-[#F4F6F9] animate-pulse" />
              <div className="h-24 rounded border border-[#D8DEE6] bg-[#F4F6F9] animate-pulse" />
              <div className="h-64 rounded border border-[#D8DEE6] bg-[#F4F6F9] animate-pulse" />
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
              {isToolSection && (
                <InteractiveToolView
                  section={activeSection}
                  mode={settings.mode}
                  storage={storage}
                  onHistoryAdded={(entry) => setHistory((prev) => [entry, ...prev])}
                  onOpenCode={setSelectedSolutionFile}
                  onNavigate={setActiveSection}
                />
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

        <footer className="border-t border-[#D8DEE6] bg-[#F4F6F9] px-4 sm:px-6 py-2 text-[11.5px] text-[#5F6B7A] flex items-center justify-between gap-4">
          <span className="truncate">
            {environment
              ? `${environment.hostname} · ${storage?.volumes.length ?? 0} mounted volume(s)`
              : 'DriveMedic Storage Utility'}
          </span>
          <span className="whitespace-nowrap shrink-0">
            {nativeCheck?.succeeded
              ? `Native ABI ${nativeCheck.passedCount}/${nativeCheck.checks.length} passed`
              : 'Windows x64 target'}
          </span>
        </footer>
      </div>
    </div>
  );
}
