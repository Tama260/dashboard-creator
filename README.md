# Dashboard Kolaborasi Creator (TikTok Shop)

Dashboard web 100% gratis untuk memantau kolaborasi KOL/creator affiliate: dari pengajuan sample lewat Google Form, listing creator, database kerja sama, sampai metrik video H+7. Data tetap di Google Sheets, Apps Script menjadi API, bukti review disimpan rapi di Google Drive, dan Telegram plus email menjadi notifikasi.

> Screenshot: tambahkan di `docs/screenshots/` (gunakan **data dummy**, jangan data creator asli).

## Fitur

- Notifikasi otomatis ke Telegram dan email setiap ada pengisi form pengajuan sample
- Dashboard dengan sidebar: Ringkasan (kartu dan grafik), Pengajuan sample, Listing creator, Database KOL, Metrics KOL
- Tambah, edit, dan hapus dari dashboard. Kolom rumus di sheet tidak pernah ditimpa
- **Upload bukti review (foto) langsung dari dashboard.** Foto otomatis masuk ke Google Drive, dalam subfolder bernama sesuai username creator
- Link folder bukti bisa diklik dari dashboard (kolom **Bukti**) maupun dari tab `TRACKING` di Google Sheets
- Link otomatis ke TikTok, Seller Center, WhatsApp, dan video
- Deadline upload otomatis (sample diterima + 7 hari) dan pengingat metrik H+7
- Asisten chat AI (Groq) yang menjawab dari data sheet
- Hanya memakai layanan gratis: Google Sheets/Forms/Drive, Apps Script, Telegram Bot, Groq, GitHub Pages

## Arsitektur

```
Google Form ──► Google Sheets ──► Apps Script (trigger) ──► Telegram Bot + Email
                     ▲
Dashboard (GitHub Pages) ──► Apps Script Web App (API + password) ──► Google Sheets
        │                              ├──► Google Drive (folder bukti per username)
        │                              └──► Groq API (chat AI)
        └─ foto diperkecil di browser sebelum dikirim
```

### Alur upload bukti review

1. Di modal **Pengajuan sample**, pilih satu atau beberapa foto, lalu klik **Upload ke Drive**.
2. Browser memperkecil tiap foto (maks 1600 px, JPEG) lalu mengirimnya satu per satu ke Apps Script.
3. Apps Script mencari subfolder `<username>` di folder induk. Jika belum ada, folder dibuat otomatis.
4. Foto disimpan dengan nama `tanggal-jam_urutan_namaasli.jpg`.
5. Link folder dan jumlah foto dicatat di tab `TRACKING`, lalu tampil di dashboard.

Satu username memakai satu folder. Jika creator yang sama mengisi form lebih dari sekali, fotonya masuk ke folder yang sama.

## Struktur repo

```
index.html              # dashboard (satu file, tanpa build)
apps-script/
  Kode.gs               # notifikasi form -> Telegram + email
  Dashboard.gs          # API dashboard (baca/tulis sheet, upload Drive, chat AI)
README.md
```

## Setup

1. **Spreadsheet** berisi tab `Form Responses 1` (tersambung ke Google Form), `Listing KOL`, `Database KOL`, dan `Metrics KOL`. Tab `TRACKING` dibuat otomatis.
2. **Folder Drive induk** untuk bukti review. Buat satu folder (mis. `report creator`) dan salin ID-nya dari URL (`.../folders/<ID>`). Akun pemilik script harus punya akses **edit** ke folder ini.
3. Di spreadsheet buka **Extensions → Apps Script**, lalu tempel `Kode.gs` dan `Dashboard.gs` sebagai dua file.
4. Isi **Script properties** (Project Settings):

   | Properti | Isi |
   |---|---|
   | `BOT_TOKEN` | Token bot dari @BotFather |
   | `CHAT_ID` | Chat ID Telegram tujuan |
   | `EMAIL_TO` | Email tujuan, pisahkan dengan koma |
   | `DASH_PASS` | Password dashboard (buat yang panjang) |
   | `GROQ_KEY` | API key Groq (untuk chat AI) |
   | `DRIVE_FOLDER_ID` | ID folder Drive induk untuk bukti review |
   | `SHOP_ID` | (opsional) ID toko untuk link Seller Center |
   | `SEARCH_KEY` | (opsional) parameter pencarian untuk link Chat Center |
   | `GROQ_MODEL` | (opsional) paksa model Groq tertentu |

