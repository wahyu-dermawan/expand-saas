# Panduan Mulai Cepat & FAQ (`d6-4`) / Quick-Start & FAQ

> **Bahasa / Languages:** Bahasa Indonesia (Utama) + English (Parallel Summary & Key Answers)  
> **Versi / Version:** V1 Launch Spec (`expense-saas-kita`)  
> **Catatan Brand / Brand Note:** Ganti `[BRAND_NAME]` dengan nama brand final pilihan dari `docs/BRAND_PROPOSALS.md`.

---

## 1. Quick-Start Onboarding Checklist (< 3 Menit / Under 3 Minutes)

### A. Mulai Sendiri / Solo Setup (< 90 Detik / Under 90s)

- [ ] **1. Daftar / Masuk (`Sign Up / Sign In`):** Buka aplikasi, daftar dengan **Email & Password** (min. 6 karakter). Akun langsung membuat 1 pocket bawaan bernama **`Dompet Utama`** (mode `Wallet`, privasi `🔒 Pribadi`) agar transaksi tidak pernah yatim (*orphan*).
  - *EN:* Sign up with Email & Password (min 6 chars). A default **`Dompet Utama`** (`Wallet`, `🔒 Private`) pocket is created automatically.
- [ ] **2. Pasang ke Layar Utama (`Install PWA`):**
  - **Android (Chrome):** Ketuk menu `⋮` -> **Install app** / **Tambahkan ke layar utama**.
  - **iPhone / iPad (Safari):** Ketuk tombol **Share** (`□↑`) -> **Add to Home Screen**.
- [ ] **3. Catat Transaksi Pertama (`<5s` Quick Log):** Ketuk tombol **`+`** di tengah bawah (**`Catat Cepat`** / **`Quick Log`**):
  - Pilih tab **`Pengeluaran`** (*Expense*), **`Pemasukan`** (*Income*), atau **`Transfer`**.
  - Ketuk chip cepat **`+10rb`**, **`+25rb`**, **`+50rb`**, **`+100rb`**, atau pakai keypad **`000`** serta kalkulator **`+`/`-`** (mis. `25000+5000`), lalu **`Simpan`** (*Save*).
- [ ] **4. Atur Pocket Gratis (Maks. 3 Pocket):** Buka tab **`Pocket`** (*Pockets*) untuk membuat hingga **3 pocket aktif** (maks. **1 `🤝 Bersama`** di paket Free) dengan pilihan mode:
  - **`Wallet`**: saldo bergulir (*carry-over*) dari bulan ke bulan.
  - **`Monthly Cap`**: batas anggaran bulanan dengan progress bar pengeluaran.
  - **`Savings Goal`**: target tabungan dengan progress pencapaian target.

### B. Hubungkan Pasangan / Couple Setup (< 3 Menit Total / Under 3 Min Total)

- [ ] **1. Buka `Mode Pasangan`:** Buka tab **`Profil`** (*Profile*) -> bagian **`Mode Pasangan`**.
- [ ] **2. Buat Kode Undangan 6-Karakter:** Salah satu akun ketuk buat kode undangan. Sistem menghasilkan **kode 6 karakter huruf/angka kapital** yang berlaku **24 jam** (sekali pakai).
- [ ] **3. Pasangan Masukkan Kode:** Pasangan login di akunnya masing-masing -> masuk ke **`Profil`** -> **`Mode Pasangan`** -> masukkan kode 6 karakter tersebut dan konfirmasi.
- [ ] **4. Switcher Terbuka Otomatis:** Setelah terhubung, bilah atas (`TopBar`) langsung menampilkan pemilih cakupan: **`Kamu`** (*You*) | **`Pasangan`** (*Partner* / nama pasangan) | **`Gabungan`** (*Combined*). Jika salah satu akun sudah Pro, akun pasangan otomatis mendapat **`Pro · Ditanggung Pasangan`** (`1 Pro = 2 Akun`).

