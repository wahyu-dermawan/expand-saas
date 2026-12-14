# Deployment & Operations Guide (`R5`, `d7-1`)

> **Milestone:** `M5_launch_kit` · **Targets:** Firebase Hosting (`expense-saas-kita.web.app`), Cloud Firestore (`asia-southeast2`), Vercel Serverless Functions (`api/*`), and Mayar Billing.  
> **Note on Current Repo State:** `M1_backend` (`api/*`, `server/*`, `vercel.json`), `M2_analytics_polish_pwa`, `M4_migration`, and `E2E_testing_track` are on disk, while `M3_couple_billing_landing` (`src/components/LandingPage.tsx`, `src/components/RenewalBanner.tsx`, `src/services/apiClient.ts`, and `VITE_API_BASE_URL=` in `.env.example`) is still pending merge. Ensure `M3_couple_billing_landing` is also merged before executing the full production deployment steps below.

---

## 1. Prerequisites & Local Build Verification

### Required Tools & Accounts
- **Node.js 20+** (verified `v24.21.0` on workspace) & **npm 10+**
- **Firebase CLI** (`firebase-tools`) logged into the project owning `expense-saas-kita`
- **Vercel CLI** (`vercel`) or Vercel Git integration for deploying `api/*`
- **Mayar Account** with 3 product/checkout links and Webhook Secret configured

### 1.2 Install Dependencies & Verify Local Build & Typecheck
Always pass the official npm registry if your environment uses a custom mirror:

```powershell
cd "c:\Users\Wahyu Dermawan\Documents\Claude\Projects\expense-saas"
npm install --registry=https://registry.npmjs.org/
npm run typecheck
npm run typecheck:server
npm run build
```

- `npm run typecheck` checks the frontend (`tsc --noEmit`).
- `npm run typecheck:server` checks the Vercel backend & handlers (`tsc -p tsconfig.server.json --noEmit`).
- `npm run build` runs `tsc && vite build`.

Expected build outputs in `dist/`:
- `dist/index.html`
- `dist/sw.js` & `dist/registerSW.js`
- `dist/manifest.webmanifest`
- `dist/icon.svg`, `dist/icon-192.png`, `dist/icon-512.png`, `dist/apple-touch-icon.png`

> **Windows Restricted-Shell Note (`EPERM` on `configstore`):** Running `firebase` CLI inside sandboxed agent shells can fail with `Error: EPERM: operation not permitted, open '...\configstore\firebase-tools.json'`. Run `firebase login` and `firebase deploy` from a standard local PowerShell/Terminal session (or set `FIREBASE_TOKEN` / `GOOGLE_APPLICATION_CREDENTIALS` in CI/remote sessions).

---

## 2. Firebase Project Setup (`expense-saas-kita`, `asia-southeast2`)

### 2.1 Project Config Summary (Already on Disk)
- **`.firebaserc`:** default project `"expense-saas-kita"`.
- **`firebase.json`:**
  - `firestore.rules`: `"firestore.rules"`
  - `firestore.indexes`: `"firestore.indexes.json"`
  - `firestore.location`: `"asia-southeast2"` (Jakarta)
  - `auth.providers.emailPassword`: `true`
  - `hosting.public`: `"dist"`, SPA rewrite `** -> /index.html`

### 2.2 Enable Auth Provider & Authorized Domains
In **Firebase Console -> `expense-saas-kita` -> Authentication**:
1. **Sign-in method:** Enable **Email/Password** (required by `src/components/AuthScreen.tsx`; otherwise signup throws `auth/operation-not-allowed`).
2. **Settings -> Authorized domains:** Confirm all active origins are listed:
   - `expense-saas-kita.web.app`
   - `expense-saas-kita.firebaseapp.com`
   - `localhost`
   - *(Optional)* Your custom production domain (e.g. `app.<brand>.id`) once connected under **Hosting -> Add custom domain**.
3. **Templates:** Customize the **Password reset** email template so the sender/subject reflects your chosen brand name.

### 2.3 Deploy Firestore Rules & Composite Indexes
Deploy security rules and indexes before letting live users sign up:

```powershell
firebase use expense-saas-kita
firebase deploy --only firestore:rules,firestore:indexes
```

What this deploys:
- **`firestore.rules`:**
  - Enforces multi-tenant `readableUids` / `writableUids` on `pockets`, `transactions`, and `categories`.
  - Validates WIB-safe `date` (`YYYY-MM-DD`) and `monthKey` (`YYYY-MM`) on `transactions`.
  - Blocks all client writes (`allow write: if false`) on `system/launchConfig`, `couples/{coupleId}`, and `coupleInvites/{code}`, and blocks client modification of `users/{uid}.billing` and `users/{uid}.couple`.
  - Blocks all client reads and writes on `billingEvents/{orderId}` (server-only webhook idempotency collection written by `server/handlers/billingHandlers.ts`) via the default-deny fallback (`firestore.rules:380-382`).
- **`firestore.indexes.json` (2 required composite indexes):**
  1. `transactions` (`COLLECTION`): `readableUids` (`CONTAINS`), `monthKey` (`DESCENDING`), `date` (`DESCENDING`), `createdAt` (`DESCENDING`)
  2. `pockets` (`COLLECTION`): `readableUids` (`CONTAINS`), `archived` (`ASCENDING`), `createdAt` (`ASCENDING`)

*(Wait in Firebase Console -> Firestore -> Indexes until both indexes show status **`Enabled`** before running production queries.)*

### 2.4 Seed `system/launchConfig` in Firestore
Because `firestore.rules` denies all client writes to `system/launchConfig`, seed this document manually in Firebase Console or via Admin SDK **before** opening the Landing Page or Mayar webhook.

- **Document Path:** `system/launchConfig` (Collection: `system`, Document ID: `launchConfig`)
- **Exact Fields:**

```json
{
  "lifetimeSeatsClaimed": 0,
  "lifetimeSeatCap": 200,
  "batch1Cap": 100,
  "monthlyPromoActive": true
}
```

| Field | Type | Initial Value | Purpose |
|---|---|---|---|
| `lifetimeSeatsClaimed` | `number` | `0` | Incremented atomically by Mayar webhook on `pro_lifetime` orders |
| `lifetimeSeatCap` | `number` | `200` | Hard Founding Lifetime cap (rejects new lifetime claims at `200`) |
| `batch1Cap` | `number` | `100` | Batch 1 (`1–100`: Rp 299.000) -> Batch 2 (`101–200`: Rp 399.000) |
| `monthlyPromoActive` | `boolean` | `true` | `true` = Rp 29.000/bln launch promo; `false` = Rp 39.000/bln normal |

**Option A — Firebase Console:** Firestore Database -> `+ Start collection` -> Collection ID `system` -> Document ID `launchConfig` -> add the 4 fields above with exact types (`number` / `boolean`).

**Option B — One-Liner via Node + `firebase-admin` (after setting `FIREBASE_SERVICE_ACCOUNT_JSON`):**

```powershell
node -e "import('firebase-admin/app').then(async ({initializeApp,cert})=>{const {getFirestore}=await import('firebase-admin/firestore');initializeApp({credential:cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON))});await getFirestore().doc('system/launchConfig').create({lifetimeSeatsClaimed:0,lifetimeSeatCap:200,batch1Cap:100,monthlyPromoActive:true});console.log('Seeded system/launchConfig');process.exit(0);});"
```

> **WARNING:** Never re-run `.set({..., lifetimeSeatsClaimed: 0}, {merge: true})` after launch—it will reset the Founding seat counter! Use `.update({monthlyPromoActive: false})` to toggle promo flags safely.

---

## 3. Vercel Serverless Functions (`api/*`) Setup & Deployment

The backend runs on Vercel Serverless Functions (`api/**/*.ts` wrapping portable handlers in `server/handlers/*.ts`) so server-privileged Firestore operations work without requiring Firebase Blaze billing.

