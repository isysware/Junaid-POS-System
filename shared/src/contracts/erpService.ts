import type {
  AccountWithBalance,
  AuthSession,
  BulkImportResult,
  BulkImportRowInput,
  ChartAccount,
  CommandMeta,
  Contact,
  ContactRoleView,
  ContactSideBalances,
  DayClosingRecord,
  DemoBackupMeta,
  DemoBackupType,
  DemoUser,
  Employee,
  ExpenseRecord,
  InventoryMovement,
  JournalEntry,
  OpenDaySummary,
  OpenItemPreview,
  PaymentRouteKind,
  Product,
  ProductStockSummary,
  ReturnEvent,
  RouteId,
  ServiceResult,
  SettlementRecord,
  StaffBalanceSummary,
  StaffSalaryAccrual,
  SupplierPurchaseReferencesPayload,
  TradeDocument,
  UnitSettings,
  WorkspaceSettings,
} from '../types/domain';
import type {
  CompanyProfileInput,
  LanguageSettingsInput,
  LoginInput,
} from '../schemas/foundation';
import type {
  ContactUpsertInput,
  EmployeeUpsertInput,
  PackageSizesInput,
  ProductUpsertInput,
  UnitSettingsInput,
} from '../schemas/master';
import type {
  OpeningCashInput,
  OpeningContactInput,
  OpeningStockInput,
  PostAccountTransferInput,
  PostOtherIncomeInput,
  PostPartySetoffInput,
  PostPaymentBatchInput,
  PostPurchaseInput,
  PostPurchaseReturnInput,
  PostSalaryAccrualInput,
  PostSaleInput,
  PostSaleReturnInput,
  PostVoucherInput,
  StockEventInput,
  UpsertCoaAccountInput,
} from '../schemas/trading';
import type {
  DayEndCloseInput,
  ResetDemoInput,
  UserPrivilegesInput,
  UserUpsertInput,
} from '../schemas/utilities';

export interface BootstrapPayload {
  settings: WorkspaceSettings;
  unitSettings: UnitSettings;
  session: AuthSession | null;
  storageBackend: 'indexeddb' | 'memory-fallback';
}

export type ContactUpsertOutcome =
  | { status: 'saved'; contact: Contact }
  | { status: 'needs_dual_role_confirmation'; existingContact: Contact };

/**
 * Canonical ERP service contract shared between the React renderer,
 * the Phase F0–F7 local mock adapter, and the future Phase E1 Electron IPC bridge.
 */
export interface IErpService {
  getBootstrapState(): Promise<ServiceResult<BootstrapPayload>>;
  login(input: LoginInput, meta?: CommandMeta): Promise<ServiceResult<AuthSession>>;
  logout(meta?: CommandMeta): Promise<ServiceResult<void>>;
  getSettings(): Promise<ServiceResult<WorkspaceSettings>>;
  updateLanguageSettings(
    input: LanguageSettingsInput,
    meta: CommandMeta,
  ): Promise<ServiceResult<WorkspaceSettings>>;
  updateCompanyProfile(
    input: CompanyProfileInput,
    meta: CommandMeta,
  ): Promise<ServiceResult<WorkspaceSettings>>;
  checkRouteAccess(routeId: RouteId): Promise<ServiceResult<{ allowed: boolean; reason?: string }>>;

  // Batch F1 — Master Accounts
  listContacts(roleView?: ContactRoleView): Promise<ServiceResult<Contact[]>>;
  upsertContact(
    input: ContactUpsertInput,
    meta: CommandMeta,
  ): Promise<ServiceResult<ContactUpsertOutcome>>;
  setContactActive(
    id: string,
    active: boolean,
    meta: CommandMeta,
  ): Promise<ServiceResult<Contact>>;
  deleteContact(id: string, meta: CommandMeta): Promise<ServiceResult<void>>;

  listEmployees(): Promise<ServiceResult<Employee[]>>;
  upsertEmployee(
    input: EmployeeUpsertInput,
    meta: CommandMeta,
  ): Promise<ServiceResult<Employee>>;
  setEmployeeActive(
    id: string,
    active: boolean,
    meta: CommandMeta,
  ): Promise<ServiceResult<Employee>>;
  deleteEmployee(id: string, meta: CommandMeta): Promise<ServiceResult<void>>;

  getUnitSettings(): Promise<ServiceResult<UnitSettings>>;
  updateUnitSettings(
    input: UnitSettingsInput,
    meta: CommandMeta,
  ): Promise<ServiceResult<UnitSettings>>;

  listProducts(): Promise<ServiceResult<Product[]>>;
  upsertProduct(
    input: ProductUpsertInput,
    meta: CommandMeta,
  ): Promise<ServiceResult<Product>>;
  updateProductPackageSizes(
    input: PackageSizesInput,
    meta: CommandMeta,
  ): Promise<ServiceResult<Product>>;
  setProductActive(
    id: string,
    active: boolean,
    meta: CommandMeta,
  ): Promise<ServiceResult<Product>>;
  deleteProduct(id: string, meta: CommandMeta): Promise<ServiceResult<void>>;
  bulkImportProducts(
    rows: BulkImportRowInput[],
    meta: CommandMeta,
  ): Promise<ServiceResult<BulkImportResult>>;

  // Batch F2 — Opening Balances & Purchase Management
  listAccounts(): Promise<ServiceResult<AccountWithBalance[]>>;
  listOpeningRegister(): Promise<ServiceResult<JournalEntry[]>>;
  postOpeningContact(
    input: OpeningContactInput,
    roleView: ContactRoleView,
    meta: CommandMeta,
  ): Promise<ServiceResult<JournalEntry[]>>;
  postOpeningStock(
    input: OpeningStockInput,
    meta: CommandMeta,
  ): Promise<ServiceResult<JournalEntry>>;
  postOpeningCash(
    input: OpeningCashInput,
    meta: CommandMeta,
  ): Promise<ServiceResult<JournalEntry>>;