---

## 2. Pertanyaan Umum (FAQ) — Bahasa Indonesia & English

### Bagian 1: Privasi Pocket 3-Tingkat (`Pribadi`, `Pasangan Lihat`, `Bersama`)

#### Q1. Apa bedanya `🔒 Pribadi`, `👀 Pasangan Lihat`, dan `🤝 Bersama`?
- **🇮🇩 ID:**
  - **`🔒 Pribadi` (*Private*):** Hanya kamu yang bisa melihat dan mencatat di pocket ini. **Tidak pernah muncul** di tampilan `Pasangan` maupun `Gabungan`. Tersedia di paket **Free & Pro**.
  - **`👀 Pasangan Lihat` (*Partner View*):** Pasanganmu bisa melihat saldo dan transaksi pocket ini di tab `Pasangan` atau `Gabungan`, tetapi **tidak bisa menambah, mengedit, atau menghapus** transaksi di dalamnya. Fitur ini khusus **Pro**.
  - **`🤝 Bersama` (*Shared*):** Kamu dan pasangan sama-sama bisa melihat, mencatat, mengedit, dan menghapus transaksi di pocket ini. Tersedia di paket **Free (maks. 1 pocket Bersama)** dan **Pro (unlimited)**.
- **🇬🇧 EN:**
  - **`🔒 Private`:** Only you can read and write. Strictly excluded from `Partner` and `Combined` views (Free & Pro).
  - **`👀 Partner View` (`readonly`):** Your partner can view balances and transactions in `Partner` / `Combined` scope, but cannot add, edit, or delete entries (**Pro-only**).
  - **`🤝 Shared`:** Both partners can read and log/edit/delete entries together (Free: max 1 Shared pocket; Pro: unlimited).

#### Q2. Kenapa pocket `Pribadi` tidak muncul saat membuka tab `Gabungan`?
- **🇮🇩 ID:** Sesuai prinsip *"transparan seperlunya, privat sepenuhnya"*, cakupan **`Gabungan`** hanya menggabungkan pocket **`🤝 Bersama`** dan **`👀 Pasangan Lihat`**. Saldo dan transaksi **`🔒 Pribadi`** selalu tersembunyi dari pasangan—bahkan di mode `Gabungan`—dan dijaga langsung di level aturan keamanan database (`firestore.rules`).
- **🇬🇧 EN:** By design, **`Combined`** only aggregates **`Shared`** and **`Partner View`** pockets. **`Private`** pockets are strictly excluded at both UI math and Firestore security-rule levels.

#### Q3. Kenapa pocket `Bersama` tidak bisa langsung diubah ke `Pribadi`?
- **🇮🇩 ID:** Jika pasanganmu sudah pernah mencatat transaksi di dalam pocket **`🤝 Bersama`**, sistem memblokir perubahan status langsung ke **`🔒 Pribadi`** (atau `👀 Pasangan Lihat`) agar riwayat transaksi pasangan tidak mendadak hilang dari aksesnya. Buatlah pocket `Pribadi` baru jika ingin memisahkan catatan baru.
- **🇬🇧 EN:** If your partner has already logged entries in a **`Shared`** pocket, downgrading visibility to **`Private`** (or `Partner View`) is blocked so your partner's own records are never silently hidden from them.

#### Q4. Bagaimana cara menyembunyikan nominal rupiah saat membuka aplikasi di tempat umum?
- **🇮🇩 ID:** Ketuk tombol **`Rp` / `Hidden`** (ikon mata 👁️) di kanan atas `TopBar`. Semua nominal otomatis berubah menjadi **`Rp ••••••`** (atau **`••••`** pada ringkasan grafik) dan preferensi ini tersimpan ke akunmu.
- **🇬🇧 EN:** Tap the **`Rp` / `Hidden`** eye toggle in the top-right `TopBar` to mask all amounts as **`Rp ••••••`** / **`••••`**. Your preference persists across sessions.

