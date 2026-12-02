import {
  ALL_UNITS,
  DEFAULT_COA,
  DEFAULT_TIMEZONE,
  getNextCalendarDate,
  toMinorUnits,
  type AuthSession,
  type ChartAccount,
  type Contact,
  type DayClosingRecord,
  type DemoUser,
  type Employee,
  type ExpenseRecord,
  type FifoLayer,
  type InventoryMovement,
  type JournalEntry,
  type Product,
  type SettlementRecord,
  type StaffSalaryAccrual,
  type TradeDocument,
  type UnitSettings,
  type WorkspaceSettings,
} from '@shared/index';
import { getLocalIsoDate } from '@/lib/date';
import { hashDemoPassword } from './demoBackupArchive';
import dayjs from 'dayjs';

export const DEMO_DB_NAME = 'isysware_erp_demo_v1';
export const DEMO_DB_STORE = 'workspace';
export const DEMO_DB_KEY = 'canonical_state';
export const DEMO_SESSION_STORAGE_KEY = 'isysware_erp_demo_session_v1';
export const DEMO_SCHEMA_VERSION = 6;

export interface DemoStoredUser extends DemoUser {
  passwordSalt: string;
  passwordHash: string;
  /** Deprecated legacy field stripped on v5 migration / backup export */
  demoPassword?: string;
}

export interface DemoWorkspaceRecord {
  schemaVersion: number;
  settings: WorkspaceSettings;
  unitSettings: UnitSettings;
  users: DemoStoredUser[];
  accounts: ChartAccount[];
  contacts: Contact[];
  employees: Employee[];
  products: Product[];
  fifoLayers: FifoLayer[];
  inventoryMovements: InventoryMovement[];
  docs: TradeDocument[];
  journal: JournalEntry[];
  settlements: SettlementRecord[];
  salaryAccruals: StaffSalaryAccrual[];
  expenses: ExpenseRecord[];
  dayClosings: DayClosingRecord[];
  autoBackupEnabled: boolean;
  lastSavedAt: string;
  counters: {
    contactSeq: number;
    employeeSeq: number;
    skuSeq: number;
    docSeq: number;
    layerSeq: number;
    supplierPurchaseSeq: Record<string, number>;
  };
  processedRequestIds: Record<string, { at: string; fingerprint: string; result?: unknown }>;
}

function seedAccounts(): ChartAccount[] {
  return DEFAULT_COA.map((a) => ({
    ...a,
    active: true,
  }));
}

function seedContacts(now: string): Contact[] {
  return [
    {
      id: 'con_ahmed_traders',
      code: 'C-001',
      name: 'Ahmed Traders',
      nameUr: 'احمد ٹریڈرز',
      phone: '03001234567',
      normalizedPhone: '03001234567',
      address: 'Karachi',
      email: '',
      isCustomer: true,
      isSupplier: true,
      active: true,
      hasActivity: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'con_ali_bartan',
      code: 'C-002',
      name: 'Ali Bartan Store',
      nameUr: 'علی برتن اسٹور',
      phone: '03111234567',
      normalizedPhone: '03111234567',
      address: 'Karachi',
      email: '',
      isCustomer: true,
      isSupplier: false,
      active: true,
      hasActivity: false,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'con_khan_metal',
      code: 'C-003',
      name: 'Khan Metal Traders',
      nameUr: 'خان میٹل ٹریڈرز',
      phone: '03211234567',
      normalizedPhone: '03211234567',
      address: 'Lahore',
      email: '',
      isCustomer: false,
      isSupplier: true,
      active: true,
      hasActivity: true,
      createdAt: now,
      updatedAt: now,
    },
  ];
}

function seedEmployees(now: string): Employee[] {
  return [
    {
      id: 'emp_bilal',
      code: 'EMP-001',
      name: 'Bilal',
      designation: 'Counter Assistant',
      phone: '03020000000',
      normalizedPhone: '03020000000',
      email: '',
      address: 'Karachi',
      salary: '22000.00',
      pictureDataUrl: '',
      active: true,
      hasActivity: true,
      createdAt: now,
      updatedAt: now,
    },
  ];
}

