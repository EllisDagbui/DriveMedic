import { useEffect, useState } from 'react';
import { Check, Save } from 'lucide-react';
import type { DriveMedicSettings, EnvironmentReport } from '../types/drivemedic';

interface SettingsViewProps {
  settings: DriveMedicSettings;
  environment: EnvironmentReport | null;
  saving: boolean;
  onSave: (next: DriveMedicSettings) => Promise<void>;
}

export function SettingsView({ settings, environment, saving, onSave }: SettingsViewProps) {
  const [draft, setDraft] = useState<DriveMedicSettings>(settings);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSave(draft);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2200);
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleSubmit} className="rounded border border-[#262B34] bg-[#13161B] divide-y divide-[#262B34]">
        <div className="px-5 py-4 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-[16px] font-semibold text-[#F0F2F5]">Application &amp; Safety Settings</h2>
            <p className="text-[12px] text-[#8491A4] mt-0.5">
              Saved directly to disk and applied across reloads.
            </p>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded bg-[#2563EB] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#1D4ED8] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
          >
            {savedNotice ? <Check className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
            {saving ? 'Saving…' : savedNotice ? 'Saved' : 'Save Settings'}
          </button>
        </div>

        <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-6">
          <label className="block space-y-1.5">
            <span className="text-[13px] font-medium text-[#E6E9EE]">Default Operating Mode</span>
            <select
              value={draft.mode}
              onChange={(e) => setDraft({ ...draft, mode: e.target.value === 'advanced' ? 'advanced' : 'simple' })}
              className="w-full rounded border border-[#2F3643] bg-[#0D0F12] px-3 py-2 text-[13px] text-[#E6E9EE] focus:border-[#3B82F6] focus:outline-none"
            >
              <option value="simple">Simple Mode (Guided, safe defaults)</option>
              <option value="advanced">Advanced Mode (Technician diagnostics)</option>
            </select>
          </label>

          <label className="block space-y-1.5">
            <span className="text-[13px] font-medium text-[#E6E9EE]">Minimum Log Level</span>
            <select
              value={draft.minimumLogLevel}
              onChange={(e) => {
                const v = e.target.value;
                setDraft({
                  ...draft,
                  minimumLogLevel: v === 'Warning' || v === 'Error' ? v : 'Information',
                });
              }}
              className="w-full rounded border border-[#2F3643] bg-[#0D0F12] px-3 py-2 text-[13px] text-[#E6E9EE] focus:border-[#3B82F6] focus:outline-none"
            >
              <option value="Information">Information</option>
              <option value="Warning">Warning</option>
              <option value="Error">Error</option>
            </select>
          </label>
        </div>

        <div className="p-5 space-y-4">
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={draft.maskSerialNumbers}
              onChange={(e) => setDraft({ ...draft, maskSerialNumbers: e.target.checked })}
              className="mt-0.5 h-4 w-4 rounded border-[#3A4352] bg-[#0D0F12] accent-[#2563EB]"
            />
            <div>
              <div className="text-[13px] font-medium text-[#E6E9EE]">Mask device serial numbers</div>
              <div className="text-[12px] text-[#8491A4]">
                Redacts serial prefixes in screenshots, reports, and shared diagnostic summaries.
              </div>
            </div>
          </label>

          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={draft.confirmBeforeAnyWrite}
              onChange={(e) => setDraft({ ...draft, confirmBeforeAnyWrite: e.target.checked })}
              className="mt-0.5 h-4 w-4 rounded border-[#3A4352] bg-[#0D0F12] accent-[#2563EB]"
            />
            <div>
              <div className="text-[13px] font-medium text-[#E6E9EE]">
                Require explicit confirmation before any write operation
              </div>
              <div className="text-[12px] text-[#8491A4]">
                Prevents accidental formatting, partition modification, or capacity write tests without verifying the exact physical drive.
              </div>
            </div>
          </label>

          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={draft.recommendImagingBeforeRepair}
              onChange={(e) => setDraft({ ...draft, recommendImagingBeforeRepair: e.target.checked })}
              className="mt-0.5 h-4 w-4 rounded border-[#3A4352] bg-[#0D0F12] accent-[#2563EB]"
            />
            <div>
              <div className="text-[13px] font-medium text-[#E6E9EE]">
                Recommend disk imaging before intensive repair or recovery
              </div>
              <div className="text-[12px] text-[#8491A4]">
                Advises capturing a read-only sector image when media errors or unstable communication are detected.
              </div>
            </div>
          </label>
        </div>
      </form>

      {/* Complete Environment Toolchain Matrix */}
      <section className="rounded border border-[#262B34] bg-[#13161B]">
        <div className="border-b border-[#262B34] px-5 py-4">
          <h3 className="text-[15px] font-semibold text-[#F0F2F5]">Complete Environment Toolchain Inspection</h3>
          <p className="text-[12px] text-[#8491A4] mt-0.5">
            Live probe of compilers, SDKs, database utilities, and diagnostic binaries on this host.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="border-b border-[#262B34] bg-[#101318] text-[12px] text-[#8491A4]">
                <th className="py-2.5 pl-5 pr-4 font-medium">Tool</th>
                <th className="py-2.5 pr-4 font-medium">Category</th>
                <th className="py-2.5 pr-4 font-medium">Status</th>
                <th className="py-2.5 pr-5 font-medium">Version / Path</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E232B]">
              {(environment?.tools ?? []).map((tool) => (
                <tr key={tool.name} className="hover:bg-[#171B22]">
                  <td className="py-2.5 pl-5 pr-4 font-mono text-[12px] text-[#E6E9EE]">{tool.name}</td>
                  <td className="py-2.5 pr-4 text-[#9AA6B8]">{tool.category}</td>
                  <td
                    className={`py-2.5 pr-4 font-medium ${
                      tool.installed
                        ? 'text-emerald-400'
                        : tool.requiredForWindowsBuild
                          ? 'text-amber-400'
                          : 'text-[#7A8596]'
                    }`}
                  >
                    {tool.installed ? 'Installed' : tool.requiredForWindowsBuild ? 'Missing (Required)' : 'Missing'}
                  </td>
                  <td className="py-2.5 pr-5 font-mono text-[11px] text-[#7A8596]">
                    {tool.installed ? tool.version || tool.path || 'Installed' : 'Not found in PATH'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