---

### Bagian 2: `<5s` Catat Cepat, Transfer Antar-Pocket & Akurasi Hitungan

#### Q5. Bagaimana supaya mencatat pengeluaran bisa selesai di bawah 5 detik?
- **🇮🇩 ID:** Ketuk tombol **`+`** di tengah navigasi bawah (**`Catat Cepat`**). Di HP, keypad angka besar dengan tombol **`000`** langsung siap; cukup ketuk chip **`+10rb`**, **`+25rb`**, **`+50rb`**, atau **`+100rb`**, atau ketik hitungan cepat dengan **`+`/`-`** (misal `18000+7000`), pilih kategori, lalu **`Simpan`**. Di desktop, kolom nominal langsung auto-fokus dan mendukung tombol `Enter` untuk simpan cepat.
- **🇬🇧 EN:** Tap the center **`+`** (**`Quick Log`**) button, use **`+10rb`–`+100rb`** chips, the mobile **`000`** keypad, or inline **`+`/`-`** math (`25000+5000`), pick a category, and save.

#### Q6. Apakah `Transfer` antar-pocket ikut dihitung sebagai `Pengeluaran Bulan Ini`?
- **🇮🇩 ID:** **Tidak.** Memindahkan uang dari `Dompet Utama` ke `Dana Liburan` hanya memindahkan saldo (*paired transfer* `out` dan `in`), sehingga tidak akan menggelembungkan **`Pengeluaran Bulan Ini`** maupun grafik **`Ringkasan`**.
- **🇬🇧 EN:** **No.** Transfers create paired `out`/`in` legs that adjust pocket balances without inflating **`Spent This Month`** or **`Summary`** charts.

#### Q7. Bagaimana jika saya transfer dari pocket `Pribadi` ke pocket `Bersama`? Apakah nama pocket pribadi saya terlihat pasangan?
- **🇮🇩 ID:** **Tidak terlihat.** Saat melakukan transfer lintas-privasi (`Pribadi -> Bersama` atau `Pribadi -> Pasangan Lihat`), sisi tujuan otomatis disamarkan menjadi **`"Transfer dari {Nama Kamu}"`** sehingga nama pocket pribadimu tetap rahasia.
- **🇬🇧 EN:** **Never leaked.** Cross-privacy transfers (`Private -> Shared` or `Private -> Partner View`) automatically mask the destination label as **`"Transfer dari {YourName}"`**.

#### Q8. Untuk apa tombol `Refund / Cashback` di tab `Pemasukan`?
- **🇮🇩 ID:** Jika kamu menerima pengembalian dana (mis. *refund* pesanan gagal atau *cashback* QRIS), aktifkan toggle **`Refund / Cashback`** di tab **`Pemasukan`**. Nominal tersebut akan menambah saldo pocket sekaligus **mengurangi `Pengeluaran Bulan Ini`** (minimal Rp 0), bukan dianggap sebagai gaji/pendapatan baru.
- **🇬🇧 EN:** Toggling **`Refund / Cashback`** on **`Income`** adds the amount back to the pocket's balance while **offsetting `Spent This Month`** (floored at 0) instead of inflating income.

#### Q9. Kenapa transaksi jam `00:15 WIB` tetap tercatat tanggal hari ini, bukan kemarin?
- **🇮🇩 ID:** Aplikasi selalu menggunakan tanggal lokal perangkat (`YYYY-MM-DD` WIB/WITA/WIT via `getLocalDateStr()`), **bukan** tanggal UTC server. Jadi mencatat jajan tengah malam jam `00:15 WIB` tetap akurat di hari kalender Indonesia yang benar.
- **🇬🇧 EN:** Dates always use local device calendar time (`YYYY-MM-DD`, WIB-safe) rather than UTC `toISOString()`, preventing midnight transactions (`00:00–06:59 WIB`) from shifting to yesterday.

---