function seedProducts(now: string): Product[] {
  const rows: Array<[string, string, string, string, string, string, string, string, string, string, boolean]> = [
    ['BT-101', 'Iron Karahi', 'لوہے کی کڑاہی', 'Metal utensils', 'Weight', 'Kg', '10', '500.00', '750.00', '950.00', true],
    ['BT-102', 'Steel Degchi', 'اسٹیل کی دیگچی', 'Metal utensils', 'Weight', 'Kg', '15', '300.00', '450.00', '600.00', true],
    ['BT-103', 'Iron Tawa', 'لوہے کا توا', 'Metal utensils', 'Weight', 'Kg', '10', '650.00', '850.00', '1100.00', true],
    ['BT-104', 'Pressure Cooker', 'پریشر ککر', 'Cookware', 'Count', 'Piece', '3', '2400.00', '2850.00', '3200.00', true],
    ['BT-105', 'Pressure Cooker Whistle (Weight Valve)', 'پریشر ککر کی سیٹی', 'Cooker spare parts', 'Count', 'Piece', '5', '100.00', '150.00', '200.00', true],
    ['BT-106', 'Cooker Rubber Gasket', 'ککر کا ربڑ', 'Cooker spare parts', 'Count', 'Piece', '5', '80.00', '120.00', '160.00', true],
    ['BT-107', 'Steel Mesh', 'اسٹیل کی جالی', 'Accessories', 'Length', 'Meter', '3', '300.00', '450.00', '600.00', false],
    ['BT-108', 'Utensil Cleaning Liquid', 'برتن دھونے کا محلول', 'Cleaning supplies', 'Volume', 'Liter', '4', '150.00', '220.00', '300.00', false],
  ];

  return rows.map(([sku, name, nameUr, category, measureCategory, unit, minStock, cost, wholesale, retail, hasActivity], idx) => ({
    id: `prd_${idx + 101}`,
    sku,
    name,
    nameUr,
    category,
    measureCategory,
    unit,
    packing: '',
    barcode: sku,
    pictureDataUrl: '',
    minStock,
    cost,
    wholesale,
    retail,
    packRatios: {},
    openingStock: '0',
    active: true,
    hasActivity,
    createdAt: now,
    updatedAt: now,
  }));
}

