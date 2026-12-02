import * as React from 'react';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  composeLedgerNarration,
  formatPaisa,
  sumAccountDrCr,
  type AccountWithBalance,
  type Contact,
  type Employee,
  type JournalEntry,
} from '@shared/index';
import { erpService } from '@/services/erpService';
import { formatAccountSignedPaisa, type ExportColumnDef } from '@/lib/reportExport';
import { useAppStore } from '@/store/useAppStore';
import { PageHeader } from '@/components/common/PageHeader';
import { Panel } from '@/components/common/Panel';
import { DateRangeFilter } from '@/components/common/DateRangeFilter';
import { ReportExportBar } from '@/components/common/ReportExportBar';
import { Select } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { JournalVoucherModal } from './JournalVoucherModal';

export interface GeneralLedgerPageProps {
  mode: 'gl' | 'cashbook';
}

export function GeneralLedgerPage({ mode }: GeneralLedgerPageProps) {
  const { t } = useTranslation();
  const location = useLocation();
  const settings = useAppStore((s) => s.settings);
  const businessDate = settings?.businessDate ?? new Date().toISOString().slice(0, 10);

  const navAccountCode = (location.state as { accountCode?: string } | null)?.accountCode;

  const [accounts, setAccounts] = React.useState<AccountWithBalance[]>([]);
  const [journals, setJournals] = React.useState<JournalEntry[]>([]);
  const [contacts, setContacts] = React.useState<Contact[]>([]);
  const [employees, setEmployees] = React.useState<Employee[]>([]);
  const [loading, setLoading] = React.useState(true);

  const [selectedCode, setSelectedCode] = React.useState<string>(
    mode === 'cashbook' ? '1000' : navAccountCode ?? '',
  );
  const [from, setFrom] = React.useState('');
  const [to, setTo] = React.useState(businessDate);
  const [search, setSearch] = React.useState('');
  const [contactFilter, setContactFilter] = React.useState('');
  const [modalEntry, setModalEntry] = React.useState<JournalEntry | null>(null);

  React.useEffect(() => {
    setSelectedCode(mode === 'cashbook' ? '1000' : navAccountCode ?? '');
    setFrom('');
    setTo(businessDate);
    setSearch('');
    setContactFilter('');
  }, [mode, navAccountCode, businessDate]);

  React.useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      erpService.listAccounts(),
      erpService.listJournalEntries(),
      erpService.listContacts(),
      erpService.listEmployees(),
    ])
      .then(([accRes, jrnRes, conRes, empRes]) => {
        if (!active) return;
        if (accRes.ok) setAccounts(accRes.data);
        if (jrnRes.ok) setJournals(jrnRes.data);
        if (conRes.ok) setContacts(conRes.data);
        if (empRes.ok) setEmployees(empRes.data);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const invalidDateRange = Boolean(from && to && from > to);
  const activeAccount = React.useMemo(
    () => accounts.find((a) => a.code === (mode === 'cashbook' ? '1000' : selectedCode)) ?? null,
    [accounts, mode, selectedCode],
  );

  const contactNameById = React.useMemo(() => {
    const map = new Map<string, string>();
    contacts.forEach((c) => map.set(c.id, c.name));
    employees.forEach((e) => map.set(e.id, e.name));
    return map;
  }, [contacts, employees]);

  const directoryRows = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    const asOf = to ? journals.filter((j) => j.date <= to) : journals;
    return accounts
      .filter((a) => !q || `${a.code} ${a.name} ${a.subGroup}`.toLowerCase().includes(q))
      .map((a) => {
        const bal = sumAccountDrCr(asOf, a.code).signedPaisa;
        return { account: a, debitPaisa: Math.max(bal, 0), creditPaisa: Math.max(-bal, 0) };
      });
  }, [accounts, journals, search, to]);

  const statementData = React.useMemo(() => {
    if (!activeAccount || invalidDateRange) {
      return { openingPaisa: 0, closingPaisa: 0, periodDrPaisa: 0, periodCrPaisa: 0, rows: [] };
    }
    const q = search.trim().toLowerCase();
    const scoped = journals
      .filter((j) => (!contactFilter || j.contactId === contactFilter) && (!to || j.date <= to))
      .slice()
      .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));

    const allLines = scoped.flatMap((j) =>
      j.lines
        .filter((l) => l.accountCode === activeAccount.code)
        .map((l) => ({ j, l })),
    );

    const openingPaisa = allLines
      .filter(({ j }) => Boolean(from && j.date < from))
      .reduce((acc, { l }) => acc + l.debitPaisa - l.creditPaisa, 0);

    let running = openingPaisa;
    let periodDrPaisa = 0;
    let periodCrPaisa = 0;
    const rows: Array<{
      entry: JournalEntry;
      debitPaisa: number;
      creditPaisa: number;
      runningPaisa: number;
      narration: string;
    }> = [];

    for (const { j, l } of allLines.filter(({ j }) => !from || j.date >= from)) {
      const cName = j.contactId ? contactNameById.get(j.contactId) ?? '' : '';
      const text = `${j.ref} ${j.desc} ${l.note ?? ''} ${cName}`.toLowerCase();
      const fullNarr = composeLedgerNarration(j.desc, l.note, cName);
      running += l.debitPaisa - l.creditPaisa;
      if (q && !text.includes(q)) continue;
      periodDrPaisa += l.debitPaisa;
      periodCrPaisa += l.creditPaisa;
      rows.push({
        entry: j,
        debitPaisa: l.debitPaisa,
        creditPaisa: l.creditPaisa,
        runningPaisa: running,
        narration: fullNarr,
      });
    }

    return {
      openingPaisa,
      closingPaisa: running,
      periodDrPaisa,
      periodCrPaisa,
      rows,
    };
  }, [activeAccount, invalidDateRange, journals, contactFilter, to, from, search, contactNameById]);

  const title = mode === 'cashbook' ? t('routes.cashbook') : t('routes.gl');
  const subtitle = mode === 'cashbook' ? t('routeSummaries.cashbook') : t('routeSummaries.gl');

  function buildExportPayload() {
    const businessName = settings?.businessName ?? 'iSysware ERP';
    const periodLabel = `${from || t('reports.allHistory')} — ${to || businessDate}`;
    if (!activeAccount && mode === 'gl') {
      const cols: ExportColumnDef[] = [
        { label: t('accounts.accountCode'), kind: 'text' },
        { label: t('accounts.accountName'), kind: 'text' },
        { label: t('accounts.classification'), kind: 'text' },
        { label: t('accounts.debitBalance'), kind: 'currency', align: 'right' },
        { label: t('accounts.creditBalance'), kind: 'currency', align: 'right' },
      ];
      return {
        title,
        businessName,
        periodLabel,
        filterSummary: search || t('reports.allRecords'),
        filenameBase: 'General_Ledger_Accounts',
        sections: [
          {
            columns: cols,
            rows: directoryRows.map((r) => [
              { text: r.account.code },
              { text: r.account.name },
              { text: r.account.type },
              { text: formatPaisa(r.debitPaisa), numeric: r.debitPaisa / 100 },
              { text: formatPaisa(r.creditPaisa), numeric: r.creditPaisa / 100 },
            ]),
          },
        ],
      };
    }

    const cols: ExportColumnDef[] = [
      { label: t('common.date'), kind: 'text' },
      { label: t('accounts.voucherRef'), kind: 'text' },
      { label: t('accounts.narration'), kind: 'text' },
      { label: t('accounts.accountName'), kind: 'text' },
      { label: t('accounts.debit'), kind: 'currency', align: 'right' },
      { label: t('accounts.credit'), kind: 'currency', align: 'right' },
      { label: t('accounts.runningBalance'), kind: 'text', align: 'right' },
    ];
    const accLabel = activeAccount ? `${activeAccount.code} · ${activeAccount.name}` : '1000';
    return {
      title: `${title} - ${accLabel}`,
      businessName,
      periodLabel,
      filterSummary: [accLabel, contactFilter ? contactNameById.get(contactFilter) : '', search]
        .filter(Boolean)
        .join(' | '),
      filenameBase: mode === 'cashbook' ? 'Cash_Book' : `Ledger_${activeAccount?.code ?? 'Account'}`,
      sections: [
        {
          columns: cols,
          rows: [
            [
              { text: '—' },
              { text: '—' },
              { text: t('accounts.balanceForward') },
              { text: accLabel },
              { text: formatPaisa(0), numeric: 0 },
              { text: formatPaisa(0), numeric: 0 },
              { text: formatAccountSignedPaisa(statementData.openingPaisa) },
            ],
            ...statementData.rows.map((r) => [
              { text: r.entry.date },
              { text: r.entry.ref },
              { text: r.narration },
              { text: activeAccount?.name ?? '' },
              { text: formatPaisa(r.debitPaisa), numeric: r.debitPaisa / 100 },
              { text: formatPaisa(r.creditPaisa), numeric: r.creditPaisa / 100 },
              { text: formatAccountSignedPaisa(r.runningPaisa) },
            ]),
          ],
          totals: [
            { text: t('common.total') },
            { text: '' },
            { text: t('accounts.closingBalance') },
            { text: '' },
            { text: formatPaisa(statementData.periodDrPaisa), numeric: statementData.periodDrPaisa / 100 },
            { text: formatPaisa(statementData.periodCrPaisa), numeric: statementData.periodCrPaisa / 100 },
            { text: formatAccountSignedPaisa(statementData.closingPaisa) },
          ],
        },
      ],
    };
  }

  return (
    <div>
      <PageHeader
        title={title}
        subtitle={subtitle}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {mode === 'gl' && activeAccount ? (
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setSelectedCode('');
                  setContactFilter('');
                }}
              >
                {t('reports.backToList')}
              </Button>
            ) : null}
            <ReportExportBar buildPayload={buildExportPayload} disabled={invalidDateRange} />
          </div>
        }
      />

      <Panel title={activeAccount ? `${activeAccount.code} · ${activeAccount.name}` : title}>
        <div className="space-y-4">
          <DateRangeFilter
            from={from}
            to={to}
            search={search}
            asOfOnly={mode === 'gl' && !activeAccount}
            onFromChange={setFrom}
            onToChange={setTo}
            onSearchChange={setSearch}
            onToday={() => {
              setFrom(businessDate);
              setTo(businessDate);
            }}
            onReset={() => {
              setFrom('');
              setTo(businessDate);
              setSearch('');
              setContactFilter('');
            }}
            extraControls={
              mode === 'gl' && activeAccount ? (
                <div className="grid min-w-[200px] gap-1.5">
                  <Label>{t('common.contact')}</Label>
                  <Select value={contactFilter} onChange={(e) => setContactFilter(e.target.value)}>
                    <option value="">{t('reports.allContacts')}</option>
                    {contacts.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.code})
                      </option>
                    ))}
                    {employees.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.name} ({e.code})
                      </option>
                    ))}
                  </Select>
                </div>
              ) : null
            }
          />

          {invalidDateRange ? (
            <div className="rounded-[6px] border border-danger/30 bg-[#fef2f2] p-3 text-[13px] font-medium text-danger">
              {t('reports.invalidDateRange')}
            </div>
          ) : loading ? (
            <div className="py-10 text-center text-[13px] text-muted">{t('common.loading')}</div>
          ) : mode === 'gl' && !activeAccount ? (
            <div className="thin-scroll overflow-x-auto rounded-[6px] border border-line">
              <table className="w-full border-collapse text-[12.5px]">
                <thead>
                  <tr className="bg-table-head text-table-head-text">
                    <th className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">{t('accounts.accountCode')}</th>
                    <th className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">{t('accounts.accountName')}</th>
                    <th className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">{t('accounts.classification')}</th>
                    <th className="num whitespace-nowrap px-3 py-2.5 text-end font-semibold">{t('accounts.debitBalance')}</th>
                    <th className="num whitespace-nowrap px-3 py-2.5 text-end font-semibold">{t('accounts.creditBalance')}</th>
                    <th className="whitespace-nowrap px-3 py-2.5 text-center font-semibold">{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {directoryRows.map((row) => (
                    <tr key={row.account.code} className="border-t border-line-soft even:bg-row-alt hover:bg-brand-tint/50">
                      <td className="whitespace-nowrap px-3 py-2.5 font-medium text-ink">
                        <bdi className="num-ltr">{row.account.code}</bdi>
                      </td>
                      <td className="px-3 py-2.5">{row.account.name}</td>
                      <td className="px-3 py-2.5 text-muted">{row.account.subGroup}</td>
                      <td className="num whitespace-nowrap px-3 py-2.5 text-end">
                        <bdi dir="ltr">{formatPaisa(row.debitPaisa)}</bdi>
                      </td>
                      <td className="num whitespace-nowrap px-3 py-2.5 text-end">
                        <bdi dir="ltr">{formatPaisa(row.creditPaisa)}</bdi>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-center">
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => setSelectedCode(row.account.code)}
                        >
                          {t('accounts.openLedgerBtn')}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="thin-scroll overflow-x-auto rounded-[6px] border border-line">
              <table className="w-full border-collapse text-[12.5px]">
                <thead>
                  <tr className="bg-table-head text-table-head-text">
                    <th className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">{t('common.date')}</th>
                    <th className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">{t('accounts.voucherRef')}</th>
                    <th className="px-3 py-2.5 text-start font-semibold">{t('accounts.narration')}</th>
                    <th className="num whitespace-nowrap px-3 py-2.5 text-end font-semibold">{t('accounts.debit')}</th>
                    <th className="num whitespace-nowrap px-3 py-2.5 text-end font-semibold">{t('accounts.credit')}</th>
                    <th className="num whitespace-nowrap px-3 py-2.5 text-end font-semibold">{t('accounts.runningBalance')}</th>
                    <th className="whitespace-nowrap px-3 py-2.5 text-center font-semibold">{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-t border-line-soft bg-brand-tint/60 font-medium text-ink">
                    <td className="px-3 py-2.5">—</td>
                    <td className="px-3 py-2.5">—</td>
                    <td className="px-3 py-2.5">{t('accounts.balanceForward')}</td>
                    <td className="num whitespace-nowrap px-3 py-2.5 text-end">
                      <bdi dir="ltr">{formatPaisa(0)}</bdi>
                    </td>
                    <td className="num whitespace-nowrap px-3 py-2.5 text-end">
                      <bdi dir="ltr">{formatPaisa(0)}</bdi>
                    </td>
                    <td className="num whitespace-nowrap px-3 py-2.5 text-end">
                      <bdi dir="ltr">{formatAccountSignedPaisa(statementData.openingPaisa)}</bdi>
                    </td>
                    <td className="px-3 py-2.5 text-center">—</td>
                  </tr>
                  {statementData.rows.map((row, idx) => (
                    <tr key={`${row.entry.id}-${idx}`} className="border-t border-line-soft even:bg-row-alt hover:bg-brand-tint/50">
                      <td className="num whitespace-nowrap px-3 py-2.5">
                        <bdi dir="ltr">{row.entry.date}</bdi>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 font-medium text-ink">
                        <bdi className="num-ltr">{row.entry.ref}</bdi>
                      </td>
                      <td className="max-w-[360px] px-3 py-2.5">{row.narration}</td>
                      <td className="num whitespace-nowrap px-3 py-2.5 text-end">
                        <bdi dir="ltr">{formatPaisa(row.debitPaisa)}</bdi>
                      </td>
                      <td className="num whitespace-nowrap px-3 py-2.5 text-end">
                        <bdi dir="ltr">{formatPaisa(row.creditPaisa)}</bdi>
                      </td>
                      <td className="num whitespace-nowrap px-3 py-2.5 text-end font-medium">
                        <bdi dir="ltr">{formatAccountSignedPaisa(row.runningPaisa)}</bdi>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-center">
                        <Button type="button" size="sm" onClick={() => setModalEntry(row.entry)}>
                          {t('common.view')}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-line bg-row-total font-semibold text-ink">
                    <td colSpan={3} className="px-3 py-2.5">
                      {t('accounts.closingBalance')}
                    </td>
                    <td className="num whitespace-nowrap px-3 py-2.5 text-end">
                      <bdi dir="ltr">{formatPaisa(statementData.periodDrPaisa)}</bdi>
                    </td>
                    <td className="num whitespace-nowrap px-3 py-2.5 text-end">
                      <bdi dir="ltr">{formatPaisa(statementData.periodCrPaisa)}</bdi>
                    </td>
                    <td className="num whitespace-nowrap px-3 py-2.5 text-end">
                      <bdi dir="ltr">{formatAccountSignedPaisa(statementData.closingPaisa)}</bdi>
                    </td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>
      </Panel>

      <JournalVoucherModal
        entry={modalEntry}
        accounts={accounts}
        contactName={modalEntry?.contactId ? contactNameById.get(modalEntry.contactId) : undefined}
        open={Boolean(modalEntry)}
        onOpenChange={(open) => {
          if (!open) setModalEntry(null);
        }}
      />
    </div>
  );
}
