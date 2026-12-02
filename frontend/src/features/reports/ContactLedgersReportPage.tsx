import * as React from 'react';
import { useTranslation } from 'react-i18next';
import {
  computeContactPositionAtDate,
  formatPaisa,
  type AccountWithBalance,
  type Contact,
  type Employee,
  type JournalEntry,
  type SettlementRecord,
  type StaffSalaryAccrual,
  type TradeDocument,
} from '@shared/index';
import { erpService } from '@/services/erpService';
import {
  formatPositionPaisa,
  getPositionParts,
  type ExportColumnDef,
  type ReportExportPayload,
} from '@/lib/reportExport';
import { useAppStore } from '@/store/useAppStore';
import { PageHeader } from '@/components/common/PageHeader';
import { Panel } from '@/components/common/Panel';
import { DateRangeFilter } from '@/components/common/DateRangeFilter';
import { ReportExportBar } from '@/components/common/ReportExportBar';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Button } from '@/components/ui/button';

export interface ContactLedgersReportPageProps {
  role: 'client' | 'supplier' | 'party' | 'employee';
}

function controlCodesForRole(role: ContactLedgersReportPageProps['role']): string[] {
  if (role === 'client') return ['1100', '2010'];
  if (role === 'supplier') return ['2000', '1110'];
  if (role === 'employee') return ['1120', '2040'];
  return ['1100', '2000', '1110', '2010'];
}

function formatDocItemsSummary(doc: TradeDocument, isUrdu: boolean): string {
  return doc.lines
    .map((l) => {
      const name = isUrdu && l.productNameUr ? l.productNameUr : l.productName;
      const bonus = Number(l.baseBonusQty) > 0 ? ` (+${l.bonusEntryQty} ${l.entryUnit})` : '';
      return `${name} (${l.paidEntryQty} ${l.entryUnit}${bonus} × ${l.ratePerEnteredUnit})`;
    })
    .join('; ');
}

