# Brand Name Proposals & Positioning Kit (`d1-2`)

> **Milestone:** `M5_launch_kit` · **Sprint Task:** `d1-2` (*Pick brand name, domain handle & core positioning hook*)  
> **Status:** Decision-ready proposal for founder sign-off.  
> **Note on Live Availability:** No live WHOIS, domain registrar, or social platform checks were performed when authoring this document. Every domain and handle below includes an explicit `[ ] Verify live availability` checklist item for manual verification before purchase.

---

## 1. Current Working Identifiers in Code & Project

Before picking the final public brand, note the working identifiers currently used across the codebase and infrastructure:

| Location | Current Working Value | Purpose / Notes |
|---|---|---|
| `src/components/AuthScreen.tsx:70-72` | `Expense Kita` (`Catat Harian & Pocket Pasangan` / `Solo & Couple Money Tracker`) | Login/Register header title |
| `src/App.tsx:476` | `Memuat Expense Kita...` | Initial loading splash screen |
| `vite.config.ts:14-16` | `Expense SaaS — Solo & Couple Money Tracker` (`short_name: 'Expense'`) | PWA manifest name & short name |
| `index.html:10,14` | `apple-mobile-web-app-title` (`Expense`) & `<title>Expense — Solo & Couple Money Tracker</title>` | iOS PWA title & browser tab `<title>` |
| `package.json:2` | `expense-saas` | Internal npm package name (keep internal) |
| `.firebaserc:3` | `expense-saas-kita` | Firebase project ID & `expense-saas-kita.web.app` (keep internal/hosting default or add custom domain) |
| `src/services/authService.ts:38` | `Dompet Utama` | Auto-created default private wallet pocket on signup |
| Brainstorm Threads | `DompetKita` | Previously brainstormed working option (not yet present in `src/`) |

### Positioning Wedge (Locked Product Reality)
Every candidate below must carry our core product wedge cleanly for **both solo budgeters and couples** (avoiding "wedding-only" or "newlywed-only" framing):
1. **`<5s` Quick Log (`Catat Cepat`)**: `+10rb`/`+25rb`/`+50rb`/`+100rb` chips, mobile `000` keypad, `+`/`-` inline math, WIB-safe local dates.
2. **3-Tier Pocket Privacy**: `🔒 Pribadi` (Private), `👀 Pasangan Lihat` (Partner View, Pro), `🤝 Bersama` (Shared) + `Rp / Hidden` amount mask + `"Transfer dari {Nama}"` cross-privacy transfer masking.
3. **`1 Pro = 2 Akun` (`inheritedPro`)**: Pay once via Mayar (QRIS / VA / E-Wallet) and both paired accounts get Pro — plus Free tier with **unlimited transactions, 3 Pockets (max 1 Shared), 3 custom categories, and last 3 months charts**.

---

## 2. Six Brand Name Candidates

### Candidate 1: **SakuKita**
- **Meaning & Pronunciation / Vibe:** *"Saku"* (pocket — directly echoes our core `Pocket` mechanic) + *"Kita"* (ours/us, inclusive for solo users planning their future or couples sharing pockets). Pronounced *sa-ku-ki-ta* (4 crisp syllables, warm, everyday, non-intimidating).
- **Tagline:**
  - **ID:** *Catat 5 detik. Atur pocket sendiri atau berdua.*
  - **EN:** *5-second logging. Private & shared pockets, solo or together.*
- **1-Sentence Positioning Hook:**
  - **ID:** Pencatat pengeluaran harian 5 detik dengan 3 tingkat privasi pocket (`Pribadi`, `Pasangan Lihat`, `Bersama`)—gratis untuk mulai, dan 1 langganan Pro berlaku untuk 2 akun.
  - **EN:** A 5-second daily expense tracker with 3-tier pocket privacy (`Private`, `Partner View`, `Shared`)—free to start, with 1 Pro plan covering 2 accounts.
- **Collision & Semantic Note:**
  - Does **not** collide with the default pocket name `Dompet Utama` (actually complements it: *"SakuKita — Dompet Utama"*).
  - Check local overlap against existing Indonesian fintech/savings brands (e.g., *Saku* by Bank Jasa Jakarta / Bank Saqu, *SakuKu* BCA) during domain/trademark check.
