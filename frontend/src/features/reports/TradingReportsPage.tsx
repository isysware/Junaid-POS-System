import * as React from 'react';
import { useTranslation } from 'react-i18next';
import {
  composeLedgerNarration,
  computeProfitAndLoss,
  formatPaisa,
  type AccountWithBalance,
  type Contact,
  type JournalEntry,
  type SettlementRecord,
  type TradeDocument,
} from '@shared/index';
import { erpService } from '@/services/erpService';
import type { ExportColumnDef, ReportExportPayload } from '@/lib/reportExport';
import { useAppStore } from '@/store/useAppStore';
import { PageHeader } from '@/components/common/PageHeader';
import { Panel } from '@/components/common/Panel';
import { DateRangeFilter } from '@/components/common/DateRangeFilter';
import { ReportExportBar } from '@/components/common/ReportExportBar';
import { TradeDocumentModal } from '@/features/trade/TradeDocumentModal';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';

export interface TradingReportsPageProps {
  kind: 'profit' | 'salesSummary' | 'purchaseSummary' | 'recovery' | 'expenseDetail' | 'customerList';
}

export function TradingReportsPage({ kind }: TradingReportsPageProps) {
  const { t, i18n } = useTranslation();
  const isUrdu = i18n.language === 'ur';
  const settings = useAppStore((s) => s.settings);
  const businessDate = settings?.businessDate ?? new Date().toISOString().slice(0, 10);

  const [accounts, setAccounts] = React.useState<AccountWithBalance[]>([]);
  const [journals, setJournals] = React.useState<JournalEntry[]>([]);
  const [contacts, setContacts] = React.useState<Contact[]>([]);
  const [saleDocs, setSaleDocs] = React.useState<TradeDocument[]>([]);
  const [purchaseDocs, setPurchaseDocs] = React.useState<TradeDocument[]>([]);
  const [settlements, setSettlements] = React.useState<SettlementRecord[]>([]);
  const [loading, setLoading] = React.useState(true);

  const [from, setFrom] = React.useState(businessDate);
  const [to, setTo] = React.useState(businessDate);
  const [search, setSearch] = React.useState('');
  const [contactFilter, setContactFilter] = React.useState('');
  const [saleTypeFilter, setSaleTypeFilter] = React.useState('');
  const [payAccountFilter, setPayAccountFilter] = React.useState('');
  const [expenseAccountCode, setExpenseAccountCode] = React.useState('');
  const [selectedExpenseCode, setSelectedExpenseCode] = React.useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = React.useState<TradeDocument | null>(null);
  const savedDirRef = React.useRef<{ from: string; to: string; search: string } | null>(null);

  React.useEffect(() => {
    setFrom(businessDate);
    setTo(businessDate);
    setSearch('');
    setContactFilter('');
    setSaleTypeFilter('');
    setPayAccountFilter('');
    setExpenseAccountCode('');
    setSelectedExpenseCode(null);
  }, [kind, businessDate]);

  React.useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      erpService.listAccounts(),
      erpService.listJournalEntries(),
      erpService.listContacts(),
      erpService.listTradeDocuments('sale'),
      erpService.listTradeDocuments('purchase'),
      erpService.listSettlementRecords(),
    ])
      .then(([accRes, jRes, cRes, sRes, pRes, stRes]) => {
        if (!active) return;
        if (accRes.ok) setAccounts(accRes.data);
        if (jRes.ok) setJournals(jRes.data);
        if (cRes.ok) setContacts(cRes.data);
        if (sRes.ok) setSaleDocs(sRes.data);
        if (pRes.ok) setPurchaseDocs(pRes.data);
        if (stRes.ok) setSettlements(stRes.data);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const invalidDateRange = Boolean(kind !== 'customerList' && from && to && from > to);

  const contactById = React.useMemo(() => {
    const map = new Map<string, Contact>();
    contacts.forEach((c) => map.set(c.id, c));
    return map;
  }, [contacts]);

  const cashBankAccounts = React.useMemo(
    () => accounts.filter((a) => a.isCashBank),
    [accounts],
  );
  const cashBankCodes = React.useMemo(
    () => new Set(cashBankAccounts.map((a) => a.code)),
    [cashBankAccounts],
  );
  const expenseAccounts = React.useMemo(
    () => accounts.filter((a) => a.type === 'Expense'),
    [accounts],
  );

  // 1) Profit & Loss (accrual)
  const pnlReport = React.useMemo(
    () =>
      invalidDateRange
        ? null
        : computeProfitAndLoss(accounts, journals, from || undefined, to || undefined),
    [accounts, journals, from, to, invalidDateRange],
  );

  const pnlRows = React.useMemo(() => {
    if (!pnlReport) return [];
    const items: Array<{ label: string; amountPaisa: number; bold?: boolean }> = [
      { label: t('reports.retailSalesNet'), amountPaisa: pnlReport.retailSalesPaisa },
      { label: t('reports.wholesaleSalesNet'), amountPaisa: pnlReport.wholesaleSalesPaisa },
      { label: t('reports.netSales'), amountPaisa: pnlReport.netSalesPaisa, bold: true },
      { label: t('reports.cogsLine'), amountPaisa: -pnlReport.cogsPaisa },
      { label: t('reports.grossProfit'), amountPaisa: pnlReport.grossProfitPaisa, bold: true },
      { label: t('reports.otherOperatingIncome'), amountPaisa: pnlReport.otherOperatingIncomePaisa },
      ...pnlReport.operatingExpenseLines
        .filter((e) => e.code !== '6000')
        .map((e) => ({ label: e.name, amountPaisa: -e.amountPaisa })),
      ...pnlReport.operatingExpenseLines
        .filter((e) => e.code === '6000')
        .map((e) => ({ label: t('reports.generalOperatingExpenses'), amountPaisa: -e.amountPaisa })),
      { label: t('reports.totalOperatingExpenses'), amountPaisa: -pnlReport.operatingExpensesPaisa, bold: true },
      { label: t('reports.operatingProfit'), amountPaisa: pnlReport.operatingProfitPaisa, bold: true },
      { label: t('reports.nonOperatingIncome'), amountPaisa: pnlReport.nonOperatingIncomePaisa },
      { label: t('reports.financeCosts'), amountPaisa: -pnlReport.financeCostsPaisa },
      { label: t('accounts.netProfitLoss'), amountPaisa: pnlReport.netProfitPaisa, bold: true },
    ];
    return items;
  }, [pnlReport, t]);

  // 2) Sale Summary & Stock Purchase
  const tradeDocs = React.useMemo(() => {
    if (invalidDateRange) return [];
    const list = kind === 'salesSummary' ? saleDocs : purchaseDocs;
    const q = search.trim().toLowerCase();
    const endDate = to || businessDate;

    return list
      .filter((d) => {
        if (d.isOpening) return false;
        if (from && d.date < from) return false;
        if (to && d.date > to) return false;
        if (contactFilter && d.contactId !== contactFilter) return false;
        if (kind === 'salesSummary' && saleTypeFilter && d.saleType !== saleTypeFilter) return false;
        if (q) {
          const c = contactById.get(d.contactId);
          const text = `${d.ref} ${c?.name ?? ''} ${c?.nameUr ?? ''} ${d.printName ?? ''}`.toLowerCase();
          if (!text.includes(q)) return false;
        }
        return true;
      })
      .map((d) => {
        const linkedSettlements = settlements.filter(
          (s) =>
            s.docId === d.id &&
            s.date <= endDate &&
            (s.kind === 'Receipt' || s.kind === 'Payment'),
        );
        const settlementPaid = linkedSettlements.reduce((acc, s) => acc + s.amountPaisa, 0);
        // Walk-in cash sales record no customer SettlementRecord; include direct paidPaisa when paid on date <= endDate
        const directWalkinPaid =
          !d.contactId && d.kind === 'sale' && d.date <= endDate ? d.paidPaisa : 0;
        const paidThroughEndDate = settlementPaid > 0 ? settlementPaid : directWalkinPaid;
        return { doc: d, paidThroughEndDate };
      })
      .sort((a, b) => b.doc.date.localeCompare(a.doc.date) || b.doc.ref.localeCompare(a.doc.ref));
  }, [invalidDateRange, kind, saleDocs, purchaseDocs, search, to, businessDate, from, contactFilter, saleTypeFilter, contactById, settlements]);

  // 3) Cash Recovery (actual cash & bank receipts against sales/counter cash; excludes advances & set-off)
  const recoveryRows = React.useMemo(() => {
    if (kind !== 'recovery' || invalidDateRange) return [];
    const saleDocIds = new Set(saleDocs.map((d) => d.id));
    const q = search.trim().toLowerCase();

    const buckets = new Map<
      string,
      {
        key: string;
        name: string;
        address: string;
        phone: string;
        counterCashPaisa: number;
        creditRecoveryPaisa: number;
        cashPaisa: number;
        bankPaisa: number;
      }
    >();

    const ensureBucket = (key: string, contact?: Contact | null) => {
      let existing = buckets.get(key);
      if (!existing) {
        existing = {
          key,
          name: contact ? (isUrdu && contact.nameUr ? contact.nameUr : contact.name) : t('sale.walkIn'),
          address: contact?.address ?? '—',
          phone: contact?.phone ?? '—',
          counterCashPaisa: 0,
          creditRecoveryPaisa: 0,
          cashPaisa: 0,
          bankPaisa: 0,
        };
        buckets.set(key, existing);
      }
      return existing;
    };

    // Walk-in counter sales paid directly
    for (const d of saleDocs) {
      if (d.isOpening || d.contactId || d.paidPaisa <= 0) continue;
      if (from && d.date < from) continue;
      if (to && d.date > to) continue;
      if (!cashBankCodes.has(d.paymentAccountCode)) continue;
      if (payAccountFilter && d.paymentAccountCode !== payAccountFilter) continue;
      if (contactFilter) continue;
      const b = ensureBucket('__COUNTER__', null);
      b.counterCashPaisa += d.paidPaisa;
      if (d.paymentAccountCode === '1000') b.cashPaisa += d.paidPaisa;
      else b.bankPaisa += d.paidPaisa;
    }

    // Registered customer sale payments / invoice recoveries (from settlements excluding advances)
    for (const s of settlements) {
      if (s.kind !== 'Receipt' || s.allocationKind === 'advance') continue;
      if (!s.docId || !saleDocIds.has(s.docId)) continue;
      if (from && s.date < from) continue;
      if (to && s.date > to) continue;
      if (!cashBankCodes.has(s.accountCode)) continue;
      if (payAccountFilter && s.accountCode !== payAccountFilter) continue;
      if (contactFilter && s.contactId !== contactFilter) continue;

      const c = contactById.get(s.contactId) ?? null;
      const doc = saleDocs.find((d) => d.id === s.docId);
      const isDirectCheckout = doc && doc.date === s.date && doc.ref === s.ref;
      const b = ensureBucket(s.contactId || '__COUNTER__', c);
      if (isDirectCheckout) b.counterCashPaisa += s.amountPaisa;
      else b.creditRecoveryPaisa += s.amountPaisa;
      if (s.accountCode === '1000') b.cashPaisa += s.amountPaisa;
      else b.bankPaisa += s.amountPaisa;
    }

    return Array.from(buckets.values()).filter((r) => {
      if (r.cashPaisa + r.bankPaisa <= 0) return false;
      if (q && !`${r.name} ${r.address} ${r.phone}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [kind, invalidDateRange, saleDocs, settlements, from, to, search, cashBankCodes, payAccountFilter, contactFilter, contactById, isUrdu, t]);

  // 4) Expenses Detail (Directory -> Statement)
  const expenseLines = React.useMemo(() => {
    if (kind !== 'expenseDetail' || invalidDateRange) return [];
    const q = search.trim().toLowerCase();
    return journals
      .filter((j) => (!from || j.date >= from) && (!to || j.date <= to))
      .slice()
      .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt))
      .flatMap((j) =>
        j.lines
          .filter((l) => {
            const acc = accounts.find((a) => a.code === l.accountCode && a.type === 'Expense');
            if (!acc) return false;
            if (selectedExpenseCode && acc.code !== selectedExpenseCode) return false;
            if (!selectedExpenseCode && expenseAccountCode && acc.code !== expenseAccountCode) return false;
            if (q && !`${j.ref} ${j.desc} ${l.note ?? ''} ${acc.code} ${acc.name}`.toLowerCase().includes(q)) {
              return false;
            }
            return true;
          })
          .map((l) => {
            const acc = accounts.find((a) => a.code === l.accountCode)!;
            const payNames = Array.from(
              new Set(
                j.lines
                  .filter((pl) => cashBankCodes.has(pl.accountCode) && pl.creditPaisa > 0)
                  .map((pl) => accounts.find((a) => a.code === pl.accountCode)?.name ?? pl.accountCode),
              ),
            );
            return {
              id: `${j.id}_${l.accountCode}_${l.debitPaisa}_${l.creditPaisa}`,
              date: j.date,
              ref: j.ref,
              accountCode: acc.code,
              accountName: acc.name,
              description: composeLedgerNarration(j.desc, l.note),
              paymentAccount: payNames.join(', ') || t('reports.accrualNonCash'),
              debitPaisa: l.debitPaisa,
              creditPaisa: l.creditPaisa,
              netPaisa: l.debitPaisa - l.creditPaisa,
            };
          }),
      );
  }, [kind, invalidDateRange, journals, accounts, from, to, selectedExpenseCode, expenseAccountCode, search, cashBankCodes, t]);

  const expenseDirectoryRows = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return expenseAccounts
      .filter(
        (a) =>
          (!expenseAccountCode || a.code === expenseAccountCode) &&
          (!q || `${a.code} ${a.name}`.toLowerCase().includes(q)),
      )
      .map((acc) => {
        const lines = expenseLines.filter((l) => l.accountCode === acc.code);
        const debitPaisa = lines.reduce((s, x) => s + x.debitPaisa, 0);
        const creditPaisa = lines.reduce((s, x) => s + x.creditPaisa, 0);
        return { account: acc, debitPaisa, creditPaisa, netPaisa: debitPaisa - creditPaisa };
      });
  }, [expenseAccounts, expenseAccountCode, search, expenseLines]);

  // 5) Customer List (current customer master)
  const customerListRows = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return contacts.filter((c) => {
      if (!c.isCustomer) return false;
      if (contactFilter && c.id !== contactFilter) return false;
      if (q && !`${c.code} ${c.name} ${c.nameUr} ${c.phone} ${c.address}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [contacts, contactFilter, search]);

  const routeKey =
    kind === 'profit'
      ? 'profit'
      : kind === 'salesSummary'
        ? 'salesReport24'
        : kind === 'purchaseSummary'
          ? 'purchaseReport24'
          : kind === 'recovery'
            ? 'recovery24'
            : kind === 'expenseDetail'
              ? 'expenseDetail24'
              : 'customerList24';
  const title = t(`routes.${routeKey}`);

  function buildExportPayload(): ReportExportPayload {
    const businessName = settings?.businessName ?? 'iSysware ERP';
    const periodLabel =
      kind === 'customerList'
        ? t('reports.currentMaster')
        : `${from || t('reports.allHistory')} — ${to || businessDate}`;

    if (kind === 'profit') {
      const cols: ExportColumnDef[] = [
        { label: t('reports.statementLine'), kind: 'text' },
        { label: t('payments.amount'), kind: 'currency', align: 'right' },
      ];
      return {
        title,
        businessName,
        periodLabel,
        filterSummary: t('reports.accrualSubtitle'),
        filenameBase: 'Profit_And_Loss',
        sections: [
          {
            columns: cols,
            rows: pnlRows.map((r) => [
              { text: r.label },
              { text: formatPaisa(r.amountPaisa), numeric: r.amountPaisa / 100 },
            ]),
          },
        ],
      };
    }

    if (kind === 'salesSummary' || kind === 'purchaseSummary') {
      const cols: ExportColumnDef[] = [
        { label: t('reports.sourceInvoiceRef'), kind: 'text' },
        { label: t('common.date'), kind: 'text' },
        { label: t('common.contact'), kind: 'text' },
        { label: t('accounts.entryType'), kind: 'text' },
        { label: t('reports.invoiceTotal'), kind: 'currency', align: 'right' },
        { label: t('reports.paidThroughEnd'), kind: 'currency', align: 'right' },
      ];
      const totalInv = tradeDocs.reduce((a, x) => a + x.doc.totalPaisa, 0);
      const totalPaid = tradeDocs.reduce((a, x) => a + x.paidThroughEndDate, 0);
      return {
        title,
        businessName,
        periodLabel,
        filterSummary: [saleTypeFilter, search].filter(Boolean).join(' | ') || t('reports.allRecords'),
        filenameBase: kind === 'salesSummary' ? 'Sale_Summary' : 'Stock_Purchase_Summary',
        sections: [
          {
            columns: cols,
            rows: tradeDocs.map(({ doc, paidThroughEndDate }) => {
              const c = contactById.get(doc.contactId);
              const name = c ? (isUrdu && c.nameUr ? c.nameUr : c.name) : doc.printName || t('sale.walkIn');
              return [
                { text: doc.ref },
                { text: doc.date },
                { text: name },
                { text: doc.saleType || t('routes.purchase') },
                { text: formatPaisa(doc.totalPaisa), numeric: doc.totalPaisa / 100 },
                { text: formatPaisa(paidThroughEndDate), numeric: paidThroughEndDate / 100 },
              ];
            }),
            totals: [
              { text: t('common.total') },
              { text: '' },
              { text: '' },
              { text: '' },
              { text: formatPaisa(totalInv), numeric: totalInv / 100 },
              { text: formatPaisa(totalPaid), numeric: totalPaid / 100 },
            ],
          },
        ],
      };
    }

    if (kind === 'recovery') {
      const cols: ExportColumnDef[] = [
        { label: t('reports.nameBusiness'), kind: 'text' },
        { label: t('contacts.address'), kind: 'text' },
        { label: t('contacts.phone'), kind: 'text' },
        { label: t('reports.counterCash'), kind: 'currency', align: 'right' },
        { label: t('reports.creditRecovery'), kind: 'currency', align: 'right' },
        { label: t('reports.cashReceived'), kind: 'currency', align: 'right' },
        { label: t('reports.bankReceived'), kind: 'currency', align: 'right' },
        { label: t('reports.totalAmount'), kind: 'currency', align: 'right' },
      ];
      const totCounter = recoveryRows.reduce((a, r) => a + r.counterCashPaisa, 0);
      const totCredit = recoveryRows.reduce((a, r) => a + r.creditRecoveryPaisa, 0);
      const totCash = recoveryRows.reduce((a, r) => a + r.cashPaisa, 0);
      const totBank = recoveryRows.reduce((a, r) => a + r.bankPaisa, 0);
      return {
        title,
        businessName,
        periodLabel,
        filterSummary: search || t('reports.allRecords'),
        filenameBase: 'Cash_Recovery',
        sections: [
          {
            columns: cols,
            rows: recoveryRows.map((r) => [
              { text: r.name },
              { text: r.address },
              { text: r.phone },
              { text: formatPaisa(r.counterCashPaisa), numeric: r.counterCashPaisa / 100 },
              { text: formatPaisa(r.creditRecoveryPaisa), numeric: r.creditRecoveryPaisa / 100 },
              { text: formatPaisa(r.cashPaisa), numeric: r.cashPaisa / 100 },
              { text: formatPaisa(r.bankPaisa), numeric: r.bankPaisa / 100 },
              { text: formatPaisa(r.cashPaisa + r.bankPaisa), numeric: (r.cashPaisa + r.bankPaisa) / 100 },
            ]),
            totals: [
              { text: t('common.total') },
              { text: '' },
              { text: '' },
              { text: formatPaisa(totCounter), numeric: totCounter / 100 },
              { text: formatPaisa(totCredit), numeric: totCredit / 100 },
              { text: formatPaisa(totCash), numeric: totCash / 100 },
              { text: formatPaisa(totBank), numeric: totBank / 100 },
              { text: formatPaisa(totCash + totBank), numeric: (totCash + totBank) / 100 },
            ],
          },
        ],
      };
    }

    if (kind === 'expenseDetail') {
      if (!selectedExpenseCode) {
        const cols: ExportColumnDef[] = [
          { label: t('accounts.accountCode'), kind: 'text' },
          { label: t('accounts.accountName'), kind: 'text' },
          { label: t('accounts.debit'), kind: 'currency', align: 'right' },
          { label: t('accounts.credit'), kind: 'currency', align: 'right' },
          { label: t('reports.netExpense'), kind: 'currency', align: 'right' },
        ];
        const td = expenseDirectoryRows.reduce((a, r) => a + r.debitPaisa, 0);
        const tc = expenseDirectoryRows.reduce((a, r) => a + r.creditPaisa, 0);
        return {
          title,
          businessName,
          periodLabel,
          filterSummary: search || t('reports.allRecords'),
          filenameBase: 'Expenses_Directory',
          sections: [
            {
              columns: cols,
              rows: expenseDirectoryRows.map((r) => [
                { text: r.account.code },
                { text: r.account.name },
                { text: formatPaisa(r.debitPaisa), numeric: r.debitPaisa / 100 },
                { text: formatPaisa(r.creditPaisa), numeric: r.creditPaisa / 100 },
                { text: formatPaisa(r.netPaisa), numeric: r.netPaisa / 100 },
              ]),
              totals: [
                { text: t('common.total') },
                { text: '' },
                { text: formatPaisa(td), numeric: td / 100 },
                { text: formatPaisa(tc), numeric: tc / 100 },
                { text: formatPaisa(td - tc), numeric: (td - tc) / 100 },
              ],
            },
          ],
        };
      }
      const cols: ExportColumnDef[] = [
        { label: t('accounts.accountCode'), kind: 'text' },
        { label: t('common.date'), kind: 'text' },
        { label: t('accounts.accountName'), kind: 'text' },
        { label: t('accounts.narration'), kind: 'text' },
        { label: t('purchase.paymentAccount'), kind: 'text' },
        { label: t('accounts.debit'), kind: 'currency', align: 'right' },
        { label: t('accounts.credit'), kind: 'currency', align: 'right' },
        { label: t('accounts.voucherRef'), kind: 'text' },
      ];
      const td = expenseLines.reduce((a, r) => a + r.debitPaisa, 0);
      const tc = expenseLines.reduce((a, r) => a + r.creditPaisa, 0);
      return {
        title: `${title} - ${selectedExpenseCode}`,
        businessName,
        periodLabel,
        filterSummary: selectedExpenseCode,
        filenameBase: `Expenses_${selectedExpenseCode}`,
        sections: [
          {
            columns: cols,
            rows: expenseLines.map((r) => [
              { text: r.accountCode },
              { text: r.date },
              { text: r.accountName },
              { text: r.description },
              { text: r.paymentAccount },
              { text: formatPaisa(r.debitPaisa), numeric: r.debitPaisa / 100 },
              { text: formatPaisa(r.creditPaisa), numeric: r.creditPaisa / 100 },
              { text: r.ref },
            ]),
            totals: [
              { text: t('common.total') },
              { text: '' },
              { text: '' },
              { text: '' },
              { text: '' },
              { text: formatPaisa(td), numeric: td / 100 },
              { text: formatPaisa(tc), numeric: tc / 100 },
              { text: '' },
            ],
          },
        ],
      };
    }

    const cols: ExportColumnDef[] = [
      { label: t('reports.nameBusiness'), kind: 'text' },
      { label: t('contacts.address'), kind: 'text' },
      { label: t('contacts.phone'), kind: 'text' },
    ];
    return {
      title,
      businessName,
      periodLabel,
      filterSummary: search || t('reports.allRecords'),
      filenameBase: 'Customer_List',
      sections: [
        {
          columns: cols,
          rows: customerListRows.map((c) => [
            { text: `${c.code} · ${isUrdu && c.nameUr ? c.nameUr : c.name}` },
            { text: c.address || '—' },
            { text: c.phone || '—' },
          ]),
        },
      ],
    };
  }

  return (
    <div>
      <PageHeader
        title={title}
        subtitle={
          kind === 'profit'
            ? t('reports.accrualSubtitle')
            : kind === 'recovery'
              ? t('reports.cashRecoverySubtitle')
              : kind === 'customerList'
                ? t('reports.currentMaster')
                : t(`routeSummaries.${routeKey}`)
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {kind === 'expenseDetail' && selectedExpenseCode ? (
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setSelectedExpenseCode(null);
                  if (savedDirRef.current) {
                    setFrom(savedDirRef.current.from);
                    setTo(savedDirRef.current.to);
                    setSearch(savedDirRef.current.search);
                  }
                }}
              >
                {t('reports.backToList')}
              </Button>
            ) : null}
            <ReportExportBar buildPayload={buildExportPayload} disabled={invalidDateRange} />
          </div>
        }
      />

      <Panel title={selectedExpenseCode ? `${selectedExpenseCode} · ${expenseAccounts.find((a) => a.code === selectedExpenseCode)?.name ?? ''}` : title}>
        <div className="space-y-4">
          {kind === 'profit' ? (
            <div className="flex flex-wrap items-end gap-4">
              <div className="grid min-w-[150px] gap-1.5">
                <Label>{t('common.from')}</Label>
                <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
              </div>
              <div className="grid min-w-[150px] gap-1.5">
                <Label>{t('common.to')}</Label>
                <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
              </div>
              <div className="flex items-center gap-2">
                <Button type="button" onClick={() => { setFrom(businessDate); setTo(businessDate); }}>
                  {t('common.today')}
                </Button>
                <Button type="button" onClick={() => { setFrom(businessDate); setTo(businessDate); }}>
                  {t('common.resetFilters')}
                </Button>
              </div>
            </div>
          ) : kind === 'customerList' ? (
            <div className="flex flex-wrap items-end gap-4">
              <div className="grid min-w-[200px] gap-1.5">
                <Label>{t('sale.customer')}</Label>
                <Select value={contactFilter} onChange={(e) => setContactFilter(e.target.value)}>
                  <option value="">{t('reports.allRecords')}</option>
                  {contacts.filter((c) => c.isCustomer).map((c) => (
                    <option key={c.id} value={c.id}>
                      {`${c.code} · ${isUrdu && c.nameUr ? c.nameUr : c.name}`}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="grid w-full min-w-[200px] sm:w-[250px] gap-1.5">
                <Label>{t('common.search')}</Label>
                <Input value={search} placeholder={t('common.searchPlaceholder')} onChange={(e) => setSearch(e.target.value)} />
              </div>
              <div className="flex items-center gap-2">
                <Button type="button" onClick={() => { setContactFilter(''); setSearch(''); }}>
                  {t('common.resetFilters')}
                </Button>
              </div>
            </div>
          ) : (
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
                setFrom(businessDate);
                setTo(businessDate);
                setSearch('');
                setContactFilter('');
                setSaleTypeFilter('');
                setPayAccountFilter('');
                setExpenseAccountCode('');
              }}
              extraControls={
                <>
                  {kind === 'salesSummary' || kind === 'purchaseSummary' || kind === 'recovery' ? (
                    <div className="grid min-w-[185px] gap-1.5">
                      <Label>{t('common.contact')}</Label>
                      <Select value={contactFilter} onChange={(e) => setContactFilter(e.target.value)}>
                        <option value="">{t('reports.allRecords')}</option>
                        {contacts
                          .filter((c) => (kind === 'purchaseSummary' ? c.isSupplier : c.isCustomer))
                          .map((c) => (
                            <option key={c.id} value={c.id}>
                              {`${c.code} · ${isUrdu && c.nameUr ? c.nameUr : c.name}`}
                            </option>
                          ))}
                      </Select>
                    </div>
                  ) : null}
                  {kind === 'salesSummary' ? (
                    <div className="grid min-w-[135px] gap-1.5">
                      <Label>{t('sale.priceType')}</Label>
                      <Select value={saleTypeFilter} onChange={(e) => setSaleTypeFilter(e.target.value)}>
                        <option value="">{t('reports.allRecords')}</option>
                        <option value="Retail">{t('sale.retail')}</option>
                        <option value="Wholesale">{t('sale.wholesale')}</option>
                      </Select>
                    </div>
                  ) : null}
                  {kind === 'recovery' ? (
                    <div className="grid min-w-[175px] gap-1.5">
                      <Label>{t('purchase.paymentAccount')}</Label>
                      <Select value={payAccountFilter} onChange={(e) => setPayAccountFilter(e.target.value)}>
                        <option value="">{t('reports.allRecords')}</option>
                        {cashBankAccounts.map((a) => (
                          <option key={a.code} value={a.code}>
                            {`${a.code} · ${a.name}`}
                          </option>
                        ))}
                      </Select>
                    </div>
                  ) : null}
                  {kind === 'expenseDetail' && !selectedExpenseCode ? (
                    <div className="grid min-w-[185px] gap-1.5">
                      <Label>{t('payments.expenseAccount')}</Label>
                      <Select value={expenseAccountCode} onChange={(e) => setExpenseAccountCode(e.target.value)}>
                        <option value="">{t('reports.allRecords')}</option>
                        {expenseAccounts.map((a) => (
                          <option key={a.code} value={a.code}>
                            {`${a.code} · ${a.name}`}
                          </option>
                        ))}
                      </Select>
                    </div>
                  ) : null}
                </>
              }
            />
          )}

          {invalidDateRange ? (
            <div className="rounded-[6px] border border-danger/30 bg-[#fef2f2] p-3 text-[13px] font-medium text-danger">
              {t('reports.invalidDateRange')}
            </div>
          ) : loading ? (
            <div className="py-10 text-center text-[13px] text-muted">{t('common.loading')}</div>
          ) : kind === 'profit' ? (
            <div className="thin-scroll overflow-x-auto rounded-[6px] border border-line">
              <table className="w-full border-collapse text-[13px]">
                <thead>
                  <tr className="bg-table-head text-table-head-text">
                    <th className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">{t('reports.statementLine')}</th>
                    <th className="num whitespace-nowrap px-3 py-2.5 text-end font-semibold">{t('payments.amount')}</th>
                  </tr>
                </thead>
                <tbody>
                  {pnlRows.map((row, idx) => (
                    <tr
                      key={idx}
                      className={`border-t border-line-soft ${row.bold ? 'bg-row-total font-semibold text-ink' : 'even:bg-row-alt'}`}
                    >
                      <td className="px-3 py-2.5">{row.label}</td>
                      <td className="num whitespace-nowrap px-3 py-2.5 text-end">
                        <bdi dir="ltr">{formatPaisa(row.amountPaisa)}</bdi>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : kind === 'salesSummary' || kind === 'purchaseSummary' ? (
            <div className="thin-scroll overflow-x-auto rounded-[6px] border border-line">
              <table className="w-full border-collapse text-[12.5px]">
                <thead>
                  <tr className="bg-table-head text-table-head-text">
                    <th className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">{t('reports.sourceInvoiceRef')}</th>
                    <th className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">{t('common.date')}</th>
                    <th className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">{t('common.contact')}</th>
                    <th className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">{t('accounts.entryType')}</th>
                    <th className="num whitespace-nowrap px-3 py-2.5 text-end font-semibold">{t('reports.invoiceTotal')}</th>
                    <th className="num whitespace-nowrap px-3 py-2.5 text-end font-semibold">{t('reports.paidThroughEnd')}</th>
                    <th className="whitespace-nowrap px-3 py-2.5 text-center font-semibold">{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {tradeDocs.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-3 py-6 text-center text-muted">{t('common.noRecords')}</td>
                    </tr>
                  ) : (
                    tradeDocs.map(({ doc, paidThroughEndDate }) => {
                      const c = contactById.get(doc.contactId);
                      const name = c ? (isUrdu && c.nameUr ? c.nameUr : c.name) : doc.printName || t('sale.walkIn');
                      return (
                        <tr key={doc.id} className="border-t border-line-soft even:bg-row-alt hover:bg-brand-tint/50">
                          <td className="whitespace-nowrap px-3 py-2.5 font-medium text-ink"><bdi className="num-ltr">{doc.ref}</bdi></td>
                          <td className="num whitespace-nowrap px-3 py-2.5"><bdi dir="ltr">{doc.date}</bdi></td>
                          <td className="px-3 py-2.5">{name}</td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-muted">{doc.saleType ? t(`sale.${doc.saleType.toLowerCase()}`) : t('routes.purchase')}</td>
                          <td className="num whitespace-nowrap px-3 py-2.5 text-end"><bdi dir="ltr">{formatPaisa(doc.totalPaisa)}</bdi></td>
                          <td className="num whitespace-nowrap px-3 py-2.5 text-end"><bdi dir="ltr">{formatPaisa(paidThroughEndDate)}</bdi></td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-center">
                            <Button type="button" size="sm" onClick={() => setPreviewDoc(doc)}>
                              {t('common.view')}
                            </Button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
                <tfoot>
                  <tr className="border-t border-line bg-row-total font-semibold text-ink">
                    <td colSpan={4} className="px-3 py-2.5">{t('common.total')}</td>
                    <td className="num whitespace-nowrap px-3 py-2.5 text-end">
                      <bdi dir="ltr">{formatPaisa(tradeDocs.reduce((a, x) => a + x.doc.totalPaisa, 0))}</bdi>
                    </td>
                    <td className="num whitespace-nowrap px-3 py-2.5 text-end">
                      <bdi dir="ltr">{formatPaisa(tradeDocs.reduce((a, x) => a + x.paidThroughEndDate, 0))}</bdi>
                    </td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          ) : kind === 'recovery' ? (
            <div className="thin-scroll overflow-x-auto rounded-[6px] border border-line">
              <table className="w-full border-collapse text-[12.5px]">
                <thead>
                  <tr className="bg-table-head text-table-head-text">
                    <th className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">{t('reports.nameBusiness')}</th>
                    <th className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">{t('contacts.address')}</th>
                    <th className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">{t('contacts.phone')}</th>
                    <th className="num whitespace-nowrap px-3 py-2.5 text-end font-semibold">{t('reports.counterCash')}</th>
                    <th className="num whitespace-nowrap px-3 py-2.5 text-end font-semibold">{t('reports.creditRecovery')}</th>
                    <th className="num whitespace-nowrap px-3 py-2.5 text-end font-semibold">{t('reports.cashReceived')}</th>
                    <th className="num whitespace-nowrap px-3 py-2.5 text-end font-semibold">{t('reports.bankReceived')}</th>
                    <th className="num whitespace-nowrap px-3 py-2.5 text-end font-semibold">{t('reports.totalAmount')}</th>
                  </tr>
                </thead>
                <tbody>
                  {recoveryRows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-3 py-6 text-center text-muted">{t('common.noRecords')}</td>
                    </tr>
                  ) : (
                    recoveryRows.map((r) => (
                      <tr key={r.key} className="border-t border-line-soft even:bg-row-alt hover:bg-brand-tint/50">
                        <td className="px-3 py-2.5 font-medium text-ink">{r.name}</td>
                        <td className="px-3 py-2.5 text-muted">{r.address}</td>
                        <td className="whitespace-nowrap px-3 py-2.5"><bdi className="num-ltr">{r.phone}</bdi></td>
                        <td className="num whitespace-nowrap px-3 py-2.5 text-end"><bdi dir="ltr">{formatPaisa(r.counterCashPaisa)}</bdi></td>
                        <td className="num whitespace-nowrap px-3 py-2.5 text-end"><bdi dir="ltr">{formatPaisa(r.creditRecoveryPaisa)}</bdi></td>
                        <td className="num whitespace-nowrap px-3 py-2.5 text-end"><bdi dir="ltr">{formatPaisa(r.cashPaisa)}</bdi></td>
                        <td className="num whitespace-nowrap px-3 py-2.5 text-end"><bdi dir="ltr">{formatPaisa(r.bankPaisa)}</bdi></td>
                        <td className="num whitespace-nowrap px-3 py-2.5 text-end font-semibold"><bdi dir="ltr">{formatPaisa(r.cashPaisa + r.bankPaisa)}</bdi></td>
                      </tr>
                    ))
                  )}
                </tbody>
                <tfoot>
                  <tr className="border-t border-line bg-row-total font-semibold text-ink">
                    <td colSpan={3} className="px-3 py-2.5">{t('common.total')}</td>
                    <td className="num whitespace-nowrap px-3 py-2.5 text-end">
                      <bdi dir="ltr">{formatPaisa(recoveryRows.reduce((a, r) => a + r.counterCashPaisa, 0))}</bdi>
                    </td>
                    <td className="num whitespace-nowrap px-3 py-2.5 text-end">
                      <bdi dir="ltr">{formatPaisa(recoveryRows.reduce((a, r) => a + r.creditRecoveryPaisa, 0))}</bdi>
                    </td>
                    <td className="num whitespace-nowrap px-3 py-2.5 text-end">
                      <bdi dir="ltr">{formatPaisa(recoveryRows.reduce((a, r) => a + r.cashPaisa, 0))}</bdi>
                    </td>
                    <td className="num whitespace-nowrap px-3 py-2.5 text-end">
                      <bdi dir="ltr">{formatPaisa(recoveryRows.reduce((a, r) => a + r.bankPaisa, 0))}</bdi>
                    </td>
                    <td className="num whitespace-nowrap px-3 py-2.5 text-end">
                      <bdi dir="ltr">{formatPaisa(recoveryRows.reduce((a, r) => a + r.cashPaisa + r.bankPaisa, 0))}</bdi>
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          ) : kind === 'expenseDetail' && !selectedExpenseCode ? (
            <div className="thin-scroll overflow-x-auto rounded-[6px] border border-line">
              <table className="w-full border-collapse text-[12.5px]">
                <thead>
                  <tr className="bg-table-head text-table-head-text">
                    <th className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">{t('accounts.accountCode')}</th>
                    <th className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">{t('accounts.accountName')}</th>
                    <th className="num whitespace-nowrap px-3 py-2.5 text-end font-semibold">{t('accounts.debit')}</th>
                    <th className="num whitespace-nowrap px-3 py-2.5 text-end font-semibold">{t('accounts.credit')}</th>
                    <th className="num whitespace-nowrap px-3 py-2.5 text-end font-semibold">{t('reports.netExpense')}</th>
                    <th className="whitespace-nowrap px-3 py-2.5 text-center font-semibold">{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {expenseDirectoryRows.map((r) => (
                    <tr key={r.account.code} className="border-t border-line-soft even:bg-row-alt hover:bg-brand-tint/50">
                      <td className="whitespace-nowrap px-3 py-2.5 font-medium text-ink"><bdi className="num-ltr">{r.account.code}</bdi></td>
                      <td className="px-3 py-2.5">{r.account.name}</td>
                      <td className="num whitespace-nowrap px-3 py-2.5 text-end"><bdi dir="ltr">{formatPaisa(r.debitPaisa)}</bdi></td>
                      <td className="num whitespace-nowrap px-3 py-2.5 text-end"><bdi dir="ltr">{formatPaisa(r.creditPaisa)}</bdi></td>
                      <td className="num whitespace-nowrap px-3 py-2.5 text-end font-semibold"><bdi dir="ltr">{formatPaisa(r.netPaisa)}</bdi></td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-center">
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => {
                            savedDirRef.current = { from, to, search };
                            setSelectedExpenseCode(r.account.code);
                          }}
                        >
                          {t('accounts.openLedgerBtn')}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-line bg-row-total font-semibold text-ink">
                    <td colSpan={2} className="px-3 py-2.5">{t('common.total')}</td>
                    <td className="num whitespace-nowrap px-3 py-2.5 text-end">
                      <bdi dir="ltr">{formatPaisa(expenseDirectoryRows.reduce((a, r) => a + r.debitPaisa, 0))}</bdi>
                    </td>
                    <td className="num whitespace-nowrap px-3 py-2.5 text-end">
                      <bdi dir="ltr">{formatPaisa(expenseDirectoryRows.reduce((a, r) => a + r.creditPaisa, 0))}</bdi>
                    </td>
                    <td className="num whitespace-nowrap px-3 py-2.5 text-end">
                      <bdi dir="ltr">{formatPaisa(expenseDirectoryRows.reduce((a, r) => a + r.netPaisa, 0))}</bdi>
                    </td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          ) : kind === 'expenseDetail' ? (
            <div className="thin-scroll overflow-x-auto rounded-[6px] border border-line">
              <table className="w-full border-collapse text-[12.5px]">
                <thead>
                  <tr className="bg-table-head text-table-head-text">
                    <th className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">{t('accounts.accountCode')}</th>
                    <th className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">{t('common.date')}</th>
                    <th className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">{t('accounts.accountName')}</th>
                    <th className="px-3 py-2.5 text-start font-semibold">{t('accounts.narration')}</th>
                    <th className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">{t('purchase.paymentAccount')}</th>
                    <th className="num whitespace-nowrap px-3 py-2.5 text-end font-semibold">{t('accounts.debit')}</th>
                    <th className="num whitespace-nowrap px-3 py-2.5 text-end font-semibold">{t('accounts.credit')}</th>
                    <th className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">{t('accounts.voucherRef')}</th>
                  </tr>
                </thead>
                <tbody>
                  {expenseLines.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-3 py-6 text-center text-muted">{t('common.noRecords')}</td>
                    </tr>
                  ) : (
                    expenseLines.map((r) => (
                      <tr key={r.id} className="border-t border-line-soft even:bg-row-alt hover:bg-brand-tint/50">
                        <td className="whitespace-nowrap px-3 py-2.5 font-medium text-ink"><bdi className="num-ltr">{r.accountCode}</bdi></td>
                        <td className="num whitespace-nowrap px-3 py-2.5"><bdi dir="ltr">{r.date}</bdi></td>
                        <td className="px-3 py-2.5">{r.accountName}</td>
                        <td className="px-3 py-2.5">{r.description}</td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-muted">{r.paymentAccount}</td>
                        <td className="num whitespace-nowrap px-3 py-2.5 text-end"><bdi dir="ltr">{formatPaisa(r.debitPaisa)}</bdi></td>
                        <td className="num whitespace-nowrap px-3 py-2.5 text-end"><bdi dir="ltr">{formatPaisa(r.creditPaisa)}</bdi></td>
                        <td className="whitespace-nowrap px-3 py-2.5 font-medium"><bdi className="num-ltr">{r.ref}</bdi></td>
                      </tr>
                    ))
                  )}
                </tbody>
                <tfoot>
                  <tr className="border-t border-line bg-row-total font-semibold text-ink">
                    <td colSpan={5} className="px-3 py-2.5">{t('common.total')}</td>
                    <td className="num whitespace-nowrap px-3 py-2.5 text-end">
                      <bdi dir="ltr">{formatPaisa(expenseLines.reduce((a, r) => a + r.debitPaisa, 0))}</bdi>
                    </td>
                    <td className="num whitespace-nowrap px-3 py-2.5 text-end">
                      <bdi dir="ltr">{formatPaisa(expenseLines.reduce((a, r) => a + r.creditPaisa, 0))}</bdi>
                    </td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          ) : (
            <div className="thin-scroll overflow-x-auto rounded-[6px] border border-line">
              <table className="w-full border-collapse text-[12.5px]">
                <thead>
                  <tr className="bg-table-head text-table-head-text">
                    <th className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">{t('reports.nameBusiness')}</th>
                    <th className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">{t('contacts.address')}</th>
                    <th className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">{t('contacts.phone')}</th>
                  </tr>
                </thead>
                <tbody>
                  {customerListRows.map((c) => (
                    <tr key={c.id} className="border-t border-line-soft even:bg-row-alt hover:bg-brand-tint/50">
                      <td className="px-3 py-2.5 font-medium text-ink">
                        <div>{isUrdu && c.nameUr ? c.nameUr : c.name}</div>
                        <div className="text-[11px] font-normal text-muted"><bdi dir="ltr">{c.code}</bdi></div>
                      </td>
                      <td className="px-3 py-2.5 text-muted">{c.address || '—'}</td>
                      <td className="whitespace-nowrap px-3 py-2.5"><bdi className="num-ltr">{c.phone || '—'}</bdi></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Panel>

      <TradeDocumentModal
        doc={previewDoc}
        contact={previewDoc?.contactId ? contactById.get(previewDoc.contactId) ?? null : null}
        accounts={accounts}
        open={Boolean(previewDoc)}
        onOpenChange={(open) => {
          if (!open) setPreviewDoc(null);
        }}
      />
    </div>
  );
}
