import Decimal from 'decimal.js';
import {
  allocatePaymentOldestFirst,
  calculateFifoConsumption,
  computeBalanceSheet,
  computeOpenDaySummary,
  computeProductStockAtDate,
  computeProfitAndLoss,
  computeTradeBillTotals,
  computeTrialBalance,
  convertBaseRateToEntryRate,
  convertEntryToBaseQty,
  distributeByLargestRemainder,
  formatMoney,
  formatPaisa,
  formatPkr,
  fromMinorUnits,
  isValidEntryQty,
  normalizePakistaniPhone,
  qtyRound,
  roundMoney,
  toMinorUnits,
} from '../../shared';

// Maximum supported safe integer monetary value (1 trillion PKR = 100 trillion paisa)
export const MAX_SAFE_PAISA = 100_000_000_000_000;

export function assertSafePaisa(paisa: number, label = 'amount'): number {
  if (!Number.isSafeInteger(paisa) || Math.abs(paisa) > MAX_SAFE_PAISA) {
    throw new Error(`Unsafe or out-of-bounds paisa integer for ${label}: ${String(paisa)}`);
  }
  return paisa;
}

export function assertBalancedJournalLines(
  lines: ReadonlyArray<{ accountCode: string; debitPaisa: number; creditPaisa: number }>,
): { totalDebitPaisa: number; totalCreditPaisa: number } {
  if (lines.length < 2) {
    throw new Error('Journal entry requires at least two lines');
  }

  let totalDebitPaisa = 0;
  let totalCreditPaisa = 0;

  for (const line of lines) {
    assertSafePaisa(line.debitPaisa, `${line.accountCode}.debit`);
    assertSafePaisa(line.creditPaisa, `${line.accountCode}.credit`);
    if (line.debitPaisa < 0 || line.creditPaisa < 0) {
      throw new Error('Journal line amounts cannot be negative');
    }
    if (line.debitPaisa > 0 && line.creditPaisa > 0) {
      throw new Error('Journal line cannot have both debit and credit');
    }
    if (line.debitPaisa === 0 && line.creditPaisa === 0) {
      throw new Error('Journal line cannot have zero debit and zero credit');
    }
    totalDebitPaisa = assertSafePaisa(totalDebitPaisa + line.debitPaisa, 'totalDebit');
    totalCreditPaisa = assertSafePaisa(totalCreditPaisa + line.creditPaisa, 'totalCredit');
  }

  if (totalDebitPaisa !== totalCreditPaisa) {
    throw new Error(
      `Unbalanced journal entry: debit=${totalDebitPaisa} !== credit=${totalCreditPaisa}`,
    );
  }

  return { totalDebitPaisa, totalCreditPaisa };
}

export function parseStrictQtyString(value: string, unit: string, allowZero = false): Decimal {
  if (!isValidEntryQty(value, unit, allowZero)) {
    throw new Error(`Invalid quantity "${value}" for unit "${unit}"`);
  }
  return qtyRound(value);
}

export {
  allocatePaymentOldestFirst,
  calculateFifoConsumption,
  computeBalanceSheet,
  computeOpenDaySummary,
  computeProductStockAtDate,
  computeProfitAndLoss,
  computeTradeBillTotals,
  computeTrialBalance,
  convertBaseRateToEntryRate,
  convertEntryToBaseQty,
  distributeByLargestRemainder,
  formatMoney,
  formatPaisa,
  formatPkr,
  fromMinorUnits,
  isValidEntryQty,
  normalizePakistaniPhone,
  qtyRound,
  roundMoney,
  toMinorUnits,
};