function seedTransactions(
  today: string,
  now: string,
  products: Product[],
): {
  fifoLayers: FifoLayer[];
  inventoryMovements: InventoryMovement[];
  docs: TradeDocument[];
  journal: JournalEntry[];
  settlements: SettlementRecord[];
  docSeq: number;
  layerSeq: number;
} {
  const dayMinus = (days: number) => dayjs(`${today}T00:00:00Z`).subtract(days, 'day').format('YYYY-MM-DD');
  const dOpen = dayMinus(5);
  const dPur = dayMinus(4);

  const openCashPaisa = toMinorUnits('180000');
  const openBankPaisa = toMinorUnits('120000');

  const journal: JournalEntry[] = [
    {
      id: 'jrn_seed_open_1',
      ref: 'OPEN-001',
      date: dOpen,
      type: 'Opening',
      desc: 'Opening owner capital',
      actorName: 'Administrator',
      createdAt: now,
      lines: [
        { accountCode: '1000', debitPaisa: openCashPaisa, creditPaisa: 0 },
        { accountCode: '1010', debitPaisa: openBankPaisa, creditPaisa: 0 },
        { accountCode: '3000', debitPaisa: 0, creditPaisa: openCashPaisa + openBankPaisa },
      ],
    },
  ];

  const seedLineSpecs: Array<{ idx: number; qty: string }> = [
    { idx: 0, qty: '100' },
    { idx: 1, qty: '140' },
    { idx: 2, qty: '80' },
    { idx: 3, qty: '12' },
    { idx: 4, qty: '40' },
    { idx: 5, qty: '30' },
  ];

  const fifoLayers: FifoLayer[] = [];
  const inventoryMovements: InventoryMovement[] = [];
  const docLines: TradeDocument['lines'] = [];
  let totalPurchasePaisa = 0;

  seedLineSpecs.forEach((spec, i) => {
    const p = products[spec.idx]!;
    const lineValuePaisa = toMinorUnits(Number(spec.qty) * Number(p.cost));
    totalPurchasePaisa += lineValuePaisa;
    const layerId = `lyr_seed_${i + 1}`;
    fifoLayers.push({
      id: layerId,
      productId: p.id,
      sourceRef: 'PUR-0001',
      sourceDocId: 'doc_seed_pur_1',
      businessDate: dPur,
      seq: i + 1,
      originalQty: spec.qty,
      remainingQty: spec.qty,
      originalValuePaisa: lineValuePaisa,
      remainingValuePaisa: lineValuePaisa,
    });
    inventoryMovements.push({
      id: `mov_seed_${i + 1}`,
      date: dPur,
      ref: 'PUR-0001',
      productId: p.id,
      unit: p.unit,
      qtyChange: spec.qty,
      costPaisa: lineValuePaisa,
      reason: 'Purchase',
      kind: 'purchase',
      actorName: 'Administrator',
      createdAt: now,
    });
    docLines.push({
      id: `line_seed_${i + 1}`,
      productId: p.id,
      productName: p.name,
      productNameUr: p.nameUr,
      stockUnit: p.unit,
      entryUnit: p.unit,
      paidEntryQty: spec.qty,
      bonusEntryQty: '0',
      totalEntryQty: spec.qty,
      basePaidQty: spec.qty,
      baseBonusQty: '0',
      baseTotalQty: spec.qty,
      stockFactor: '1',
      ratePerEnteredUnit: p.cost,
      grossPaisa: lineValuePaisa,
      lineDiscountPct: '0',
      lineDiscountPaisa: 0,
      billDiscountAllocatedPaisa: 0,
      chargesAllocatedPaisa: 0,
      netPaisa: lineValuePaisa,
      totalPaisa: lineValuePaisa,
      layerId,
    });
  });

  const paidPaisa = toMinorUnits('70000');
  const docs: TradeDocument[] = [
    {
      id: 'doc_seed_pur_1',
      ref: 'PUR-0001',
      kind: 'purchase',
      isOpening: false,
      contactId: 'con_khan_metal',
      supplierRef: 'KMT-8821',
      date: dPur,
      paymentAccountCode: '1000',
      note: 'Opening demo stock purchase',
      billDiscountPct: '0',
      billDiscountPaisa: 0,
      chargesPaisa: 0,
      grossPaisa: totalPurchasePaisa,
      itemDiscountPaisa: 0,
      netPaisa: totalPurchasePaisa,
      totalPaisa: totalPurchasePaisa,
      paidPaisa,
      offsetPaisa: 0,
      returned: false,
      returns: [],
      lines: docLines,
      actorName: 'Administrator',
      createdAt: now,
    },
  ];

  journal.push(
    {
      id: 'jrn_seed_pur_1',
      ref: 'PUR-0001',
      date: dPur,
      type: 'Purchase',
      desc: 'Purchase invoice · Khan Metal Traders',
      contactId: 'con_khan_metal',
      sourceId: 'doc_seed_pur_1',
      actorName: 'Administrator',
      createdAt: now,
      lines: [
        { accountCode: '1200', debitPaisa: totalPurchasePaisa, creditPaisa: 0 },
        { accountCode: '2000', debitPaisa: 0, creditPaisa: totalPurchasePaisa },
      ],
    },
    {
      id: 'jrn_seed_pur_1_pay',
      ref: 'PUR-0001',
      date: dPur,
      type: 'Payment',
      desc: 'Invoice payment · Khan Metal Traders',
      contactId: 'con_khan_metal',
      sourceId: 'doc_seed_pur_1',
      actorName: 'Administrator',
      createdAt: now,
      lines: [
        { accountCode: '2000', debitPaisa: paidPaisa, creditPaisa: 0 },
        { accountCode: '1000', debitPaisa: 0, creditPaisa: paidPaisa },
      ],
    },
  );

  const settlements: SettlementRecord[] = [
    {
      id: 'stl_seed_1',
      date: dPur,
      ref: 'PUR-0001',
      contactId: 'con_khan_metal',
      docId: 'doc_seed_pur_1',
      kind: 'Payment',
      accountCode: '1000',
      amountPaisa: paidPaisa,
      createdAt: now,
    },
  ];

  return {
    fifoLayers,
    inventoryMovements,
    docs,
    journal,
    settlements,
    docSeq: 1,
    layerSeq: seedLineSpecs.length,
  };
}