### Bagian 3: `1 Pro = 2 Akun` (`inheritedPro`) & Perilaku Unpair

#### Q10. Bagaimana cara kerja `1 Pro = 2 Akun`?
- **🇮🇩 ID:** Saat kamu dan pasangan terhubung di **`Mode Pasangan`**, cukup **1 orang** yang berlangganan Pro (Bulanan, Tahunan, atau Founding Lifetime). Akun pasangan otomatis aktif sebagai **`Pro · Ditanggung Pasangan`** (`inheritedPro`) mengikuti masa aktif paket Pro tersebut—**1 harga untuk berdua**.
- **🇬🇧 EN:** Once paired in **`Mode Pasangan`**, only **one** partner needs to subscribe to Pro. The paired partner automatically inherits Pro status (**`Pro · Ditanggung Pasangan`**) for the duration of that plan.

#### Q11. Apa yang terjadi jika kami putus koneksi (`Unpair`)? Apakah data terhapus?
- **🇮🇩 ID:** **Tidak ada data yang dihapus.** Saat salah satu menekan **Unpair**:
  1. Koneksi pasangan diarsipkan sebagai snapshot aman di server (`couples` status `archived`).
  2. Masing-masing pengguna tetap menyimpan seluruh transaksi dan pocket miliknya sendiri; akses baca/tulis pasangan dicabut dari pocket/transaksi milik masing-masing.
  3. Status **`Pro · Ditanggung Pasangan`** (`inheritedPro`) pada pasangan yang tidak membeli paket akan berakhir.
  4. Untuk mencegah penyalahgunaan kuota, setiap akun memiliki batas maksimal **2 kali pairing per tahun** (`pairCountThisYear`).
- **🇬🇧 EN:** **Zero data is deleted.** Unpairing archives the couple link snapshot, strips partner UIDs from each user's owned pockets/transactions (keeping every user's own history), clears `inheritedPro` on the non-paying partner, and counts toward the **2 pairings/year** anti-abuse limit.

---

### Bagian 4: Paket Free vs. Pro, Pembayaran Mayar & Kuota Founding 200 Seat

#### Q12. Apa saja batas Paket Free dan keuntungan Paket Pro?
| Fitur | **Free** | **Pro (`1 Pro = 2 Akun`)** |
|---|---|---|
| Catat transaksi harian | **Unlimited** | **Unlimited** |
| Jumlah Pocket aktif | Maks. **3 Pocket** (maks. **1 `Bersama`**) | **Unlimited** Pocket & **`Bersama`** |
| Privasi `👀 Pasangan Lihat` | Belum tersedia | **Tersedia** (`readonly`) |
| Kategori custom | Maks. **3** | **Unlimited** |
| Grafik `Ringkasan` | **3 bulan terakhir** (batas bulan kalender riil) | **Tampilan Tahunan 12 bulan** & seluruh histori |
| Export laporan `.xlsx` | Terkunci | **Tersedia** |

- **🇬🇧 EN:** **Free** includes unlimited daily entries, up to **3 active Pockets** (max **1 `Shared`**), up to **3 custom categories**, and **3-month** calendar-boundary `Summary` charts. **Pro (`1 Pro = 2 Akun`)** unlocks **unlimited Pockets & `Shared`**, **`Partner View` (`readonly`)** privacy, **unlimited custom categories**, **12-month yearly view & full history**, and **`.xlsx` export**.

#### Q13. Berapa harga Pro dan metode pembayaran apa yang didukung?
- **🇮🇩 ID:** Pembayaran diproses resmi melalui **Mayar** mendukung **QRIS, Virtual Account (VA) bank, dan E-Wallet**:
  - **Pro Bulanan:** **Rp 29.000 / bulan** *(promo peluncuran awal, harga normal Rp 39.000 / bulan)*.
  - **Pro Tahunan:** **Rp 249.000 / tahun** *(**`Hemat 28%`** dibanding bulanan promo, atau ~47% dibanding harga normal)*.
  - **Founding Lifetime (Dibatasi ketat 200 seat total):**
    - **Batch 1 (Seat 1–100):** **Rp 299.000** sekali bayar.
    - **Batch 2 (Seat 101–200):** **Rp 399.000** sekali bayar.
    - Setelah 200 seat habis, paket Lifetime ditutup permanen.
