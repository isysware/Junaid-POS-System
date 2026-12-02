import * as React from 'react';
import Decimal from 'decimal.js';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  computeTradeBillTotals,
  convertBaseRateToEntryRate,
  convertEntryToBaseQty,
  formatPaisa,
  fromMinorUnits,
  getCompatibleUnits,
  getUnitStep,
  isValidEntryQty,
  postSaleSchema,
  qtyRound,
  roundMoney,
  toMinorUnits,
  type AccountWithBalance,
  type Contact,
  type ContactSideBalances,
  type Product,
  type ProductStockSummary,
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
import { SearchCombobox, type ComboboxOption } from '@/components/ui/combobox';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { TradeDocumentModal } from '@/features/trade/TradeDocumentModal';

export interface SaleEntryPageProps {
  mode: 'cash' | 'credit';
}

interface SaleDraftLine {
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

export function SaleEntryPage({ mode }: SaleEntryPageProps) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const businessDate = useAppStore(
    (s) => s.settings?.businessDate ?? getLocalIsoDate(s.settings?.timezone),
  );
  const unitSettings = useAppStore((s) => s.unitSettings);
  const showToast = useAppStore((s) => s.showToast);
  const setUnsavedDraft = useAppStore((s) => s.setUnsavedDraft);
  const isUrdu = i18n.language === 'ur';

  const [contacts, setContacts] = React.useState<Contact[]>([]);
  const [sideBalances, setSideBalances] = React.useState<ContactSideBalances[]>([]);
  const [products, setProducts] = React.useState<Product[]>([]);
  const [summaries, setSummaries] = React.useState<ProductStockSummary[]>([]);
  const [lastSoldRates, setLastSoldRates] = React.useState<
    Record<string, { rate: string; unit: string }>
  >({});
  const [accounts, setAccounts] = React.useState<AccountWithBalance[]>([]);

  const [saleType, setSaleType] = React.useState<'Retail' | 'Wholesale'>('Retail');
  const [contactId, setContactId] = React.useState('');
  const [inlineMode, setInlineMode] = React.useState(false);
  const [inlineName, setInlineName] = React.useState('');
  const [inlinePhone, setInlinePhone] = React.useState('');
  const [printName, setPrintName] = React.useState('');
  const [scanText, setScanText] = React.useState('');
  const [pickerProductId, setPickerProductId] = React.useState('');
  const [focusedProductId, setFocusedProductId] = React.useState('');
  const [lines, setLines] = React.useState<SaleDraftLine[]>([]);

  const [note, setNote] = React.useState('');
  const [billDiscountPct, setBillDiscountPct] = React.useState('0');
  const [charges, setCharges] = React.useState('0');
  const [paymentAccountCode, setPaymentAccountCode] = React.useState('1000');
  const [tenderAmount, setTenderAmount] = React.useState('0');
  const [tenderTouched, setTenderTouched] = React.useState(false);

  const [formError, setFormError] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [savedModalDoc, setSavedModalDoc] = React.useState<TradeDocument | null>(null);

  const loadData = React.useCallback(async () => {
    const [conRes, balRes, prodRes, sumRes, rateRes, accRes] = await Promise.all([
      erpService.listContacts('customer'),
      erpService.getContactSideBalances(),
      erpService.listProducts(),
      erpService.listProductStockSummaries(),
      erpService.getLastSoldRates(),
      erpService.listAccounts(),
    ]);
    if (conRes.ok) setContacts(conRes.data);
    if (balRes.ok) setSideBalances(balRes.data);
    if (prodRes.ok) setProducts(prodRes.data);
    if (sumRes.ok) setSummaries(sumRes.data);
    if (rateRes.ok) setLastSoldRates(rateRes.data);
    if (accRes.ok) {
      const cashBank = accRes.data.filter((a) => a.isCashBank && a.active);
      setAccounts(cashBank);
      if (cashBank.length > 0 && !cashBank.some((a) => a.code === paymentAccountCode)) {
        setPaymentAccountCode(cashBank[0]!.code);
      }
    }
  }, [paymentAccountCode]);

