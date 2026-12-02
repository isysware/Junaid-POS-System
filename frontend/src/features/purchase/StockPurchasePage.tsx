import * as React from 'react';
import Decimal from 'decimal.js';
import { useTranslation } from 'react-i18next';
import {
  computeTradeBillTotals,
  convertBaseRateToEntryRate,
  formatPaisa,
  fromMinorUnits,
  getCompatibleUnits,
  getUnitStep,
  isValidEntryQty,
  postPurchaseSchema,
  roundMoney,
  toMinorUnits,
  type AccountWithBalance,
  type Contact,
  type Product,
  type ProductStockSummary,
  type SupplierPurchaseReferencesPayload,
  type TradeDocument,
} from '@shared/index';
import { erpService } from '@/services/erpService';
import { getLocalIsoDate } from '@/lib/date';
import { createRequestId } from '@/lib/utils';
import { useAppStore } from '@/store/useAppStore';
import { PageHeader } from '@/components/common/PageHeader';
import { Panel } from '@/components/common/Panel';
import { FormField } from '@/components/common/FormField';
import { EditableGrid, type EditableGridColumn } from '@/components/common/EditableGrid';
import { SearchCombobox, SearchInputCombobox, type ComboboxOption } from '@/components/ui/combobox';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { PurchaseDocumentModal } from '@/features/purchase/PurchaseDocumentModal';

interface PurchaseDraftLine {
  rowKey: string;
  productId: string;
  entryUnit: string;
  ratePerEnteredUnit: string;
  paidQty: string;
  bonusQty: string;
  discountPct: string;
  discountAmount: string;
}

function safeDecimal(val: string, fallback = '0'): Decimal {
  try {
    const trimmed = String(val ?? '').trim();
    if (!trimmed) return new Decimal(fallback);
    const d = new Decimal(trimmed);
    return d.isFinite() ? d : new Decimal(fallback);
  } catch {
    return new Decimal(fallback);
  }
}

