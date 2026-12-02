import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { Download, FolderOpen, RotateCcw, Upload } from 'lucide-react';
import type { DemoBackupMeta } from '@shared/index';
import { erpService } from '@/services/erpService';
import { createRequestId } from '@/lib/utils';
import { formatLocalDateTime, resolveTimezone } from '@/lib/date';
import { useAppStore } from '@/store/useAppStore';
import { PageHeader } from '@/components/common/PageHeader';
import { Panel } from '@/components/common/Panel';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

interface DirectoryHandleLike {
  name: string;
  queryPermission: (opts: { mode: 'readwrite' }) => Promise<string>;
  getFileHandle: (
    name: string,
    opts: { create: boolean },
  ) => Promise<{
    createWritable: () => Promise<{
      write: (data: string) => Promise<void>;
      close: () => Promise<void>;
    }>;
  }>;
}

function triggerJsonDownload(fileName: string, jsonText: string) {
  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1200);
}

export function DataBackupPage() {
  const { t } = useTranslation();
  const settings = useAppStore((s) => s.settings);
  const storageBackend = useAppStore((s) => s.storageBackend);
  const bootstrap = useAppStore((s) => s.bootstrap);
  const showToast = useAppStore((s) => s.showToast);
  const tz = resolveTimezone(settings?.timezone);

  const [history, setHistory] = React.useState<DemoBackupMeta[]>([]);
  const [autoBackupEnabled, setAutoBackupEnabled] = React.useState(true);
  const [lastSavedAt, setLastSavedAt] = React.useState('');
  const [folderHandle, setFolderHandle] = React.useState<DirectoryHandleLike | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [pendingRestoreJson, setPendingRestoreJson] = React.useState<{
    label: string;
    jsonText: string;
  } | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const loadData = React.useCallback(async () => {
    const [histRes, prefRes] = await Promise.all([
      erpService.listBackupHistory(),
      erpService.getBackupPreferences(),
    ]);
    if (histRes.ok) setHistory(histRes.data);
    if (prefRes.ok) {
      setAutoBackupEnabled(prefRes.data.autoBackupEnabled);
      setLastSavedAt(prefRes.data.lastSavedAt);
    }
  }, []);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleChooseFolder() {
    setErrorMsg(null);
    const picker = (window as unknown as {
      showDirectoryPicker?: (opts?: { mode?: 'readwrite' }) => Promise<DirectoryHandleLike>;
    }).showDirectoryPicker;
    if (typeof picker !== 'function') {
      showToast(t('utilities.folderPickerUnsupported'), 'info');
      return;
    }
    try {
      const dir = await picker({ mode: 'readwrite' });
      setFolderHandle(dir);
      showToast(t('utilities.folderSelected', { name: dir.name }), 'success');
    } catch (err) {
      if (err instanceof Error && err.name !== 'AbortError') {
        setErrorMsg(err.message);
      }
    }
  }

  async function handleBackupNow() {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await erpService.createBackupSnapshot('Manual', { requestId: createRequestId() });
      if (!res.ok) {
        setErrorMsg(t(res.error.message, res.error.message));
        return;
      }

      let savedToFolder = false;
      if (folderHandle) {
        try {
          const perm = await folderHandle.queryPermission({ mode: 'readwrite' });
          if (perm === 'granted') {
            const fh = await folderHandle.getFileHandle(res.data.meta.fileName, { create: true });
            const writable = await fh.createWritable();
            await writable.write(res.data.jsonText);
            await writable.close();
            savedToFolder = true;
          }
        } catch {
          setFolderHandle(null);
        }
      }

      if (!savedToFolder) {
        triggerJsonDownload(res.data.meta.fileName, res.data.jsonText);
      }

      showToast(
        savedToFolder ? t('utilities.backupSavedToFolder') : t('utilities.backupCreatedDownload'),
        'success',
      );
      await loadData();
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleAuto(checked: boolean) {
    const res = await erpService.setAutoBackupEnabled(checked);
    if (res.ok) {
      setAutoBackupEnabled(res.data.autoBackupEnabled);
      await loadData();
    }
  }

  function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    file.text().then((text) => {
      setErrorMsg(null);
      setPendingRestoreJson({ label: file.name, jsonText: text });
    });
  }

  async function handleRestorePreviousSafety() {
    const target = history.find((b) => b.type === 'Before Restore') ?? history[0];
    if (!target) {
      setErrorMsg(t('utilities.noBackupToRestore'));
      return;
    }
    const res = await erpService.getBackupSnapshotText(target.id);
    if (!res.ok) {
      setErrorMsg(t(res.error.message, res.error.message));
      return;
    }
    setErrorMsg(null);
    setPendingRestoreJson({ label: res.data.meta.fileName, jsonText: res.data.jsonText });
  }

  async function handleRestoreArchived(meta: DemoBackupMeta) {
    const res = await erpService.getBackupSnapshotText(meta.id);
    if (!res.ok) {
      setErrorMsg(t(res.error.message, res.error.message));
      return;
    }
    setErrorMsg(null);
    setPendingRestoreJson({ label: meta.fileName, jsonText: res.data.jsonText });
  }

  async function handleDownloadArchived(meta: DemoBackupMeta) {
    const res = await erpService.getBackupSnapshotText(meta.id);
    if (!res.ok) {
      setErrorMsg(t(res.error.message, res.error.message));
      return;
    }
    triggerJsonDownload(res.data.meta.fileName, res.data.jsonText);
  }

  async function confirmRestore() {
    if (!pendingRestoreJson) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await erpService.restoreBackupSnapshot(pendingRestoreJson.jsonText, {
        requestId: createRequestId(),
      });
      if (!res.ok) {
        setErrorMsg(t(res.error.message, res.error.message));
        setPendingRestoreJson(null);
        return;
      }
      setPendingRestoreJson(null);
      await bootstrap();
      await loadData();
      showToast(t('utilities.restoreSuccess'), 'success');
    } finally {
      setBusy(false);
    }
  }

  const lastBackup = history[0] ?? null;

  return (
    <div className="space-y-4">
      <PageHeader title={t('routes.backup')} subtitle={t('routeSummaries.backup')} />

      <Panel title={t('utilities.databaseBackupRestore')} padded>
        <div className="space-y-4">
          <div className="grid gap-3 rounded-[7px] border border-line bg-brand-tint p-3.5 text-[12.5px] md:grid-cols-2">
            <div>
              <div className="text-[11px] text-muted">{t('utilities.liveStorageDemo')}</div>
              <div className="font-semibold text-navy">
                {storageBackend === 'indexeddb'
                  ? t('utilities.localBrowserIndexedDb')
                  : t('utilities.memoryFallbackStorage')}
              </div>
              <div className="text-[11.5px] text-muted">
                {t('utilities.lastSaved')}:{' '}
                <bdi dir="ltr">
                  {lastSavedAt ? formatLocalDateTime(tz, new Date(lastSavedAt)) : '—'}
                </bdi>
              </div>
            </div>

            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="text-[11px] text-muted">{t('utilities.backupFolderDemo')}</div>
                <div className="font-semibold text-navy">
                  {folderHandle?.name ?? t('utilities.browserArchiveDownloads')}
                </div>
                <div className="text-[11.5px] text-muted">{t('utilities.folderSessionHint')}</div>
              </div>
              <Button type="button" size="sm" onClick={() => void handleChooseFolder()}>
                <FolderOpen className="h-3.5 w-3.5" />
                <span>{t('utilities.browseBtn')}</span>
              </Button>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-[7px] border border-line p-3">
              <label className="flex cursor-pointer items-center gap-2 text-[13px] font-medium text-navy">
                <input
                  type="checkbox"
                  checked={autoBackupEnabled}
                  onChange={(e) => void handleToggleAuto(e.target.checked)}
                />
                <span>{t('utilities.automaticBackup')}</span>
              </label>
              <p className="mt-1 text-[12px] text-muted">{t('utilities.automaticBackupHint')}</p>
            </div>

            <div className="rounded-[7px] border border-line p-3">
              <div className="text-[11.5px] text-muted">{t('utilities.lastSuccessfulBackup')}</div>
              <div className="mt-0.5 font-semibold text-navy">
                {lastBackup ? (
                  <bdi dir="ltr">{formatLocalDateTime(tz, new Date(lastBackup.at))}</bdi>
                ) : (
                  t('utilities.noBackupsYet')
                )}
              </div>
              {lastBackup ? (
                <div className="mt-0.5 text-[11.5px] text-muted">{lastBackup.type}</div>
              ) : null}
            </div>
          </div>

          {errorMsg ? (
            <div role="alert" className="text-[12.5px] font-medium text-danger">
              {errorMsg}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="primary" disabled={busy} onClick={() => void handleBackupNow()}>
              <Download className="h-4 w-4" />
              <span>{t('utilities.backupNow')}</span>
            </Button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={handleFileSelected}
            />
            <Button type="button" disabled={busy} onClick={() => fileInputRef.current?.click()}>
              <Upload className="h-4 w-4" />
              <span>{t('utilities.restoreBackup')}</span>
            </Button>

            <Button
              type="button"
              disabled={busy || history.length === 0}
              onClick={() => void handleRestorePreviousSafety()}
            >
              <RotateCcw className="h-4 w-4" />
              <span>{t('utilities.restorePreviousCopy')}</span>
            </Button>
          </div>

          <p className="text-[12px] text-muted">{t('utilities.demoBackupRetentionNote')}</p>
        </div>
      </Panel>

      <Panel title={t('utilities.recentBackups')}>
        <div className="thin-scroll overflow-x-auto rounded-[6px] border border-line">
          <table className="w-full border-collapse text-[12.5px]">
            <thead>
              <tr className="bg-table-head text-table-head-text">
                <th className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">{t('utilities.backupDate')}</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">{t('accounts.entryType')}</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">{t('utilities.fileName')}</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-center font-semibold">{t('common.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {history.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-3 py-6 text-center text-muted">
                    {t('utilities.noBackupsYet')}
                  </td>
                </tr>
              ) : (
                history.slice(0, 30).map((b) => (
                  <tr key={b.id} className="border-t border-line-soft even:bg-row-alt">
                    <td className="num px-3 py-2.5">
                      <bdi dir="ltr">{formatLocalDateTime(tz, new Date(b.at))}</bdi>
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge variant={b.type === 'Before Restore' ? 'due' : 'default'}>{b.type}</Badge>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[12px]">
                      <bdi dir="ltr">{b.fileName}</bdi>
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      <div className="flex justify-center gap-1.5">
                        <Button type="button" size="sm" onClick={() => void handleDownloadArchived(b)}>
                          {t('utilities.downloadBtn')}
                        </Button>
                        <Button type="button" size="sm" onClick={() => void handleRestoreArchived(b)}>
                          {t('utilities.restoreBtn')}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title={t('utilities.desktopStoragePreview')} padded>
        <div className="grid gap-3 text-[12.5px] md:grid-cols-2">
          <div>
            <div className="text-[11px] text-muted">{t('utilities.plannedDbPath')}</div>
            <code className="mt-1 block rounded bg-canvas px-2.5 py-1.5 font-mono text-[12px] text-ink" dir="ltr">
              D:\iSysware ERP Data\Database\trading_erp.sqlite
            </code>
          </div>
          <div>
            <div className="text-[11px] text-muted">{t('utilities.plannedBackupPath')}</div>
            <code className="mt-1 block rounded bg-canvas px-2.5 py-1.5 font-mono text-[12px] text-ink" dir="ltr">
              D:\iSysware ERP Data\Backups
            </code>
          </div>
          <p className="text-[12px] text-muted md:col-span-2">{t('utilities.nativeSqliteDeferredNote')}</p>
        </div>
      </Panel>

      <Dialog open={Boolean(pendingRestoreJson)} onOpenChange={(o) => !o && setPendingRestoreJson(null)}>
        <DialogContent className="w-[min(480px,95vw)]">
          <DialogHeader>
            <DialogTitle>{t('utilities.restoreBackup')}</DialogTitle>
          </DialogHeader>
          <DialogBody className="space-y-2 text-[13px] text-ink">
            <p>{t('utilities.restoreConfirmWarning')}</p>
            {pendingRestoreJson ? (
              <div className="rounded bg-brand-tint px-2.5 py-1.5 font-mono text-[12px] text-ink" dir="ltr">
                {pendingRestoreJson.label}
              </div>
            ) : null}
          </DialogBody>
          <DialogFooter>
            <Button type="button" onClick={() => setPendingRestoreJson(null)}>
              {t('common.cancel')}
            </Button>
            <Button type="button" variant="danger" disabled={busy} onClick={() => void confirmRestore()}>
              {t('utilities.restoreBtn')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
