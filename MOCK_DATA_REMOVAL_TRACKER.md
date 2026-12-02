# Mock Data Removal Tracker

**Project:** Junaid POS System — iSysware Trading ERP  
**Last Updated:** 2026-12-02 (Batch B1 Completed)

This tracker records every temporary mock dependency, dummy seed source, real backend replacement status, frontend integration status, and production verification state across batches **B0.2 → B1 → D1 → E1 → R1**.

| Module / Area | Temporary Mock / Legacy Source | Real Backend Status | Frontend Integration Status | Production Initialization Status | Verification Evidence |
|---|---|---|---|---|---|
| **Pre-Backend Frontend Seed (`demoDb.ts`)** | Previously seeded sample company, `C-001`–`C-003`, `EMP-001`, `BT-101`–`BT-108`, `OPEN-001`, `PUR-0001`, `cashier / demo123` | N/A (Frontend demo layer) | Removed in **B0.2** (`createInitialDemoWorkspace()` starts at `0` business records) | Clean (`0` business records) | `frontend/src/tests/mockDataCleanup.test.tsx` + `MOCK_DATA_CLEANUP_REPORT.md` |
| **Authentication & First-Run Owner** | `TEMP_DEV_OWNER_SALT` / `TEMP_DEV_OWNER_PASS` (`owner / demo123`) in `frontend/src/mocks/demoDb.ts` | **Implemented in B1** (`POST /api/auth/setup-owner`, `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/logout`, `scrypt` + JWT + DB `AuthSession`) | Deferred to backend/IPC integration phase (**E1**); `MockErpService` retained temporarily so existing frontend remains unbroken | **Clean in Backend SQLite:** `0` users on fresh init; no hardcoded passwords; legacy `owner/demo123` & `cashier/demo123` rejected (`401`) | `backend/tests/auth.test.ts`, `backend/tests/mockDataPrevention.test.ts` |
| **Users & RBAC Privileges** | `MockErpService.listUsers`, `upsertUser`, `saveUserPrivileges` in IndexedDB | **Implemented in B1** (`GET/POST/PUT /api/users`, `PUT /api/users/:id/privileges`, `GET /api/permissions/catalog`, protected-owner safeguards) | Deferred to integration phase (**E1**) | **Clean:** `0` operator users or fake permissions on fresh DB | `backend/tests/rbac.test.ts`, `backend/tests/mockDataPrevention.test.ts` |
| **Security & Operation Audit Trail** | Not persisted in IndexedDB demo | **Implemented in B1** (`AuditLog` table + SQLite append-only triggers + `GET /api/audit` + automatic secret redaction) | Deferred to integration phase (**E1**) | **Clean:** `0` audit rows on fresh DB | `backend/tests/audit.test.ts` |
| **System Settings & Company Profile** | `WorkspaceSettings` in IndexedDB `isysware_erp_demo_v1` | **Implemented in B1** (`WorkspaceConfig` table, `GET /api/system/bootstrap`, `GET /api/system/settings`, `PUT /api/system/language`, `PUT /api/system/company`) | Deferred to integration phase (**E1**); owner browser IndexedDB & Company Profile preserved untouched | **Clean:** Neutral `iSysware Trading ERP` config, blank address/phone/email/logo, `isOwnerInitialized: false` | `backend/tests/foundation.test.ts`, `backend/tests/mockDataPrevention.test.ts` |
| **Health & Readiness** | Browser-only demo mode | **Implemented in B1** (`GET /health`, `GET /api/health` executing live SQLite `SELECT 1` & owner readiness check; returns `503` on failure) | Deferred to integration phase (**E1**) | **Clean:** No fake-ready status | `backend/tests/health.test.ts`, `backend/tests/foundation.test.ts` |
| **Master Accounts (Contacts, Employees, Products, Units)** | `MockErpService` in `frontend/src/mocks/mockErpService.ts` | **Pending (Prompt 02 — D1 & Domain Batches)** | Temporary `MockErpService` active | Not yet in SQLite schema | Scheduled for D1+ |
| **Chart of Accounts (31 Accounts), Opening Balances, Journals** | `DEFAULT_COA` in `shared/src/constants/accounts.ts`, `MockErpService` | **Pending (Prompt 02 — D1)** (Will seed 31 `DEFAULT_COA` accounts at `0` balance only) | Temporary `MockErpService` active | Not yet in SQLite schema | Scheduled for D1+ |
| **Purchases, Sales, Returns, FIFO, Payments, Reports, Day End** | `MockErpService` + `shared/src/calculations/*` | **Pending (D1 & Domain Batches)** (Precision & transaction infrastructure prepared in B1) | Temporary `MockErpService` active | Not yet in SQLite schema | Scheduled for D1+ |
| **Backup & Restore (SQLite Online Backup)** | `demoBackupArchive.ts` (JSON IndexedDB archive) | **Pending (D1 / E1)** | Temporary JSON demo backup active | Local SQLite backup API planned for D1/E1 | Pre-B1 backup verified via `VACUUM INTO` |

---

## Global Policy Verification (B1)

- [x] Zero dummy customers, suppliers, parties, employees, products, invoices, journals, or balances in `backend/prisma/erp.db`.
- [x] No automatic migration of browser IndexedDB records into SQLite.
- [x] Owner's existing browser Company Profile and IndexedDB workspace left completely untouched.
- [x] Automated test suites (`tests/*.test.ts`) isolated inside temporary `os.tmpdir()` SQLite files; zero test fixtures imported by `backend/src/`.