  listProductStockSummaries(): Promise<ServiceResult<ProductStockSummary[]>>;
  listInventoryMovements(
    kinds?: InventoryMovement['kind'][],
  ): Promise<ServiceResult<InventoryMovement[]>>;
  postStockEvent(
    input: StockEventInput,
    meta: CommandMeta,
  ): Promise<ServiceResult<InventoryMovement>>;

  listTradeDocuments(
    kind: 'purchase' | 'sale',
    options?: { includeOpening?: boolean },
  ): Promise<ServiceResult<TradeDocument[]>>;
  getSupplierPurchaseReferences(
    contactId: string,
  ): Promise<ServiceResult<SupplierPurchaseReferencesPayload>>;
  postPurchase(
    input: PostPurchaseInput,
    meta: CommandMeta,
  ): Promise<ServiceResult<TradeDocument>>;
  postPurchaseReturn(
    input: PostPurchaseReturnInput,
    meta: CommandMeta,
  ): Promise<ServiceResult<ReturnEvent>>;

  // Batch F3 — Sales & Sales Returns
  getLastSoldRates(): Promise<ServiceResult<Record<string, { rate: string; unit: string }>>>;
  getContactSideBalances(contactId?: string): Promise<ServiceResult<ContactSideBalances[]>>;
  postSale(input: PostSaleInput, meta: CommandMeta): Promise<ServiceResult<TradeDocument>>;
  postSaleReturn(
    input: PostSaleReturnInput,
    meta: CommandMeta,
  ): Promise<ServiceResult<ReturnEvent>>;

  // Batch F4 — Payments, Receipts, Expenses, Staff & Party Set-off
  listEligibleOpenItems(
    contactId: string,
    side: 'sale' | 'purchase',
  ): Promise<ServiceResult<OpenItemPreview[]>>;
  listStaffBalances(): Promise<ServiceResult<StaffBalanceSummary[]>>;
  listSalaryAccruals(employeeId?: string): Promise<ServiceResult<StaffSalaryAccrual[]>>;
  postSalaryAccrual(
    input: PostSalaryAccrualInput,
    meta: CommandMeta,
  ): Promise<ServiceResult<StaffSalaryAccrual>>;
  listExpenseRecords(): Promise<ServiceResult<ExpenseRecord[]>>;
  listSettlementRecords(): Promise<ServiceResult<SettlementRecord[]>>;
  listPaymentJournals(routeKind: PaymentRouteKind): Promise<ServiceResult<JournalEntry[]>>;
  postPaymentBatch(
    input: PostPaymentBatchInput,
    meta: CommandMeta,
  ): Promise<ServiceResult<JournalEntry[]>>;
  postPartySetoff(
    input: PostPartySetoffInput,
    meta: CommandMeta,
  ): Promise<ServiceResult<JournalEntry>>;

  // Batch F5 + F6 — Accounts, Vouchers, Transfers, Other Income & Read-only Journals
  upsertAccount(
    input: UpsertCoaAccountInput,
    meta: CommandMeta,
  ): Promise<ServiceResult<ChartAccount>>;
  postVoucher(
    input: PostVoucherInput,
    meta: CommandMeta,
  ): Promise<ServiceResult<JournalEntry>>;
  postAccountTransfer(
    input: PostAccountTransferInput,
    meta: CommandMeta,
  ): Promise<ServiceResult<JournalEntry>>;
  postOtherIncome(
    input: PostOtherIncomeInput,
    meta: CommandMeta,
  ): Promise<ServiceResult<JournalEntry>>;
  listJournalEntries(): Promise<ServiceResult<JournalEntry[]>>;

  // Batch F7 — Users, Privileges, Day End, Demo Backup/Restore & Reset
  listUsers(): Promise<ServiceResult<DemoUser[]>>;
  upsertUser(
    input: UserUpsertInput,
    meta: CommandMeta,
  ): Promise<ServiceResult<DemoUser>>;
  saveUserPrivileges(
    input: UserPrivilegesInput,
    meta: CommandMeta,
  ): Promise<ServiceResult<DemoUser>>;
  getDayEndState(): Promise<
    ServiceResult<{ openDay: OpenDaySummary; history: DayClosingRecord[] }>
  >;
  closeBusinessDay(
    input: DayEndCloseInput,
    meta: CommandMeta,
  ): Promise<
    ServiceResult<{
      closedRecord: DayClosingRecord;
      nextBusinessDate: string;
      backupCreated?: DemoBackupMeta;
    }>
  >;
  listBackupHistory(): Promise<ServiceResult<DemoBackupMeta[]>>;
  createBackupSnapshot(
    type: DemoBackupType,
    meta?: CommandMeta,
  ): Promise<ServiceResult<{ meta: DemoBackupMeta; jsonText: string }>>;
  getBackupSnapshotText(
    backupId: string,
  ): Promise<ServiceResult<{ meta: DemoBackupMeta; jsonText: string }>>;
  getBackupPreferences(): Promise<
    ServiceResult<{ autoBackupEnabled: boolean; lastSavedAt: string }>
  >;
  setAutoBackupEnabled(
    enabled: boolean,
  ): Promise<ServiceResult<{ autoBackupEnabled: boolean }>>;
  restoreBackupSnapshot(
    jsonText: string,
    meta: CommandMeta,
  ): Promise<
    ServiceResult<{ safetyBackup: DemoBackupMeta; restoredSchemaVersion: number }>
  >;
  resetDemoWorkspace(
    input: ResetDemoInput,
    meta: CommandMeta,
  ): Promise<ServiceResult<BootstrapPayload>>;
}