  const resetBill = React.useCallback(() => {
    setContactId('');
    setInlineMode(false);
    setInlineName('');
    setInlinePhone('');
    setPrintName('');
    setScanText('');
    setPickerProductId('');
    setFocusedProductId('');
    setLines([]);
    setNote('');
    setBillDiscountPct('0');
    setCharges('0');
    setTenderAmount('0');
    setTenderTouched(false);
    setFormError('');
  }, []);

  React.useEffect(() => {
    resetBill();
    void loadData();
  }, [loadData, mode, resetBill]);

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

  const customerOptions = React.useMemo<ComboboxOption[]>(() => {
    const base = contacts
      .filter((c) => c.active)
      .map((c) => ({
        value: c.id,
        label: isUrdu && c.nameUr ? `${c.nameUr} (${c.name})` : c.name,
        code: c.code,
        meta: c.phone || c.address || undefined,
      }));
    if (mode === 'cash') {
      return [{ value: '', label: t('sale.walkIn'), code: 'CASH' }, ...base];
    }
    return base;
  }, [contacts, isUrdu, mode, t]);

  const productOptions = React.useMemo<ComboboxOption[]>(() => {
    return products
      .filter((p) => p.active)
      .map((p) => {
        const sum = summaryMap.get(p.id);
        const basePrice = saleType === 'Wholesale' ? p.wholesale : p.retail;
        return {
          value: p.id,
          label: isUrdu && p.nameUr ? `${p.nameUr} (${p.name})` : p.name,
          code: p.sku,
          meta: `${p.barcode} · ${sum?.onHandQty ?? '0'} ${p.unit} · PKR ${basePrice}`,
        };
      });
  }, [isUrdu, products, saleType, summaryMap]);

  const selectedCustomer = contactId ? (contactMap.get(contactId) ?? null) : null;
  const previousBalancePaisa = React.useMemo(() => {
    if (!contactId) return 0;
    return sideBalances.find((b) => b.contactId === contactId)?.receivableArPaisa ?? 0;
  }, [contactId, sideBalances]);

  const getDefaultRateForProduct = React.useCallback(
    (product: Product, unit: string, priceMode: 'Retail' | 'Wholesale') => {
      const baseRate = priceMode === 'Wholesale' ? product.wholesale : product.retail;
      const converted = convertBaseRateToEntryRate(product.unit, baseRate, unit, product.packRatios);
      return converted ? converted.toFixed(2) : baseRate;
    },
    [],
  );

  const appendProductRow = React.useCallback(
    (product: Product) => {
      const defaultRate = getDefaultRateForProduct(product, product.unit, saleType);
      setLines((prev) => [
        ...prev,
        {
          rowKey: createRequestId(),
          productId: product.id,
          entryUnit: product.unit,
          ratePerEnteredUnit: defaultRate,
          paidQty: '1',
          bonusQty: '0',
          discountPct: '0',
          discountAmount: '0',
        },
      ]);
      setFocusedProductId(product.id);
      setFormError('');
    },
    [getDefaultRateForProduct, saleType],
  );

  const handlePriceTypeChange = (nextType: 'Retail' | 'Wholesale') => {
    setSaleType(nextType);
    setLines((prev) =>
      prev.map((row) => {
        const prod = productMap.get(row.productId);
        if (!prod) return row;
        const nextRate = getDefaultRateForProduct(prod, row.entryUnit, nextType);
        const gross = safeDecimal(row.paidQty).mul(safeDecimal(nextRate));
        const pct = safeDecimal(row.discountPct);
        const nextDiscAmt = pct.gt(0)
          ? roundMoney(gross.mul(pct).div(100)).toFixed(2)
          : row.discountAmount;
        return {
          ...row,
          ratePerEnteredUnit: nextRate,
          discountAmount: nextDiscAmt,
        };
      }),
    );
  };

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
    updater: (prev: SaleDraftLine, product: Product | undefined) => SaleDraftLine,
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

  // Keep Cash Sale tender synced with total until user edits tender manually
  React.useEffect(() => {
    if (mode === 'cash' && !tenderTouched) {
      setTenderAmount(fromMinorUnits(billTotals.invoiceTotalPaisa).toFixed(2));
    }
  }, [billTotals.invoiceTotalPaisa, mode, tenderTouched]);

