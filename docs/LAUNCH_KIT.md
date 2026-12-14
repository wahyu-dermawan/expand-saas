# Launch Kit & GTM Playbook (`d3-4`, `d4-4`, `d5-2`, `d6-3`, `d7-2`, `d7-3`, `d7-4`)

> **Milestone:** `M5_launch_kit`  
> **Brand Placeholder:** Replace `[BRAND_NAME]`, `[DOMAIN_URL]`, and `[HANDLE]` with your chosen final brand from `docs/BRAND_PROPOSALS.md` before publishing.  
> **UI Labels:** All tab, scope, pocket, and pricing labels below match the live codebase (`Beranda`, `Pocket`, `Catat Cepat`, `Ringkasan`, `Profil`, `Kamu / Pasangan / Gabungan`, `🔒 Pribadi`, `👀 Pasangan Lihat`, `🤝 Bersama`, `Rp / Hidden`, `Dompet Utama`).

---

## 1. Landing Page Copy Pack (`d3-4`)

### 1.1 Hero Section (ID & EN)

- **🇮🇩 Bahasa Indonesia (Default):**
  - **Eyebrow Badge:** `✨ Untuk Sendiri & Berdua · Tanpa Iklan · Offline-Ready PWA`
  - **Headline (`H1`):** **Catat Pengeluaran dalam 5 Detik. Sendiri Rapi, Berdua Tetap Punya Privasi.**
  - **Subheadline:** Pisahkan pocket `Pribadi`, `Pasangan Lihat`, dan `Bersama` tanpa ribet spreadsheet atau chat WhatsApp yang tenggelam. Mulai gratis selamanya—atau aktifkan **1 Pro untuk 2 Akun**.
  - **Primary CTA:** `Mulai Gratis Sekarang`
  - **Secondary CTA:** `Sudah Punya Akun? Masuk` · *(micro-note: `Langsung dapat Dompet Utama · Tanpa kartu kredit`)*

- **🇬🇧 English:**
  - **Eyebrow Badge:** `✨ Built for Solo & Couples · Ad-Free · Offline-Ready PWA`
  - **Headline (`H1`):** **Log Daily Expenses in 5 Seconds. Stay Tidy Solo, Stay Transparent Together.**
  - **Subheadline:** Separate `Private`, `Partner View`, and `Shared` pockets without messy spreadsheets or lost self-chats. Start free forever—or unlock **1 Pro for 2 Accounts**.
  - **Primary CTA:** `Start Free Now`
  - **Secondary CTA:** `Sign In` · *(micro-note: `Includes Dompet Utama · No credit card required`)*

### 1.2 Core Value Pillars (3 Cards)

1. **⚡ `<5s` Catat Cepat (`Quick Log`)**
   - **ID:** Ketuk `+` di tengah bawah, pakai chip **`+10rb` / `+25rb` / `+50rb` / `+100rb`**, keypad **`000`**, atau hitung langsung **`+`/`-`**. Tanggal selalu akurat zona waktu lokal Indonesia (WIB-safe).
   - **EN:** Tap `+`, hit **`+10rb`–`+100rb`** chips, mobile **`000`** keypad, or inline **`+`/`-`** math. Local WIB dates stay accurate past midnight.
2. **🛡️ Privasi Pocket 3-Tingkat (`3-Tier Pocket Privacy`)**
   - **ID:** Pilih **`🔒 Pribadi`** (hanya kamu), **`👀 Pasangan Lihat`** (pasangan lihat saja, Pro), atau **`🤝 Bersama`** (catat berdua). Transfer dari pocket `Pribadi` ke `Bersama` otomatis disamarkan menjadi `"Transfer dari {Nama}"`.
   - **EN:** Choose **`🔒 Private`**, **`👀 Partner View`** (Pro), or **`🤝 Shared`**. Cross-privacy transfers automatically mask the source pocket as `"Transfer dari {Name}"`.
3. **🤝 `1 Pro = 2 Akun` + Bayar via Mayar (QRIS / VA)**
   - **ID:** Terhubung di **`Mode Pasangan`**? Cukup satu orang langganan Pro, pasangan langsung aktif **`Pro · Ditanggung Pasangan`**. Bayar praktis pakai **QRIS, Virtual Account, atau E-Wallet** via Mayar.
   - **EN:** Paired in **`Mode Pasangan`**? One Pro plan unlocks **`Pro · Ditanggung Pasangan`** for both accounts—payable via **QRIS, VA, or E-Wallet** on Mayar.

### 1.3 3-Tier Privacy Comparison Table

| Tingkat Privasi | Siapa Bisa Lihat | Siapa Bisa Catat / Edit | Muncul di Tab `Gabungan`? | Ketersediaan |
|---|---|---|---|---|
| **`🔒 Pribadi`** (*Private*) | Hanya Kamu | Hanya Kamu | **Tidak pernah** (dijaga di database) | **Free & Pro** |
| **`👀 Pasangan Lihat`** (*Partner View*) | Kamu & Pasangan | Hanya Pemilik Pocket | **Ya** (hanya baca untuk pasangan) | **Pro** (`1 Pro = 2 Akun`) |
| **`🤝 Bersama`** (*Shared*) | Kamu & Pasangan | Kamu & Pasangan | **Ya** (keduanya bisa catat) | **Free** (maks. 1) · **Pro** (Unlimited) |