- **Target Domains & Social Handles Checklist:**
  - Domains: `sakukita.id`, `sakukita.my.id`, `sakukita.app`, `sakukita.com`
  - Social Handles: `@sakukita.id`, `@sakukitaapp` (TikTok, Instagram, Threads, X)
  - `[ ] Verify live availability` on `.id` / `.my.id` / `.com` / `.app` (PANDI / registrar WHOIS)
  - `[ ] Verify live availability` on TikTok, Instagram, Threads, X handles
  - `[ ] Verify live availability` / similarity check on DJKI PDKI Indonesia (Class 9 / 36 / 42) & Play/App Store search (`Bank Saqu` / `Sakuku`)

---

### Candidate 2: **DompetKita**
- **Meaning & Pronunciation / Vibe:** *"Dompet"* (wallet — the most universally understood Indonesian personal finance word) + *"Kita"* (ours). Pronounced *dom-pet-ki-ta*. Immediately communicates "money/budget app" with zero explanation needed.
- **Tagline:**
  - **ID:** *Dompet rapi, pengeluaran tercatat dalam 5 detik.*
  - **EN:** *Tidy wallets, 5-second expense logging—solo or as a couple.*
- **1-Sentence Positioning Hook:**
  - **ID:** Aplikasi catat pengeluaran harian dan pocket fleksibel untuk individu maupun pasangan yang ingin transparan tanpa kehilangan privasi dompet pribadi.
  - **EN:** A daily expense and flexible pocket app for individuals and couples who want shared clarity without giving up personal wallet privacy.
- **Collision & Semantic Note:**
  - **Internal UI Collision Warning:** The auto-created starter pocket in `src/services/authService.ts:38` is named **`Dompet Utama`**. Using `DompetKita` as the brand name is still usable, but saying *"Buka DompetKita -> Dompet Utama"* is slightly repetitive compared to *"Buka SakuKita -> Dompet Utama"*.
  - **Market Collision Warning:** *"Dompet"* is heavily saturated in Indonesia (*Dompet Dhuafa*, *DompetKu*, *Dompet Pintar*, generic Play Store apps named *Dompet Kita*). Harder to own clean `.com` / `@dompetkita` handles and rank uniquely on search.
- **Target Domains & Social Handles Checklist:**
  - Domains: `dompetkita.id`, `dompetkita.my.id`, `dompetkita.app`, `dompetkita.com`
  - Social Handles: `@dompetkita.id`, `@dompetkitaapp`, `@pakai.dompetkita` (TikTok, Instagram, Threads, X)
  - `[ ] Verify live availability` on `.id` / `.my.id` / `.com` / `.app`
  - `[ ] Verify live availability` on TikTok, Instagram, Threads, X handles
  - `[ ] Verify live availability` against existing Play Store / iOS apps named "Dompet Kita"

---

### Candidate 3: **KasKita**
- **Meaning & Pronunciation / Vibe:** *"Kas"* (cash / treasury / fund) + *"Kita"* (ours). Pronounced *kas-ki-ta* (3 snappy syllables — shortest and punchiest to say aloud in a 30-second TikTok hook). Feels clean, modern, and trustworthy for both solo cashflow and shared household/couple funds.
- **Tagline:**
  - **ID:** *Catat kas harian 5 detik. Terbuka seperlunya, privat sepenuhnya.*
  - **EN:** *5-second cash tracking. Shared where you want, private where it counts.*
- **1-Sentence Positioning Hook:**
  - **ID:** Pelacak pengeluaran super cepat untuk sendiri atau berdua—atur kas `Pribadi`, `Pasangan Lihat`, dan `Bersama` dalam satu aplikasi tanpa iklan dan tanpa ribet.
  - **EN:** A lightning-fast expense tracker built for solo or couple use—organize `Private`, `Partner View`, and `Shared` cash pockets in one ad-free PWA.
- **Collision & Semantic Note:**
  - Clean separation from `Dompet Utama` and from UMKM merchant ledger apps (though *"Kas"* can occasionally evoke *"Buku Kas"* / *BukuKas* / *Kasir* — our soft-pastel personal UI immediately differentiates it).
  - Double-check overlap with *Kaskita* or *KasirKita* in Indonesian app stores.
