import express from 'express';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  DriveMedicSettings,
  EnvironmentReport,
  HistoryEntry,
  MountedVolume,
  NativeAbiTestResult,
  PhysicalBlockDevice,
  SolutionFileEntry,
  StorageProbeResponse,
  ToolStatus,
} from './src/types/drivemedic.ts';
import {
  inferLanguageFromPath,
  isSafeRelativeSolutionPath,
} from './src/utils/storageFormatters.ts';

const ROOT_DIR = process.cwd();
const SOLUTION_DIR = path.resolve(ROOT_DIR, 'DriveMedic');
const STATE_DIR = path.resolve(ROOT_DIR, '.drivemedic');
const SETTINGS_FILE = path.join(STATE_DIR, 'settings.json');
const HISTORY_FILE = path.join(STATE_DIR, 'history.json');

const DEFAULT_SETTINGS: DriveMedicSettings = {
  mode: 'simple',
  maskSerialNumbers: true,
  confirmBeforeAnyWrite: true,
  recommendImagingBeforeRepair: true,
  minimumLogLevel: 'Information',
  temperatureWarningCelsius: 60,
};

function ensureStateDir() {
  fs.mkdirSync(STATE_DIR, { recursive: true });
}

function readSettings(): DriveMedicSettings {
  ensureStateDir();
  if (!fs.existsSync(SETTINGS_FILE)) {
    fs.writeFileSync(SETTINGS_FILE, JSON.stringify(DEFAULT_SETTINGS, null, 2));
    return { ...DEFAULT_SETTINGS };
  }
  try {
    const raw = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
    return {
      mode: raw.mode === 'advanced' ? 'advanced' : 'simple',
      maskSerialNumbers: typeof raw.maskSerialNumbers === 'boolean' ? raw.maskSerialNumbers : true,
      confirmBeforeAnyWrite: typeof raw.confirmBeforeAnyWrite === 'boolean' ? raw.confirmBeforeAnyWrite : true,
      recommendImagingBeforeRepair:
        typeof raw.recommendImagingBeforeRepair === 'boolean' ? raw.recommendImagingBeforeRepair : true,
      minimumLogLevel:
        raw.minimumLogLevel === 'Warning' || raw.minimumLogLevel === 'Error' ? raw.minimumLogLevel : 'Information',
      temperatureWarningCelsius:
        typeof raw.temperatureWarningCelsius === 'number' &&
        raw.temperatureWarningCelsius >= 35 &&
        raw.temperatureWarningCelsius <= 90
          ? Math.round(raw.temperatureWarningCelsius)
          : 60,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function saveSettings(next: DriveMedicSettings) {
  ensureStateDir();
  const tmp = `${SETTINGS_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2));
  fs.renameSync(tmp, SETTINGS_FILE);
}

function readHistory(): HistoryEntry[] {
  ensureStateDir();
  if (!fs.existsSync(HISTORY_FILE)) return [];
  try {
    const data = JSON.parse(fs.readFileSync(HISTORY_FILE, 'utf8'));
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

function appendHistory(entry: Omit<HistoryEntry, 'id' | 'timestampUtc'>): HistoryEntry {
  const full: HistoryEntry = {
    id: crypto.randomUUID(),
    timestampUtc: new Date().toISOString(),
    ...entry,
  };
  const current = readHistory();
  const next = [full, ...current].slice(0, 200);
  ensureStateDir();
  fs.writeFileSync(HISTORY_FILE, JSON.stringify(next, null, 2));
  return full;
}

function locateBinary(cmd: string): string | null {
  try {
    const out = execFileSync('which', [cmd], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return out.length > 0 ? out.split('\n')[0] : null;
  } catch {
    return null;
  }
}

function readBinaryVersion(cmd: string, args: string[]): string | null {
  try {
    const out = execFileSync(cmd, args, { encoding: 'utf8', timeout: 2000, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    const first = out.split('\n')[0]?.trim() ?? '';
    return first.slice(0, 96) || null;
  } catch {
    return null;
  }
}

function probeEnvironment(): EnvironmentReport {
  const toolSpecs: Array<{
    name: string;
    category: ToolStatus['category'];
    required: boolean;
    versionArgs: string[];
  }> = [
    { name: 'dotnet', category: 'Windows Target', required: true, versionArgs: ['--version'] },
    { name: 'msbuild', category: 'Windows Target', required: true, versionArgs: ['-version'] },
    { name: 'cl', category: 'Windows Target', required: true, versionArgs: [] },
    { name: 'x86_64-w64-mingw32-g++', category: 'Windows Target', required: false, versionArgs: ['--version'] },
    { name: 'g++', category: 'Native C++', required: false, versionArgs: ['--version'] },
    { name: 'clang++', category: 'Native C++', required: false, versionArgs: ['--version'] },
    { name: 'cmake', category: 'Native C++', required: false, versionArgs: ['--version'] },
    { name: 'make', category: 'Native C++', required: false, versionArgs: ['--version'] },
    { name: 'sqlite3', category: 'Database', required: false, versionArgs: ['--version'] },
    { name: 'smartctl', category: 'Diagnostics', required: false, versionArgs: ['--version'] },
    { name: 'nvme', category: 'Diagnostics', required: false, versionArgs: ['version'] },
    { name: 'node', category: 'Host Runtime', required: false, versionArgs: ['--version'] },
  ];

  const tools: ToolStatus[] = toolSpecs.map((spec) => {
    const binPath = locateBinary(spec.name);
    return {
      name: spec.name,
      category: spec.category,
      requiredForWindowsBuild: spec.required,
      installed: Boolean(binPath),
      path: binPath,
      version: binPath && spec.versionArgs.length > 0 ? readBinaryVersion(spec.name, spec.versionArgs) : null,
    };
  });

  let osPrettyName = `${os.type()} ${os.release()}`;
  try {
    const osRelease = fs.readFileSync('/etc/os-release', 'utf8');
    const match = osRelease.match(/^PRETTY_NAME="?([^"\n]+)"?/m);
    if (match?.[1]) osPrettyName = match[1];
  } catch {
    // fallback to os.type()/os.release()
  }

  let memTotal = os.totalmem();
  let memAvail = os.freemem();
  try {
    const meminfo = fs.readFileSync('/proc/meminfo', 'utf8');
    const tMatch = meminfo.match(/^MemTotal:\s+(\d+)\s+kB/m);
    const aMatch = meminfo.match(/^MemAvailable:\s+(\d+)\s+kB/m);
    if (tMatch?.[1]) memTotal = Number(tMatch[1]) * 1024;
    if (aMatch?.[1]) memAvail = Number(aMatch[1]) * 1024;
  } catch {
    // ignore
  }

  const kernel = os.release();
  return {
    capturedAtUtc: new Date().toISOString(),
    hostname: os.hostname(),
    platform: os.platform(),
    arch: os.arch(),
    kernel,
    osPrettyName,
    cpuCores: os.cpus().length,
    memoryTotalBytes: memTotal,
    memoryAvailableBytes: memAvail,
    isWindowsHost: process.platform === 'win32',
    isSandboxedContainer: kernel.toLowerCase().includes('gvisor') || !fs.existsSync('/dev/sda'),
    tools,
  };
}

function probeStorage(): StorageProbeResponse {
  const mountOptionsByTarget = new Map<string, string>();
  try {
    const mounts = fs.readFileSync('/proc/mounts', 'utf8').split('\n');
    for (const line of mounts) {
      const parts = line.trim().split(/\s+/);
      if (parts.length >= 4) {
        mountOptionsByTarget.set(parts[1], parts[3]);
      }
    }
  } catch {
    // ignore
  }

  const volumes: MountedVolume[] = [];
  const dfWarnings: string[] = [];
  let dfOutput = '';
  try {
    dfOutput = execFileSync('df', ['-B1', '-T', '-P'], {
      encoding: 'utf8',
      timeout: 3000,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (err) {
    const e = err as { stdout?: string; stderr?: string };
    dfOutput = typeof e.stdout === 'string' ? e.stdout : '';
    if (typeof e.stderr === 'string' && e.stderr.trim()) {
      dfWarnings.push(...e.stderr.trim().split('\n').filter(Boolean));
    }
  }

  for (const line of dfOutput.split('\n').slice(1)) {
    const parts = line.trim().split(/\s+/);
    if (parts.length < 7) continue;
    const source = parts[0];
    const fsType = parts[1];
    const totalBytes = Number(parts[2]) || 0;
    const usedBytes = Number(parts[3]) || 0;
    const availableBytes = Number(parts[4]) || 0;
    const usedPercent = Number(parts[5].replace('%', '')) || 0;
    const mountPoint = parts.slice(6).join(' ');
    const mountOptions = mountOptionsByTarget.get(mountPoint) ?? 'unavailable';

    volumes.push({
      source,
      mountPoint,
      fsType,
      totalBytes,
      usedBytes,
      availableBytes,
      usedPercent,
      mountOptions,
      isReadOnly: mountOptions.split(',').includes('ro'),
      isVirtualOrOverlay: ['overlay', 'tmpfs', 'devtmpfs', 'proc', 'sysfs'].includes(fsType),
    });
  }

  const physicalDevices: PhysicalBlockDevice[] = [];
  try {
    const lsblkOut = execFileSync(
      'lsblk',
      ['-J', '-b', '-o', 'NAME,TYPE,SIZE,MODEL,VENDOR,TRAN,ROTA,FSTYPE,MOUNTPOINT'],
      { encoding: 'utf8', timeout: 3000, stdio: ['ignore', 'pipe', 'ignore'] },
    ).trim();
    if (lsblkOut) {
      const parsed = JSON.parse(lsblkOut);
      if (Array.isArray(parsed?.blockdevices)) {
        for (const d of parsed.blockdevices) {
          physicalDevices.push({
            name: String(d.name ?? ''),
            type: String(d.type ?? ''),
            sizeBytes: Number(d.size) || 0,
            model: String(d.model ?? '').trim(),
            vendor: String(d.vendor ?? '').trim(),
            transport: String(d.tran ?? '').trim(),
            rotational: typeof d.rota === 'boolean' ? d.rota : null,
            fsType: String(d.fstype ?? ''),
            mountPoint: String(d.mountpoint ?? ''),
          });
        }
      }
    }
  } catch {
    // No block devices accessible in sandbox
  }

  return {
    capturedAtUtc: new Date().toISOString(),
    volumes,
    physicalDevices,
    dfWarnings,
    win32ApiAvailable: process.platform === 'win32',
    smartPassthroughAvailable: false,
    explanation:
      physicalDevices.length === 0
        ? 'No physical SATA, NVMe, HDD, USB, or SD block devices are exposed inside this sandboxed Linux container. Only virtual overlay/tmpfs mounts reported by df and /proc/mounts are listed below. Physical drive enumeration and ATA/NVMe SMART diagnostics require running the compiled DriveMedic Windows x64 application on Windows 10/11.'
        : `Detected ${physicalDevices.length} block device(s) exposed by lsblk.`,
  };
}

let cachedNativeCheck: NativeAbiTestResult | null = null;

function runNativeAbiSelfTest(): NativeAbiTestResult {
  const scriptPath = path.join(SOLUTION_DIR, 'scripts', 'test-native-abi-linux.sh');
  const outDir = '/tmp/drivemedic-native-test';
  const gppVersion = readBinaryVersion('g++', ['--version']) ?? 'g++ (unavailable)';
  const flags = '-std=c++17 -Wall -Wextra -Wpedantic -O2';

  try {
    const rawOutput = execFileSync('bash', [scriptPath, outDir], {
      encoding: 'utf8',
      timeout: 15000,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    const checks: Array<{ name: string; passed: boolean }> = [];
    for (const line of rawOutput.split('\n')) {
      if (line.startsWith('[PASS] ')) checks.push({ name: line.slice(7).trim(), passed: true });
      if (line.startsWith('[FAIL] ')) checks.push({ name: line.slice(7).trim(), passed: false });
    }

    const sizeMatch = rawOutput.match(/DmAbiInfo=(\d+)\s+DmDeviceInfo=(\d+)\s+DmHealthInfo=(\d+)(?:\s+DmPartitionInfo=(\d+))?/);
    const errMatch = rawOutput.match(/LAST_ERROR:\s*(.+)/);
    const passMatch = rawOutput.match(/TOTAL_PASSED:\s*(\d+)/);

    const result: NativeAbiTestResult = {
      executedAtUtc: new Date().toISOString(),
      compiler: gppVersion,
      flags,
      succeeded: true,
      exitCode: 0,
      passedCount: passMatch ? Number(passMatch[1]) : checks.filter((c) => c.passed).length,
      structSizes: {
        DmAbiInfo: sizeMatch ? Number(sizeMatch[1]) : null,
        DmDeviceInfo: sizeMatch ? Number(sizeMatch[2]) : null,
        DmHealthInfo: sizeMatch ? Number(sizeMatch[3]) : null,
        DmPartitionInfo: sizeMatch?.[4] ? Number(sizeMatch[4]) : null,
      },
      checks,
      lastErrorMessage: errMatch ? errMatch[1].trim() : '',
      rawOutput: rawOutput.trim(),
    };
    cachedNativeCheck = result;
    return result;
  } catch (err) {
    const e = err as { status?: number; stdout?: string; stderr?: string; message?: string };
    const combined = `${e.stdout ?? ''}\n${e.stderr ?? ''}\n${e.message ?? ''}`.trim();
    const result: NativeAbiTestResult = {
      executedAtUtc: new Date().toISOString(),
      compiler: gppVersion,
      flags,
      succeeded: false,
      exitCode: typeof e.status === 'number' ? e.status : 1,
      passedCount: 0,
      structSizes: { DmAbiInfo: null, DmDeviceInfo: null, DmHealthInfo: null, DmPartitionInfo: null },
      checks: [],
      lastErrorMessage: 'Native ABI self-test compilation or execution failed.',
      rawOutput: combined,
    };
    cachedNativeCheck = result;
    return result;
  }
}

function listSolutionFiles(dir = SOLUTION_DIR, prefix = ''): SolutionFileEntry[] {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const results: SolutionFileEntry[] = [];

  for (const entry of entries) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listSolutionFiles(full, rel));
    } else if (entry.isFile()) {
      const stat = fs.statSync(full);
      const top = rel.includes('/') ? rel.split('/')[0] : 'Solution Root';
      const category =
        top === 'src' && rel.split('/').length >= 2 ? rel.split('/')[1] : top;
      results.push({
        path: rel,
        name: entry.name,
        category,
        sizeBytes: stat.size,
        language: inferLanguageFromPath(rel),
      });
    }
  }

  return results.sort((a, b) => a.path.localeCompare(b.path));
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '128kb' }));

  app.get('/api/environment', (_req, res) => {
    res.json(probeEnvironment());
  });

  app.post('/api/probe', (_req, res) => {
    const env = probeEnvironment();
    const storage = probeStorage();
    const missing = env.tools.filter((t) => t.requiredForWindowsBuild && !t.installed).map((t) => t.name);
    const entry = appendHistory({
      operationType: 'EnvironmentProbe',
      target: env.hostname,
      outcome: 'Succeeded',
      wasReadOnly: true,
      summary: `Probed ${env.osPrettyName}: ${storage.volumes.length} mount(s), ${storage.physicalDevices.length} physical block device(s). Missing Windows tools: ${missing.length > 0 ? missing.join(', ') : 'none'}.`,
    });
    res.json({ environment: env, storage, historyEntry: entry });
  });

  app.get('/api/storage/volumes', (_req, res) => {
    res.json(probeStorage());
  });

  app.get('/api/native-check', (_req, res) => {
    if (!cachedNativeCheck) {
      cachedNativeCheck = runNativeAbiSelfTest();
    }
    res.json(cachedNativeCheck);
  });

  app.post('/api/native-check/run', (_req, res) => {
    const result = runNativeAbiSelfTest();
    const entry = appendHistory({
      operationType: 'NativeAbiTest',
      target: 'DriveMedic.Native (C++ ABI)',
      outcome: result.succeeded ? 'Succeeded' : 'Failed',
      wasReadOnly: true,
      summary: result.succeeded
        ? `Compiled with ${result.compiler}; ${result.passedCount} ABI checks passed (DmDeviceInfo=${result.structSizes.DmDeviceInfo}B, DmHealthInfo=${result.structSizes.DmHealthInfo}B).`
        : `Native ABI test failed (exit ${result.exitCode}).`,
    });
    res.json({ result, historyEntry: entry });
  });

  app.get('/api/files', (_req, res) => {
    res.json({ files: listSolutionFiles() });
  });

  app.get('/api/files/content', (req, res) => {
    const requested = typeof req.query.path === 'string' ? req.query.path : '';
    if (!isSafeRelativeSolutionPath(requested)) {
      res.status(400).json({ error: 'Invalid file path.' });
      return;
    }
    const resolved = path.resolve(SOLUTION_DIR, requested);
    if (!resolved.startsWith(SOLUTION_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }
    const realRoot = fs.realpathSync(SOLUTION_DIR);
    const realResolved = fs.realpathSync(resolved);
    if (!realResolved.startsWith(realRoot + path.sep)) {
      res.status(400).json({ error: 'Invalid file path.' });
      return;
    }
    const stat = fs.statSync(realResolved);
    if (!stat.isFile() || stat.size > 512 * 1024) {
      res.status(400).json({ error: 'File cannot be previewed.' });
      return;
    }
    res.json({
      path: requested,
      language: inferLanguageFromPath(requested),
      sizeBytes: stat.size,
      content: fs.readFileSync(realResolved, 'utf8'),
    });
  });

  app.get('/api/download-solution', (_req, res) => {
    try {
      const archiveBuffer = execFileSync('tar', ['-czf', '-', '-C', ROOT_DIR, 'DriveMedic'], {
        maxBuffer: 20 * 1024 * 1024,
      });
      appendHistory({
        operationType: 'SolutionExport',
        target: 'DriveMedic-Milestone1.tar.gz',
        outcome: 'Succeeded',
        wasReadOnly: true,
        summary: `Exported DriveMedic Milestone 1 Windows solution archive (${archiveBuffer.length} bytes).`,
      });
      res.setHeader('Content-Type', 'application/gzip');
      res.setHeader('Content-Disposition', 'attachment; filename="DriveMedic-Milestone1.tar.gz"');
      res.send(archiveBuffer);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create archive';
      res.status(500).json({ error: msg });
    }
  });

  app.get('/api/settings', (_req, res) => {
    res.json(readSettings());
  });

  app.post('/api/settings', (req, res) => {
    const body = req.body ?? {};
    const current = readSettings();
    const updated: DriveMedicSettings = {
      mode: body.mode === 'advanced' ? 'advanced' : body.mode === 'simple' ? 'simple' : current.mode,
      maskSerialNumbers:
        typeof body.maskSerialNumbers === 'boolean' ? body.maskSerialNumbers : current.maskSerialNumbers,
      confirmBeforeAnyWrite:
        typeof body.confirmBeforeAnyWrite === 'boolean' ? body.confirmBeforeAnyWrite : current.confirmBeforeAnyWrite,
      recommendImagingBeforeRepair:
        typeof body.recommendImagingBeforeRepair === 'boolean'
          ? body.recommendImagingBeforeRepair
          : current.recommendImagingBeforeRepair,
      minimumLogLevel:
        body.minimumLogLevel === 'Information' ||
        body.minimumLogLevel === 'Warning' ||
        body.minimumLogLevel === 'Error'
          ? body.minimumLogLevel
          : current.minimumLogLevel,
      temperatureWarningCelsius:
        typeof body.temperatureWarningCelsius === 'number' &&
        body.temperatureWarningCelsius >= 35 &&
        body.temperatureWarningCelsius <= 90
          ? Math.round(body.temperatureWarningCelsius)
          : current.temperatureWarningCelsius,
    };
    saveSettings(updated);
    appendHistory({
      operationType: 'SettingsUpdated',
      target: 'AppSettings',
      outcome: 'Succeeded',
      wasReadOnly: true,
      summary: `Mode=${updated.mode}, MaskSerials=${updated.maskSerialNumbers}, TempWarn=${updated.temperatureWarningCelsius}C, LogLevel=${updated.minimumLogLevel}.`,
    });
    res.json(updated);
  });

  app.post('/api/benchmark/run', (req, res) => {
    const reqSize = Number(req.body?.sizeMb);
    const sizeMb = [8, 16, 32, 64].includes(reqSize) ? reqSize : 16;
    const includeWrite = req.body?.includeWrite !== false;
    const blockBytes = 1024 * 1024;
    const tempFile = path.join(os.tmpdir(), `.drivemedic-bench-${crypto.randomUUID()}.tmp`);
    const samples: Array<{ elapsedSec: number; throughputMBps: number; phase: 'Write' | 'Read' }> = [];
    const block = crypto.randomBytes(blockBytes);
    let seqWriteMBps: number | null = null;
    let seqReadMBps = 0;
    let avgLatencyMs = 0;
    let cleanedUp = false;
    const t0 = process.hrtime.bigint();

    let fd: number | null = null;
    try {
      fd = fs.openSync(tempFile, 'w+');
      const wStart = process.hrtime.bigint();
      let written = 0;
      for (let i = 0; i < sizeMb; i++) {
        fs.writeSync(fd, block, 0, blockBytes, i * blockBytes);
        written += blockBytes;
        const elapsedSec = Number(process.hrtime.bigint() - wStart) / 1e9;
        if (includeWrite) {
          samples.push({
            elapsedSec: Number((Number(process.hrtime.bigint() - t0) / 1e9).toFixed(3)),
            throughputMBps: Number(((written / (1024 * 1024)) / Math.max(0.001, elapsedSec)).toFixed(1)),
            phase: 'Write',
          });
        }
      }
      fs.fsyncSync(fd);
      if (includeWrite) {
        const wTotal = Number(process.hrtime.bigint() - wStart) / 1e9;
        seqWriteMBps = Number((sizeMb / Math.max(0.001, wTotal)).toFixed(1));
      }

      const rBuf = Buffer.allocUnsafe(blockBytes);
      const rStart = process.hrtime.bigint();
      const lats: number[] = [];
      for (let i = 0; i < sizeMb; i++) {
        const s0 = process.hrtime.bigint();
        fs.readSync(fd, rBuf, 0, blockBytes, i * blockBytes);
        lats.push(Number(process.hrtime.bigint() - s0) / 1e6);
        const rElapsed = Number(process.hrtime.bigint() - rStart) / 1e9;
        samples.push({
          elapsedSec: Number((Number(process.hrtime.bigint() - t0) / 1e9).toFixed(3)),
          throughputMBps: Number(((i + 1) / Math.max(0.001, rElapsed)).toFixed(1)),
          phase: 'Read',
        });
      }
      const rTotal = Number(process.hrtime.bigint() - rStart) / 1e9;
      seqReadMBps = Number((sizeMb / Math.max(0.001, rTotal)).toFixed(1));
      avgLatencyMs = Number((lats.reduce((a, b) => a + b, 0) / Math.max(1, lats.length)).toFixed(2));
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Benchmark failed' });
      return;
    } finally {
      if (fd !== null) {
        try { fs.closeSync(fd); } catch { /* already closed */ }
      }
      try {
        if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
        cleanedUp = !fs.existsSync(tempFile);
      } catch {
        cleanedUp = false;
      }
    }

    const note = 'Measured on a dedicated temporary file inside the Linux container /tmp filesystem (not raw Windows NVMe/SATA hardware).';
    const historyEntry = appendHistory({
      operationType: 'Benchmark',
      target: os.tmpdir(),
      outcome: 'Succeeded',
      wasReadOnly: false,
      summary: `Temp-file benchmark (${sizeMb} MiB): Read ${seqReadMBps} MB/s${seqWriteMBps !== null ? `, Write ${seqWriteMBps} MB/s` : ''}, Avg ${avgLatencyMs} ms. Cleaned up: ${cleanedUp ? 'Yes' : 'No'}.`,
    });

    res.json({
      executedAtUtc: new Date().toISOString(),
      targetPath: os.tmpdir(),
      sizeMb,
      seqWriteMBps,
      seqReadMBps,
      avgLatencyMs,
      cleanedUp,
      samples,
      note,
      historyEntry,
    });
  });

  app.post('/api/integrity/run', (req, res) => {
    const reqSize = Number(req.body?.sizeMb);
    const sizeMb = [4, 8, 16, 32].includes(reqSize) ? reqSize : 8;
    const blockBytes = 1024 * 1024;
    const tempFile = path.join(os.tmpdir(), `.drivemedic-verify-${crypto.randomUUID()}.tmp`);
    const hash = crypto.createHash('sha256');
    const blocks: Buffer[] = [];
    let mismatchBlocks = 0;
    let verifiedBytes = 0;
    let cleanedUp = false;

    let fd: number | null = null;
    try {
      fd = fs.openSync(tempFile, 'w+');
      for (let i = 0; i < sizeMb; i++) {
        const b = crypto.randomBytes(blockBytes);
        blocks.push(b);
        hash.update(b);
        fs.writeSync(fd, b, 0, blockBytes, i * blockBytes);
      }
      fs.fsyncSync(fd);

      const readBack = Buffer.allocUnsafe(blockBytes);
      for (let i = 0; i < sizeMb; i++) {
        const n = fs.readSync(fd, readBack, 0, blockBytes, i * blockBytes);
        if (n === blockBytes && readBack.equals(blocks[i])) {
          verifiedBytes += blockBytes;
        } else {
          mismatchBlocks++;
        }
      }
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Integrity check failed' });
      return;
    } finally {
      if (fd !== null) {
        try { fs.closeSync(fd); } catch { /* already closed */ }
      }
      try {
        if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
        cleanedUp = !fs.existsSync(tempFile);
      } catch {
        cleanedUp = false;
      }
    }

    const testedBytes = sizeMb * blockBytes;
    const sha256Prefix = hash.digest('hex').slice(0, 16).toUpperCase();
    const note = `Scope: verified ${sizeMb} MiB in ${os.tmpdir()}. Remaining container storage capacity is unverified.`;
    const historyEntry = appendHistory({
      operationType: 'IntegrityVerify',
      target: os.tmpdir(),
      outcome: mismatchBlocks === 0 ? 'Succeeded' : 'Failed',
      wasReadOnly: false,
      summary: `Integrity check (${sizeMb} MiB): ${mismatchBlocks === 0 ? '0 mismatches' : `${mismatchBlocks} mismatch(es)`}, SHA-256 ${sha256Prefix}…. Cleaned up: ${cleanedUp ? 'Yes' : 'No'}.`,
    });

    res.json({
      executedAtUtc: new Date().toISOString(),
      targetPath: os.tmpdir(),
      testedBytes,
      verifiedBytes,
      mismatchBlocks,
      cleanedUp,
      sha256Prefix,
      note,
      historyEntry,
    });
  });

  app.get('/api/reports/export', (req, res) => {
    const format = String(req.query.format ?? 'txt').toLowerCase();
    const env = probeEnvironment();
    const storage = probeStorage();
    const history = readHistory();

    if (format === 'csv') {
      const esc = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v);
      const rows = [
        'TimestampUtc,OperationType,Target,Outcome,ReadOnly,Summary',
        ...history.map((h) =>
          [h.timestampUtc, h.operationType, h.target, h.outcome, String(h.wasReadOnly), h.summary].map(esc).join(','),
        ),
      ];
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="drivemedic-history.csv"');
      res.send(rows.join('\n'));
      return;
    }

    if (format === 'json') {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="drivemedic-report.json"');
      res.send(JSON.stringify({ generatedAtUtc: new Date().toISOString(), environment: env, storage, history }, null, 2));
      return;
    }

    const lines = [
      'DRIVEMEDIC DIAGNOSTIC REPORT',
      `Generated (UTC): ${new Date().toISOString()}`,
      `Host: ${env.hostname} (${env.osPrettyName})`,
      `Mounted Volumes: ${storage.volumes.length} | Physical Block Devices: ${storage.physicalDevices.length}`,
      '',
      'VOLUMES:',
      ...storage.volumes.map(
        (v) => `- ${v.mountPoint} (${v.fsType}) | ${v.usedPercent}% used | ${v.isReadOnly ? 'RO' : 'RW'} | ${v.source}`,
      ),
      '',
      'OPERATION HISTORY:',
      ...history.slice(0, 40).map(
        (h) => `[${h.timestampUtc}] ${h.operationType} | ${h.outcome} | ${h.summary}`,
      ),
    ];

    if (format === 'pdf') {
      const clean = (s: string) =>
        s.replace(/[^\x20-\x7E]/g, ' ').slice(0, 96).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
      const streamLines = ['BT', '/F1 9 Tf', '40 755 Td', '13 TL', ...lines.slice(0, 52).map((l) => `(${clean(l)}) Tj T*`), 'ET'].join('\n');
      const objs = [
        '<< /Type /Catalog /Pages 2 0 R >>',
        '<< /Type /Pages /Kids [4 0 R] /Count 1 >>',
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>',
        `<< /Length ${Buffer.byteLength(streamLines, 'ascii')} >>\nstream\n${streamLines}\nendstream`,
      ];
      let pdf = '%PDF-1.4\n';
      const offsets = [0];
      for (let i = 0; i < objs.length; i++) {
        offsets.push(Buffer.byteLength(pdf, 'ascii'));
        pdf += `${i + 1} 0 obj\n${objs[i]}\nendobj\n`;
      }
      const xref = Buffer.byteLength(pdf, 'ascii');
      pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
      for (let i = 1; i <= objs.length; i++) pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
      pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'attachment; filename="drivemedic-report.pdf"');
      res.send(Buffer.from(pdf, 'ascii'));
      return;
    }

    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="drivemedic-report.txt"');
    res.send(lines.join('\n'));
  });

  app.get('/api/history', (_req, res) => {
    res.json({ entries: readHistory() });
  });

  app.delete('/api/history', (_req, res) => {
    ensureStateDir();
    fs.writeFileSync(HISTORY_FILE, '[]');
    res.json({ entries: [] });
  });

  // Seed one initial real environment probe record on first boot if empty
  if (readHistory().length === 0) {
    const env = probeEnvironment();
    const storage = probeStorage();
    appendHistory({
      operationType: 'EnvironmentProbe',
      target: env.hostname,
      outcome: 'Succeeded',
      wasReadOnly: true,
      summary: `Initial host inspection: ${env.osPrettyName}, ${storage.volumes.length} mount(s), ${storage.physicalDevices.length} physical block device(s).`,
    });
  }

  const isProduction = process.env.NODE_ENV === 'production';
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`DriveMedic workbench listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start DriveMedic server:', err);
  process.exit(1);
});