  const tenderPaisaPreview = React.useMemo(() => {
    const p = safeDecimal(tenderAmount, '0');
    return p.gt(0) ? toMinorUnits(p) : 0;
  }, [tenderAmount]);

  const changePreviewPaisa =
    mode === 'cash' ? Math.max(0, tenderPaisaPreview - billTotals.invoiceTotalPaisa) : 0;
  const outstandingPreviewPaisa =
    mode === 'credit'
      ? Math.max(0, billTotals.invoiceTotalPaisa - tenderPaisaPreview)
      : Math.max(0, billTotals.invoiceTotalPaisa - Math.min(tenderPaisaPreview, billTotals.invoiceTotalPaisa));

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (lines.length === 0) {
      setFormError(t('sale.itemsRequired'));
      return;
    }

    if (mode === 'credit' && !contactId && !inlineMode) {
      setFormError(t('sale.creditCustomerRequired'));
      return;
    }

    const reqByProduct = new Map<string, Decimal>();
    for (const line of lines) {
      if (
        !isValidEntryQty(line.paidQty, line.entryUnit, false) ||
        !isValidEntryQty(line.bonusQty || '0', line.entryUnit, true)
      ) {
        setFormError(t('validation.invalidMeasurePrecision'));
        return;
      }
      if (safeDecimal(line.ratePerEnteredUnit, '-1').lt(0)) {
        setFormError(t('validation.invalidAmount'));
        return;
      }
      const product = productMap.get(line.productId);
      if (product) {
        const conv = convertEntryToBaseQty(product.unit, line.paidQty, line.entryUnit, product.packRatios);
        if (!conv.ok) {
          setFormError(conv.error);
          return;
        }
        const totalLineBase = qtyRound(
          conv.baseQty.plus(safeDecimal(line.bonusQty || '0').mul(conv.factor)),
        );
        reqByProduct.set(
          product.id,
          qtyRound((reqByProduct.get(product.id) ?? new Decimal(0)).plus(totalLineBase)),
        );
      }
    }

    for (const [productId, reqBase] of reqByProduct.entries()) {
      const avail = safeDecimal(summaryMap.get(productId)?.onHandQty ?? '0');
      if (avail.lt(reqBase)) {
        setFormError(t('stock.insufficientStock'));
        return;
      }
    }

    const payload = {
      mode,
      saleType,
      contactId: inlineMode ? '' : contactId,
      inlineCustomerName: inlineMode ? inlineName.trim() : '',
      inlineCustomerPhone: inlineMode ? inlinePhone.trim() : '',
      printName: mode === 'cash' && !contactId ? printName.trim() : '',
      date: businessDate,
      paymentAccountCode,
      billDiscountPct: billDiscountPct.trim() || '0',
      charges: charges.trim() || '0',
      tenderAmount: tenderAmount.trim() || '0',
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

    const parsed = postSaleSchema.safeParse(payload);
    if (!parsed.success) {
      setFormError(t(parsed.error.issues[0]?.message ?? 'sale.invalidBill'));
      return;
    }

    setSubmitting(true);
    const res = await erpService.postSale(parsed.data, {
      requestId: createRequestId(),
    });
    setSubmitting(false);

    if (!res.ok) {
      setFormError(t(res.error.message));
      return;
    }

    showToast(t('sale.savedSuccess', { ref: res.data.ref }), 'success');
    setSavedModalDoc(res.data);
    resetBill();
    await loadData();
  };

