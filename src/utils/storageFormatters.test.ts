import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatBytes,
  formatBytesDecimal,
  maskIdentifier,
  summarizeToolchain,
  isDestructiveSection,
  canRunDestructiveInMode,
  isSafeRelativeSolutionPath,
} from './storageFormatters';

test('formatBytes formats binary storage sizes accurately', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(-50), '0 B');
  assert.equal(formatBytes(1024), '1 KB');
  assert.equal(formatBytes(608533938176), '567 GB');
});

test('formatBytesDecimal formats manufacturer decimal GB sizes', () => {
  assert.equal(formatBytesDecimal(1_000_000_000), '1 GB');
  assert.equal(formatBytesDecimal(512_000_000_000), '512 GB');
});

test('maskIdentifier hides serial prefixes when privacy mode enabled', () => {
  assert.equal(maskIdentifier('S5GXNF0R123456', true), '**********3456');
  assert.equal(maskIdentifier('S5GXNF0R123456', false), 'S5GXNF0R123456');
  assert.equal(maskIdentifier('AB12', true), '****');
  assert.equal(maskIdentifier('', true), 'Unavailable');
});

test('summarizeToolchain reports missing Windows build prerequisites honestly', () => {
  const summary = summarizeToolchain([
    { name: 'dotnet', category: 'Windows Target', requiredForWindowsBuild: true, installed: false, path: null, version: null },
    { name: 'msbuild', category: 'Windows Target', requiredForWindowsBuild: true, installed: false, path: null, version: null },
    { name: 'g++', category: 'Native C++', requiredForWindowsBuild: false, installed: true, path: '/usr/bin/g++', version: '12.2.0' },
  ]);
  assert.equal(summary.requiredTotal, 2);
  assert.equal(summary.requiredInstalled, 0);
  assert.deepEqual(summary.missingRequired, ['dotnet', 'msbuild']);
  assert.equal(summary.readyForWindowsBuild, false);
});

test('Simple Mode blocks destructive workflow access', () => {
  assert.equal(isDestructiveSection('health'), false);
  assert.equal(isDestructiveSection('capacity'), true);
  assert.equal(isDestructiveSection('imaging'), true);
  assert.equal(canRunDestructiveInMode('simple', { confirmBeforeAnyWrite: true }), false);
  assert.equal(canRunDestructiveInMode('advanced', { confirmBeforeAnyWrite: true }), true);
  assert.equal(canRunDestructiveInMode('advanced', { confirmBeforeAnyWrite: false }), false);
});

test('isSafeRelativeSolutionPath rejects traversal and absolute paths', () => {
  assert.equal(isSafeRelativeSolutionPath('DriveMedic.sln'), true);
  assert.equal(isSafeRelativeSolutionPath('src/DriveMedic.Native/include/drivemedic_native.h'), true);
  assert.equal(isSafeRelativeSolutionPath('../server.ts'), false);
  assert.equal(isSafeRelativeSolutionPath('/etc/passwd'), false);
  assert.equal(isSafeRelativeSolutionPath('src/../../package.json'), false);
});
