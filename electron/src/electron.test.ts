import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  isTrustedSenderUrl,
  printHtmlSchema,
  sanitizeFileName,
  saveBackupCopySchema,
  saveExportSchema,
} from './ipcSchemas';
import { createDesktopLogger, redactValue } from './logger';
import {
  APP_ORIGIN,
  ensureDataDirectories,
  isPathProtected,
  loadOrCreateJwtSecret,
  resolveDataPaths,
  resolveWorkspaceRoot,
} from './paths';

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('E1 Electron Desktop Unit Gates', () => {
  it('resolves isolated userData paths and protects DB and app binaries from overwrite', () => {
    const dataDir = makeTempDir('erp-data-');
    const appRoot = resolveWorkspaceRoot(__dirname);
    const paths = resolveDataPaths(dataDir);
    ensureDataDirectories(paths, '1.0.0');

    expect(paths.databasePath).toBe(path.join(dataDir, 'Database', 'trading_erp.sqlite'));
    expect(paths.databasePath.toLowerCase()).not.toContain(path.join('backend', 'prisma', 'erp.db').toLowerCase());
    expect(fs.existsSync(paths.appConfigPath)).toBe(true);

    expect(isPathProtected(paths.databasePath, paths, appRoot)).toBe(true);
    expect(isPathProtected(`${paths.databasePath}-wal`, paths, appRoot)).toBe(true);
    expect(isPathProtected(paths.runtimeKeyPath, paths, appRoot)).toBe(true);
    expect(isPathProtected(path.join(appRoot, 'package.json'), paths, appRoot)).toBe(true);
    expect(isPathProtected(path.join(dataDir, 'Exports', 'report.xlsx'), paths, appRoot)).toBe(false);
  });

  it('persists generated runtime JWT secret across launches', () => {
    const dataDir = makeTempDir('erp-secret-');
    const paths = resolveDataPaths(dataDir);
    ensureDataDirectories(paths, '1.0.0');

    const first = loadOrCreateJwtSecret(paths.runtimeKeyPath);
    const second = loadOrCreateJwtSecret(paths.runtimeKeyPath);
    expect(first).toMatch(/^[a-f0-9]{64}$/);
    expect(second).toBe(first);
  });

  it('redacts sensitive secrets, tokens, and passwords in desktop logs', () => {
    const logsDir = makeTempDir('erp-logs-');
    const logger = createDesktopLogger(logsDir);

    logger.info('auth attempt', {
      password: 'super-secret-password',
      token: 'jwt-abc',
      authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig',
      nested: { xDesktopToken: 'ok', 'x-desktop-token': 'secret-token' },
    });

    const content = fs.readFileSync(logger.logFilePath, 'utf8');
    expect(content).not.toContain('super-secret-password');
    expect(content).not.toContain('jwt-abc');
    expect(content).not.toContain('eyJhbGciOiJIUzI1NiJ9');
    expect(content).not.toContain('secret-token');
    expect(content).toContain('[REDACTED]');
    expect(redactValue('Bearer abc.def.ghi')).toBe('Bearer [REDACTED]');
  });

  it('validates IPC sender origins and strict IPC argument schemas', () => {
    expect(isTrustedSenderUrl(`${APP_ORIGIN}/index.html`, APP_ORIGIN)).toBe(true);
    expect(isTrustedSenderUrl(`${APP_ORIGIN}/#/sales`, APP_ORIGIN)).toBe(true);
    expect(isTrustedSenderUrl('http://localhost:5173/', APP_ORIGIN)).toBe(false);
    expect(isTrustedSenderUrl('https://evil.example.com/', APP_ORIGIN)).toBe(false);
    expect(isTrustedSenderUrl('file:///C:/app/index.html', APP_ORIGIN)).toBe(false);
    expect(isTrustedSenderUrl(undefined, APP_ORIGIN)).toBe(false);

    expect(sanitizeFileName('../../evil:name?.xlsx', 'xlsx')).toBe('.._.._evil_name_.xlsx');
    expect(sanitizeFileName('trial_balance', 'csv')).toBe('trial_balance.csv');

    expect(
      saveExportSchema.safeParse({
        defaultFileName: 'report.xlsx',
        kind: 'xlsx',
        base64Data: 'AQID',
      }).success,
    ).toBe(true);
    expect(
      saveExportSchema.safeParse({
        defaultFileName: 'report.exe',
        kind: 'exe',
        base64Data: 'AQID',
      }).success,
    ).toBe(false);
    expect(saveBackupCopySchema.safeParse({ defaultFileName: '', base64Data: 'AQID' }).success).toBe(false);
    expect(printHtmlSchema.safeParse({ html: '<div>ok</div>', paperSize: '80mm', copies: 2 }).success).toBe(true);
    expect(printHtmlSchema.safeParse({ html: '<div>ok</div>', paperSize: 'A3' }).success).toBe(false);
  });
});