*Bonus privasi layar:* Ketuk tombol **`Rp` / `Hidden`** di bilah atas kapan saja untuk menyamarkan seluruh nominal menjadi **`Rp ••••••`**.

### 1.4 Competitor Comparison Section

> **Headline:** *Kenapa pindah dari catatan WA, Excel, atau aplikasi tracker lama?*

| Kebutuhan Harian | `[BRAND_NAME]` | Chat WA / Notes | Excel / Google Sheets | Tracker Global / UMKM |
|---|---|---|---|---|
| Catat jajan QRIS `<5 detik` di HP | **Chip `+10rb..+100rb` + keypad `000`** | Cepat ngetik, tapi tidak bisa dijumlah otomatis | Kecil & ribet di layar HP | Banyak step / iklan / menu toko |
| Privasi berdua (`Pribadi / Lihat / Bersama`) | **3 tingkat + transfer masking** | Tidak ada | Harus bikin 3 file/sheet manual | Semua terlihat atau tidak bisa sync pasangan |
| Akurasi `Transfer` & `Refund / Cashback` | **Otomatis tidak menggelembungkan belanja** | Sering kehitung dua kali | Rumus gampang rusak | Sering mencampur refund ke pemasukan |
| Harga ramah Indonesia (`1 Pro = 2 Akun`) | **Mulai Rp 0 · Mayar QRIS / VA** | Gratis tapi manual | Gratis tapi rawan lupa | Langganan USD mahal & bayar per akun |

### 1.5 Pricing Section Copy (Locked Tiers + 200-Seat Founding Counter + Mayar)

- **Section Headline (ID):** *Mulai Gratis. Upgrade Hanya Jika Butuh Pocket & Riwayat Tanpa Batas.*
- **Section Subheadline (ID):** *Satu paket Pro otomatis berlaku untuk **2 akun** saat kamu terhubung dengan pasangan (`1 Pro = 2 Akun`).*

1. **Free — Rp 0 / selamanya**
   - **ID:** Untuk mulai disiplin catat harian sendiri atau coba 1 pocket bareng pasangan.
   - Transaksi harian **Unlimited**
   - Maks. **3 Pocket aktif** (maks. **1 `🤝 Bersama`**; sudah termasuk `Dompet Utama`)
   - Privasi **`🔒 Pribadi`** & **`🤝 Bersama`**
   - Maks. **3 Kategori custom**
   - Grafik **`Ringkasan` 3 bulan terakhir**
2. **Pro Bulanan (`Pro Monthly`) — Rp 29.000 / bulan** *(Promo Peluncuran · Normal Rp 39.000 / bulan)*
   - **Semua fitur Free**, ditambah:
   - **`1 Pro = 2 Akun`** (`Pro · Ditanggung Pasangan` via `Mode Pasangan`)
   - **Unlimited Pocket** & **Unlimited `🤝 Bersama`**
   - Privasi **`👀 Pasangan Lihat`** (`readonly`)
   - **Unlimited Kategori custom**
   - **`Ringkasan` Tahunan 12 bulan**, histori penuh & **Export `.xlsx`**
3. **Pro Tahunan (`Pro Annual`) — Rp 249.000 / tahun** · Badge: **`Hemat 28%`** *(EN: `Save 28%`)*
   - Seluruh fitur Pro untuk **2 akun** selama 12 bulan penuh (setara ~Rp 20.750/bulan, hemat 28% dari tarif promo bulanan & ~47% dari harga normal).
4. **Founding Lifetime — Sekali Bayar (Dibatasi 200 Seat Total)**
   - **Live Counter Copy:** `Tersisa {200 - lifetimeSeatsClaimed} dari 200 Founding Seat · Batch {1|2}`
   - **Batch 1 (Seat 1–100):** **Rp 299.000** sekali bayar
   - **Batch 2 (Seat 101–200):** **Rp 399.000** sekali bayar
   - **Penjelasan jujur:** Setelah **200 seat** terpenuhi, akses Lifetime ditutup permanen dan hanya tersedia paket Bulanan/Tahunan.

- **Payment & Safety Reassurance Line (ID):**
  - *Bayar instan via **Mayar (QRIS, Virtual Account, E-Wallet)**. Pengingat perpanjangan muncul otomatis di **`H-3` dan `H-1`**. Jika berhenti berlangganan, **nol data dihapus**—pocket tambahan cukup masuk mode baca-saja (*read-only*) sampai kamu aktifkan Pro lagi.*

---

## 2. Teaser Screenshot Shot-List & 30-Second Demo Script (`d4-4`)