- **Target Domains & Social Handles Checklist:**
  - Domains: `kaskita.id`, `kaskita.my.id`, `kaskita.app`, `kaskita.com`
  - Social Handles: `@kaskita.id`, `@kaskitaapp`, `@kaskita` (TikTok, Instagram, Threads, X)
  - `[ ] Verify live availability` on `.id` / `.my.id` / `.com` / `.app`
  - `[ ] Verify live availability` on TikTok, Instagram, Threads, X handles
  - `[ ] Verify live availability` on Indonesian trademark/app store search ("KasKita")

---

### Candidate 4: **PundiKita**
- **Meaning & Pronunciation / Vibe:** *"Pundi"* (pouch/coffer, e.g., *pundi-pundi rupiah*) + *"Kita"*. Pronounced *pun-di-ki-ta*. Slightly warmer, aesthetic, and distinctive—pairs naturally with our `Wallet`, `Monthly Cap`, and `Savings Goal` pocket modes and soft-pastel (`#FFFBF7` / `#E8677A`) brand palette.
- **Tagline:**
  - **ID:** *Setiap pundi punya batasnya. Catat harian dalam 5 detik.*
  - **EN:** *A dedicated pouch for every goal—5-second daily tracking, solo or together.*
- **1-Sentence Positioning Hook:**
  - **ID:** Aplikasi pengatur keuangan harian dan target tabungan berbasis pocket dengan privasi berlapis untuk anak muda dan pasangan modern di Indonesia.
  - **EN:** A pocket-based daily expense and savings-goal tracker with layered privacy designed for modern Indonesian solo budgeters and couples.
- **Collision & Semantic Note:**
  - Very low risk of confusion with merchant bookkeeping apps or `Dompet Utama`.
  - Slight trade-off: *"Pundi"* feels slightly more literary/savings-oriented than *"Saku"* or *"Catat"*, so TikTok hooks need to show the `<5s` expense logging right away so people don't mistake it for an investment/reksadana app.
- **Target Domains & Social Handles Checklist:**
  - Domains: `pundikita.id`, `pundikita.my.id`, `pundikita.app`, `pundikita.com`
  - Social Handles: `@pundikita.id`, `@pundikitaapp`, `@pundikita` (TikTok, Instagram, Threads, X)
  - `[ ] Verify live availability` on `.id` / `.my.id` / `.com` / `.app`
  - `[ ] Verify live availability` on TikTok, Instagram, Threads, X handles
  - `[ ] Verify live availability` against fintech/P2P names (e.g., *Pundi* / *PundiMas*)

---

### Candidate 5: **CatatKita**
- **Meaning & Pronunciation / Vibe:** *"Catat"* (log/record — mirrors our core action `Catat Cepat`) + *"Kita"*. Pronounced *ca-tat-ki-ta*. Hyper-literal, action-oriented, and immediately aligns with the `<5s` logging habit ("Sudah catat di CatatKita belum?").
- **Tagline:**
  - **ID:** *Catat dalam 5 detik. Sendiri rapi, berdua lebih sinkron.*
  - **EN:** *Log in 5 seconds. Neat on your own, synced when paired.*
- **1-Sentence Positioning Hook:**
  - **ID:** Pengganti catatan WhatsApp dan spreadsheet yang ribet—catat pengeluaran dalam 5 detik, pisahkan pocket pribadi dan bersama, cukup 1 Pro untuk 2 akun.
  - **EN:** The 5-second replacement for messy WhatsApp self-chats and spreadsheets—separate private and shared pockets, with 1 Pro plan covering 2 accounts.
- **Collision & Semantic Note:**
  - Zero collision with `Dompet Utama` or `Pocket`.
  - Check overlap with generic *"Catat Uang"* / *"Catatan Keuangan"* apps; *"CatatKita"* is noticeably more distinctive than *"Catatan..."*, though slightly utilitarian rather than lifestyle-aesthetic.
