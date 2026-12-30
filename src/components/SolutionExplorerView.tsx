import { useEffect, useState } from 'react';
import { formatBytes } from '../utils/storageFormatters';
import type { SolutionFileEntry } from '../types/drivemedic';

interface SolutionExplorerViewProps {
  selectedPath: string | null;
  onSelectPath: (path: string) => void;
}

export function SolutionExplorerView({ selectedPath, onSelectPath }: SolutionExplorerViewProps) {
  const [files, setFiles] = useState<SolutionFileEntry[]>([]);
  const [filter, setFilter] = useState('');
  const [content, setContent] = useState('');
  const [loadingContent, setLoadingContent] = useState(false);

  useEffect(() => {
    let active = true;
    void fetch('/api/files')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('Failed to list solution files.'))))
      .then((d) => {
        if (!active) return;
        const list = Array.isArray(d.files) ? (d.files as SolutionFileEntry[]) : [];
        setFiles(list);
        if (!selectedPath && list.length > 0) {
          onSelectPath(list[0].path);
        }
      })
      .catch(() => {
        if (active) setFiles([]);
      });
    return () => {
      active = false;
    };
    // Intentionally load file tree once on mount; content loads separately when selectedPath changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!selectedPath) return;
    let active = true;
    setLoadingContent(true);
    void fetch(`/api/files/content?path=${encodeURIComponent(selectedPath)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('Unable to load file.'))))
      .then((d) => {
        if (active) setContent(typeof d.content === 'string' ? d.content : '');
      })
      .catch(() => {
        if (active) setContent('Unable to preview this file.');
      })
      .finally(() => {
        if (active) setLoadingContent(false);
      });
    return () => {
      active = false;
    };
  }, [selectedPath]);

  const filtered = files.filter((f) =>
    `${f.path} ${f.category}`.toLowerCase().includes(filter.toLowerCase()),
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
      <div className="lg:col-span-4 rounded border border-[#D8DEE6] bg-white flex flex-col max-h-[680px]">
        <div className="border-b border-[#D8DEE6] bg-[#F4F6F9] p-2.5">
          <input
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter Windows solution files…"
            aria-label="Filter Windows solution files"
            className="w-full rounded border border-[#C4CCD6] bg-white px-2.5 py-1.5 text-[12px] text-[#1F2937] focus:border-[#1A6FD4] focus:outline-none"
          />
        </div>
        <div className="flex-1 overflow-y-auto divide-y divide-[#E6EBF1]">
          {filtered.map((f) => {
            const active = f.path === selectedPath;
            return (
              <button
                key={f.path}
                type="button"
                onClick={() => onSelectPath(f.path)}
                className={`w-full text-left px-3 py-2 cursor-pointer transition-colors ${
                  active ? 'bg-[#EBF3FC] text-[#1A6FD4]' : 'hover:bg-[#F8FAFC] text-[#1F2937]'
                }`}
              >
                <div className="text-[12px] font-medium truncate">{f.name}</div>
                <div className="text-[11px] text-[#5F6B7A] truncate font-mono">
                  {f.category} · {formatBytes(f.sizeBytes)}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="lg:col-span-8 rounded border border-[#D8DEE6] bg-white flex flex-col max-h-[680px]">
        <div className="border-b border-[#D8DEE6] bg-[#F4F6F9] px-4 py-2 text-[12px] font-mono text-[#374151] truncate">
          {selectedPath ?? 'Select a file'}
        </div>
        <div className="flex-1 overflow-auto bg-[#F8FAFC] p-4">
          {loadingContent ? (
            <div className="text-[12px] text-[#5F6B7A]">Loading file contents…</div>
          ) : (
            <pre className="text-[11.5px] font-mono leading-relaxed text-[#1F2937] whitespace-pre">
              {content}
            </pre>
          )}
        </div>
      </div>
    </div>
  );
}