export function createInitialDemoWorkspace(): DemoWorkspaceRecord {
  const today = getLocalIsoDate(DEFAULT_TIMEZONE);
  const now = new Date().toISOString();
  const products = seedProducts(now);
  const tx = seedTransactions(today, now, products);

  return {
    schemaVersion: DEMO_SCHEMA_VERSION,
    settings: {
      schemaVersion: DEMO_SCHEMA_VERSION,
      id: 'ws_demo_default',
      businessName: 'Sample Bartan House',
      businessNameUr: 'نمونہ برتن ہاؤس',
      address: 'Karachi, Pakistan',
      addressUr: 'کراچی، پاکستان',
      phone: '0300 0000000',
      email: '',
      logoDataUrl: '',
      language: 'en',
      timezone: DEFAULT_TIMEZONE,
      printWidthMm: 80,
      currencyCode: 'PKR',
      businessDate: today,
      updatedAt: now,
    },
    unitSettings: {
      mode: 'all',
      enabledUnits: [...ALL_UNITS],
      updatedAt: now,
    },
    users: [
      {
        id: 'owner',
        username: 'owner',
        displayName: 'Administrator',
        isProtectedOwner: true,
        active: true,
        privileges: [],
        passwordSalt: 'owner_salt_v5',
        passwordHash: hashDemoPassword('demo123', 'owner_salt_v5'),
      },
      {
        id: 'usr_cashier_demo',
        username: 'cashier',
        displayName: 'Counter Cashier',
        isProtectedOwner: false,
        active: true,
        privileges: [
          'cashSale',
          'creditSale',
          'returnItem22',
          'returnInvoice22',
          'saleHistory',
          'clientLedger',
          'language',
        ],
        passwordSalt: 'cashier_salt_v5',
        passwordHash: hashDemoPassword('demo123', 'cashier_salt_v5'),
      },
    ],
    accounts: seedAccounts(),
    contacts: seedContacts(now),
    employees: seedEmployees(now),
    products,
    fifoLayers: tx.fifoLayers,
    inventoryMovements: tx.inventoryMovements,
    docs: tx.docs,
    journal: tx.journal,
    settlements: tx.settlements,
    salaryAccruals: [],
    expenses: [],
    dayClosings: [],
    autoBackupEnabled: true,
    lastSavedAt: now,
    counters: {
      contactSeq: 3,
      employeeSeq: 1,
      skuSeq: 108,
      docSeq: tx.docSeq,
      layerSeq: tx.layerSeq,
      supplierPurchaseSeq: {},
    },
    processedRequestIds: {},
  };
}

let memoryFallbackState: DemoWorkspaceRecord | null = null;

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openDemoDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DEMO_DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(DEMO_DB_STORE)) {
        db.createObjectStore(DEMO_DB_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
  });
}

const EXCLUDED_TAX_CODES = new Set(['1130', '2020', '6200']);

function migrateUserPrivileges(rawPrivileges: unknown): DemoUser['privileges'] {
  if (!Array.isArray(rawPrivileges)) return [];
  const next: DemoUser['privileges'] = [];
  const seen = new Set<string>();
  for (const item of rawPrivileges) {
    if (typeof item !== 'string') continue;
    if (item === 'partyPay') {
      for (const replacement of ['partyReceipt', 'partyPayment'] as DemoUser['privileges']) {
        if (!seen.has(replacement)) {
          seen.add(replacement);
          next.push(replacement);
        }
      }
      continue;
    }
    if (!seen.has(item)) {
      seen.add(item);
      next.push(item as DemoUser['privileges'][number]);
    }
  }
  return next;
}

