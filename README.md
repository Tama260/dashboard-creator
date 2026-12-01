# Dashboard Kolaborasi Creator (TikTok Shop)

Dashboard web 100% gratis untuk memantau kolaborasi KOL/creator affiliate: dari pengajuan sample lewat Google Form, listing creator, database kerja sama, sampai metrik video H+7. Data tetap di Google Sheets, Apps Script menjadi API, dan Telegram plus email menjadi notifikasi.

> Screenshot: tambahkan di `docs/screenshots/` (gunakan **data dummy**, jangan data creator asli).

## Fitur

- Notifikasi otomatis ke Telegram dan email setiap ada pengisi form pengajuan sample
- Dashboard dengan sidebar: Ringkasan (kartu dan grafik), Pengajuan sample, Listing creator, Database KOL, Metrics KOL
- Tambah, edit, dan hapus dari dashboard. Kolom rumus di sheet tidak pernah ditimpa
- Link otomatis ke TikTok, Seller Center, WhatsApp, dan video
- Deadline upload otomatis (sample diterima + 7 hari) dan pengingat metrik H+7
- Asisten chat AI (Groq) yang menjawab dari data sheet
- Hanya memakai layanan gratis: Google Sheets/Forms, Apps Script, Telegram Bot, Groq, GitHub Pages

## Arsitektur

```
Google Form ──► Google Sheets ──► Apps Script (trigger) ──► Telegram Bot + Email
                     ▲
Dashboard (GitHub Pages) ──► Apps Script Web App (API + password) ──► Google Sheets
                                      └──► Groq API (chat AI)
```

## Struktur repo

```
index.html              # dashboard (satu file, tanpa build)
apps-script/
  Kode.gs               # notifikasi form -> Telegram + email
  Dashboard.gs          # API dashboard (baca/tulis sheet, chat AI)
README.md
```

## Setup

1. **Spreadsheet** berisi tab `Form Responses 1` (tersambung ke Google Form), `Listing KOL`, `Database KOL`, dan `Metrics KOL`. Tab `TRACKING` dibuat otomatis.
2. Di spreadsheet buka **Extensions → Apps Script**, lalu tempel `Kode.gs` dan `Dashboard.gs` sebagai dua file.
3. Isi **Script properties** (Project Settings):

   | Properti | Isi |
   |---|---|
   | `BOT_TOKEN` | Token bot dari @BotFather |
   | `CHAT_ID` | Chat ID Telegram tujuan |
   | `EMAIL_TO` | Email tujuan, pisahkan dengan koma |
   | `DASH_PASS` | Password dashboard (buat yang panjang) |
   | `GROQ_KEY` | API key Groq (untuk chat AI) |
   | `SHOP_ID` | ID toko untuk link Seller Center |
   | `SEARCH_KEY` | (opsional) search_key untuk link creator detail |

4. Pasang trigger: fungsi `onFormSubmit`, sumber *From spreadsheet*, jenis *On form submit*.
5. **Deploy → Web app**: jalankan sebagai *Me*, akses *Anyone*. Salin URL `/exec`.
6. Buka dashboard, isi URL `/exec` dan password pada layar login (tersimpan di browser).

## Keamanan

- Token, password, dan kunci API **hanya** di Script properties, tidak pernah di kode atau repo.
- Data creator (alamat, nomor telepon) tidak disimpan di repo ini.
- Endpoint web app bersifat publik tetapi dilindungi password. Gunakan password panjang.
- Kunci Groq tetap di server (Apps Script); browser tidak pernah melihatnya.

## Catatan dan batasan

- Apps Script membutuhkan sekitar 1 sampai 3 detik per permintaan. Perubahan di dashboard langsung tampil, lalu disimpan di latar belakang.
- Kolom input dibaca dari label baris atas tiap tab (`Wajib diisi`, `Optional`, `Rumus - Jangan di Delete!`). Jika susunan tab diubah, sesuaikan konfigurasi `TABS` di `Dashboard.gs`.
- Kuota gratis: email dari Apps Script (sekitar 100 penerima per hari) dan batas permintaan Groq.

## Mengubah kode

1. Ubah file di repo, uji lokal (`python -m http.server 8000`).
2. Salin `Dashboard.gs` atau `Kode.gs` ke Apps Script, lalu **Deploy → Manage deployments → Edit → New version**.
3. Commit dan push. Beri tag versi (`v1.0`, `v1.1`, ...) agar mudah kembali ke versi sebelumnya.

## Pembuat

[Nama kamu] · [link portofolio]
