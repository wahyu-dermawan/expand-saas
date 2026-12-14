# Migration Guide: `married-tools-kita` → `expense-saas-kita`

One-time, strictly read-only CLI (`scripts/migrate-from-married-tools.mjs`) that reads daily expense data from `married-tools-kita` (`workspaces/couple-shared/{pockets,expenses,expenseCategories}`) and migrates it into a single user's `expense-saas-kita` account (`users`, `pockets`, `categories`, `transactions`).

## Safety Guarantees

1. **Dry-run by default**: Running without `--commit` writes **zero** Firestore documents.
2. **Strictly read-only source**: Source Firestore connections only call `getDocs` / `.get()`. `marriage-prep-app` (`married-tools-kita`) is never modified.
3. **Explicit commit confirmation**: `--commit` requires `--confirm-uid <uid>` matching `--target-uid <uid>` **and** is rejected whenever `--input-file` is used (fixtures can never be accidentally committed to live Firestore).
4. **Target UID verification**: When committing with the Firebase Client SDK, the script verifies `authUser.uid === --target-uid` before writing anything.
5. **Pre-flight `firestore.rules` validation**: Every generated document is validated locally via `validateMigratedBundle()` against `firestore.rules` allowlists, bounds, WIB dates, and ACL invariants before reporting or committing.
6. **Idempotent & multi-tenant safe**: Document IDs are deterministic and scoped to the target UID (`mig-pkt-<uid8>-...`, `mig-cat-<uid8>-...`, `mig-exp-<uid8>-...`), existing `createdAt` values are preserved on re-runs, and `users/{uid}` / `Dompet Utama` are created only if missing (without `billing` or `couple`).

---

## CLI Flags

| Flag | Required | Default | Description |
| --- | --- | --- | --- |
| `--target-uid <uid>` | Yes | — | Target Firebase Auth UID in `expense-saas-kita`. |
| `--input-file <path>` | No | — | Offline JSON export (`{ pockets, expenses, expenseCategories }`) for dry-run testing. |
| `--owner-email <email>` | No | all | Case-insensitive filter on `pockets.ownerEmail` and `expenses.ownerEmail`. |
| `--target-name <name>` | No | email prefix / `Migrated` | Display name used for `createdByName` and bootstrapped `profile.displayName`. |
| `--mode <wallet\|budget>` | No | `wallet` | `wallet`: `initialBalance = nilai`, `monthlyBudget = null`. `budget`: `initialBalance = 0`, `monthlyBudget = nilai`. |
| `--initial-balance-from-budget` | No | `false` | In `budget` mode, also sets `initialBalance = numericNilai` (prevents negative historical carry-over balances if desired). |
| `--legacy-cat-policy <custom\|lainnya>` | No | `custom` | `custom`: auto-creates custom categories for referenced `'pakaian'` / `'pernikahan'`. `lainnya`: maps them to `'lainnya'`. |
| `--dry-run` | No | `true` | Preview transformation and validation without writing. |
| `--commit` | No | `false` | Write transformed documents to `expense-saas-kita` (requires `--confirm-uid`). |
| `--confirm-uid <uid>` | With `--commit` | — | Must exactly match `--target-uid`. |
| `--out-report <path>` | No | — | Save full JSON report (`meta`, `summary`, `warnings`, `mappings`, `bootstrap`, docs). |
| `--source-service-account <path>` | No | — | Path to `married-tools-kita` Admin SDK service account JSON. |
| `--target-service-account <path>` | No | — | Path to `expense-saas-kita` Admin SDK service account JSON (requires `firebase-admin`). |

---

## Environment Variables (No Hardcoded Secrets)

### Source (`married-tools-kita`) — Choose One

1. **Client SDK (works out of the box with existing `firebase` dependency)**:
   ```bash
   SOURCE_FIREBASE_PROJECT_ID=married-tools-kita
   SOURCE_FIREBASE_API_KEY=<married-tools-web-api-key>
   SOURCE_FB_EMAIL=<source-user-email>
   SOURCE_FB_PASSWORD=<source-user-password>
   ```
   *(Falls back to `FB_EMAIL` / `FB_PASSWORD` or interactive TTY prompts if omitted.)*

2. **Service Account / Admin SDK (optional, requires `firebase-admin` installed)**:
   ```bash
   SOURCE_GOOGLE_APPLICATION_CREDENTIALS=/path/to/married-tools-sa.json
   # or SOURCE_SERVICE_ACCOUNT_JSON='{"type":"service_account",...}'
   ```