- **Target Domains & Social Handles Checklist:**
  - Domains: `catatkita.id`, `catatkita.my.id`, `catatkita.app`, `catatkita.com`
  - Social Handles: `@catatkita.id`, `@catatkitaapp`, `@catatkita` (TikTok, Instagram, Threads, X)
  - `[ ] Verify live availability` on `.id` / `.my.id` / `.com` / `.app`
  - `[ ] Verify live availability` on TikTok, Instagram, Threads, X handles
  - `[ ] Verify live availability` on Google Play / App Store / DJKI search

---

### Candidate 6: **RapiKita**
- **Meaning & Pronunciation / Vibe:** *"Rapi"* (neat/organized) + *"Kita"*. Pronounced *ra-pi-ki-ta*. Speaks directly to the emotional outcome (*"biar keuangan lebih rapi"*) without sounding intimidating, accounting-heavy, or wedding-only.
- **Tagline:**
  - **ID:** *Uang rapi dalam 5 detik. Pribadi aman, bersama transparan.*
  - **EN:** *Tidy finances in 5 seconds. Private by default, shared by choice.*
- **1-Sentence Positioning Hook:**
  - **ID:** Cara paling ringan bikin cashflow harian rapi—catat cepat di HP, pantau limit pocket bulanan, dan sinkronisasi opsional dengan pasangan tanpa mengorbankan privasi.
  - **EN:** The lightest way to keep daily cashflow tidy—5-second mobile logging, monthly pocket caps, and optional couple sync without sacrificing privacy.
- **Collision & Semantic Note:**
  - Zero collision with `Dompet Utama` or existing major Indonesian fintech apps.
  - Trade-off: Doesn't contain an explicit finance word (*dompet/saku/kas/catat*), so the subtitle/hook must explicitly mention *pengeluaran / uang / budget*.
- **Target Domains & Social Handles Checklist:**
  - Domains: `rapikita.id`, `rapikita.my.id`, `rapikita.app`, `rapikita.com`
  - Social Handles: `@rapikita.id`, `@rapikitaapp`, `@rapikita` (TikTok, Instagram, Threads, X)
  - `[ ] Verify live availability` on `.id` / `.my.id` / `.com` / `.app`
  - `[ ] Verify live availability` on TikTok, Instagram, Threads, X handles
  - `[ ] Verify live availability` on Google Play / App Store / DJKI search

---

## 3. Competitor Contrast Matrix

How our product positioning contrasts with the main alternatives Indonesian users already know:

| Dimension | **Our Product (`[BRAND_NAME]`)** | **BukuWarung** | **Money Lover** | **Spendee** | **Sribuu** |
|---|---|---|---|---|---|
| **Primary Audience** | Indonesian solo budgeters & couples (personal cashflow) | UMKM / warung / merchant bookkeeping & POS | General solo expense tracking (global legacy) | Global solo & shared wallet budgeters (USD-centric) | Indonesian Gen-Z/millennial budgeting & investing |
| **Logging Speed (`<5s`)** | Dedicated `+` `Catat Cepat`, `+10rb..+100rb` chips, mobile `000` keypad, `+`/`-` math | Invoice/stock/debt workflows add friction for daily personal jajan | Multi-step category/wallet form; ad banners interrupt flow on Free | Multi-step entry; bank-sync focus feels heavy for cash/QRIS jajan | Decent entry, but broader financial super-app navigation |
| **Couple Privacy Granularity** | **3-tier Pocket ACL:** `🔒 Pribadi`, `👀 Pasangan Lihat`, `🤝 Bersama` + `"Transfer dari {Nama}"` mask + `Rp / Hidden` toggle | No personal couple privacy tiers (built for store staff/owners) | No native 3-tier `Private / Partner View / Shared` scope switcher | Shared wallets are all-or-nothing; no cross-privacy transfer masking | Not built around dual-account `Kamu / Pasangan / Gabungan` scopes |
| **Pricing & Payment Rail** | Free (unlimited tx, 3 Pockets max 1 Shared) · Pro **`1 Pro = 2 Akun`**: Rp 29rb promo/bln (normal Rp 39rb), Rp 249rb/thn (`Hemat 28%`), Lifetime Rp 299rb/399rb (200 seats) via **Mayar (QRIS / VA / E-Wallet)** | Free core merchant ledger; monetizes PPOB/payments/loans | Aggressive ads & USD-anchored subscription tiers | Expensive USD global pricing; requires card/App Store billing | Freemium + investment/advisory upsells; no `1 Pro = 2 Akun` deal |
| **WIB & Local Accuracy** | WIB-safe local `YYYY-MM-DD`, `Refund / Cashback` math, paired `Transfer` excluded from monthly spend | Built for receivables/payables, not personal budget vs refund math | Refund/transfer edge cases often clutter spend totals | Currency & timezone assumptions built for global users | IDR native, less focused on cross-pocket transfer privacy |