function migrateStoredUser(u: Partial<DemoStoredUser>): DemoStoredUser | null {
  if (!u.id || !u.username || !u.displayName) return null;
  const salt = u.passwordSalt || `${u.id}_salt_v5`;
  const hash =
    u.passwordHash || hashDemoPassword(u.demoPassword ?? 'demo123', salt);
  return {
    id: u.id,
    username: u.username,
    displayName: u.displayName,
    isProtectedOwner: Boolean(u.isProtectedOwner || u.id === 'owner'),
    active: u.active !== false,
    privileges: migrateUserPrivileges(u.privileges),
    linkedEmployeeId: u.linkedEmployeeId || undefined,
    passwordSalt: salt,
    passwordHash: hash,
  };
}

export function migrateWorkspaceRecord(raw: unknown): DemoWorkspaceRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Partial<DemoWorkspaceRecord>;
  if (
    !candidate.settings ||
    typeof candidate.settings.businessName !== 'string' ||
    (candidate.settings.language !== 'en' && candidate.settings.language !== 'ur') ||
    !Array.isArray(candidate.users) ||
    !candidate.users.some((u) => u.id === 'owner')
  ) {
    return null;
  }

  // Reject backups or records with excluded legacy tax accounts or tax amounts
  if (
    (Array.isArray(candidate.accounts) &&
      candidate.accounts.some((a) => EXCLUDED_TAX_CODES.has(a.code))) ||
    (Array.isArray(candidate.journal) &&
      candidate.journal.some((j) =>
        j.lines.some((l) => EXCLUDED_TAX_CODES.has(l.accountCode) && (l.debitPaisa > 0 || l.creditPaisa > 0)),
      ))
  ) {
    return null;
  }

  const migratedUsers = candidate.users
    .map(migrateStoredUser)
    .filter((u): u is DemoStoredUser => Boolean(u));
  if (!migratedUsers.some((u) => u.id === 'owner')) {
    return null;
  }

  const defaults = createInitialDemoWorkspace();
  const dayClosings = Array.isArray(candidate.dayClosings) ? candidate.dayClosings : [];
  const closedMax = dayClosings.map((c) => c.date).sort().at(-1) ?? '';
  let businessDate = candidate.settings.businessDate || defaults.settings.businessDate;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(businessDate)) {
    businessDate = defaults.settings.businessDate;
  }
  if (closedMax && businessDate <= closedMax) {
    businessDate = getNextCalendarDate(closedMax);
  }

  if (
    candidate.schemaVersion === DEMO_SCHEMA_VERSION &&
    Array.isArray(candidate.accounts) &&
    Array.isArray(candidate.journal) &&
    Array.isArray(candidate.fifoLayers) &&
    Array.isArray(candidate.salaryAccruals) &&
    Array.isArray(candidate.expenses) &&
    Array.isArray(candidate.dayClosings) &&
    migratedUsers.every((_, idx) => Boolean(candidate.users?.[idx]?.passwordHash) && !candidate.users?.[idx]?.demoPassword)
  ) {
    return {
      ...(candidate as DemoWorkspaceRecord),
      settings: {
        ...candidate.settings,
        businessDate,
      },
      users: migratedUsers,
      counters: {
        ...defaults.counters,
        ...(candidate.counters ?? {}),
        supplierPurchaseSeq: {
          ...(candidate.counters?.supplierPurchaseSeq ?? {}),
        },
      },
    };
  }

  // Upgrade v1..v4 workspace cleanly while preserving saved settings, users, master records, and posted history
  const existingAccounts = Array.isArray(candidate.accounts)
    ? candidate.accounts
    : defaults.accounts;
  const existingCodes = new Set(existingAccounts.map((a) => a.code));
  const mergedAccounts = [
    ...existingAccounts,
    ...defaults.accounts.filter((a) => !existingCodes.has(a.code)),
  ];

  return {
    ...defaults,
    settings: {
      ...candidate.settings,
      businessDate,
      schemaVersion: DEMO_SCHEMA_VERSION,
    },
    unitSettings: candidate.unitSettings ?? defaults.unitSettings,
    users: migratedUsers,
    accounts: mergedAccounts,
    contacts: Array.isArray(candidate.contacts) ? candidate.contacts : defaults.contacts,
    employees: Array.isArray(candidate.employees) ? candidate.employees : defaults.employees,
    products: Array.isArray(candidate.products) ? candidate.products : defaults.products,
    fifoLayers: Array.isArray(candidate.fifoLayers) ? candidate.fifoLayers : defaults.fifoLayers,
    inventoryMovements: Array.isArray(candidate.inventoryMovements)
      ? candidate.inventoryMovements
      : defaults.inventoryMovements,
    docs: Array.isArray(candidate.docs) ? candidate.docs : defaults.docs,
    journal: Array.isArray(candidate.journal) ? candidate.journal : defaults.journal,
    settlements: Array.isArray(candidate.settlements) ? candidate.settlements : defaults.settlements,
    salaryAccruals: Array.isArray(candidate.salaryAccruals) ? candidate.salaryAccruals : [],
    expenses: Array.isArray(candidate.expenses) ? candidate.expenses : [],
    dayClosings,
    autoBackupEnabled: candidate.autoBackupEnabled !== false,
    lastSavedAt: candidate.lastSavedAt || candidate.settings.updatedAt || defaults.lastSavedAt,
    counters: {
      ...defaults.counters,
      ...(candidate.counters ?? {}),
      supplierPurchaseSeq: {
        ...(candidate.counters?.supplierPurchaseSeq ?? {}),
      },
    },
    processedRequestIds: candidate.processedRequestIds ?? {},
  };
}