### 2.1 Capture Setup (Staging / `demoData.ts`)
- **Viewport:** Chrome DevTools Device Toolbar -> **`390 x 844`** (iPhone 13/14 ratio, DPR `2x`), light cream theme (`#FFFBF7` / `#F7F2F4`).
- **Account State:** Staging/Demo Couple mode (`Wahyu` & `Pasangan`) using realistic Indonesian entries (`Kopi susu & roti pagi`, `Belanja mingguan sayur & buah`, `Dana Liburan`). Note: Capture **both** normal (`Rp`) and masked (`Hidden`) for Shot 2.

### 2.2 Six Must-Capture Screenshots

| # | Screen / Modal | Exact UI Elements to Show in Frame | Marketing Purpose |
|---|---|---|---|
| **1** | **`Catat Cepat` (`QuickLogSheet`)** | Tab `Pengeluaran` aktif (`#E8677A`), chip `+10rb / +25rb / +50rb / +100rb`, mobile keypad `000` + `+`/`-`, kategori `🍽️ Makan`, tanggal hari ini | Proves `<5s` logging speed on mobile thumb-zone |
| **2** | **`Beranda` (Couple Scope + `Rp / Hidden`)** | `TopBar` dengan switcher `Kamu / Pasangan / Gabungan` pada posisi `Gabungan`, tombol `Rp / Hidden`, kartu saldo gabungan, feed harian dengan badge nama pembuat (`· Pasangan`) | Shows clean couple transparency without spreadsheet clutter |
| **3** | **`Pocket` (3-Tier Privacy & Dual Modes)** | Daftar pocket menampilkan ikon `🔒 Pribadi` (`Dompet Utama`), `👀 Pasangan Lihat` (`Harian` · Monthly Cap bar), `🤝 Bersama` (`Belanja Bulanan` + `Dana Liburan` Savings Goal progress) | Visualizes `Wallet`, `Monthly Cap`, `Savings Goal` & 3 privacy tiers |
| **4** | **`Transfer` Cross-Privacy Hint** | Tab `Transfer` di `Catat Cepat`: `Dari Pocket: Dompet Utama (Pribadi)` -> `Ke Pocket: Dana Liburan (Bersama)` dengan kotak hint `"Privasi terjaga: Pasangan hanya melihat 'Transfer dari Wahyu'"` | Hero differentiator shot for privacy-conscious couples |
| **5** | **`Ringkasan` (12-Month View + Category Drilldown)** | Toggle 12-bulan aktif, bar chart tren bulanan, perbandingan Month-over-Month (`MoM %`), daftar kategori dengan 1 kategori di-tap membuka transaksi detail, tombol export `.xlsx` | Demonstrates Pro analytics clarity |
| **6** | **`Profil` (`Mode Pasangan` + `Upgrade Pro`)** | Kartu `Mode Pasangan` (`1 Pro = 2 Akun` / `Pro · Ditanggung Pasangan`) + Modal `Upgrade Pro` menampilkan 3 paket Mayar (`Rp 29.000`, `Rp 249.000 Hemat 28%`, `Founding Lifetime Batch 1 · 200 Seat`) | Converts Landing Page / Reels traffic directly to Mayar checkout |

### 2.3 30-Second Vertical Demo Clip Script (Reels / TikTok `9:16`)

- **0:00 – 0:04 (Hook):** Screen recording tapping `+` (`Catat Cepat`) -> tap `+25rb` -> tap `🍽️ Makan` -> `Simpan`.
  - **Caption Overlay:** *"Catat pengeluaran 3 detik tanpa ngetik panjang."*
  - **Voiceover (ID):** *"Stop catat pengeluaran di chat WA sendiri. Ini cara paling cepet nyatet jajan pakai [BRAND_NAME]."*
- **0:04 – 0:11 (`<5s` Keypad & Math):** Show mobile `000` keypad + `18000+7000` inline math + `Refund / Cashback` toggle on `Pemasukan`.
  - **Caption Overlay:** *"Chip +25rb, tombol 000, dan toggle Refund biar belanja bulanan nggak bengkak."*
  - **Voiceover (ID):** *"Ada tombol 000, chip cepat, kalkulator langsung, plus toggle Refund biar cashback nggak bikin pengeluaran bulan ini salah hitung."*
- **0:11 – 0:21 (3-Tier Privacy & Transfer Masking):** Switch to `Pocket` tab (`🔒 Pribadi`, `👀 Pasangan Lihat`, `🤝 Bersama`), then tap `TopBar` `Kamu -> Gabungan` and show `Pribadi -> Bersama` transfer hint.
  - **Caption Overlay:** *"Privasi 3 tingkat: Pribadi tetap rahasia bahkan di mode Gabungan."*
  - **Voiceover (ID):** *"Kalau pakai bareng pasangan, kamu bisa pisahin pocket Pribadi, Pasangan Lihat, dan Bersama. Transfer dari pocket Pribadi pun cuma tampil 'Transfer dari nama kamu'—nama pocketnya aman."*