export function ContactLedgersReportPage({ role }: ContactLedgersReportPageProps) {
  const { t, i18n } = useTranslation();
  const isUrdu = i18n.language === 'ur';
  const settings = useAppStore((s) => s.settings);
  const businessDate = settings?.businessDate ?? new Date().toISOString().slice(0, 10);

  const [contacts, setContacts] = React.useState<Contact[]>([]);
  const [employees, setEmployees] = React.useState<Employee[]>([]);
  const [journals, setJournals] = React.useState<JournalEntry[]>([]);
  const [docs, setDocs] = React.useState<TradeDocument[]>([]);
  const [settlements, setSettlements] = React.useState<SettlementRecord[]>([]);
  const [accruals, setAccruals] = React.useState<StaffSalaryAccrual[]>([]);
  const [accounts, setAccounts] = React.useState<AccountWithBalance[]>([]);
  const [loading, setLoading] = React.useState(true);

  const [from, setFrom] = React.useState(businessDate);
  const [to, setTo] = React.useState(businessDate);
  const [search, setSearch] = React.useState('');
  const [entityFilter, setEntityFilter] = React.useState('');
  const [selectedEntityId, setSelectedEntityId] = React.useState<string | null>(null);
  const savedDirRef = React.useRef<{ from: string; to: string; search: string } | null>(null);

  React.useEffect(() => {
    setSelectedEntityId(null);
    setEntityFilter('');
    setSearch('');
    setFrom(businessDate);
    setTo(businessDate);
  }, [role, businessDate]);

  React.useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      erpService.listContacts(),
      erpService.listEmployees(),
      erpService.listJournalEntries(),
      erpService.listTradeDocuments('sale', { includeOpening: true }),
      erpService.listTradeDocuments('purchase', { includeOpening: true }),
      erpService.listSettlementRecords(),
      erpService.listSalaryAccruals(),
      erpService.listAccounts(),
    ])
      .then(([cRes, eRes, jRes, sDocRes, pDocRes, stRes, salRes, accRes]) => {
        if (!active) return;
        if (cRes.ok) setContacts(cRes.data);
        if (eRes.ok) setEmployees(eRes.data);
        if (jRes.ok) setJournals(jRes.data);
        setDocs([...(sDocRes.ok ? sDocRes.data : []), ...(pDocRes.ok ? pDocRes.data : [])]);
        if (stRes.ok) setSettlements(stRes.data);
        if (salRes.ok) setAccruals(salRes.data);
        if (accRes.ok) setAccounts(accRes.data);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const invalidDateRange = Boolean(from && to && from > to);
  const posLabels = React.useMemo(
    () => ({
      receivable: t('reports.receivable'),
      payable: t('reports.payable'),
      balanced: t('reports.balanced'),
    }),
    [t],
  );

  const accountNameByCode = React.useMemo(() => {
    const map = new Map<string, string>();
    accounts.forEach((a) => map.set(a.code, a.name));
    return map;
  }, [accounts]);

  const people = React.useMemo(() => {
    if (role === 'employee') {
      return employees.map((e) => ({
        id: e.id,
        code: e.code,
        name: e.name,
        nameUr: '',
        address: e.address,
        phone: e.phone,
        designation: e.designation,
      }));
    }
    return contacts
      .filter((c) => {
        if (role === 'party') return c.isCustomer && c.isSupplier;
        if (role === 'client') return c.isCustomer;
        return c.isSupplier;
      })
      .map((c) => ({
        id: c.id,
        code: c.code,
        name: c.name,
        nameUr: c.nameUr,
        address: c.address,
        phone: c.phone,
        designation: '',
      }));
  }, [role, employees, contacts]);

  const directoryRows = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return people
      .filter((p) => {
        if (entityFilter && p.id !== entityFilter) return false;
        if (q) {
          const text = `${p.code} ${p.name} ${p.nameUr} ${p.phone} ${p.address}`.toLowerCase();
          if (!text.includes(q)) return false;
        }
        return true;
      })
      .map((person) => ({
        person,
        ...computeContactPositionAtDate(person.id, journals, to || undefined, role),
      }));
  }, [people, entityFilter, search, journals, to, role]);

  const directoryTotals = React.useMemo(
    () =>
      directoryRows.reduce(
        (acc, r) => ({
          receivablePaisa: acc.receivablePaisa + r.receivablePaisa,
          payablePaisa: acc.payablePaisa + r.payablePaisa,
          netPositionPaisa: acc.netPositionPaisa + r.netPositionPaisa,
        }),
        { receivablePaisa: 0, payablePaisa: 0, netPositionPaisa: 0 },
      ),
    [directoryRows],
  );

  const selectedPerson = React.useMemo(
    () => people.find((p) => p.id === selectedEntityId) ?? null,
    [people, selectedEntityId],
  );

  const detailStatement = React.useMemo(() => {
    if (!selectedPerson || invalidDateRange) {
      return { openingPaisa: 0, closingPaisa: 0, periodDrPaisa: 0, periodCrPaisa: 0, rows: [] };
    }
    const codes = controlCodesForRole(role);
    const personDocs = docs.filter((d) => d.contactId === selectedPerson.id && (!to || d.date <= to));
    const sortedJournals = journals
      .filter(
        (j) =>
          j.contactId === selectedPerson.id &&
          (!to || j.date <= to) &&
          j.lines.some((l) => codes.includes(l.accountCode)),
      )
      .slice()
      .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));

    const mapped = sortedJournals.map((j) => {
      const dr = j.lines
        .filter((l) => codes.includes(l.accountCode))
        .reduce((acc, l) => acc + l.debitPaisa, 0);
      const cr = j.lines
        .filter((l) => codes.includes(l.accountCode))
        .reduce((acc, l) => acc + l.creditPaisa, 0);
      return { j, dr, cr };
    });

    const openingPaisa = mapped
      .filter((x) => Boolean(from && x.j.date < from))
      .reduce((acc, x) => acc + x.dr - x.cr, 0);

    let running = openingPaisa;
    let periodDrPaisa = 0;
    let periodCrPaisa = 0;
    const rows: Array<{
      id: string;
      date: string;
      ref: string;
      sourceRefs: string;
      description: string;
      debitPaisa: number;
      creditPaisa: number;
      runningPaisa: number;
    }> = [];

    for (const item of mapped.filter((x) => !from || x.j.date >= from)) {
      const { j, dr, cr } = item;
      running += dr - cr;
      periodDrPaisa += dr;
      periodCrPaisa += cr;

      const directDoc = personDocs.find((d) => d.id === j.sourceId || d.ref === j.ref);
      const retDoc = personDocs
        .flatMap((d) => d.returns.map((ret) => ({ doc: d, ret })))
        .find((x) => x.ret.returnRef === j.ref);
      const allocs = settlements.filter((s) => s.contactId === selectedPerson.id && s.ref === j.ref);
      const salAcc = accruals.find((a) => a.id === j.sourceId || a.ref === j.ref);

      const refs: string[] = [];
      const details: string[] = [];

      if (directDoc && (j.type === 'Invoice' || j.type === 'Purchase')) {
        refs.push(directDoc.ref);
        if (directDoc.isOpening) {
          details.push(t('opening.note'));
        } else if (directDoc.lines.length > 0) {
          details.push(formatDocItemsSummary(directDoc, isUrdu));
        }
        if (directDoc.note) details.push(directDoc.note);
      }
      if (retDoc) {
        refs.push(retDoc.doc.ref);
        if (retDoc.ret.reason) details.push(`${t('purchase.returnReason')}: ${retDoc.ret.reason}`);
      }
      if (salAcc) {
        refs.push(salAcc.ref);
        if (salAcc.note) details.push(salAcc.note);
      }
      for (const s of allocs) {
        const linkedDoc = docs.find((d) => d.id === s.docId);
        const linkedSal = accruals.find((a) => a.id === s.docId);
        const linkedRef = linkedDoc?.ref ?? linkedSal?.ref;
        if (linkedRef) {
          refs.push(linkedRef);
          details.push(`${linkedRef} · ${formatPaisa(s.amountPaisa)}`);
        } else {
          details.push(`${t('payments.advanceUnallocated')} · ${formatPaisa(s.amountPaisa)}`);
        }
      }
      const cashLines = j.lines.filter((l) =>
        accounts.some((a) => a.code === l.accountCode && a.isCashBank),
      );
      if (cashLines.length > 0) {
        const names = Array.from(
          new Set(cashLines.map((l) => accountNameByCode.get(l.accountCode) ?? l.accountCode)),
        );
        details.push(`${t('purchase.paymentAccount')}: ${names.join(', ')}`);
      }

      rows.push({
        id: j.id,
        date: j.date,
        ref: j.ref,
        sourceRefs: Array.from(new Set(refs)).join(', ') || '—',
        description: details.length > 0 ? `${j.desc} — ${details.join(' | ')}` : j.desc,
        debitPaisa: dr,
        creditPaisa: cr,
        runningPaisa: running,
      });
    }

    return {
      openingPaisa,
      closingPaisa: running,
      periodDrPaisa,
      periodCrPaisa,
      rows,
    };
  }, [
    selectedPerson,
    invalidDateRange,
    role,
    docs,
    to,
    journals,
    from,
    settlements,
    accruals,
    accounts,
    accountNameByCode,
    isUrdu,
    t,
  ]);

  const routeKey =
    role === 'client'
      ? 'clientLedger'
      : role === 'supplier'
        ? 'supplierLedger'
        : role === 'party'
          ? 'partyLedger'
          : 'employeeLedger24';
  const title = t(`routes.${routeKey}`);

  function openDetail(personId: string) {
    savedDirRef.current = { from, to, search };
    setFrom('');
    setTo(to || businessDate);
    setSearch('');
    setSelectedEntityId(personId);
  }

  function backToDirectory() {
    setSelectedEntityId(null);
    if (savedDirRef.current) {
      setFrom(savedDirRef.current.from);
      setTo(savedDirRef.current.to);
      setSearch(savedDirRef.current.search);
    }
  }

  function buildExportPayload(): ReportExportPayload {
    const businessName = settings?.businessName ?? 'iSysware ERP';
    const periodLabel = `${from || t('reports.allHistory')} — ${to || businessDate}`;
    if (!selectedPerson) {
      const cols: ExportColumnDef[] = [
        { label: t('reports.nameBusiness'), kind: 'text' },
        { label: t('contacts.address'), kind: 'text' },
        { label: t('contacts.phone'), kind: 'text' },
        { label: t('reports.receivable'), kind: 'currency', align: 'right' },
        { label: t('reports.payable'), kind: 'currency', align: 'right' },
        { label: t('reports.outstandingBalance'), kind: 'text', align: 'right' },
      ];
      return {
        title,
        businessName,
        periodLabel,
        filterSummary: search || t('reports.allRecords'),
        filenameBase: `${title.replace(/\s+/g, '_')}_Directory`,
        sections: [
          {
            columns: cols,
            rows: directoryRows.map((r) => [
              { text: `${r.person.code} · ${isUrdu && r.person.nameUr ? r.person.nameUr : r.person.name}` },
              { text: r.person.address || '—' },
              { text: r.person.phone || '—' },
              { text: formatPaisa(r.receivablePaisa), numeric: r.receivablePaisa / 100 },
              { text: formatPaisa(r.payablePaisa), numeric: r.payablePaisa / 100 },
              { text: formatPositionPaisa(r.netPositionPaisa, posLabels) },
            ]),
            totals: [
              { text: t('common.total') },
              { text: '' },
              { text: '' },
              { text: formatPaisa(directoryTotals.receivablePaisa), numeric: directoryTotals.receivablePaisa / 100 },
              { text: formatPaisa(directoryTotals.payablePaisa), numeric: directoryTotals.payablePaisa / 100 },
              { text: formatPositionPaisa(directoryTotals.netPositionPaisa, posLabels) },
            ],
          },
        ],
      };
    }

    const pos = computeContactPositionAtDate(selectedPerson.id, journals, to || undefined, role);
    const displayName = isUrdu && selectedPerson.nameUr ? selectedPerson.nameUr : selectedPerson.name;
    const summaryCols: ExportColumnDef[] = [
      { label: t('reports.nameBusiness'), kind: 'text' },
      { label: t('contacts.address'), kind: 'text' },
      { label: t('contacts.phone'), kind: 'text' },
      { label: t('reports.receivable'), kind: 'currency', align: 'right' },
      { label: t('reports.payable'), kind: 'currency', align: 'right' },
      { label: t('reports.outstandingBalance'), kind: 'text', align: 'right' },
    ];
    const txCols: ExportColumnDef[] = [
      { label: t('common.date'), kind: 'text' },
      { label: t('accounts.voucherRef'), kind: 'text' },
      { label: t('reports.sourceInvoiceRef'), kind: 'text' },
      { label: t('accounts.narration'), kind: 'text' },
      { label: t('accounts.debit'), kind: 'currency', align: 'right' },
      { label: t('accounts.credit'), kind: 'currency', align: 'right' },
      { label: t('accounts.runningBalance'), kind: 'text', align: 'right' },
    ];
    return {
      title: `${title} - ${displayName}`,
      businessName,
      periodLabel,
      filterSummary: displayName,
      filenameBase: `${title.replace(/\s+/g, '_')}_${selectedPerson.code}`,
      sections: [
        {
          columns: summaryCols,
          rows: [
            [
              { text: displayName },
              { text: selectedPerson.address || '—' },
              { text: selectedPerson.phone || '—' },
              { text: formatPaisa(pos.receivablePaisa), numeric: pos.receivablePaisa / 100 },
              { text: formatPaisa(pos.payablePaisa), numeric: pos.payablePaisa / 100 },
              { text: formatPositionPaisa(pos.netPositionPaisa, posLabels) },
            ],
          ],
        },
        {
          title: t('payments.transactionHistory'),
          columns: txCols,
          rows: [
            [
              { text: '—' },
              { text: '—' },
              { text: '—' },
              { text: t('accounts.balanceForward') },
              { text: formatPaisa(0), numeric: 0 },
              { text: formatPaisa(0), numeric: 0 },
              { text: formatPositionPaisa(detailStatement.openingPaisa, posLabels) },
            ],
            ...detailStatement.rows.map((r) => [
              { text: r.date },
              { text: r.ref },
              { text: r.sourceRefs },
              { text: r.description },
              { text: formatPaisa(r.debitPaisa), numeric: r.debitPaisa / 100 },
              { text: formatPaisa(r.creditPaisa), numeric: r.creditPaisa / 100 },
              { text: formatPositionPaisa(r.runningPaisa, posLabels) },
            ]),
          ],
          totals: [
            { text: t('common.total') },
            { text: '' },
            { text: '' },
            { text: t('accounts.closingBalance') },
            { text: formatPaisa(detailStatement.periodDrPaisa), numeric: detailStatement.periodDrPaisa / 100 },
            { text: formatPaisa(detailStatement.periodCrPaisa), numeric: detailStatement.periodCrPaisa / 100 },
            { text: formatPositionPaisa(detailStatement.closingPaisa, posLabels) },
          ],
        },
      ],
    };
  }

  return (
    <div>
      <PageHeader
        title={title}
        subtitle={selectedPerson ? t('reports.readOnlyLedgerSubtitle') : t('reports.selectLedgerPrompt')}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {selectedPerson ? (
              <Button type="button" size="sm" onClick={backToDirectory}>
                {t('reports.backToList')}
              </Button>
            ) : null}
            <ReportExportBar buildPayload={buildExportPayload} disabled={invalidDateRange} />
          </div>
        }
      />

      {!selectedPerson ? (
        <Panel title={title}>
          <div className="space-y-4">
            <DateRangeFilter
              from={from}
              to={to}
              search={search}
              asOfOnly
              onFromChange={setFrom}
              onToChange={setTo}
              onSearchChange={setSearch}
              onToday={() => {
                setFrom(businessDate);
                setTo(businessDate);
              }}
              onReset={() => {
                setFrom(businessDate);
                setTo(businessDate);
                setSearch('');
                setEntityFilter('');
              }}
              extraControls={
                <div className="grid min-w-[210px] gap-1.5">
                  <Label>{role === 'employee' ? t('reports.employee') : t('common.contact')}</Label>
                  <Select value={entityFilter} onChange={(e) => setEntityFilter(e.target.value)}>
                    <option value="">{t('reports.allRecords')}</option>
                    {people.map((p) => (
                      <option key={p.id} value={p.id}>
                        {`${p.code} · ${isUrdu && p.nameUr ? p.nameUr : p.name}`}
                      </option>
                    ))}
                  </Select>
                </div>
              }
            />

            {loading ? (
              <div className="py-10 text-center text-[13px] text-muted">{t('common.loading')}</div>
            ) : (
              <div className="thin-scroll overflow-x-auto rounded-[6px] border border-line">
                <table className="w-full border-collapse text-[12.5px]">
                  <thead>
                    <tr className="bg-table-head text-table-head-text">
                      <th className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">{t('reports.nameBusiness')}</th>
                      <th className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">{t('contacts.address')}</th>
                      <th className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">{t('contacts.phone')}</th>
                      <th className="num whitespace-nowrap px-3 py-2.5 text-end font-semibold">{t('reports.receivable')}</th>
                      <th className="num whitespace-nowrap px-3 py-2.5 text-end font-semibold">{t('reports.payable')}</th>
                      <th className="num whitespace-nowrap px-3 py-2.5 text-end font-semibold">{t('reports.outstandingBalance')}</th>
                      <th className="whitespace-nowrap px-3 py-2.5 text-center font-semibold">{t('common.actions')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {directoryRows.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-3 py-6 text-center text-muted">
                          {t('common.noRecords')}
                        </td>
                      </tr>
                    ) : (
                      directoryRows.map((row) => {
                        const posParts = getPositionParts(row.netPositionPaisa, posLabels);
                        return (
                          <tr
                            key={row.person.id}
                            className="border-t border-line-soft even:bg-row-alt hover:bg-brand-tint/60"
                          >
                            <td className="px-3 py-2.5 align-middle font-medium text-ink">
                              <div>{isUrdu && row.person.nameUr ? row.person.nameUr : row.person.name}</div>
                              <div className="text-[11px] font-normal text-muted">
                                <bdi dir="ltr">{row.person.code}</bdi>
                              </div>
                            </td>
                            <td className="px-3 py-2.5 align-middle text-muted">{row.person.address || '—'}</td>
                            <td className="whitespace-nowrap px-3 py-2.5 align-middle">
                              <bdi className="num-ltr">{row.person.phone || '—'}</bdi>
                            </td>
                            <td className="num whitespace-nowrap px-3 py-2.5 text-end align-middle">
                              <bdi dir="ltr">{formatPaisa(row.receivablePaisa)}</bdi>
                            </td>
                            <td className="num whitespace-nowrap px-3 py-2.5 text-end align-middle">
                              <bdi dir="ltr">{formatPaisa(row.payablePaisa)}</bdi>
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-end align-middle font-semibold">
                              <span className="inline-flex items-baseline justify-end gap-1.5">
                                <bdi className="num-ltr">{posParts.amountText}</bdi>
                                <span className="text-[11px] font-medium text-muted">
                                  {posParts.statusLabel}
                                </span>
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-center align-middle">
                              <Button
                                type="button"
                                size="sm"
                                onClick={() => openDetail(row.person.id)}
                              >
                                {t('accounts.openLedgerBtn')}
                              </Button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                  <tfoot>
                    {(() => {
                      const totParts = getPositionParts(directoryTotals.netPositionPaisa, posLabels);
                      return (
                        <tr className="border-t border-line bg-row-total font-semibold text-ink">
                          <td colSpan={3} className="px-3 py-2.5">{t('common.total')}</td>
                          <td className="num whitespace-nowrap px-3 py-2.5 text-end">
                            <bdi dir="ltr">{formatPaisa(directoryTotals.receivablePaisa)}</bdi>
                          </td>
                          <td className="num whitespace-nowrap px-3 py-2.5 text-end">
                            <bdi dir="ltr">{formatPaisa(directoryTotals.payablePaisa)}</bdi>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-end">
                            <span className="inline-flex items-baseline justify-end gap-1.5">
                              <bdi className="num-ltr">{totParts.amountText}</bdi>
                              <span className="text-[11px] font-medium text-muted">
                                {totParts.statusLabel}
                              </span>
                            </span>
                          </td>
                          <td />
                        </tr>
                      );
                    })()}
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        </Panel>
      ) : (
        <Panel
          padded
          title={`${selectedPerson.code} · ${isUrdu && selectedPerson.nameUr ? selectedPerson.nameUr : selectedPerson.name}`}
        >
          <div className="space-y-4">
            <DateRangeFilter
              from={from}
              to={to}
              search={search}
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
              }}
            />

            {(() => {
              const summaryPos = computeContactPositionAtDate(
                selectedPerson.id,
                journals,
                to || undefined,
                role,
              );
              const netParts = getPositionParts(summaryPos.netPositionPaisa, posLabels);
              return (
                <div className="grid gap-3 rounded-[7px] border border-line bg-brand-tint p-3.5 text-[12.5px] sm:grid-cols-2 lg:grid-cols-4">
                  <div className="min-w-0">
                    <div className="text-[11px] text-muted">{t('reports.nameBusiness')}</div>
                    <div className="truncate font-semibold text-ink">
                      {isUrdu && selectedPerson.nameUr ? selectedPerson.nameUr : selectedPerson.name}
                    </div>
                    <div className="text-[11.5px] text-muted">
                      <bdi className="num-ltr">{selectedPerson.phone || '—'}</bdi>
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-muted">{t('reports.receivable')}</div>
                    <div className="mt-0.5 font-semibold text-ink">
                      <bdi className="num-ltr">{formatPaisa(summaryPos.receivablePaisa)}</bdi>
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-muted">{t('reports.payable')}</div>
                    <div className="mt-0.5 font-semibold text-ink">
                      <bdi className="num-ltr">{formatPaisa(summaryPos.payablePaisa)}</bdi>
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-muted">{t('reports.outstandingBalance')}</div>
                    <div className="mt-0.5 flex flex-wrap items-baseline gap-1.5 font-semibold text-brand">
                      <bdi className="num-ltr">{netParts.amountText}</bdi>
                      <span className="text-[11.5px] font-medium text-muted">
                        {netParts.statusLabel}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })()}

            {invalidDateRange ? (
              <div className="rounded-[6px] border border-danger/30 bg-[#fef2f2] p-3 text-[13px] font-medium text-danger">
                {t('reports.invalidDateRange')}
              </div>
            ) : (
              <div className="thin-scroll overflow-x-auto rounded-[6px] border border-line">
                <table className="w-full border-collapse text-[12.5px]">
                  <thead>
                    <tr className="bg-table-head text-table-head-text">
                      <th className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">{t('common.date')}</th>
                      <th className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">{t('accounts.voucherRef')}</th>
                      <th className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">{t('reports.sourceInvoiceRef')}</th>
                      <th className="px-3 py-2.5 text-start font-semibold">{t('accounts.narration')}</th>
                      <th className="num whitespace-nowrap px-3 py-2.5 text-end font-semibold">{t('accounts.debit')}</th>
                      <th className="num whitespace-nowrap px-3 py-2.5 text-end font-semibold">{t('accounts.credit')}</th>
                      <th className="num whitespace-nowrap px-3 py-2.5 text-end font-semibold">{t('accounts.runningBalance')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(() => {
                      const openParts = getPositionParts(detailStatement.openingPaisa, posLabels);
                      return (
                        <tr className="border-t border-line-soft bg-brand-tint/60 font-medium text-ink">
                          <td className="whitespace-nowrap px-3 py-2.5">—</td>
                          <td className="whitespace-nowrap px-3 py-2.5">—</td>
                          <td className="whitespace-nowrap px-3 py-2.5">—</td>
                          <td className="px-3 py-2.5">{t('accounts.balanceForward')}</td>
                          <td className="num whitespace-nowrap px-3 py-2.5 text-end"><bdi dir="ltr">{formatPaisa(0)}</bdi></td>
                          <td className="num whitespace-nowrap px-3 py-2.5 text-end"><bdi dir="ltr">{formatPaisa(0)}</bdi></td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-end">
                            <span className="inline-flex items-baseline justify-end gap-1.5">
                              <bdi className="num-ltr">{openParts.amountText}</bdi>
                              <span className="text-[11px] font-medium text-muted">{openParts.statusLabel}</span>
                            </span>
                          </td>
                        </tr>
                      );
                    })()}
                    {detailStatement.rows
                      .filter(
                        (r) =>
                          !search.trim() ||
                          `${r.ref} ${r.sourceRefs} ${r.description}`
                            .toLowerCase()
                            .includes(search.trim().toLowerCase()),
                      )
                      .map((row) => {
                        const runParts = getPositionParts(row.runningPaisa, posLabels);
                        return (
                          <tr
                            key={row.id}
                            className="border-t border-line-soft even:bg-row-alt hover:bg-brand-tint/50"
                          >
                            <td className="num whitespace-nowrap px-3 py-2.5 align-top"><bdi dir="ltr">{row.date}</bdi></td>
                            <td className="whitespace-nowrap px-3 py-2.5 align-top font-medium text-ink">
                              <bdi className="num-ltr">{row.ref}</bdi>
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 align-top text-muted">
                              <bdi className="num-ltr">{row.sourceRefs}</bdi>
                            </td>
                            <td className="min-w-[200px] max-w-[420px] px-3 py-2.5 align-top whitespace-normal">
                              {row.description}
                            </td>
                            <td className="num whitespace-nowrap px-3 py-2.5 text-end align-top">
                              <bdi dir="ltr">{formatPaisa(row.debitPaisa)}</bdi>
                            </td>
                            <td className="num whitespace-nowrap px-3 py-2.5 text-end align-top">
                              <bdi dir="ltr">{formatPaisa(row.creditPaisa)}</bdi>
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-end align-top font-medium">
                              <span className="inline-flex items-baseline justify-end gap-1.5">
                                <bdi className="num-ltr">{runParts.amountText}</bdi>
                                <span className="text-[11px] font-medium text-muted">
                                  {runParts.statusLabel}
                                </span>
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                  <tfoot>
                    {(() => {
                      const closeParts = getPositionParts(detailStatement.closingPaisa, posLabels);
                      return (
                        <tr className="border-t border-line bg-row-total font-semibold text-ink">
                          <td colSpan={4} className="px-3 py-2.5">{t('accounts.closingBalance')}</td>
                          <td className="num whitespace-nowrap px-3 py-2.5 text-end">
                            <bdi dir="ltr">{formatPaisa(detailStatement.periodDrPaisa)}</bdi>
                          </td>
                          <td className="num whitespace-nowrap px-3 py-2.5 text-end">
                            <bdi dir="ltr">{formatPaisa(detailStatement.periodCrPaisa)}</bdi>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-end">
                            <span className="inline-flex items-baseline justify-end gap-1.5">
                              <bdi className="num-ltr">{closeParts.amountText}</bdi>
                              <span className="text-[11px] font-medium text-muted">
                                {closeParts.statusLabel}
                              </span>
                            </span>
                          </td>
                        </tr>
                      );
                    })()}
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        </Panel>
      )}
    </div>
  );
}