### 3.1 API Endpoints Contract
- `GET /api/health` — Liveness check
- `GET /api/launch-config` — Public endpoint returning Founding seat count & active pricing (`lifetimeSeatsClaimed`, `lifetimeSeatCap: 200`, `batch1Cap: 100`, `currentLifetimePriceIdr`, `monthlyPromoActive`, `currentMonthlyPriceIdr`)
- `POST /api/couple/invite` — Auth (`Authorization: Bearer <firebaseIdToken>`), generates 6-char 24h invite code
- `POST /api/couple/accept` — Auth required, atomically pairs accounts & syncs `inheritedPro`
- `POST /api/couple/unpair` — Auth required, archives `couples/{coupleId}` snapshot, strips partner UIDs, clears `inheritedPro`
- `POST /api/billing/mayar-webhook` — Verifies Mayar webhook secret/HMAC, enforces dual idempotency (`billingEvents/{orderId}` + `users/{uid}.billing.lastOrderId`), enforces 200-seat cap on `pro_lifetime`, updates `users/{uid}.billing`, and syncs `inheritedPro`

### 3.2 Generate `FIREBASE_SERVICE_ACCOUNT_JSON` Safely
1. Open **Firebase Console -> Project Settings (`⚙️`) -> Service accounts**.
2. Click **Generate new private key** -> downloads a `.json` key file.
3. **NEVER commit this file to Git or place it inside `.env` / `VITE_*` variables.**
4. Convert the JSON file into a single-line string in PowerShell (without printing it to shared logs) to paste into Vercel:

```powershell
# Reads your downloaded key file and copies a clean single-line JSON string to clipboard
(Get-Content -Raw "C:\path\to\expense-saas-kita-firebase-adminsdk.json" | ConvertFrom-Json | ConvertTo-Json -Compress) | Set-Clipboard
```

### 3.3 Configure Vercel Environment Variables & Deploy
In **Vercel Dashboard -> Project -> Settings -> Environment Variables** (Production & Preview), or via CLI (`vercel env add <NAME> production`):

| Variable | Value / Source | Required? | Secret? |
|---|---|---|---|
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Raw single-line or base64-encoded JSON from Step 3.2 (alternative: split `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` per `server/lib/firebaseAdmin.ts`) | **Yes** (unless using split keys) | **Yes (Server-only)** |
| `MAYAR_WEBHOOK_SECRET` | Secret token / webhook key configured in Mayar Dashboard | **Yes** | **Yes (Server-only)** |
| `ALLOWED_ORIGINS` | Optional comma-separated extra CORS origins (e.g., `https://app.<brand>.id`) | Optional | No |
| `MAYAR_PRODUCT_ID_MONTHLY` | Optional Mayar product ID for `pro_monthly` (falls back to IDR amount `29000`/`39000`) | Optional | No |
| `MAYAR_PRODUCT_ID_ANNUAL` | Optional Mayar product ID for `pro_annual` (falls back to IDR amount `249000`) | Optional | No |
| `MAYAR_PRODUCT_ID_LIFETIME` | Optional Mayar product ID for `pro_lifetime` (falls back to IDR amount `299000`/`399000`) | Optional | No |

Deploy Vercel backend:

```powershell
vercel --prod
```

Verify CORS and live endpoints: `vercel.json` intentionally omits static `Access-Control-Allow-Origin` headers (since static Vercel config does not support `http://localhost:*` port wildcards) and only sets `Access-Control-Allow-Methods`, `Access-Control-Allow-Headers` (`Content-Type, Authorization, X-Callback-Token, X-Mayar-Signature`), and `Vary: Origin`. Dynamic origin reflection is implemented in `server/lib/http.ts` (`applyCors` / `isAllowedOrigin`), which reflects `https://expense-saas-kita.web.app`, `https://expense-saas-kita.firebaseapp.com`, any `http://localhost:<port>` or `http://127.0.0.1:<port>`, and any extra origins configured in `ALLOWED_ORIGINS`:

```powershell
$VERCEL_URL = "https://<your-vercel-domain>.vercel.app"
curl.exe -sS "$VERCEL_URL/api/health"
curl.exe -sS "$VERCEL_URL/api/launch-config"
```