### Target (`expense-saas-kita`, only needed for `--commit`) — Choose One

1. **Client SDK (auto-loads `.env` `VITE_FIREBASE_*` keys)**:
   ```bash
   # Uses VITE_FIREBASE_* from .env (or TARGET_FIREBASE_*)
   TARGET_FB_EMAIL=<target-user-email>
   TARGET_FB_PASSWORD=<target-user-password>
   ```
   *(Verifies signed-in UID === `--target-uid`.)*

2. **Service Account / Admin SDK (optional, requires `firebase-admin` installed)**:
   ```bash
   TARGET_GOOGLE_APPLICATION_CREDENTIALS=/path/to/expense-saas-sa.json
   # (or GOOGLE_APPLICATION_CREDENTIALS)
   ```

---

## Schema Mapping & Quirks Handled

- **Pocket `nilai ?? value ?? 0`**: Handles `nilai`, legacy `value` (`seed_pocket.mjs`), `null`, numeric strings, and clamps negative/non-numeric values to `0` with warnings.
- **Custom categories (`expenseCategories`)**: Resolves `expenses.category` against `cat.value` first (then `cat.id`), truncates/hashes IDs to `<= 50` chars (`firestore.rules` `categoryId` limit), and defaults empty `emoji`/`color`.
- **Legacy slugs (`pakaian`, `pernikahan`)**: Not present in `expense-saas` default categories; auto-emitted as custom categories (`--legacy-cat-policy custom`) or mapped to `lainnya` (`--legacy-cat-policy lainnya`). Unknown slugs fall back to `lainnya` with a warning.
- **Orphaned / null / cross-owner `pocketId`**: Remapped to `pocket-main-<uid8>` (`Dompet Utama`), which is bootstrapped if missing on commit.
- **Missing `type`**: Defaults to `'expense'` (`'income'` preserved).
- **Dates & timestamps**: Preserves valid `YYYY-MM-DD`; converts ISO datetimes and missing-date `timestamp` (including Firestore `{ seconds, nanoseconds }`) to WIB (`Asia/Jakarta`, UTC+7); derives deterministic `createdAt > 0`; skips unrecoverable dates or `amount <= 0` with warnings.
- **Notes**: `null`/`undefined` coerced to `""`; trimmed and bounded to `<= 300` chars.

---

## Example Commands

### 1. Offline Dry-Run Against Sample Fixture
```bash
node scripts/migrate-from-married-tools.mjs \
  --input-file scripts/fixtures/sample-married-tools.json \
  --target-uid test-uid-12345678 \
  --owner-email partner_a@example.com
```

### 2. Live Read-Only Dry-Run from `married-tools-kita` (Saving JSON Preview)
```bash
SOURCE_FIREBASE_API_KEY="your-source-api-key" \
SOURCE_FB_EMAIL="partner_a@example.com" \
SOURCE_FB_PASSWORD="your-password" \
node scripts/migrate-from-married-tools.mjs \
  --target-uid "<expense-saas-uid>" \
  --owner-email "partner_a@example.com" \
  --mode wallet \
  --out-report migration-preview.json
```

### 3. Live Commit to `expense-saas-kita` (Requires `--commit` + Matching `--confirm-uid`)
```bash
SOURCE_FIREBASE_API_KEY="your-source-api-key" \
SOURCE_FB_EMAIL="partner_a@example.com" \
SOURCE_FB_PASSWORD="your-source-password" \
TARGET_FB_EMAIL="partner_a@example.com" \
TARGET_FB_PASSWORD="your-target-password" \
node scripts/migrate-from-married-tools.mjs \
  --target-uid "<expense-saas-uid>" \
  --confirm-uid "<expense-saas-uid>" \
  --owner-email "partner_a@example.com" \
  --mode wallet \
  --commit \
  --out-report migration-commit-report.json
```

---

## Post-Migration Verification Checklist

1. Inspect the dry-run report (`warnings`, `skippedTransactions`, `pocketRemaps`, `categories`) before running `--commit`.
2. Sign into `expense-saas-kita.web.app` with the migrated user's account.
3. Verify **Pocket** tab shows `Dompet Utama` and all migrated pockets with expected `initialBalance` / `monthlyBudget`.
4. Verify **Beranda** & **Ringkasan** display migrated expenses/incomes with correct WIB dates and category labels (no orphaned hidden transactions).
5. If on the Free tier and >3 pockets or >3 custom categories were migrated, confirm read-only soft-downgrade displays historical data safely without data loss.