- **0:21 – 0:27 (`Ringkasan` & `Rp / Hidden`):** Tap `Rp / Hidden` mask -> jump to `Ringkasan` 12-month view + tap category drilldown.
  - **Caption Overlay:** *"Mode Hidden buat di tempat umum + grafik Ringkasan."*
  - **Voiceover (ID):** *"Lagi di kafe tinggal ketuk Hidden. Mau evaluasi bulanan tinggal buka Ringkasan atau export Excel."*
- **0:27 – 0:30 (CTA & Founding Offer):** Show `Profil` -> `Upgrade Pro` (`1 Pro = 2 Akun`, Mayar QRIS/VA, Founding Lifetime 200 seat).
  - **Caption Overlay:** *"Gratis selamanya (3 Pocket). Pro 1 akun untuk berdua · Batch 1 cuma 100 seat pertama."*
  - **Voiceover (ID):** *"Mulai gratis sekarang di [DOMAIN_URL]. Satu Pro berlaku buat berdua, dan slot Founding Lifetime cuma 200 seat total."*

---

## 3. Five Ready-to-Publish Launch Posts (`d6-3`, `d7-3`)

### Post 1: TikTok / Instagram Reels (Pain-Point Hook + Product Demo)
- **Format:** 35s vertical video (follow Section 2.3 screen recording + talking head/voiceover)
- **On-Screen Hook (0–3s):** *"Capek nyatet pengeluaran di chat WA terus lupa dijumlahin? Sama."*
- **Script:**
  > "Dulu aku sama pasangan nyatet pengeluaran di spreadsheet sama grup WA berdua—ujung-ujungnya males buka karena lama. Akhirnya aku bikin **[BRAND_NAME]**: sekali buka tinggal tekan `+`, pilih `+25rb` atau tombol `000`, beres di bawah 5 detik.
  > Yang paling penting: kalau dipakai berdua pasangan, uangmu nggak harus dibuka semua. Ada 3 pocket: **Pribadi** (nggak bakal muncul di tab Gabungan), **Pasangan Lihat**, sama **Bersama**.
  > Mulai gratis dapat transaksi unlimited dan 3 pocket. Kalau mau upgrade Pro, **1 langganan Pro otomatis aktif buat 2 akun**, dan sekarang lagi buka **Founding Lifetime cuma 200 seat** (Batch 1 Rp 299rb sekali bayar, bisa QRIS). Cek link di bio!"
- **Caption:**
  > Nyatet jajan gak boleh lebih lama dari bayar QRIS-nya ⚡
  >
  > Kenalin **[BRAND_NAME]** — pencatat pengeluaran harian `<5 detik` untuk dipakai sendiri maupun berdua pasangan:
  > ✅ Chip cepat `+10rb` s/d `+100rb` + keypad `000`
  > ✅ Privasi pocket 3 lapis: `🔒 Pribadi`, `👀 Pasangan Lihat`, `🤝 Bersama`
  > ✅ Transfer dari `Pribadi` -> `Bersama` tetap menjaga nama pocket pribadimu
  > ✅ Gratis selamanya (unlimited transaksi, 3 Pocket)
  > ✅ Upgrade Pro? **1 Pro = 2 Akun**, bayar via QRIS / VA (Mayar)
  >
  > Slot **Founding Lifetime dibatasi 200 seat** (Batch 1 Rp 299rb sekali bayar). Cobain gratis sekarang di [DOMAIN_URL] 👆
- **Hashtags:** `#keuanganrumahtangga #catatpengeluaran #budgetingindonesia #keuanganpasangan #personalfinanceid #aplikasikeuangan`

---

### Post 2: Threads / X Launch Thread (5 Posts)
- **Post 1/5:**
  > Baru aja rilis soft launch **[BRAND_NAME]** — aplikasi catat pengeluaran harian `<5 detik` buat kamu yang pengen cashflow rapi (sendiri atau bareng pasangan) tanpa ribet spreadsheet.
  >
  > Link coba gratis langsung: [DOMAIN_URL] 🧵👇
- **Post 2/5:**
  > Masalah utama kebanyakan tracker keuangan di HP: ngebukanya aja berat, apalagi kalau dipakai berdua pasangan semua saldo malah kecampur.
  >
  > Di [BRAND_NAME], ketuk `+` langsung keluar chip `+10rb / +25rb / +50rb / +100rb` + keypad `000` + hitung `+`/`-`. Jam `00:15 WIB` pun tanggalnya tetap akurat hari ini, nggak geser ke kemarin.
- **Post 3/5:**
  > Untuk pasangan, ada 3 tingkat privasi Pocket:
  > 🔒 **Pribadi** — selamanya cuma kamu yang lihat (hilang total dari mode `Gabungan`)
  > 👀 **Pasangan Lihat** — pasangan boleh pantau, nggak bisa ubah (Pro)
  > 🤝 **Bersama** — patungan & catat berdua
  >
  > Transfer dari `Pribadi` ke `Bersama`? Pasangan cuma lihat `"Transfer dari Nama Kamu"`.
