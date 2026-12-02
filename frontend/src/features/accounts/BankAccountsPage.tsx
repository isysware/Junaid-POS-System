import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRightLeft } from 'lucide-react';
import { formatPaisa, type AccountWithBalance, type JournalEntry } from '@shared/index';
import { erpService } from '@/services/erpService';
import { createRequestId } from '@/lib/utils';
import { useAppStore } from '@/store/useAppStore';
import { PageHeader } from '@/components/common/PageHeader';
import { Panel } from '@/components/common/Panel';
import { FormField } from '@/components/common/FormField';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { JournalVoucherModal } from './JournalVoucherModal';

export function BankAccountsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const settings = useAppStore((s) => s.settings);
  const showToast = useAppStore((s) => s.showToast);
  const businessDate = settings?.businessDate ?? new Date().toISOString().slice(0, 10);

  const [accounts, setAccounts] = React.useState<AccountWithBalance[]>([]);
  const [journals, setJournals] = React.useState<JournalEntry[]>([]);
  const [loading, setLoading] = React.useState(true);

  const [transferDate, setTransferDate] = React.useState(businessDate);
  const [fromCode, setFromCode] = React.useState('1000');
  const [toCode, setToCode] = React.useState('1010');
  const [amount, setAmount] = React.useState('');
  const [note, setNote] = React.useState('');
  const [formError, setFormError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [modalEntry, setModalEntry] = React.useState<JournalEntry | null>(null);

  const loadData = React.useCallback(async () => {
    setLoading(true);
    try {
      const [accRes, jrnRes] = await Promise.all([
        erpService.listAccounts(),
        erpService.listJournalEntries(),
      ]);
      if (accRes.ok) setAccounts(accRes.data);
      if (jrnRes.ok) setJournals(jrnRes.data);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  const cashBankAccounts = React.useMemo(
    () => accounts.filter((a) => a.isCashBank && a.active),
    [accounts],
  );

  const transfers = React.useMemo(
    () =>
      journals
        .filter((j) => j.ref.startsWith('TRF-'))
        .slice()
        .reverse(),
    [journals],
  );

  async function handleTransfer(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      const res = await erpService.postAccountTransfer(
        {
          date: transferDate,
          fromAccountCode: fromCode,
          toAccountCode: toCode,
          amount,
          note: note.trim(),
        },
        { requestId: createRequestId() },
      );
      if (!res.ok) {
        setFormError(t(res.error.message, res.error.message));
        return;
      }
      showToast(`${t('common.savedSuccess')} · ${res.data.ref}`, 'success');
      setAmount('');
      setNote('');
      await loadData();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <PageHeader
        title={t('routes.bankAccounts24')}
        subtitle={t('routeSummaries.bankAccounts24')}
        actions={
          <Button type="button" size="sm" onClick={() => navigate('/accounts/chart-of-accounts')}>
            {t('routes.coa')}
          </Button>
        }
      />

      <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
        <Panel title={t('accounts.cashBankDirectory')}>
          {loading ? (
            <div className="py-8 text-center text-[13px] text-muted">{t('common.loading')}</div>
          ) : (
            <div className="thin-scroll overflow-x-auto rounded-[6px] border border-line">
              <table className="w-full border-collapse text-[12.5px]">
                <thead>
                  <tr className="bg-table-head text-table-head-text">
                    <th className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">{t('accounts.accountCode')}</th>
                    <th className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">{t('accounts.accountName')}</th>
                    <th className="num whitespace-nowrap px-3 py-2.5 text-end font-semibold">{t('accounts.currentBalance')}</th>
                    <th className="whitespace-nowrap px-3 py-2.5 text-center font-semibold">{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {cashBankAccounts.map((a) => (
                    <tr key={a.code} className="border-t border-line-soft even:bg-row-alt hover:bg-brand-tint/50">
                      <td className="whitespace-nowrap px-3 py-2.5 font-medium text-ink">
                        <bdi className="num-ltr">{a.code}</bdi>
                      </td>
                      <td className="px-3 py-2.5">{a.name}</td>
                      <td className="num px-3 py-2.5 text-end font-semibold">
                        <bdi dir="ltr">{formatPaisa(a.balancePaisa)}</bdi>
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <Button
                          type="button"
                          size="sm"
                          onClick={() =>
                            navigate('/accounts/ledger-details', {
                              state: { accountCode: a.code },
                            })
                          }
                        >
                          {t('accounts.openLedgerBtn')}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel title={t('accounts.transferFunds')}>
          <form onSubmit={handleTransfer} className="space-y-4">
            <FormField label={t('common.date')} htmlFor="trf-date" required>
              <Input
                id="trf-date"
                type="date"
                value={transferDate}
                max={businessDate}
                onChange={(e) => setTransferDate(e.target.value)}
              />
            </FormField>

            <FormField label={t('accounts.fromAccount')} htmlFor="trf-from" required>
              <Select id="trf-from" value={fromCode} onChange={(e) => setFromCode(e.target.value)}>
                {cashBankAccounts.map((a) => (
                  <option key={a.code} value={a.code}>
                    {`${a.code} · ${a.name} (${formatPaisa(a.balancePaisa)})`}
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField label={t('accounts.toAccount')} htmlFor="trf-to" required>
              <Select id="trf-to" value={toCode} onChange={(e) => setToCode(e.target.value)}>
                {cashBankAccounts.map((a) => (
                  <option key={a.code} value={a.code}>
                    {`${a.code} · ${a.name} (${formatPaisa(a.balancePaisa)})`}
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField label={t('payments.amount')} htmlFor="trf-amt" required>
              <Input
                id="trf-amt"
                type="number"
                min="0.01"
                step="0.01"
                value={amount}
                placeholder="0.00"
                onChange={(e) => setAmount(e.target.value)}
              />
            </FormField>

            <FormField label={t('accounts.narration')} htmlFor="trf-note">
              <Input
                id="trf-note"
                value={note}
                placeholder={t('accounts.transferNotePlaceholder')}
                onChange={(e) => setNote(e.target.value)}
              />
            </FormField>

            {formError ? (
              <div role="alert" className="text-[12.5px] font-medium text-danger">
                {formError}
              </div>
            ) : null}

            <Button type="submit" variant="primary" disabled={saving}>
              <ArrowRightLeft className="h-4 w-4" />
              <span>{t('accounts.postTransfer')}</span>
            </Button>
          </form>
        </Panel>
      </div>

      <Panel title={t('accounts.transferHistory')}>
        <div className="thin-scroll overflow-x-auto rounded-[6px] border border-line">
          <table className="w-full border-collapse text-[12.5px]">
            <thead>
              <tr className="bg-table-head text-table-head-text">
                <th className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">{t('common.date')}</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">{t('accounts.voucherRef')}</th>
                <th className="px-3 py-2.5 text-start font-semibold">{t('accounts.narration')}</th>
                <th className="num whitespace-nowrap px-3 py-2.5 text-end font-semibold">{t('payments.amount')}</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-center font-semibold">{t('common.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {transfers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-6 text-center text-muted">
                    {t('common.noRecords')}
                  </td>
                </tr>
              ) : (
                transfers.map((j) => (
                  <tr key={j.id} className="border-t border-line-soft even:bg-row-alt hover:bg-brand-tint/50">
                    <td className="num whitespace-nowrap px-3 py-2.5"><bdi dir="ltr">{j.date}</bdi></td>
                    <td className="whitespace-nowrap px-3 py-2.5 font-medium text-ink"><bdi dir="ltr">{j.ref}</bdi></td>
                    <td className="px-3 py-2.5">{j.desc}</td>
                    <td className="num px-3 py-2.5 text-end">
                      <bdi dir="ltr">{formatPaisa(j.lines.reduce((acc, l) => acc + l.debitPaisa, 0))}</bdi>
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      <Button type="button" size="sm" onClick={() => setModalEntry(j)}>
                        {t('common.view')}
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Panel>

      <JournalVoucherModal
        entry={modalEntry}
        accounts={accounts}
        open={Boolean(modalEntry)}
        onOpenChange={(open) => {
          if (!open) setModalEntry(null);
        }}
      />
    </div>
  );
}