---

## 4. Scoring Matrix & Recommendation

Scored 1–5 per criterion (5 = strongest):

| Candidate | Memorability & Mouthfeel (ID) | Fits Solo + Couple (Not Wedding-Only) | Pocket Metaphor Alignment | Uniqueness vs `Dompet Utama` & Market | Domain / Handle Cleanliness Potential | **Total (/25)** |
|---|---|---|---|---|---|---|
| **1. SakuKita** | 5 | 5 | **5** (`Saku` = `Pocket`) | 4 | 4 | **23 / 25** |
| **3. KasKita** | **5** | 5 | 4 | 4 | 4 | **22 / 25** |
| **4. PundiKita** | 4 | 4 | 4 | **5** | **5** | **22 / 25** |
| **5. CatatKita** | 4 | 5 | 4 | 4 | 4 | **21 / 25** |
| **6. RapiKita** | 4 | 5 | 3 | **5** | 4 | **21 / 25** |
| **2. DompetKita** | 5 | 5 | 4 | 2 *(collides w/ `Dompet Utama` & crowded market)* | 2 | **18 / 25** |

### Recommended Top Pick & Runner-Up
- **Top Pick: `SakuKita`** (`sakukita.id` / `sakukita.my.id` / `@sakukita.id`)
  - **Why:** *"Saku"* is the exact Indonesian translation of our core `Pocket` product concept (`SakuKita` -> `Dompet Utama`, `Belanja Bulanan`, `Dana Liburan`), feels natural whether used alone or with a partner, avoids wedding-only pigeonholing, and sounds soft, trustworthy, and memorable in short-form TikTok/Reels hooks.
- **Runner-Up (if `SakuKita` domain/handle or *Bank Saqu* overlap feels too close): `KasKita`** (`kaskita.id` / `kaskita.my.id` / `@kaskita.id`) or **`PundiKita`** (`pundikita.id` / `@pundikita.id`).
  - `KasKita` wins on 3-syllable punchiness for spoken video hooks; `PundiKita` wins on clean trademark/app-store differentiation.

---

## 5. Brand Rename Touchpoints Checklist

Once the founder confirms the final brand name (replacing working strings `Expense Kita` / `Expense SaaS` / `[BRAND_NAME]`), update these exact files before running `npm run build`:

- [ ] `index.html:10,14` — Update `apple-mobile-web-app-title` and `<title>` (e.g., `<BrandName> — Catat Pengeluaran & Pocket Pasangan`)
- [ ] `vite.config.ts:14-16` — Update `manifest.name`, `manifest.short_name`, and `manifest.description`
- [ ] `src/components/AuthScreen.tsx:70` — Update `<h1>Expense Kita</h1>` to chosen brand name
- [ ] `src/App.tsx:476` — Update loading splash `Memuat Expense Kita...`
- [ ] `src/components/LandingPage.tsx` *(M3)* — Update navbar brand logo/wordmark, hero headline, footer copyright, and meta copy
- [ ] `docs/FAQ_ONBOARDING.md` & `docs/LAUNCH_KIT.md` — Replace `[BRAND_NAME]` placeholders with final chosen brand name
- [ ] **Mayar Dashboard** — Update product titles & checkout receipt brand name to match
- [ ] **Firebase Auth Email Templates** — Update Password Reset sender/subject line in Firebase Console (`Authentication -> Templates`) so reset emails show the chosen brand name
- [ ] **Keep Internal Identifiers Unchanged** (no churn needed): `package.json` (`expense-saas`), `.firebaserc` (`expense-saas-kita`), and `src/services/authService.ts:38` (`Dompet Utama` default pocket)
