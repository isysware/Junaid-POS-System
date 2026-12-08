# Junaid POS System — Final Ready-to-Use Client Delivery Report (v1.0.3)

**Date:** 2026-12-08  
**Installer:** `release/client-delivery/iSysware-Trading-ERP-Setup-1.0.3-Client-x64.exe`  
**Size:** `188,063,472` bytes  
**SHA-256:** `BE2EF1536A56FFF274C5BCC5B81AA95BE0742919373C5F5B282A9DAEBA6B20F7`  
**Standard v1.0.3 Installer Preserved:** `release/client-delivery/iSysware-Trading-ERP-Setup-1.0.3-x64.exe`

---

## 1. Fresh Client Database Verification

- **Source Seed Database:** `backend/prisma/client-seed.sqlite` (created via `prisma migrate deploy` across all 5 migrations + `ensureSystemInitialized`).
- **Preconfigured Account:** Single active Protected Owner (`Display Name: Super Admin`, `isProtectedOwner: true`, `active: true`), password hashed with canonical `scrypt` (`hashPassword`). No plaintext credentials exist in source code, installer scripts, migrations, logs, or this report.
- **Zero Business / Test Data Verified:**
  - `users`: `1` (Protected Owner only)
  - `coa` (Chart of Accounts): `31` (default COA)
  - `contacts`: `0`
  - `products`: `0`
  - `employees`: `0`
  - `journals`: `0`
  - `backups`: `0`
  - `audits`: `0`
  - `PRAGMA integrity_check`: `ok`
  - `PRAGMA foreign_key_check`: `0` errors
- **Initial Business Date:** Set dynamically to the actual first installation date (`YYYY-MM-DD`) when `electron/src/dbLifecycle.ts` initializes a fresh database.

---

## 2. Existing-Data Protection & Upgrade Compatibility

- In `electron/src/dbLifecycle.ts`, `client-seed.sqlite` is **only** copied when `!dbExisted` (`databasePath` does not exist or is 0 bytes).
- On existing installations or upgrades (v1.0.2 → v1.0.3), `dbExisted` is `true`: the existing `trading_erp.sqlite`, user accounts, business data, `Backups/`, and `config/app-config.json` are **never** overwritten or reset.
- Electron lifecycle verification (`electron/src/lifecycle.test.ts`): **2/2 tests passed**.

---

## 3. Scope & Security Confirmation

- No unrelated business modules (Sales, Purchases, Inventory, Accounting, Reports, Printing, User privileges, Backup & Restore, Day End) were modified.
- No changes were pushed to GitHub.
- **Remaining Manual Check:** Run `iSysware-Trading-ERP-Setup-1.0.3-Client-x64.exe` on a clean Windows machine to confirm first-launch Login screen, sign-in with the client credentials, and zero-balance reports.