- **Post 4/5:**
  > Paket **Gratis** udah dapet:
  > • Transaksi harian **unlimited**
  > • **3 Pocket** aktif (maks. 1 `Bersama`)
  > • 3 kategori custom + grafik `Ringkasan` 3 bulan terakhir
  >
  > Kalau butuh unlimited pocket, tampilan 12 bulan & export `.xlsx`: **1 Pro berlaku untuk 2 Akun** (`Pro · Ditanggung Pasangan`).
- **Post 5/5:**
  > Harga promo peluncuran via Mayar (QRIS / VA / E-Wallet):
  > • Pro Bulanan: Rp 29rb/bln *(normal Rp 39rb)*
  > • Pro Tahunan: Rp 249rb/thn *(Hemat 28%)*
  > • **Founding Lifetime (dibatasi 200 seat):** Batch 1 (1–100) **Rp 299rb** sekali bayar, Batch 2 (101–200) Rp 399rb.
  >
  > Feedback langsung dari pengguna batch awal sangat ditunggu! 👉 [DOMAIN_URL]

---

### Post 3: Instagram Carousel (7 Slides)
- **Slide 1 (Cover):** *Capek nyatet pengeluaran di chat WA & Excel yang ujungnya mangkrak?* -> **Kenalan dengan [BRAND_NAME]: Catat 5 Detik, Sendiri atau Berdua.**
- **Slide 2 (Speed):** *Log jajan lebih cepat dari scan QRIS* — Screenshot #1 (`Catat Cepat` + chip `+25rb` + `000` keypad + `+`/`-` math).
- **Slide 3 (3-Tier Privacy):** *Bareng pasangan tapi privasi tetap aman* — Screenshot #3 (`🔒 Pribadi`, `👀 Pasangan Lihat`, `🤝 Bersama`) + penjelasan singkat `Gabungan` tidak pernah mengintip pocket `Pribadi`.
- **Slide 4 (Smart Math & Transfer):** *Transfer antar pocket nggak bikin pengeluaran membengkak* — Screenshot #4 (`"Transfer dari {Nama}"`) + fitur toggle `Refund / Cashback`.
- **Slide 5 (Insights & Safety):** *Dari Ringkasan 12 Bulan sampai Mode `Rp / Hidden`* — Screenshot #5 (`Ringkasan` + `.xlsx` export) + highlight tombol mata `Hidden` untuk buka aplikasi di tempat umum.
- **Slide 6 (Free vs Pro `1 Pro = 2 Akun`):** *Mulai Gratis. 1 Pro = 2 Akun.* — Free (unlimited tx, 3 Pockets max 1 Shared) vs Pro (Bulanan Rp 29rb promo, Tahunan Rp 249rb `Hemat 28%`, **Founding Lifetime 200 seat** Batch 1 Rp 299rb via Mayar QRIS/VA).
- **Slide 7 (CTA):** *Cobain gratis dalam 90 detik di [DOMAIN_URL]* — Simpan & bagikan ke pasangan atau teman budgeter kamu!

---

### Post 4: WhatsApp / Telegram Community Soft-Launch Post
> Halo teman-teman! Izin share project yang baru aja aku buka untuk soft launch: **[BRAND_NAME]** ([DOMAIN_URL]).
>
> Awalnya aku bikin karena capek nyatet pengeluaran di spreadsheet & chat WA yang susah direkap. Jadilah web-app ringan (bisa di-install ke Home Screen Android/iPhone & jalan offline) dengan fokus:
> 1. **Catat `<5 detik`**: tinggal klik chip `+10rb / +25rb / +50rb / +100rb` atau keypad `000`, support hitung `+`/`-` & toggle `Refund / Cashback`.
> 2. **Bisa sendiri atau mode pasangan**: pakai kode undangan 6 karakter di `Profil`. Bisa atur mana pocket **`Pribadi`**, **`Pasangan Lihat`**, dan **`Bersama`**.
> 3. **Gratisnya lega**: transaksi unlimited, 3 pocket (maks. 1 Bersama), 3 kategori custom, grafik 3 bulan terakhir.
>
> Kalau ada yang mau upgrade ke Pro (unlimited pocket, grafik 12 bulan, export `.xlsx`), **1 akun Pro otomatis mengaktifkan pasangan juga (`1 Pro = 2 Akun`)** dan pembayarannya pakai **QRIS / VA via Mayar**. Ada **Founding Lifetime Batch 1 (Rp 299rb sekali bayar, kuota total cuma 200 seat)**.
>
> Boleh banget dicoba gratis & kasih masukan jujur kalau nemu bug atau UI yang kurang pas ya 🙏

---