export function StockPurchasePage() {
  const { t, i18n } = useTranslation();
  const businessDate = useAppStore(
    (s) => s.settings?.businessDate ?? getLocalIsoDate(s.settings?.timezone),
  );
  const unitSettings = useAppStore((s) => s.unitSettings);
  const showToast = useAppStore((s) => s.showToast);
  const setUnsavedDraft = useAppStore((s) => s.setUnsavedDraft);
  const isUrdu = i18n.language === 'ur';

  const [contacts, setContacts] = React.useState<Contact[]>([]);
  const [purchaseDocs, setPurchaseDocs] = React.useState<TradeDocument[]>([]);
  const [products, setProducts] = React.useState<Product[]>([]);
  const [summaries, setSummaries] = React.useState<ProductStockSummary[]>([]);
  const [accounts, setAccounts] = React.useState<AccountWithBalance[]>([]);

  const [contactId, setContactId] = React.useState('');
  const [date, setDate] = React.useState(businessDate);
  const [supplierRef, setSupplierRef] = React.useState('');
  const [supplierRefsData, setSupplierRefsData] = React.useState<SupplierPurchaseReferencesPayload | null>(null);
  const supplierReqSeqRef = React.useRef(0);
  const [scanText, setScanText] = React.useState('');
  const [pickerProductId, setPickerProductId] = React.useState('');
  const [focusedProductId, setFocusedProductId] = React.useState('');
  const [lines, setLines] = React.useState<PurchaseDraftLine[]>([]);

  const [note, setNote] = React.useState('');
  const [billDiscountPct, setBillDiscountPct] = React.useState('0');
  const [charges, setCharges] = React.useState('0');
  const [paymentAccountCode, setPaymentAccountCode] = React.useState('1000');
  const [paidAmount, setPaidAmount] = React.useState('0');

  const [formError, setFormError] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [savedModalDoc, setSavedModalDoc] = React.useState<TradeDocument | null>(null);

  const loadSupplierReferences = React.useCallback(
    async (targetContactId: string, applySuggested: boolean) => {
      const reqSeq = ++supplierReqSeqRef.current;
      if (!targetContactId) {
        setSupplierRefsData(null);
        if (applySuggested) setSupplierRef('');
        return;
      }
      const res = await erpService.getSupplierPurchaseReferences(targetContactId);
      if (reqSeq !== supplierReqSeqRef.current) return;
      if (res.ok) {
        setSupplierRefsData(res.data);
        if (applySuggested) {
          setSupplierRef(res.data.suggestedRef);
        }
      } else {
        setSupplierRefsData(null);
        if (applySuggested) setSupplierRef('');
      }
    },
    [],
  );

  const supplierInvoiceOptions = React.useMemo<ComboboxOption[]>(() => {
    if (!contactId || !supplierRefsData) return [];
    const options: ComboboxOption[] = [
      {
        value: supplierRefsData.suggestedRef,
        label: supplierRefsData.suggestedRef,
        code: t('purchase.suggestedTag'),
        badge: t('purchase.systemRefTag'),
        badgeVariant: 'brand',
        meta: t('purchase.suggestedRefMeta'),
      },
    ];
    for (const entry of supplierRefsData.previousRefs) {
      options.push({
        value: entry.refValue,
        label: entry.refValue,
        code: entry.invoiceRef,
        badge:
          entry.refKind === 'external'
            ? t('purchase.externalUsedTag')
            : t('purchase.systemUsedTag'),
        badgeVariant: 'warn',
        meta: `${entry.date} · ${formatPaisa(entry.totalPaisa)}`,
      });
    }
    return options;
  }, [contactId, supplierRefsData, t]);

  const trimmedSupplierRef = supplierRef.trim();
  const isSuggestedExactMatch = Boolean(
    contactId &&
      supplierRefsData &&
      trimmedSupplierRef.toLowerCase() === supplierRefsData.suggestedRef.toLowerCase(),
  );
  const useAutoSupplierRef = Boolean(
    contactId && supplierRefsData && (trimmedSupplierRef === '' || isSuggestedExactMatch),
  );

  const duplicateRefEntry = React.useMemo(() => {
    if (!contactId || !supplierRefsData || !trimmedSupplierRef || useAutoSupplierRef) return null;
    const norm = trimmedSupplierRef.toLowerCase();
    return (
      supplierRefsData.previousRefs.find(
        (entry) => entry.refValue.trim().toLowerCase() === norm,
      ) ?? null
    );
  }, [contactId, supplierRefsData, trimmedSupplierRef, useAutoSupplierRef]);

  const duplicateSupplierDoc = React.useMemo(() => {
    if (!duplicateRefEntry) return null;
    return purchaseDocs.find((d) => d.id === duplicateRefEntry.docId) ?? null;
  }, [duplicateRefEntry, purchaseDocs]);

  const duplicateRefError = React.useMemo(() => {
    if (!duplicateRefEntry) return '';
    return t('purchase.duplicateSupplierRefDetail', {
      supplierRef: duplicateRefEntry.refValue,
      ref: duplicateRefEntry.invoiceRef,
      date: duplicateRefEntry.date,
    });
  }, [duplicateRefEntry, t]);

  const lineRateErrors = React.useMemo(() => {
    const map = new Map<string, 'negative' | 'zero'>();
    for (const line of lines) {
      const raw = line.ratePerEnteredUnit.trim();
      let rateDec: Decimal;
      try {
        rateDec = raw === '' ? new Decimal(0) : new Decimal(raw);
      } catch {
        map.set(line.rowKey, 'negative');
        continue;
      }
      if (!rateDec.isFinite() || rateDec.lt(0)) {
        map.set(line.rowKey, 'negative');
      } else if (safeDecimal(line.paidQty, '0').gt(0) && rateDec.lte(0)) {
        map.set(line.rowKey, 'zero');
      }
    }
    return map;
  }, [lines]);

  const liveRateError = React.useMemo(() => {
    for (const err of lineRateErrors.values()) {
      if (err === 'negative') return t('validation.invalidAmount');
    }
    for (const err of lineRateErrors.values()) {
      if (err === 'zero') return t('purchase.ratePositiveRequired');
    }
    return '';
  }, [lineRateErrors, t]);

  const visibleError = liveRateError || duplicateRefError || formError;

  const loadData = React.useCallback(async () => {
    const [conRes, docRes, prodRes, sumRes, accRes] = await Promise.all([
      erpService.listContacts('supplier'),
      erpService.listTradeDocuments('purchase', { includeOpening: false }),
      erpService.listProducts(),
      erpService.listProductStockSummaries(),
      erpService.listAccounts(),
    ]);
    if (conRes.ok) setContacts(conRes.data);
    if (docRes.ok) setPurchaseDocs(docRes.data);
    if (prodRes.ok) setProducts(prodRes.data);
    if (sumRes.ok) setSummaries(sumRes.data);
    if (accRes.ok) {
      const cashBank = accRes.data.filter((a) => a.isCashBank && a.active);
      setAccounts(cashBank);
      if (cashBank.length > 0 && !cashBank.some((a) => a.code === paymentAccountCode)) {
        setPaymentAccountCode(cashBank[0]!.code);
      }
    }
  }, [paymentAccountCode]);

  React.useEffect(() => {
    setDate(businessDate);
    void loadData();
  }, [businessDate, loadData]);

  React.useEffect(() => {
    setUnsavedDraft(lines.length > 0);
    return () => setUnsavedDraft(false);
  }, [lines.length, setUnsavedDraft]);

  const productMap = React.useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of products) map.set(p.id, p);
    return map;
  }, [products]);

  const summaryMap = React.useMemo(() => {
    const map = new Map<string, ProductStockSummary>();
    for (const s of summaries) map.set(s.productId, s);
    return map;
  }, [summaries]);

  const contactMap = React.useMemo(() => {
    const map = new Map<string, Contact>();
    for (const c of contacts) map.set(c.id, c);
    return map;
  }, [contacts]);

  const supplierOptions = React.useMemo<ComboboxOption[]>(() => {
    return contacts
      .filter((c) => c.active)
      .map((c) => ({
        value: c.id,
        label: isUrdu && c.nameUr ? `${c.nameUr} (${c.name})` : c.name,
        code: c.code,
        meta: c.phone || c.address || undefined,
      }));
  }, [contacts, isUrdu]);

  const productOptions = React.useMemo<ComboboxOption[]>(() => {
    return products
      .filter((p) => p.active)
      .map((p) => {
        const sum = summaryMap.get(p.id);
        return {
          value: p.id,
          label: isUrdu && p.nameUr ? `${p.nameUr} (${p.name})` : p.name,
          code: p.sku,
          meta: `${p.barcode} · ${sum?.onHandQty ?? '0'} ${p.unit} · PKR ${p.cost}`,
        };
      });
  }, [isUrdu, products, summaryMap]);

  const selectedSupplier = contactId ? (contactMap.get(contactId) ?? null) : null;

  const appendProductRow = React.useCallback((product: Product) => {
    setLines((prev) => [
      ...prev,
      {
        rowKey: createRequestId(),
        productId: product.id,
        entryUnit: product.unit,
        ratePerEnteredUnit: product.cost,
        paidQty: '1',
        bonusQty: '0',
        discountPct: '0',
        discountAmount: '0',
      },
    ]);
    setFocusedProductId(product.id);
    setFormError('');
  }, []);

  const handleScanSubmit = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const q = scanText.trim().toLowerCase();
    if (!q) return;

    const activeProducts = products.filter((p) => p.active);
    const exactMatch =
      activeProducts.find((p) => p.barcode.toLowerCase() === q || p.sku.toLowerCase() === q) ??
      activeProducts.find((p) => p.name.toLowerCase() === q || p.nameUr.toLowerCase() === q);
    if (exactMatch) {
      appendProductRow(exactMatch);
      setScanText('');
    }
  };

  const handlePickProduct = (nextProductId: string) => {
    const product = productMap.get(nextProductId);
    if (product) {
      appendProductRow(product);
    }
    setPickerProductId('');
  };

  const updateLine = (
    index: number,
    updater: (prev: PurchaseDraftLine, product: Product | undefined) => PurchaseDraftLine,
  ) => {
    setLines((prev) =>
      prev.map((row, idx) => (idx === index ? updater(row, productMap.get(row.productId)) : row)),
    );
    setFormError('');
  };

  const billTotals = React.useMemo(() => {
    const calcInput = lines.map((line) => {
      const qtyDec = safeDecimal(line.paidQty, '0');
      const rateDec = safeDecimal(line.ratePerEnteredUnit, '0');
      const discAmt = safeDecimal(line.discountAmount, '0');
      return {
        id: line.rowKey,
        paidQty: qtyDec.lt(0) ? 0 : qtyDec,
        ratePerEnteredUnit: rateDec.lt(0) ? 0 : rateDec,
        discountPaisa: Math.max(0, toMinorUnits(discAmt)),
      };
    });
    const bDisc = safeDecimal(billDiscountPct, '0');
    const chg = safeDecimal(charges, '0');
    return computeTradeBillTotals(
      calcInput,
      bDisc.lt(0) ? 0 : bDisc.gt(100) ? 100 : bDisc,
      chg.lt(0) ? 0 : chg,
    );
  }, [billDiscountPct, charges, lines]);

  const paidPaisaPreview = React.useMemo(() => {
    const p = safeDecimal(paidAmount, '0');
    return p.gt(0) ? toMinorUnits(p) : 0;
  }, [paidAmount]);

  const outstandingPreviewPaisa = Math.max(0, billTotals.invoiceTotalPaisa - paidPaisaPreview);

  const resetBill = () => {
    supplierReqSeqRef.current += 1;
    setContactId('');
    setDate(businessDate);
    setSupplierRef('');
    setSupplierRefsData(null);
    setScanText('');
    setPickerProductId('');
    setFocusedProductId('');
    setLines([]);
    setNote('');
    setBillDiscountPct('0');
    setCharges('0');
    setPaidAmount('0');
    setFormError('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!contactId) {
      setFormError(t('purchase.supplierRequired'));
      return;
    }
    if (duplicateRefError) {
      setFormError(duplicateRefError);
      return;
    }
    if (lines.length === 0) {
      setFormError(t('purchase.itemsRequired'));
      return;
    }

    if (liveRateError) {
      setFormError(liveRateError);
      return;
    }

    for (const line of lines) {
      if (
        !isValidEntryQty(line.paidQty, line.entryUnit, false) ||
        !isValidEntryQty(line.bonusQty || '0', line.entryUnit, true)
      ) {
        setFormError(t('validation.invalidMeasurePrecision'));
        return;
      }
    }

    const payload = {
      contactId,
      supplierRef: useAutoSupplierRef ? '' : trimmedSupplierRef,
      useAutoSupplierRef,
      date,
      paymentAccountCode,
      billDiscountPct: billDiscountPct.trim() || '0',
      charges: charges.trim() || '0',
      paidAmount: paidAmount.trim() || '0',
      note: note.trim(),
      items: lines.map((l) => ({
        productId: l.productId,
        entryUnit: l.entryUnit,
        paidQty: l.paidQty.trim(),
        bonusQty: l.bonusQty.trim() || '0',
        ratePerEnteredUnit: l.ratePerEnteredUnit.trim() || '0',
        discountPct: l.discountPct.trim() || '0',
        discountAmount: l.discountAmount.trim() || '0',
      })),
    };

    const parsed = postPurchaseSchema.safeParse(payload);
    if (!parsed.success) {
      setFormError(t(parsed.error.issues[0]?.message ?? 'purchase.invalidBill'));
      return;
    }

    setSubmitting(true);
    const res = await erpService.postPurchase(parsed.data, {
      requestId: createRequestId(),
    });
    setSubmitting(false);

    if (!res.ok) {
      setFormError(t(res.error.message));
      return;
    }

    showToast(t('purchase.savedSuccess', { ref: res.data.ref }), 'success');
    setSavedModalDoc(res.data);
    resetBill();
    await loadData();
  };

  const columns: Array<EditableGridColumn<PurchaseDraftLine>> = [
    {
      key: 'item',
      header: t('purchase.itemCol'),
      width: '20%',
      renderCell: (row) => {
        const product = productMap.get(row.productId);
        return (
          <div onClick={() => setFocusedProductId(row.productId)}>
            <div className="truncate font-medium text-ink">
              {product ? (isUrdu && product.nameUr ? product.nameUr : product.name) : row.productId}
            </div>
            {product ? (
              <div className="text-[11px] text-muted">
                <bdi dir="ltr">{product.sku}</bdi>
              </div>
            ) : null}
          </div>
        );
      },
      footer: t('common.total'),
    },
    {
      key: 'packing',
      header: t('purchase.packingCol'),
      width: '8%',
      renderCell: (row) => {
        const product = productMap.get(row.productId);
        return <span className="text-[11.5px] text-muted">{product?.packing || '-'}</span>;
      },
    },
    {
      key: 'rate',
      header: t('purchase.rateCol'),
      width: '13%',
      align: 'end',
      renderCell: (row, idx) => {
        const rateErr = lineRateErrors.get(row.rowKey);
        const rateInvalid = Boolean(rateErr);
        const errId = `purchase-rate-err-${row.rowKey}`;
        return (
          <div>
            <Input
              type="number"
              dir="ltr"
              step="0.01"
              min="0"
              aria-label={`${t('purchase.rateCol')} ${idx + 1}`}
              aria-invalid={rateInvalid}
              aria-describedby={rateInvalid ? errId : undefined}
              className={
                rateInvalid
                  ? 'border-danger ring-1 ring-danger/40 focus:border-danger focus:ring-danger/30'
                  : undefined
              }
              value={row.ratePerEnteredUnit}
              onFocus={() => setFocusedProductId(row.productId)}
              onChange={(e) => {
                const nextRate = e.target.value;
                setFormError('');
                updateLine(idx, (prev) => {
                  const gross = safeDecimal(prev.paidQty).mul(safeDecimal(nextRate));
                  const pct = safeDecimal(prev.discountPct);
                  const nextDiscAmt = pct.gt(0)
                    ? roundMoney(gross.mul(pct).div(100)).toFixed(2)
                    : prev.discountAmount;
                  return { ...prev, ratePerEnteredUnit: nextRate, discountAmount: nextDiscAmt };
                });
              }}
            />
            {rateErr ? (
              <div
                id={errId}
                className="mt-1 text-start text-[11px] font-medium leading-tight text-danger"
              >
                {rateErr === 'negative'
                  ? t('validation.invalidAmount')
                  : t('purchase.rateGreaterZeroShort')}
              </div>
            ) : null}
          </div>
        );
      },
    },
    {
      key: 'unitQty',
      header: t('purchase.unitCol'),
      width: '18%',
      renderCell: (row, idx) => {
        const product = productMap.get(row.productId);
        const compatibleUnits = product
          ? getCompatibleUnits(product.unit, unitSettings?.enabledUnits, product.packRatios)
          : [row.entryUnit];

        return (
          <div className="flex items-center gap-1">
            <Select
              value={row.entryUnit}
              className="w-[84px] shrink-0 px-1.5 text-[11.5px]"
              onChange={(e) => {
                const nextUnit = e.target.value;
                updateLine(idx, (prev, prod) => {
                  const convertedRate = prod
                    ? convertBaseRateToEntryRate(
                        prod.unit,
                        prod.cost,
                        nextUnit,
                        prod.packRatios,
                      )
                    : null;
                  const nextRate = convertedRate
                    ? convertedRate.toFixed(2)
                    : prev.ratePerEnteredUnit;
                  const gross = safeDecimal(prev.paidQty).mul(safeDecimal(nextRate));
                  const pct = safeDecimal(prev.discountPct);
                  const nextDiscAmt = pct.gt(0)
                    ? roundMoney(gross.mul(pct).div(100)).toFixed(2)
                    : '0';
                  return {
                    ...prev,
                    entryUnit: nextUnit,
                    ratePerEnteredUnit: nextRate,
                    discountAmount: nextDiscAmt,
                  };
                });
              }}
            >
              {compatibleUnits.map((u) => (
                <option key={u} value={u}>
                  {t(`units.names.${u}`, { defaultValue: u })}
                </option>
              ))}
            </Select>
            <Input
              type="number"
              dir="ltr"
              min="0"
              step={getUnitStep(row.entryUnit)}
              value={row.paidQty}
              onFocus={() => setFocusedProductId(row.productId)}
              onChange={(e) => {
                const nextQty = e.target.value;
                updateLine(idx, (prev) => {
                  const gross = safeDecimal(nextQty).mul(safeDecimal(prev.ratePerEnteredUnit));
                  const pct = safeDecimal(prev.discountPct);
                  const nextDiscAmt = pct.gt(0)
                    ? roundMoney(gross.mul(pct).div(100)).toFixed(2)
                    : prev.discountAmount;
                  return { ...prev, paidQty: nextQty, discountAmount: nextDiscAmt };
                });
              }}
            />
          </div>
        );
      },
    },
    {
      key: 'gross',
      header: t('purchase.grossCol'),
      width: '10%',
      align: 'end',
      renderCell: (_row, idx) => (
        <span className="num">
          <bdi dir="ltr">{formatPaisa(billTotals.lines[idx]?.grossPaisa ?? 0)}</bdi>
        </span>
      ),
      footer: <bdi dir="ltr">{formatPaisa(billTotals.grossTotalPaisa)}</bdi>,
    },
    {
      key: 'discPct',
      header: t('purchase.discPctCol'),
      width: '8%',
      align: 'end',
      renderCell: (row, idx) => (
        <Input
          type="number"
          dir="ltr"
          min="0"
          max="100"
          step="0.01"
          value={row.discountPct}
          onChange={(e) => {
            const nextPct = e.target.value;
            updateLine(idx, (prev) => {
              const gross = safeDecimal(prev.paidQty).mul(safeDecimal(prev.ratePerEnteredUnit));
              const nextAmt = roundMoney(gross.mul(safeDecimal(nextPct)).div(100)).toFixed(2);
              return { ...prev, discountPct: nextPct, discountAmount: nextAmt };
            });
          }}
        />
      ),
    },
    {
      key: 'discAmt',
      header: t('purchase.discAmtCol'),
      width: '10%',
      align: 'end',
      renderCell: (row, idx) => (
        <Input
          type="number"
          dir="ltr"
          min="0"
          step="0.01"
          value={row.discountAmount}
          onChange={(e) => {
            const nextAmt = e.target.value;
            updateLine(idx, (prev) => {
              const gross = safeDecimal(prev.paidQty).mul(safeDecimal(prev.ratePerEnteredUnit));
              const nextPct = gross.gt(0)
                ? roundMoney(safeDecimal(nextAmt).div(gross).mul(100)).toFixed(2)
                : '0';
              return { ...prev, discountAmount: nextAmt, discountPct: nextPct };
            });
          }}
        />
      ),
      footer: <bdi dir="ltr">{formatPaisa(billTotals.itemDiscountTotalPaisa)}</bdi>,
    },
    {
      key: 'bonus',
      header: t('purchase.bonusCol'),
      width: '7%',
      align: 'end',
      renderCell: (row, idx) => (
        <Input
          type="number"
          dir="ltr"
          min="0"
          step={getUnitStep(row.entryUnit)}
          value={row.bonusQty}
          onChange={(e) => {
            const nextBonus = e.target.value;
            updateLine(idx, (prev) => ({ ...prev, bonusQty: nextBonus }));
          }}
        />
      ),
    },
    {
      key: 'total',
      header: t('purchase.totalCol'),
      width: '11%',
      align: 'end',
      renderCell: (_row, idx) => (
        <span className="num font-semibold text-navy">
          <bdi dir="ltr">{formatPaisa(billTotals.lines[idx]?.netBeforeBillPaisa ?? 0)}</bdi>
        </span>
      ),
      footer: <bdi dir="ltr">{formatPaisa(billTotals.subtotalPaisa)}</bdi>,
    },
  ];

  const focusedProduct = focusedProductId ? (productMap.get(focusedProductId) ?? null) : null;
  const focusedSummary = focusedProductId ? (summaryMap.get(focusedProductId) ?? null) : null;

  return (
    <div>
      <PageHeader
        title={t('purchase.title')}
        subtitle={t('purchase.subtitle')}
        actions={
          <Button type="button" onClick={resetBill}>
            {t('purchase.newBill')}
          </Button>
        }
      />

      <form noValidate onSubmit={handleSave}>
        <Panel>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-12">
            <FormField label={t('purchase.supplier')} required className="min-w-0 lg:col-span-4">
              <SearchCombobox
                options={supplierOptions}
                value={contactId}
                onChange={(v) => {
                  const changed = v !== contactId;
                  setContactId(v);
                  setFormError('');
                  if (changed) {
                    setSupplierRef('');
                    void loadSupplierReferences(v, true);
                  }
                }}
                placeholder={t('purchase.selectSupplier')}
                emptyText={t('common.noRecords')}
                ariaLabel={t('purchase.supplier')}
              />
            </FormField>

            <FormField label={t('purchase.invoiceNo')} className="min-w-0 lg:col-span-2">
              <Input type="text" readOnly value={t('purchase.autoNumber')} />
            </FormField>

            <FormField label={t('purchase.date')} required className="min-w-0 lg:col-span-3">
              <Input
                type="date"
                max={businessDate}
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </FormField>

            <FormField
              label={t('purchase.supplierRef')}
              htmlFor="purchase-supplier-ref"
              className="min-w-0 lg:col-span-3"
            >
              <SearchInputCombobox
                id="purchase-supplier-ref"
                options={supplierInvoiceOptions}
                value={supplierRef}
                onChange={(val) => {
                  setSupplierRef(val);
                  setFormError('');
                }}
                placeholder={t('purchase.supplierRefPlaceholder')}
                emptyText={
                  contactId
                    ? t('purchase.noSupplierRefs')
                    : t('purchase.selectSupplierForRefs')
                }
                customHintText={
                  contactId && !useAutoSupplierRef && !duplicateRefEntry
                    ? (query) => t('purchase.useNewSupplierRef', { value: query })
                    : undefined
                }
                activeBadge={isSuggestedExactMatch ? t('purchase.systemBadge') : undefined}
                selectOnAutoFocus={isSuggestedExactMatch}
                invalid={Boolean(duplicateRefEntry)}
                ariaLabel={t('purchase.supplierRef')}
                ariaDescribedBy={duplicateRefEntry ? 'purchase-supplier-ref-err' : undefined}
                clearLabel={t('purchase.clearRef')}
                toggleLabel={t('purchase.toggleRefs')}
                forceLtr
              />
              {duplicateRefEntry ? (
                <div
                  id="purchase-supplier-ref-err"
                  className="mt-1 flex flex-wrap items-center justify-between gap-1 text-[11px] font-medium leading-tight text-danger"
                >
                  <span>
                    {t('purchase.duplicateSupplierRefShort', {
                      ref: duplicateRefEntry.invoiceRef,
                    })}
                  </span>
                  {duplicateSupplierDoc ? (
                    <button
                      type="button"
                      onClick={() => setSavedModalDoc(duplicateSupplierDoc)}
                      className="underline hover:text-brand-hover"
                    >
                      {t('purchase.viewInvoice')} ({duplicateRefEntry.invoiceRef})
                    </button>
                  ) : null}
                </div>
              ) : contactId && supplierRefsData ? (
                <div className="mt-1 text-[11px] leading-tight text-muted">
                  {useAutoSupplierRef
                    ? t('purchase.autoRefActiveHint')
                    : t('purchase.externalRefActiveHint')}
                </div>
              ) : null}
            </FormField>

            {selectedSupplier ? (
              <div className="flex flex-wrap items-center gap-4 text-[12px] text-muted md:col-span-2 lg:col-span-12">
                <span>
                  {t('purchase.phone')}:{' '}
                  <strong className="text-ink">
                    <bdi dir="ltr">{selectedSupplier.phone || '-'}</bdi>
                  </strong>
                </span>
                <span>
                  {t('purchase.address')}:{' '}
                  <strong className="text-ink">{selectedSupplier.address || '-'}</strong>
                </span>
              </div>
            ) : null}
          </div>

          <div className="mt-4 grid gap-3 border-t border-line pt-3.5 md:grid-cols-2">
            <FormField label={t('purchase.scanPlaceholder')}>
              <Input
                type="text"
                value={scanText}
                onChange={(e) => setScanText(e.target.value)}
                onKeyDown={handleScanSubmit}
                placeholder={t('purchase.scanPlaceholder')}
              />
            </FormField>

            <FormField label={t('purchase.addItemLabel')}>
              <SearchCombobox
                options={productOptions}
                value={pickerProductId}
                onChange={handlePickProduct}
                placeholder={t('purchase.selectProductPlaceholder')}
                emptyText={t('common.noRecords')}
                ariaLabel={t('purchase.addItemLabel')}
              />
            </FormField>
          </div>
        </Panel>

        <Panel>
          <EditableGrid
            columns={columns}
            rows={lines}
            getRowKey={(r) => r.rowKey}
            onRemoveRow={(idx) =>
              setLines((prev) => prev.filter((_, itemIdx) => itemIdx !== idx))
            }
            removeRowLabel={t('common.remove')}
            minHeightClass="min-h-[200px] max-h-[42vh]"
            tableMinWidthClass="min-w-[980px]"
          />

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[12px]">
            <div className="text-muted">
              {focusedProduct ? (
                <span>
                  <strong className="text-navy">
                    {isUrdu && focusedProduct.nameUr
                      ? focusedProduct.nameUr
                      : focusedProduct.name}
                  </strong>{' '}
                  · {t('purchase.availableStock')}:{' '}
                  <strong className="text-ink">
                    <bdi dir="ltr">
                      {focusedSummary?.onHandQty ?? '0'} {focusedProduct.unit}
                    </bdi>
                  </strong>{' '}
                  · {t('purchase.lastPurchaseRate')}:{' '}
                  <strong className="text-ink">
                    <bdi dir="ltr">
                      {focusedSummary?.lastPurchaseRate ?? focusedProduct.cost}
                    </bdi>
                  </strong>
                </span>
              ) : (
                <span>{t('purchase.itemsRequired')}</span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button type="button" onClick={resetBill}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" variant="primary" disabled={submitting}>
                {t('purchase.saveBill')}
              </Button>
            </div>
          </div>

          {visibleError ? (
            <div
              role="alert"
              className="mt-3 rounded-[5px] border border-[#f5c2c7] bg-[#fef2f2] px-3 py-2 text-[12.5px] font-medium text-danger"
            >
              {visibleError}
            </div>
          ) : null}
        </Panel>

        <Panel padded>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label={t('purchase.billDiscountPct')}>
                <Input
                  type="number"
                  dir="ltr"
                  min="0"
                  max="100"
                  step="0.01"
                  value={billDiscountPct}
                  onChange={(e) => setBillDiscountPct(e.target.value)}
                />
              </FormField>

              <FormField label={t('purchase.charges')}>
                <Input
                  type="number"
                  dir="ltr"
                  min="0"
                  step="0.01"
                  value={charges}
                  onChange={(e) => setCharges(e.target.value)}
                />
              </FormField>

              <FormField label={t('purchase.paymentAccount')}>
                <Select
                  value={paymentAccountCode}
                  onChange={(e) => setPaymentAccountCode(e.target.value)}
                >
                  {accounts.map((acc) => (
                    <option key={acc.code} value={acc.code}>
                      {acc.code} · {acc.name} ({formatPaisa(acc.balancePaisa)})
                    </option>
                  ))}
                </Select>
              </FormField>

              <FormField label={t('purchase.paidAmount')}>
                <div className="flex items-center gap-1.5">
                  <Input
                    type="number"
                    dir="ltr"
                    min="0"
                    step="0.01"
                    value={paidAmount}
                    onChange={(e) => setPaidAmount(e.target.value)}
                  />
                  <Button
                    type="button"
                    onClick={() =>
                      setPaidAmount(fromMinorUnits(billTotals.invoiceTotalPaisa).toFixed(2))
                    }
                  >
                    {t('purchase.fullPayment')}
                  </Button>
                </div>
              </FormField>

              <FormField label={t('purchase.billNote')} className="sm:col-span-2">
                <Input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={t('purchase.billNote')}
                />
              </FormField>
            </div>

            <div className="space-y-2 rounded-[7px] border border-line bg-brand-tint p-4 text-[13px] tabular-nums">
              <div className="flex justify-between">
                <span className="text-muted">{t('purchase.grossTotal')}</span>
                <span className="num">
                  <bdi dir="ltr">{formatPaisa(billTotals.grossTotalPaisa)}</bdi>
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">{t('purchase.itemDiscounts')}</span>
                <span className="num">
                  <bdi dir="ltr">{formatPaisa(billTotals.itemDiscountTotalPaisa)}</bdi>
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">{t('purchase.billDiscount')}</span>
                <span className="num">
                  <bdi dir="ltr">{formatPaisa(billTotals.billDiscountPaisa)}</bdi>
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">{t('purchase.charges')}</span>
                <span className="num">
                  <bdi dir="ltr">{formatPaisa(billTotals.chargesPaisa)}</bdi>
                </span>
              </div>
              <div className="flex justify-between border-t border-line pt-2 text-[15px] font-semibold text-navy">
                <span>{t('purchase.netTotal')}</span>
                <span className="num">
                  <bdi dir="ltr">{formatPaisa(billTotals.invoiceTotalPaisa)}</bdi>
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">{t('purchase.paidAmount')}</span>
                <span className="num">
                  <bdi dir="ltr">{formatPaisa(paidPaisaPreview)}</bdi>
                </span>
              </div>
              <div className="flex justify-between font-semibold text-brand">
                <span>{t('purchase.outstanding')}</span>
                <span className="num">
                  <bdi dir="ltr">{formatPaisa(outstandingPreviewPaisa)}</bdi>
                </span>
              </div>
            </div>
          </div>

        </Panel>
      </form>

      <PurchaseDocumentModal
        doc={savedModalDoc}
        contact={savedModalDoc ? contactMap.get(savedModalDoc.contactId) : undefined}
        accounts={accounts}
        open={!!savedModalDoc}
        onOpenChange={(open) => {
          if (!open) setSavedModalDoc(null);
        }}
      />
    </div>
  );
}
