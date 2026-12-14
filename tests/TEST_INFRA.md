# Test Infrastructure — Expense SaaS Kita (`expense-saas`)

## Test Philosophy
This test suite follows a **4-Tier Opaque-Box + Dual-Mode Security Rules** testing methodology derived directly from `ORIGINAL_REQUEST.md` (R1–R6) and `PROJECT.md` (Feature Inventory #1–#22 and Interface Contracts):
- **Opaque-Box Contract Verification**: Every test exercises real exported functions, React components (`react-dom/server` SSR + contract checks), HTTP handlers (`server/handlers/*`, `api/*`), migration scripts (`scripts/migrate-from-married-tools.mjs`), PWA build artifacts, and `firestore.rules` without modifying production source files or duplicating production logic in tests.
- **Zero False Passes**: Features under parallel development (`M1`–`M5`) are loaded via `fs.existsSync` + dynamic `import(...)` so the suite boots cleanly without module-resolution crashes, while missing or incomplete deliverables fail loudly with explicit diagnostic messages (e.g., `Missing M2 deliverable: public/icon-192.png`).
- **Legacy Boundary Guard**: `c:\Users\Wahyu Dermawan\Documents\Claude\Projects\Married Tools\marriage-prep-app` is 100% read-only / untouched.

---

## Feature Inventory (#1–#22) Mapped Across Areas 1–11

| Area | Test File | Feature Inventory # | Scope |
|------|-----------|---------------------|-------|
| **Area 1: WIB-Safe Local Dates** | `tests/wibDateAndCurrency.test.ts` | #4 | `date.ts`, `00:15 WIB` vs `17:15 UTC` midnight rollover, Dec 31 -> Jan 1 WIB, leap year Feb 29, `QuickLogSheet` date `max`, `TopBar` month navigation |
| **Area 2: Currency, Math Keypad & IDR Locale** | `tests/wibDateAndCurrency.test.ts` | #2, #3 | `currency.ts` (`formatIdr`, `formatCompactIdr`, `parseIdr`, `evaluateMathExpr`), `i18n.ts` ID/EN parity & category separation, `QuickLogSheet` `000`/`+`/`-` keypad & chips |
| **Area 3: Transfers, Cross-Privacy Masking & Refund/Cashback** | `tests/pocketMathAndTransfers.test.ts` | #5, #6 | Paired `out`/`in` transfers, `private -> shared/readonly` masking (`Transfer dari <Name>`), `shared -> private` non-leakage, paired edit/delete `writableUids`, refund offset floored at `0` (including `[expense, refund]` and `[refund, expense]` orderings) |
| **Area 4: Pockets, Privacy Scope & Visibility Downgrade Guard** | `tests/pocketMathAndTransfers.test.ts` | #8, #9, #13 | Wallet/Budget/Goal `progressPct`, carry-over balance, archive guard (`activeOwnCount > 1`), `filterPocketsByScope` (`self`/`partner`/`combined`), `PocketPage` `shared -> private/readonly` guard when partner entries exist |
| **Area 5: Beranda Feed, Search, Filter & Sort** | `tests/pocketMathAndTransfers.test.ts` | #7 | `BerandaPage` hero stats (`+Xrb di Bersama`), date grouping & `daySpend`, search across notes/localized categories, filter/sort modal, empty states, `readonly` row lock |
| **Area 6: Ringkasan Analytics** | `tests/ringkasanAnalytics.test.ts` | #14, #15 | 6-mo & 12-mo yearly view toggle, tap-a-category transaction drilldown, MoM % comparison (including `0` prev month), real-calendar 3-mo Free boundary (year wrap & Feb/Mar), `.xlsx` export via `xlsx` |
| **Area 7: Billing, Free/Pro Limits, Banners, Soft-Downgrade & Mayar Webhook** | `tests/billingAndCoupleContracts.test.ts` | #16, #17, #18 | `billingService.ts` tier caps (`3` pockets, `1` shared, `3` custom cats), `isProActive`, `getDaysUntilExpiry` (H-3/H-1), soft-downgrade read-only + renewal recovery, Batch 1 `299rb` / Batch 2 `399rb` / Monthly `29rb->39rb`, Mayar webhook idempotency & 200-seat cap |
| **Area 8: Couple Backend & UI Contracts** | `tests/billingAndCoupleContracts.test.ts` | #10, #11, #12 | `GET /api/launch-config`, `POST /api/couple/invite` (6-char code, 24h TTL, `409`/`429`), `POST /api/couple/accept` (`inheritedPro` sync, `400`/`404`/`409`/`410`), `POST /api/couple/unpair` (archive snapshot, isolation), `ProfilPage` Couple UI |
| **Area 9: Auth, Public Landing Page, Onboarding & PWA Assets** | `tests/landingOnboardingMigrationPwa.test.ts` | #1, #19, #20 | `authService` bootstrap (`users/{uid}` + `Dompet Utama`), `LandingPage` pre-`AuthScreen` + pricing + 200-seat counter + `/api/launch-config` fallback, `OnboardingModalProps`, `>=44px` touch targets, `192x192` & `512x512` PNGs + manifest + `apple-touch-icon`, `persistentLocalCache` |
| **Area 10: Read-Only Migration Dry-Run & Launch Readiness** | `tests/landingOnboardingMigrationPwa.test.ts` | #21, #22 | `scripts/migrate-from-married-tools.mjs` (`--dry-run` default, `--target-uid` required, `--input-file`, pocket `nilai`/`value`, `Dompet Utama` orphan fallback, `cat.id` mapping, missing `type -> 'expense'`, zero live writes), `docs/*` presence |
| **Area 11: Firestore Security Rules & Multi-Tenant Isolation** | `tests/firestore.rules.test.ts` | #10–#12, #16, #17 | Dual-mode: live `@firebase/rules-unit-testing` when emulator is reachable + always-on deterministic structural/rule-parser assertions on `firestore.rules` (all 7 collections + default deny) |

---

## Test Architecture
- **Runner**: Standalone `vitest.config.ts` (`environment: 'node'`, `include: ['tests/**/*.test.ts']`, `testTimeout: 15000`).
- **Fixtures & Mocks (`tests/helpers/testFixtures.ts`)**:
  - Opaque-box entity builders: `makeUser`, `makePocket`, `makeTx`, `makeCategory`.
  - WIB / Clock helpers for deterministic timezone & calendar testing.
  - Genuine in-memory Firestore Admin & Auth mock (`createInMemoryAdminEnv`) supporting collections, doc snapshots, `where`/`orderBy`/`limit`, `runTransaction`, `writeBatch`, `FieldValue.increment`, and `verifyIdToken` for exercising M1 `server/handlers/*.ts` and `api/**/*.ts`.
- **Dual-Mode Firestore Security Rules (`tests/firestore.rules.test.ts`)**:
  - Probes `@firebase/rules-unit-testing` availability AND TCP reachability of `FIRESTORE_EMULATOR_HOST` / `127.0.0.1:8080`.
  - Runs live emulator rule evaluations when both are present, and always runs deterministic rule-parser invariants on `firestore.rules` while logging live-emulator status explicitly.

---

## Tier 4 — Real-World Application Scenarios (`tests/e2eScenarios.test.ts`)
1. **Scenario 1**: Indonesian Couple Monthly Payday -> Budget Allocation -> Cross-Privacy Transfers -> Refund & Visibility Guard -> Month-End `combined` Ringkasan + `.xlsx` Export.
2. **Scenario 2**: Pro Expiry H-3 -> H-1 -> Non-Destructive Soft-Downgrade Read-Only -> Mayar Webhook Renewal & Recovery.
3. **Scenario 3**: Legacy `married-tools-kita` Solo User Migration Dry-Run (`nilai`, orphan `Dompet Utama`, `cat.id`, WIB dates, zero writes).
4. **Scenario 4**: Offline PWA Build & Manifest + WIB Midnight (`00:15 WIB` / `17:15 UTC`) Logging + Multi-Tenant Firestore Security Isolation.
5. **Scenario 5**: Founding Lifetime 200-Seat Launch Rush (Batch 1 `299rb` #100 -> Batch 2 `399rb` #101 -> Seat #200 -> Seat #201 HTTP `409` Cap).

---

## Coverage Thresholds
- **Tier 1 (Feature Coverage)**: `>= 5` test cases per feature area across all 11 areas (`62` total cases).
- **Tier 2 (Boundary & Corner Cases)**: `>= 5` test cases per feature area across all 11 areas (`63` total cases).
- **Tier 3 (Cross-Feature Pairwise)**: `8` pairwise combination specs (`T3-PAIR-01..08`).
- **Tier 4 (Real-World Application Scenarios)**: `5` full end-to-end scenario scripts.