### Post 5: Personal Founder Story (Threads / LinkedIn / Blog Mini)
> **Dari catatan keuangan pribadi berdua -> jadi SaaS untuk pasangan & solo budgeter di Indonesia.**
>
> Beberapa waktu lalu, aku dan pasangan pakai tool internal sederhana buat nyatet pengeluaran harian dan anggaran (*pocket*) persiapan keuangan kami. Masalahnya klasik: begitu pindah ke aplikasi tracker yang ada di App Store/Play Store, pilihannya cuma dua—terlalu ribet buat nyatet jajan Rp 20 ribuan, atau kalau dipakai berdua **semua dompet pribadi ikut terbuka** tanpa batas yang jelas.
>
> Dari situ aku bangun ulang semuanya dari nol menjadi **[BRAND_NAME]** dengan arsitektur multi-tenant yang aman dan aturan main sederhana:
> - **Kecepatan di atas segalanya:** `Catat Cepat` harus selesai di bawah 5 detik, termasuk di jam `00:15 WIB` tanpa bug tanggal UTC.
> - **Privasi adalah hak, bahkan untuk pasangan:** Setiap pocket punya kontrol akses `Pribadi`, `Pasangan Lihat`, atau `Bersama`, lengkap dengan penyamaran transfer lintas-privasi (`"Transfer dari {Nama}"`) dan tombol `Rp / Hidden`.
> - **Pricing yang masuk akal buat Indonesia:** Paket Free punya transaksi unlimited & 3 pocket; kalau upgrade Pro (Rp 29rb promo/bln, Rp 249rb/thn, atau Founding Lifetime Rp 299rb Batch 1 dari total 200 seat via Mayar QRIS/VA), **1 langganan langsung aktif untuk 2 akun**.
>
> Hari ini **[BRAND_NAME]** resmi masuk fase **Soft Launch** di [DOMAIN_URL]. Kalau kamu lagi cari cara paling ringan merapikan cashflow harian—sendiri atau berdua—coba pakai 3 hari dan beri tahu aku bagian mana yang paling ngebantu (atau paling nyebelin).

---

## 4. Beta Tester DM Invite Templates & Outreach Tracker (`d6-3`)

### 4.1 Three Personalized DM Templates (Bahasa Indonesia)

1. **Template A — Pasangan Tunangan / Baru Menikah (*Engaged / Newlywed Couple*)**
   > Halo [Nama]! Lagi sibuk siapin urusan nikah/rumah tangga ya? Aku baru aja rilis **[BRAND_NAME]** ([DOMAIN_URL])—web app ringan buat nyatet pengeluaran harian `<5 detik` & misahin pos **`Pribadi`** vs **`Bersama`** biar urusan patungan nggak campur aduk di spreadsheet. Gratisnya udah dapat 3 pocket & transaksi unlimited (dan kalau mau Pro, 1 akun langsung aktif berdua). Mau cobain 3–5 hari sama pasangan terus kasih feedback jujur ke aku? Nanti aku kasih akses prioritas / bantu setup kalau butuh!

2. **Template B — Pasangan Dual-Income (*Working Couple*)**
   > Hai [Nama], kepikiran kamu & [Nama Pasangan] nih! Kalian biasanya nyatet pengeluaran bulanan atau patungan pakai apa? Aku baru launch **[BRAND_NAME]** ([DOMAIN_URL]). Beda dari tracker lain, di sini ada 3 mode pocket: **`Pribadi`** (pasangan nggak bisa lihat sama sekali), **`Pasangan Lihat`** (transparan tapi read-only), dan **`Bersama`** (catat bareng), plus tombol **`Hidden`** buat nutup nominal. Boleh minta tolong test-drive sebentar & info kalau ada alur yang masih kurang pas?

3. **Template C — Solo Budgeter (Pindahan Excel / Catatan WA)**
   > Halo [Nama]! Inget dulu kamu suka ngerapihin budget pakai Excel/Notes WA ya? Aku baru soft launch **[BRAND_NAME]** ([DOMAIN_URL])—fokusnya nyatet `<5 detik` di HP (ada tombol `000`, chip `+25rb`, hitung `+`/`-`, sama `Refund / Cashback` biar saldo & pengeluaran bulanan nggak meleset). Bisa di-install kayak app biasa di HP & jalan offline. Boleh cobain 2 menit dan kasih tahu kesan pertamanya?

4. **Template D — Follow-Up Setelah 48 Jam (`Feedback Prompt`)**
   > Hai [Nama], makasih ya udah nyobain [BRAND_NAME]! Boleh tanya 2 hal singkat aja: (1) Waktu nyatet pertama kali, ada yang bikin bingung atau kerasa lambat nggak? (2) Fitur atau info apa yang kamu harap ada di halaman `Pocket` atau `Ringkasan`? Masukan jujur kamu ngebantu banget buat update minggu ini 🙏

### 4.2 Target Segment Outreach Tracker (15 Slots — Ready to Populate)