  const columns: Array<EditableGridColumn<SaleDraftLine>> = [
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
      header: t('sale.rateCol'),
      width: '12%',
      align: 'end',
      renderCell: (row, idx) => (
        <Input
          type="number"
          dir="ltr"
          step="0.01"
          min="0"
          value={row.ratePerEnteredUnit}
          onFocus={() => setFocusedProductId(row.productId)}
          onChange={(e) => {
            const nextRate = e.target.value;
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
      ),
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
                  const nextRate = prod
                    ? getDefaultRateForProduct(prod, nextUnit, saleType)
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
  const focusedLastRate = focusedProductId ? lastSoldRates[focusedProductId] : undefined;

  return (
    <div>
      <PageHeader
        title={mode === 'cash' ? t('sale.cashTitle') : t('sale.creditTitle')}
        subtitle={t('sale.subtitle')}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" onClick={() => navigate('/sale/history')}>
              {t('sale.historyTitle')}
            </Button>
            <Button type="button" onClick={resetBill}>
              {t('purchase.newBill')}
            </Button>
          </div>
        }
      />

      <form onSubmit={handleSave}>
        <Panel>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-5">
            <FormField label={t('sale.customer')} required={mode === 'credit'} className="lg:col-span-2">
              {!inlineMode ? (
                <div className="flex items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <SearchCombobox
                      options={customerOptions}
                      value={contactId}
                      onChange={(v) => {
                        setContactId(v);
                        setFormError('');
                      }}
                      placeholder={
                        mode === 'cash' ? t('sale.selectCustomer') : t('sale.selectCreditCustomer')
                      }
                      emptyText={t('common.noRecords')}
                      ariaLabel={t('sale.customer')}
                    />
                  </div>
                  <Button
                    type="button"
                    onClick={() => {
                      setInlineMode(true);
                      setContactId('');
                    }}
                  >
                    {t('sale.addInlineCustomer')}
                  </Button>
                </div>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  <Input
                    type="text"
                    value={inlineName}
                    onChange={(e) => setInlineName(e.target.value)}
                    placeholder={t('sale.inlineName')}
                  />
                  <div className="flex items-center gap-1.5">
                    <Input
                      type="tel"
                      dir="ltr"
                      value={inlinePhone}
                      onChange={(e) => setInlinePhone(e.target.value)}
                      placeholder={t('sale.inlinePhone')}
                    />
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        setInlineMode(false);
                        setInlineName('');
                        setInlinePhone('');
                      }}
                    >
                      {t('sale.useExistingCustomer')}
                    </Button>
                  </div>
                </div>
              )}
            </FormField>

            <FormField label={t('purchase.invoiceNo')}>
              <Input type="text" readOnly value={t('purchase.autoNumber')} />
            </FormField>

            <FormField label={t('app.businessDate')}>
              <Input type="text" readOnly dir="ltr" value={businessDate} />
            </FormField>

            <FormField label={t('sale.priceType')}>
              <Select
                value={saleType}
                onChange={(e) => handlePriceTypeChange(e.target.value as 'Retail' | 'Wholesale')}
              >
                <option value="Retail">{t('sale.retail')}</option>
                <option value="Wholesale">{t('sale.wholesale')}</option>
              </Select>
            </FormField>

            <div className="flex flex-wrap items-center gap-4 text-[12px] text-muted md:col-span-2 lg:col-span-5">
              {selectedCustomer ? (
                <>
                  <span>
                    {t('purchase.phone')}:{' '}
                    <strong className="text-ink">
                      <bdi dir="ltr">{selectedCustomer.phone || '-'}</bdi>
                    </strong>
                  </span>
                  <span>
                    {t('purchase.address')}:{' '}
                    <strong className="text-ink">{selectedCustomer.address || '-'}</strong>
                  </span>
                </>
              ) : !inlineMode && mode === 'cash' ? (
                <span>{t('sale.walkInHint')}</span>
              ) : null}
            </div>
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

            <FormField label={t('sale.addItemLabel')}>
              <SearchCombobox
                options={productOptions}
                value={pickerProductId}
                onChange={handlePickProduct}
                placeholder={t('purchase.selectProductPlaceholder')}
                emptyText={t('common.noRecords')}
                ariaLabel={t('sale.addItemLabel')}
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
                  · {t('sale.lastSoldRate')}:{' '}
                  <strong className="text-ink">
                    <bdi dir="ltr">
                      {focusedLastRate
                        ? `${focusedLastRate.rate} / ${focusedLastRate.unit}`
                        : saleType === 'Wholesale'
                          ? focusedProduct.wholesale
                          : focusedProduct.retail}
                    </bdi>
                  </strong>
                </span>
              ) : (
                <span>{t('sale.itemsRequired')}</span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button type="button" onClick={resetBill}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" variant="primary" disabled={submitting}>
                {mode === 'cash' ? t('sale.saveCashSale') : t('sale.saveCreditSale')}
              </Button>
            </div>
          </div>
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
                      {acc.code} · {acc.name}
                    </option>
                  ))}
                </Select>
              </FormField>

              <FormField label={t('sale.tenderAmount')}>
                <div className="flex items-center gap-1.5">
                  <Input
                    type="number"
                    dir="ltr"
                    min="0"
                    step="0.01"
                    value={tenderAmount}
                    onChange={(e) => {
                      setTenderTouched(true);
                      setTenderAmount(e.target.value);
                    }}
                  />
                  {mode === 'cash' ? (
                    <Button
                      type="button"
                      onClick={() => {
                        setTenderTouched(false);
                        setTenderAmount(fromMinorUnits(billTotals.invoiceTotalPaisa).toFixed(2));
                      }}
                    >
                      {t('purchase.fullPayment')}
                    </Button>
                  ) : null}
                </div>
              </FormField>

              {mode === 'cash' && !contactId && !inlineMode ? (
                <FormField label={t('sale.printName')}>
                  <Input
                    type="text"
                    value={printName}
                    onChange={(e) => setPrintName(e.target.value)}
                    placeholder={t('sale.walkIn')}
                  />
                </FormField>
              ) : null}

              <FormField
                label={t('purchase.billNote')}
                className={mode === 'cash' && !contactId && !inlineMode ? '' : 'sm:col-span-2'}
              >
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
                <span className="text-muted">
                  {mode === 'cash' && tenderPaisaPreview > billTotals.invoiceTotalPaisa
                    ? t('cashMemo.cashTendered')
                    : t('sale.tenderAmount')}
                </span>
                <span className="num">
                  <bdi dir="ltr">{formatPaisa(tenderPaisaPreview)}</bdi>
                </span>
              </div>
              {mode === 'cash' ? (
                <>
                  <div className="flex justify-between font-semibold text-brand">
                    <span>
                      {tenderPaisaPreview > billTotals.invoiceTotalPaisa
                        ? t('cashMemo.changeReturned')
                        : t('sale.changeAmount')}
                    </span>
                    <span className="num">
                      <bdi dir="ltr">{formatPaisa(changePreviewPaisa)}</bdi>
                    </span>
                  </div>
                  {tenderPaisaPreview > billTotals.invoiceTotalPaisa ? (
                    <div className="flex justify-between font-semibold text-navy">
                      <span>{t('cashMemo.netPayment')}</span>
                      <span className="num">
                        <bdi dir="ltr">{formatPaisa(billTotals.invoiceTotalPaisa)}</bdi>
                      </span>
                    </div>
                  ) : null}
                </>
              ) : (
                <>
                  <div className="flex justify-between font-semibold text-brand">
                    <span>{t('purchase.due')}</span>
                    <span className="num">
                      <bdi dir="ltr">{formatPaisa(outstandingPreviewPaisa)}</bdi>
                    </span>
                  </div>
                  {selectedCustomer ? (
                    <div className="mt-2 space-y-1 border-t border-line pt-2 text-[12px]">
                      <div className="flex justify-between text-muted">
                        <span>{t('sale.previousBalance')}</span>
                        <span className="num">
                          <bdi dir="ltr">{formatPaisa(previousBalancePaisa)}</bdi>
                        </span>
                      </div>
                      <div className="flex justify-between font-semibold text-navy">
                        <span>{t('sale.totalReceivable')}</span>
                        <span className="num">
                          <bdi dir="ltr">
                            {formatPaisa(previousBalancePaisa + outstandingPreviewPaisa)}
                          </bdi>
                        </span>
                      </div>
                    </div>
                  ) : null}
                </>
              )}
            </div>
          </div>

          {formError ? (
            <div
              role="alert"
              className="mt-3 rounded-[5px] border border-[#f5c2c7] bg-[#fef2f2] px-3 py-2 text-[12.5px] text-danger"
            >
              {formError}
            </div>
          ) : null}
        </Panel>
      </form>

      <TradeDocumentModal
        doc={savedModalDoc}
        contact={
          savedModalDoc?.contactId ? contactMap.get(savedModalDoc.contactId) : undefined
        }
        accounts={accounts}
        open={!!savedModalDoc}
        onOpenChange={(open) => {
          if (!open) setSavedModalDoc(null);
        }}
      />
    </div>
  );
}
