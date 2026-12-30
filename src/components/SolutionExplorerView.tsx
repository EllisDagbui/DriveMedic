import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Download, FileCode2, Search } from 'lucide-react';
import type { SolutionFileEntry } from '../types/drivemedic';
import { formatBytes } from '../utils/storageFormatters';

interface SolutionExplorerViewProps {
  selectedPath: string | null;
  onSelectPath: (path: string) => void;
}

export function SolutionExplorerView({ selectedPath, onSelectPath }: SolutionExplorerViewProps) {
  const [files, setFiles] = useState<SolutionFileEntry[]>([]);
  const [filter, setFilter] = useState('');
  const [content, setContent] = useState('');
  const [language, setLanguage] = useState('');
  const [loadingList, setLoadingList] = useState(true);
  const [loadingFile, setLoadingFile] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoadingList(true);
    fetch('/api/files')
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        const list: SolutionFileEntry[] = Array.isArray(data.files) ? data.files : [];
        setFiles(list);
        if (!selectedPath && list.length > 0) {
          const preferred =
            list.find((f) => f.path.endsWith('drivemedic_native.h')) ?? list[0];
          onSelectPath(preferred.path);
        }
      })
      .catch(() => {
        if (!cancelled) setError('Unable to list DriveMedic solution files.');
      })
      .finally(() => {
        if (!cancelled) setLoadingList(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!selectedPath) return;
    let cancelled = false;
    setLoadingFile(true);
    setError(null);
    fetch(`/api/files/content?path=${encodeURIComponent(selectedPath)}`)
      .then(async (res) => {
        if (!res.ok) throw new Error('File unavailable');
        return res.json();
      })
      .then((data) => {
        if (cancelled) return;
        setContent(String(data.content ?? ''));
        setLanguage(String(data.language ?? 'Text'));
      })
      .catch(() => {
        if (!cancelled) {
          setError(`Could not load ${selectedPath}.`);
          setContent('');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingFile(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedPath]);

  const filteredFiles = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return files;
    return files.filter(
      (f) => f.path.toLowerCase().includes(q) || f.category.toLowerCase().includes(q),
    );
  }, [files, filter]);

  const grouped = useMemo(() => {
    const map = new Map<string, SolutionFileEntry[]>();
    for (const file of filteredFiles) {
      const existing = map.get(file.category) ?? [];
      existing.push(file);
      map.set(file.category, existing);
    }
    return Array.from(map.entries());
  }, [filteredFiles]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // clipboard blocked
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-[16px] font-semibold text-[#F0F2F5]">
            Generated Windows Solution ({files.length} files)
          </h2>
          <p className="text-[12px] text-[#8491A4]">
            Extract the archive on Windows 10/11 x64 and run <span className="font-mono">scripts\build-windows.ps1</span>.
          </p>
        </div>
        <a
          href="/api/download-solution"
          className="inline-flex items-center gap-2 rounded bg-[#2563EB] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#1D4ED8] transition-colors whitespace-nowrap self-start sm:self-auto"
        >
          <Download className="h-3.5 w-3.5" />
          Download .tar.gz
        </a>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 rounded border border-[#262B34] bg-[#13161B] overflow-hidden min-h-[560px]">
        <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-[#262B34] flex flex-col max-h-[420px] lg:max-h-[680px]">
          <div className="p-3 border-b border-[#262B34]">
            <label className="relative block">
              <span className="sr-only">Filter solution files</span>
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6E7B8F]" />
              <input
                type="search"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Filter files…"
                className="w-full rounded border border-[#2F3643] bg-[#0D0F12] py-1.5 pl-8 pr-2.5 text-[12px] text-[#E6E9EE] placeholder:text-[#647082] focus:border-[#3B82F6] focus:outline-none"
              />
            </label>
          </div>
          <div className="flex-1 overflow-y-auto p-2 space-y-3">
            {loadingList ? (
              <div className="p-3 text-[12px] text-[#7A8596]">Loading solution files…</div>
            ) : (
              grouped.map(([category, items]) => (
                <div key={category} className="space-y-0.5">
                  <div className="px-2 py-1 text-[11px] font-medium text-[#7A8596]">
                    {category}
                  </div>
                  {items.map((item) => {
                    const active = item.path === selectedPath;
                    return (
                      <button
                        key={item.path}
                        type="button"
                        onClick={() => onSelectPath(item.path)}
                        className={`w-full flex items-center justify-between gap-2 rounded px-2.5 py-1.5 text-left text-[12px] transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#1D2533] text-[#F0F2F5]'
                            : 'text-[#9AA6B8] hover:bg-[#1B1F27] hover:text-[#E6E9EE]'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <FileCode2
                            className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-[#60A5FA]' : 'text-[#647082]'}`}
                            aria-hidden="true"
                          />
                          <span className="truncate font-mono">{item.name}</span>
                        </span>
                        <span className="text-[10px] font-mono tabular-nums text-[#647082] shrink-0">
                          {formatBytes(item.sizeBytes)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </div>
        </div>

        <div className="lg:col-span-8 flex flex-col bg-[#0D0F12] max-h-[680px]">
          <div className="flex items-center justify-between gap-3 border-b border-[#262B34] bg-[#13161B] px-4 py-2.5">
            <div className="min-w-0">
              <div className="font-mono text-[12px] text-[#E6E9EE] truncate">
                {selectedPath ?? 'Select a file'}
              </div>
              {language && (
                <div className="text-[11px] text-[#7A8596]">{language}</div>
              )}
            </div>
            <button
              type="button"
              onClick={handleCopy}
              disabled={!content || loadingFile}
              className="inline-flex items-center gap-1.5 rounded border border-[#323946] bg-[#191D24] px-2.5 py-1 text-[12px] text-[#CBD2DC] hover:bg-[#222833] disabled:opacity-50 transition-colors cursor-pointer shrink-0"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <div className="flex-1 overflow-auto p-4">
            {error ? (
              <p className="text-[13px] text-red-400">{error}</p>
            ) : loadingFile ? (
              <p className="text-[13px] text-[#7A8596]">Loading file contents…</p>
            ) : (
              <pre className="text-[12px] leading-relaxed font-mono text-[#D2D8E2] whitespace-pre">
                {content}
              </pre>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