| # | Target Segment | Archetype / Profile | Template | Contact Handle / Channel | Date Sent | Signed Up? | Top Feedback / Friction |
|---|---|---|---|---|---|---|---|
| 1 | Engaged Couple | Sedang siapin budget rumah/nikah | Template A | `@...` (WA / IG) | `[YYYY-MM-DD]` | `[ ]` | |
| 2 | Engaged Couple | Patungan DP / vendor | Template A | `@...` (WA / IG) | `[YYYY-MM-DD]` | `[ ]` | |
| 3 | Newlywed (<1 yr) | Baru gabung rekening rumah tangga | Template A | `@...` (WA / IG) | `[YYYY-MM-DD]` | `[ ]` | |
| 4 | Newlywed (<1 yr) | Tinggal terpisah / LDM sementara | Template A | `@...` (WA / IG) | `[YYYY-MM-DD]` | `[ ]` | |
| 5 | Dual-Income Couple | Mau transparan tagihan tapi jaga privasi jajan | Template B | `@...` (WA / IG) | `[YYYY-MM-DD]` | `[ ]` | |
| 6 | Dual-Income Couple | Pakai iOS + Android berbeda OS | Template B | `@...` (WA) | `[YYYY-MM-DD]` | `[ ]` | |
| 7 | Dual-Income Couple | Sudah pakai Money Lover / Spendee | Template B | `@...` (Threads / X) | `[YYYY-MM-DD]` | `[ ]` | |
| 8 | Solo Spreadsheet User | Rajin rekap di Google Sheets tiap minggu | Template C | `@...` (X / Threads) | `[YYYY-MM-DD]` | `[ ]` | |
| 9 | Solo WA Self-Chatter | Catat pengeluaran ke chat WA diri sendiri | Template C | `@...` (WA) | `[YYYY-MM-DD]` | `[ ]` | |
| 10 | Solo Freelancer | Penghasilan naik-turun, butuh `Wallet` carry-over | Template C | `@...` (Threads / X) | `[YYYY-MM-DD]` | `[ ]` | |
| 11 | Solo First-Jobber | Butuh `Monthly Cap` biar nggak boncos akhir bulan | Template C | `@...` (IG / TikTok) | `[YYYY-MM-DD]` | `[ ]` | |
| 12 | Solo Goal Saver | Nabung dana darurat / liburan pakai `Savings Goal` | Template C | `@...` (IG / Threads) | `[YYYY-MM-DD]` | `[ ]` | |
| 13 | Couple Community Lead | Admin/member komunitas nikah / finansial | Template A/B | `@...` (Telegram / IG) | `[YYYY-MM-DD]` | `[ ]` | |
| 14 | Tech / Indie Builder Peer | Sensitif sama UX speed & PWA offline | Template C | `@...` (X / Threads) | `[YYYY-MM-DD]` | `[ ]` | |
| 15 | Early Pro / Lifetime Tester | Bersedia tes alur checkout Mayar QRIS live | Template B/C | `@...` (WA) | `[YYYY-MM-DD]` | `[ ]` | |

---

## 5. QA Dogfooding, Fresh Smoke Test & 24h Post-Launch Checklists

### 5.1 Real-Device 2-Phone Dogfooding Checklist (`d5-2`)

Run on **1 Android (Chrome)** + **1 iOS (Safari)** connected as a real Couple pair with real daily transactions:

- [ ] **PWA Install & Touch Ergonomics:** Install on both Home Screens; verify splash/icon (`192x192`, `512x512`, `apple-touch-icon`), safe-area bottom nav padding, and all interactive buttons (`>=44px` tap feel) with one thumb.
- [ ] **WIB Midnight Boundary (`00:00–06:59 WIB`):** Log a transaction after `00:05 WIB` and confirm `date` (`YYYY-MM-DD`) and `monthKey` (`YYYY-MM`) match today's WIB calendar date—never yesterday's UTC date.
- [ ] **Offline Mode Queue & Sync:** Turn on Airplane Mode on Phone A -> log 2 expenses -> turn off Airplane Mode -> verify entries persist locally (`persistentLocalCache`) and appear on Phone B (for `Bersama` / `Pasangan Lihat` pockets) within seconds.
- [ ] **Cross-Privacy Transfer Masking:** Transfer from Phone A's `Dompet Utama` (`🔒 Pribadi`) -> `🤝 Bersama` pocket. Verify Phone B sees **`"Transfer dari {Nama Phone A}"`** and does **not** see `"Dompet Utama"`, and neither user's `Pengeluaran Bulan Ini` increases.
- [ ] **Privacy Amount Mask (`Rp / Hidden`):** Tap `Rp` toggle in `TopBar` -> confirm every card, balance, pocket progress, and `Ringkasan` shows `Rp ••••••` / `••••`; reload PWA and confirm preference persists.
- [ ] **Refund / Cashback Math:** Log an expense `Rp 100.000`, then log a `Pemasukan` with **`Refund / Cashback`** toggled ON for `Rp 40.000` -> confirm `Pengeluaran Bulan Ini` drops to `Rp 60.000` (and floors at `Rp 0` if refund exceeds spend).
- [ ] **`Ringkasan` Drilldown & `.xlsx` Export:** Toggle 12-month yearly view, tap a category bar to inspect drilldown transactions, verify Month-over-Month (`MoM %`) badge, and download `.xlsx` export on both devices.

### 5.2 Fresh Solo + Fresh Couple Production Smoke Test (`d7-2`)

Execute against live production (`https://expense-saas-kita.web.app` + live Vercel API) using **fresh test emails** (do not test only with seeded/legacy accounts):

1. **Pre-Auth Landing Page & Launch Config:**
   - [ ] Visit production URL signed out -> `LandingPage` renders before `AuthScreen`, displays live Founding seat counter (`GET /api/launch-config`), and shows locked Free/Pro tiers + Mayar QRIS/VA copy.