export async function readDemoWorkspace(): Promise<{
  record: DemoWorkspaceRecord;
  backend: 'indexeddb' | 'memory-fallback';
}> {
  if (!hasIndexedDb()) {
    if (!memoryFallbackState) {
      memoryFallbackState = createInitialDemoWorkspace();
    }
    return {
      record: structuredClone(memoryFallbackState),
      backend: 'memory-fallback',
    };
  }

  try {
    const db = await openDemoDatabase();
    const raw = await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction(DEMO_DB_STORE, 'readonly');
      const store = tx.objectStore(DEMO_DB_STORE);
      const req = store.get(DEMO_DB_KEY);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('Failed to read IndexedDB'));
    });

    const migrated = migrateWorkspaceRecord(raw);
    if (migrated) {
      if ((raw as Partial<DemoWorkspaceRecord>)?.schemaVersion !== DEMO_SCHEMA_VERSION) {
        await writeDemoWorkspace(migrated);
      }
      return { record: migrated, backend: 'indexeddb' };
    }

    const seeded = createInitialDemoWorkspace();
    await writeDemoWorkspace(seeded);
    return { record: seeded, backend: 'indexeddb' };
  } catch {
    if (!memoryFallbackState) {
      memoryFallbackState = createInitialDemoWorkspace();
    }
    return {
      record: structuredClone(memoryFallbackState),
      backend: 'memory-fallback',
    };
  }
}

export async function writeDemoWorkspace(
  record: DemoWorkspaceRecord,
): Promise<'indexeddb' | 'memory-fallback'> {
  record.lastSavedAt = new Date().toISOString();
  if (!hasIndexedDb()) {
    memoryFallbackState = structuredClone(record);
    return 'memory-fallback';
  }

  try {
    const db = await openDemoDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(DEMO_DB_STORE, 'readwrite');
      const store = tx.objectStore(DEMO_DB_STORE);
      store.put(record, DEMO_DB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB write failed'));
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB write aborted'));
    });
    return 'indexeddb';
  } catch {
    memoryFallbackState = structuredClone(record);
    return 'memory-fallback';
  }
}

export function readDemoSession(): AuthSession | null {
  try {
    const raw = sessionStorage.getItem(DEMO_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthSession;
    if (!parsed.userId || !parsed.username) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeDemoSession(session: AuthSession | null): void {
  try {
    if (!session) {
      sessionStorage.removeItem(DEMO_SESSION_STORAGE_KEY);
    } else {
      sessionStorage.setItem(DEMO_SESSION_STORAGE_KEY, JSON.stringify(session));
    }
  } catch {
    // Ignore storage unavailability in restricted contexts
  }
}

export function clearMemoryDemoFallback(): void {
  memoryFallbackState = null;
}