Expected `/api/launch-config` response:

```json
{
  "lifetimeSeatsClaimed": 0,
  "lifetimeSeatCap": 200,
  "batch1Cap": 100,
  "currentLifetimePriceIdr": 299000,
  "monthlyPromoActive": true,
  "currentMonthlyPriceIdr": 29000
}
```

---

## 4. Mayar Product, Checkout URLs & Webhook Wiring

### 4.1 Create the 3 Mayar Products / Payment Links
In **Mayar Dashboard** (enable **QRIS, Virtual Account, and E-Wallet** payment methods):

| Tier ID | Product Name Example | Initial Price (IDR) | Notes |
|---|---|---|---|
| `pro_monthly` | `[BRAND_NAME] Pro Bulanan` | **29.000** | Launch promo (`monthlyPromoActive: true`); update to **39.000** when promo ends |
| `pro_annual` | `[BRAND_NAME] Pro Tahunan (Hemat 28%)` | **249.000** | 12 months Pro (`1 Pro = 2 Akun`) |
| `pro_lifetime` | `[BRAND_NAME] Founding Lifetime (Batch 1)` | **299.000** | Batch 1 seats `1–100`; update price to **399.000** at seat `101–200`, then close at seat `200` |

### 4.2 How Checkout Prefill & Webhook Activation Work
1. **Frontend (`src/services/billingService.ts:117-124`):** `buildMayarCheckoutUrl(tier, user)` takes `VITE_MAYAR_CHECKOUT_*_URL` and sends `?email=&name=&ref=<uid>` (`?email=<user.profile.email>&name=<user.profile.displayName>&ref=<user.uid>`).
2. **Webhook URL in Mayar Dashboard:**
   - Set Webhook / Callback URL to:
     ```text
     https://<your-vercel-domain>.vercel.app/api/billing/mayar-webhook
     ```
   - Set the verification token/secret to match `MAYAR_WEBHOOK_SECRET` in Vercel. `server/handlers/billingHandlers.ts` implements:
     - **Auth verification (`verifyMayarWebhookSecret`):** Accepts `X-Callback-Token`, `Authorization: Bearer <secret>` (or raw `<secret>`), `?token=<secret>` query param, or HMAC-SHA256 hex signature in `X-Mayar-Signature` / `X-Webhook-Signature` (optional `sha256=` prefix).
     - **Payload mapping (`parseMayarWebhookPayload` & `processMayarWebhook`):** Treats `SUCCESS`, `PAID`, `SETTLED`, `COMPLETED`, or `true` as paid (safely returning `200 { ok: true, ignored: true }` on unpaid statuses); extracts `uid` from `custom_field` / `extraData` / `metadata` (`uid` or `ref`), `data.ref`, or `data.uid` with `auth.getUserByEmail` fallback; resolves `plan` from explicit `plan` field, `MAYAR_PRODUCT_ID_MONTHLY` / `MAYAR_PRODUCT_ID_ANNUAL` / `MAYAR_PRODUCT_ID_LIFETIME`, or IDR amount (`29000`/`39000`, `249000`, `299000`/`399000`).
     - Before enabling live checkout, operators should still run a live or sandbox Mayar test transaction to confirm end-to-end delivery with their Mayar account settings.
3. **Server Guarantees:**
   - Rejects unauthenticated requests when `MAYAR_WEBHOOK_SECRET` check fails.
   - Deduplicates retries via dual idempotency: `billingEvents/{orderId}` (server-only) and `users/{uid}.billing.lastOrderId`.
   - Atomically checks & increments `system/launchConfig.lifetimeSeatsClaimed` up to `200` (`409` if exhausted).
   - Updates `users/{uid}.billing` (`plan`, `status: 'active'`, `proExpiresAt`, `lifetimeSeatNumber`) and syncs `couple.inheritedPro` + `inheritedProExpiresAt` to the paired partner if `coupleId` exists.

---

## 5. Frontend `.env`, Rebuild & Firebase Hosting Deploy