2. **Fresh Solo Flow (`Account A`):**
   - [ ] Sign up with new email/password -> Onboarding modal appears -> default `Dompet Utama` (`private`, `wallet`) exists automatically.
   - [ ] Log 1 expense via `Catat Cepat` (`<5s` chips / `000`) -> appears in `Beranda` under `Hari Ini`.
   - [ ] Create 2 more pockets (total 3 active: e.g., 1 `Wallet` + 1 `Monthly Cap` + 1 `🤝 Bersama`) -> verify **4th pocket is blocked** with Free limit prompt (`MAX_FREE_POCKETS = 3`), **2nd `Bersama` pocket is blocked** (`MAX_FREE_SHARED_POCKETS = 1`), and **`👀 Pasangan Lihat` (`readonly`) is blocked** as Pro-only.
   - [ ] Create 3 custom categories -> verify **4th custom category is blocked** (`MAX_FREE_CUSTOM_CATS = 3`).
   - [ ] Check `Ringkasan` -> verify months older than the real-calendar 3-month boundary and `.xlsx` export are gated.
3. **Fresh Couple Pairing & `1 Pro = 2 Akun` (`Account A` + `Account B`):**
   - [ ] `Account A` in `Profil` -> `Mode Pasangan` -> generates 6-char invite code (`POST /api/couple/invite`).
   - [ ] `Account B` accepts code (`POST /api/couple/accept`) -> `TopBar` immediately reveals `Kamu / [Partner] / Gabungan` on both devices.
   - [ ] Create a `🔒 Pribadi` pocket on `Account A` and log an expense -> switch `Account B` to `Gabungan` -> verify `Account A`'s private pocket & entry are **100% invisible** to `Account B`.
   - [ ] Test visibility downgrade guard: `Account B` logs an entry into the `🤝 Bersama` pocket -> `Account A` tries to change that pocket to `🔒 Pribadi` -> verify UI blocks the downgrade.
4. **Mayar Pro Activation & Inherited Pro:**
   - [ ] Complete a real or verified test Mayar checkout (`?email=&name=&ref=<uidA>`) -> `/api/billing/mayar-webhook` returns `200`, updates `users/{uidA}.billing` (`proExpiresAt` or `lifetimeSeatNumber`), increments `system/launchConfig.lifetimeSeatsClaimed` (if Lifetime), and sets `inheritedPro: true` on `Account B` (`Pro · Ditanggung Pasangan`).
   - [ ] Verify `Account B` can now create >3 pockets, `👀 Pasangan Lihat` pockets, and export `.xlsx`.
   - [ ] *(Optional/Staging test account)* Verify `H-3` / `H-1` `RenewalBanner` visibility, **Unpair** (`POST /api/couple/unpair` archives `couples/{id}`, removes partner UIDs, clears `inheritedPro`), and **non-destructive soft-downgrade** (expired test user keeps all >3 pockets readable in read-only mode with zero deletion).

### 5.3 First 24-Hour Post-Launch Monitoring Runbook (`d7-4`)

Check at **T+1h**, **T+6h**, **T+12h**, and **T+24h** after publishing Soft Launch posts (`d7-3`):

- [ ] **Firebase Auth (`Authentication -> Users`):** Count new registrations, check for sudden drop-offs or `auth/operation-not-allowed` / email reset complaints.
- [ ] **Cloud Firestore Quota (`Firestore -> Usage` vs Spark Free Limits):**
  - Daily free caps: **50,000 reads/day**, **20,000 writes/day**, **20,000 deletes/day**.
  - Alert threshold: If reads exceed **30,000/day** or writes exceed **10,000/day** early in launch, inspect listener queries / `onSnapshot` loops before hitting Spark cutoff.
- [ ] **Vercel Function Logs (`Vercel Dashboard -> Logs`):**
  - Check `/api/launch-config`, `/api/couple/invite`, `/api/couple/accept`, `/api/couple/unpair`, and `/api/billing/mayar-webhook` for `5xx` errors, CORS failures (`403`/`Origin`), or invalid Firebase token errors.
  - Verify Mayar webhook logs show `200 OK` on paid orders and proper idempotency (`lastOrderId`) on retries.
- [ ] **Founding Seat Integrity (`Firestore -> system/launchConfig`):**
  - Confirm `lifetimeSeatsClaimed` matches actual paid `pro_lifetime` orders in Mayar Dashboard (`<= 200`), and verify Batch 1 -> Batch 2 transition at seat `100 -> 101` (`Rp 299.000` -> `Rp 399.000`).
- [ ] **P0 Bug Triage Rule:**
  - **P0 (Fix immediately):** Signup/login blocked, wrong pocket math/WIB date shift, cross-privacy leak, Mayar paid order not activating Pro.
  - **P1 (Fix within 24h):** Mobile layout clipping, copy typo, non-blocking toast wording.
  - **P2 (Backlog):** Nice-to-have feature requests from beta DMs.
