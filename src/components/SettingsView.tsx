import { useEffect, useState } from 'react';
import { formatBytes } from '../utils/storageFormatters';
import type { DriveMedicSettings, EnvironmentReport } from '../types/drivemedic';

interface SettingsViewProps {
  settings: DriveMedicSettings;
  environment: EnvironmentReport | null;
  saving: boolean;
  onSave: (next: DriveMedicSettings) => void;
}

export function SettingsView({ settings, environment, saving, onSave }: SettingsViewProps) {
  const [draft, setDraft] = useState<DriveMedicSettings>(settings);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  return (
    <div className="space-y-4">
      <div className="rounded border border-[#D8DEE6] bg-white p-5 space-y-4">
        <div>
          <h2 className="text-[14.5px] font-semibold text-[#1F2937]">
            Operating Mode, Privacy &amp; Thermal Thresholds
          </h2>
          <p className="text-[12px] text-[#5F6B7A]">
            Preferences are persisted locally in <code className="font-mono">.drivemedic/settings.json</code>.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
          <div>
            <label className="block text-[12px] font-medium text-[#374151] mb-1">Operating Mode</label>
            <select
              value={draft.mode}
              onChange={(e) => setDraft({ ...draft, mode: e.target.value as DriveMedicSettings['mode'] })}
              className="w-full rounded border border-[#C4CCD6] bg-white px-3 py-1.5 text-[12.5px] text-[#1F2937]"
            >
              <option value="simple">Simple Mode (Guided &amp; safe)</option>
              <option value="advanced">Advanced Mode (Technician raw data)</option>
            </select>
          </div>
          <div>
            <label className="block text-[12px] font-medium text-[#374151] mb-1">
              Temperature Warning Threshold (°C)
            </label>
            <input
              type="number"
              min={35}
              max={90}
              value={draft.temperatureWarningCelsius}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  temperatureWarningCelsius: Number(e.target.value),
                })
              }
              onBlur={() =>
                setDraft((d) => ({
                  ...d,
                  temperatureWarningCelsius: Math.min(90, Math.max(35, Number.isFinite(d.temperatureWarningCelsius) ? Math.round(d.temperatureWarningCelsius) : 60)),
                }))
              }
              className="w-full rounded border border-[#C4CCD6] bg-white px-3 py-1.5 text-[12.5px] text-[#1F2937] tabular-nums"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-[#374151] mb-1">Minimum Log Level</label>
            <select
              value={draft.minimumLogLevel}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  minimumLogLevel: e.target.value as DriveMedicSettings['minimumLogLevel'],
                })
              }
              className="w-full rounded border border-[#C4CCD6] bg-white px-3 py-1.5 text-[12.5px] text-[#1F2937]"
            >
              <option value="Information">Information</option>
              <option value="Warning">Warning</option>
              <option value="Error">Error</option>
            </select>
          </div>
        </div>

        <div className="space-y-2.5 pt-2">
          <label className="flex items-center gap-2 text-[12.5px] text-[#374151] cursor-pointer">
            <input
              type="checkbox"
              checked={draft.maskSerialNumbers}
              onChange={(e) => setDraft({ ...draft, maskSerialNumbers: e.target.checked })}
              className="accent-[#1A6FD4]"
            />
            Mask device serial numbers in tables and exported reports
          </label>
          <label className="flex items-center gap-2 text-[12.5px] text-[#374151] cursor-pointer">
            <input
              type="checkbox"
              checked={draft.confirmBeforeAnyWrite}
              onChange={(e) => setDraft({ ...draft, confirmBeforeAnyWrite: e.target.checked })}
              className="accent-[#1A6FD4]"
            />
            Require explicit confirmation before any write operation
          </label>
          <label className="flex items-center gap-2 text-[12.5px] text-[#374151] cursor-pointer">
            <input
              type="checkbox"
              checked={draft.recommendImagingBeforeRepair}
              onChange={(e) => setDraft({ ...draft, recommendImagingBeforeRepair: e.target.checked })}
              className="accent-[#1A6FD4]"
            />
            Recommend disk imaging before repair or recovery operations
          </label>
        </div>

        <div className="pt-2">
          <button
            type="button"
            onClick={() =>
              onSave({
                ...draft,
                temperatureWarningCelsius: Math.min(90, Math.max(35, Number.isFinite(draft.temperatureWarningCelsius) ? Math.round(draft.temperatureWarningCelsius) : 60)),
              })
            }
            disabled={saving}
            className="rounded bg-[#1A6FD4] px-4 py-2 text-[12.5px] font-semibold text-white hover:bg-[#155BB0] disabled:opacity-50 cursor-pointer"
          >
            {saving ? 'Saving…' : 'Save Settings'}
          </button>
        </div>
      </div>

      {environment && (
        <div className="rounded border border-[#D8DEE6] bg-[#F8FAFC] p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-[12px]">
          <div>
            <div className="text-[#5F6B7A]">Host OS</div>
            <div className="font-medium text-[#1F2937]">{environment.osPrettyName}</div>
          </div>
          <div>
            <div className="text-[#5F6B7A]">Architecture</div>
            <div className="font-mono text-[#1F2937]">{environment.arch} ({environment.cpuCores} cores)</div>
          </div>
          <div>
            <div className="text-[#5F6B7A]">Memory Total</div>
            <div className="font-mono text-[#1F2937] tabular-nums">{formatBytes(environment.memoryTotalBytes)}</div>
          </div>
          <div>
            <div className="text-[#5F6B7A]">Windows Build Target</div>
            <div className="font-medium text-[#1F2937]">
              {environment.isWindowsHost ? 'Native Win32' : 'Cross-host (GitHub Actions)'}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