### 5.1 Populate `.env` (Never Commit `.env` to Git)
Ensure `.env` in `c:\Users\Wahyu Dermawan\Documents\Claude\Projects\expense-saas\.env` contains all required keys. Note that `.env.example` currently omits `VITE_API_BASE_URL=` (pending `M3_couple_billing_landing`), so you **must add `VITE_API_BASE_URL=https://<vercel-domain>` manually to `.env`** before running `npm run build`—otherwise Firebase Hosting's `** -> /index.html` SPA rewrite will return `200 OK` HTML instead of JSON on `/api/*` calls (`SyntaxError: Unexpected token '<'`).

```dotenv
# 1. Firebase Client SDK (6 keys — already populated for expense-saas-kita)
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=expense-saas-kita.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=expense-saas-kita
VITE_FIREBASE_STORAGE_BUCKET=expense-saas-kita.firebasestorage.app
VITE_FIREBASE_MESSAGING_SENDER_ID=...
VITE_FIREBASE_APP_ID=...

# 2. Vercel Serverless Backend URL (omit trailing slash)
VITE_API_BASE_URL=https://<your-vercel-domain>.vercel.app

# 3. Mayar Checkout URLs (from Step 4.1)
VITE_MAYAR_CHECKOUT_MONTHLY_URL=https://...
VITE_MAYAR_CHECKOUT_ANNUAL_URL=https://...
VITE_MAYAR_CHECKOUT_LIFETIME_URL=https://...
```

> **CRITICAL — Build-Time Inlining:** Vite statically inlines all `VITE_*` environment variables into the JS bundle during `npm run build`. Whenever you change `VITE_API_BASE_URL` or any `VITE_MAYAR_CHECKOUT_*_URL` in `.env`, you **MUST** re-run `npm run build` before deploying to Firebase Hosting—updating `.env` alone has zero effect on an already-built `dist/`.

### 5.2 Rebuild & Deploy to Firebase Hosting

```powershell
cd "c:\Users\Wahyu Dermawan\Documents\Claude\Projects\expense-saas"
npm run typecheck
npm run build
firebase deploy --only hosting
```

Live URLs after deploy:
- **Primary Hosting:** `https://expense-saas-kita.web.app`
- **Alt Hosting:** `https://expense-saas-kita.firebaseapp.com`
- *(Optional)* Custom domain configured in Firebase Hosting Console (add custom domain to Vercel's `ALLOWED_ORIGINS` env var per Section 3.3 and Firebase Auth Authorized Domains as well).

### 5.3 Post-Deploy Verification & Rollback
1. **Verify Live Hosting + API:**
   - Open `https://expense-saas-kita.web.app` in an incognito browser -> confirm Landing Page loads and fetches `/api/launch-config` (`200 OK`, no CORS errors in DevTools Console).
   - Sign up a fresh test account -> verify `users/{uid}` and default `Dompet Utama` pocket are created in Firestore Console.
   - Open `Profil` -> `Upgrade Pro` -> click `Pilih` on a tier -> confirm Mayar URL opens with `?email=...&name=...&ref=<uid>`.
2. **Rollback Procedure:**
   - **Frontend:** In **Firebase Console -> Hosting -> Release history**, click **Rollback** on the previous healthy release.
   - **Backend:** In **Vercel Dashboard -> Deployments**, click **Promote to Production** on the previous working deployment.

---

## 6. One-Time Legacy Migration CLI (`R5` — `scripts/migrate-from-married-tools.mjs`)

For migrating founder data from legacy `married-tools-kita` (`workspaces/couple-shared/{pockets,expenses,expenseCategories}`) into a target `expense-saas-kita` `uid`:
- The script is **strictly read-only** against `married-tools-kita` (`getDocs`/`.get()` only) and defaults to **`--dry-run`** so nothing is written to a live user `uid`.
- Writing to Firestore requires passing both `--commit` and `--confirm-uid <uid>` matching `--target-uid <uid>` (rejected whenever `--input-file` fixtures are used).
- Always run a dry-run first against your target `uid` and inspect the output report before committing. See `scripts/README_MIGRATION.md` for full flags and env vars (`SOURCE_*`, `TARGET_*`).