- **🇬🇧 EN:** Powered by **Mayar** (**QRIS, Virtual Account, E-Wallet**):
  - **Pro Monthly:** **Rp 29,000 / month** *(launch promo; regular Rp 39,000 / month)*.
  - **Pro Annual:** **Rp 249,000 / year** *(**`Save 28%`** vs promo monthly)*.
  - **Founding Lifetime (Hard-capped at 200 seats total):** **Batch 1 (Seats 1–100)** Rp 299,000 one-time · **Batch 2 (Seats 101–200)** Rp 399,000 one-time.

#### Q14. Bagaimana alur aktivasi setelah bayar di Mayar?
- **🇮🇩 ID:** Saat kamu menekan tombol **Pilih** di aplikasi, tautan checkout Mayar otomatis membawa email, nama, dan ID akunmu (`?email=&name=&ref=<uid>`). Begitu pembayaran QRIS/VA/E-Wallet berhasil, webhook Mayar mengaktifkan Pro (beserta `inheritedPro` pasanganmu jika sudah terhubung) secara otomatis dalam hitungan detik.
- **🇬🇧 EN:** Selecting a tier opens Mayar checkout prefilled with your email, name, and account UID (`ref`). Once paid, the Mayar webhook activates Pro (and your paired partner's `inheritedPro`) automatically.

---

### Bagian 5: Pengingat Perpanjangan (`H-3` / `H-1`) & Soft-Downgrade

#### Q15. Apa yang terjadi jika masa aktif Pro Bulanan/Tahunan hampir habis atau kedaluwarsa?
- **🇮🇩 ID:**
  - **Pengingat `H-3` & `H-1`:** 3 hari dan 1 hari sebelum masa aktif habis, muncul banner pengingat di dalam aplikasi (serta lencana `H-3` / `H-1` di `Profil`) agar kamu sempat memperpanjang.
  - **Soft-Downgrade Non-Destruktif (`Read-Only`):** Jika terlanjur habis, **tidak ada pocket, kategori, atau transaksi yang dihapus**. Pocket/kategori yang melebihi batas Free (mis. pocket ke-4 ke atas atau pocket `Pasangan Lihat`) hanya masuk ke mode **baca-saja (*read-only*)**—tetap bisa dilihat riwayatnya dan langsung aktif penuh kembali saat kamu perpanjang Pro.
- **🇬🇧 EN:**
  - **H-3 & H-1 Banners:** Renewal banners appear 3 days and 1 day before `proExpiresAt`.
  - **Non-Destructive Soft-Downgrade:** Upon expiry, **zero data is deleted**. Excess pockets (beyond 3 Free, >1 Shared, or `Partner View`) and excess custom categories become **read-only**—all history remains readable and reactivates immediately upon renewal.

---

### Bagian 6: Install PWA Offline & Sinkronisasi Data

#### Q16. Apakah aplikasi tetap bisa dipakai saat sinyal jelek atau offline?
- **🇮🇩 ID:** **Ya.** Aplikasi menggunakan **PWA** + cache lokal Firestore (`persistentLocalCache` dengan sinkronisasi multi-tab). Jika kamu mencatat transaksi saat offline (mis. di basement atau saat traveling), data langsung tersimpan di perangkatmu dan otomatis tersinkron ke cloud & perangkat pasangan begitu koneksi kembali.
- **🇬🇧 EN:** **Yes.** Installed as a PWA with Firestore `persistentLocalCache` and multi-tab persistence, entries logged offline queue locally and sync automatically once connectivity returns.