5. Pasang trigger: fungsi `onFormSubmit`, sumber *From spreadsheet*, jenis *On form submit*.
6. Jalankan satu fungsi apa saja dari editor Apps Script, lalu **setujui izin** (termasuk akses Google Drive).
7. **Deploy → Web app**: jalankan sebagai *Me*, akses *Anyone*. Salin URL `/exec`.
8. Buka dashboard, isi URL `/exec` dan password pada layar login (tersimpan di browser).

## Tab TRACKING

Dibuat otomatis oleh script. Tiap baris mewakili satu pengajuan sample.

| Kolom | Isi |
|---|---|
| A | Key (timestamp form) |
| B | Status kerja sama |
| C, D | Tanggal kirim dan terima sample |
| E | Review bintang 5 + foto (`Belum` / `Sudah`) |
| F | Catatan |
| G | CID (isi manual) |
| H | Disembunyikan (`Ya` bila dihapus dari dashboard) |
| I | Link **Buka folder** bukti review (bisa diklik) |
| J | ID folder Drive |
| K | Jumlah foto |

Kolom I sampai K diisi otomatis saat upload. Jangan diubah manual.

## Keamanan

- Token, password, dan kunci API **hanya** di Script properties, tidak pernah di kode atau repo.
- Data creator (alamat, nomor telepon) tidak disimpan di repo ini.
- Endpoint web app bersifat publik tetapi dilindungi password. Gunakan password panjang.
- Kunci Groq tetap di server (Apps Script); browser tidak pernah melihatnya.
- Upload hanya menerima JPG, PNG, dan WEBP, maksimal 8 MB per foto, dan harus lolos pengecekan password.
- Foto bukti berisi data creator. Atur akses folder Drive induk seperlunya dan jangan dibuat publik tanpa alasan.

## Catatan dan batasan

- Apps Script membutuhkan sekitar 1 sampai 3 detik per permintaan. Perubahan di dashboard langsung tampil, lalu disimpan di latar belakang.
- Upload foto dikirim satu per satu, jadi beberapa foto sekaligus butuh beberapa detik.
- Foto HEIC (iPhone) bisa gagal dibaca di sebagian browser. Gunakan JPG atau PNG bila itu terjadi.
- Kolom input dibaca dari label baris atas tiap tab (`Wajib diisi`, `Optional`, `Rumus - Jangan di Delete!`). Jika susunan tab diubah, sesuaikan konfigurasi `TABS` di `Dashboard.gs`.
- Kuota gratis: email dari Apps Script (sekitar 100 penerima per hari), batas permintaan Groq, dan kapasitas Google Drive.

## Mengubah kode

1. Ubah file di repo, uji lokal (`python -m http.server 8000`).
2. Salin `Dashboard.gs` atau `Kode.gs` ke Apps Script, lalu **Deploy → Manage deployments → Edit → New version**. Menyimpan kode saja tidak cukup, versi lama tetap aktif.
3. Commit dan push. Beri tag versi (`v1.0`, `v1.1`, ...) agar mudah kembali ke versi sebelumnya.

## Riwayat versi

- **v1.1** — Upload bukti review ke Google Drive (subfolder per username), kolom Bukti di dashboard, dan link folder di tab `TRACKING`.
- **v1.0** — Rilis pertama: notifikasi form, dashboard, database KOL, metrik H+7, chat AI.

## Pembuat

[Daffa Novendra Aditama] · [https://s.id/Portofolio-Daffa_Novendra_Aditama]
