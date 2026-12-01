// ====== KONFIGURASI TAMPILAN ======
// Nama field harus sama dengan header di sheet. Kolom yang tidak terdaftar
// (mis. Perjanjian Kerjasama) otomatis masuk ke bagian "INFO LAINNYA".
const SECTIONS = [
  { title: 'DATA KONTAK', icon: '👤', fields: [
    { key: 'Email',          icon: '📧', copy: true },
    { key: 'Nomor WhatsApp', icon: '📱', copy: true }
  ]},
  { title: 'AKUN SOSIAL MEDIA', icon: '🌐', fields: [
    { key: 'Username TikTok', icon: '🎵' },
    { key: 'Username Shopee', icon: '🛒' }
  ]},
  { title: 'SAMPLE YANG DIPILIH', icon: '🎁', fields: [
    { key: 'Pilihan Sample', icon: '✨' }
  ]},
  { title: 'ALAMAT PENGIRIMAN', icon: '📦', fields: [
    { key: 'Nama Penerima',  icon: '🙋' },
    { key: 'Alamat Lengkap', icon: '🏠', copy: true },
    { key: 'Kelurahan',      icon: '📍' },
    { key: 'Kecamatan',      icon: '📍' },
    { key: 'Kota/Kabupaten', icon: '🏙️' },
    { key: 'Provinsi',       icon: '🗺️' },
    { key: 'Patokan Rumah',  icon: '🧭' }
  ]}
];

// ====== FUNGSI UTAMA (dipanggil trigger) ======
function onFormSubmit(e) {
  if (!e || !e.namedValues) {
    console.error('Tidak ada data event. Jalankan lewat trigger atau testManual().');
    return;
  }
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(30000);

    const p = PropertiesService.getScriptProperties();
    const m = buildModel_(e.namedValues);
    const sheetUrl = getSheetUrl_(e);

    sendEmail_(
      p.getProperty('EMAIL_TO'),
      '🔔 Form baru: ' + m.nama + ' — ' + m.sample,
      buildPlain_(m),
      buildHtml_(m, sheetUrl)
    );
    sendTelegram_(p.getProperty('BOT_TOKEN'), p.getProperty('CHAT_ID'), m, sheetUrl);
  } catch (err) {
    console.error('Error utama: ' + err);
  } finally {
    lock.releaseLock();
  }
}

// ====== MODEL DATA ======
function buildModel_(namedValues) {
  const clean = {};
  Object.keys(namedValues).forEach(k => {
    clean[k.trim()] = String(namedValues[k][0] || '').trim() || '-';
  });

  const used = { 'Timestamp': true };
  const sections = [];

  SECTIONS.forEach(s => {
    const items = [];
    s.fields.forEach(f => {
      if (f.key in clean) {
        items.push({ label: f.key, icon: f.icon, copy: !!f.copy, value: clean[f.key] });
        used[f.key] = true;
      }
    });
    if (items.length) sections.push({ title: s.title, icon: s.icon, items: items });
  });

  const others = [];
  Object.keys(clean).forEach(k => {
    if (!used[k]) others.push({ label: k, icon: '📝', copy: false, value: clean[k] });
  });
  if (others.length) sections.push({ title: 'INFO LAINNYA', icon: '📋', items: others });

  return {
    time: clean['Timestamp'] || '-',
    nama: clean['Nama Penerima'] || 'tanpa nama',
    sample: clean['Pilihan Sample'] || '-',
    wa: waLink_(clean['Nomor WhatsApp']),
    sections: sections
  };
}

// ====== UTILITAS ======
function esc_(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// 08123... atau 8123... -> https://wa.me/628123...
function waLink_(num) {
  let d = String(num || '').replace(/\D/g, '');
  if (!d) return '';
  if (d.startsWith('0')) d = '62' + d.substring(1);
  else if (d.startsWith('8')) d = '62' + d;
  return 'https://wa.me/' + d;
}

// Link ke spreadsheet, langsung ke baris data yang baru masuk
function getSheetUrl_(e) {
  try {
    const url = SpreadsheetApp.getActiveSpreadsheet().getUrl();
    if (e.range) {
      return url + '#gid=' + e.range.getSheet().getSheetId() + '&range=A' + e.range.getRow();
    }
    return url;
  } catch (err) {
    return '';
  }
}

// ====== FORMAT TEKS BIASA (email fallback & Telegram fallback) ======
function buildPlain_(m) {
  let t = '🔔 PENDAFTAR BARU MASUK\n🕒 ' + m.time + '\n';
  m.sections.forEach(s => {
    t += '\n' + s.icon + ' ' + s.title + '\n';
    s.items.forEach(i => { t += i.icon + ' ' + i.label + ': ' + i.value + '\n'; });
  });
  if (m.wa) t += '\n💬 WhatsApp: ' + m.wa;
  return t.length > 4000 ? t.substring(0, 4000) + '…' : t;
}

// ====== FORMAT TELEGRAM (HTML) ======
function buildTelegram_(m) {
  let t = '🔔 <b>PENDAFTAR BARU MASUK!</b>\n🕒 <i>' + esc_(m.time) + '</i>\n';
  m.sections.forEach(s => {
    t += '\n━━━━━━━━━━━━━━\n' + s.icon + ' <b>' + s.title + '</b>\n\n';
    s.items.forEach(i => {
      const v = i.copy ? '<code>' + esc_(i.value) + '</code>' : esc_(i.value);
      t += i.icon + ' <b>' + esc_(i.label) + '</b>: ' + v + '\n';
    });
  });
  return t;
}

function sendTelegram_(token, chatId, m, sheetUrl) {
  const api = 'https://api.telegram.org/bot' + token + '/sendMessage';
  const post = payload => UrlFetchApp.fetch(api, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });

  try {
    const payload = {
      chat_id: chatId,
      text: buildTelegram_(m),
      parse_mode: 'HTML',
      disable_web_page_preview: true
    };
    const buttons = [];
    if (m.wa) buttons.push([{ text: '💬 Chat WhatsApp', url: m.wa }]);
    if (sheetUrl) buttons.push([{ text: '📊 Buka Spreadsheet', url: sheetUrl }]);
    if (buttons.length) payload.reply_markup = { inline_keyboard: buttons };

    let res = post(payload);
    if (res.getResponseCode() !== 200) {
      // Jaring pengaman: kalau format HTML ditolak, kirim teks biasa
      console.error('Telegram HTML gagal, kirim teks biasa: ' + res.getContentText());
      res = post({ chat_id: chatId, text: buildPlain_(m) });
      if (res.getResponseCode() !== 200) {
        console.error('Telegram gagal total: ' + res.getContentText());
      }
    }
  } catch (err) {
    console.error('Telegram error: ' + err);
  }
}

// ====== FORMAT EMAIL (HTML) ======
function buildHtml_(m, sheetUrl) {
  const C = '#5b3a8e';
  let h =
    '<div style="background:#f3f0f8;padding:24px 12px;font-family:Arial,Helvetica,sans-serif;">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" ' +
    'style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden;">' +

    // Header
    '<tr><td style="background:' + C + ';padding:24px;color:#ffffff;">' +
    '<div style="font-size:12px;letter-spacing:1px;opacity:.85;">NOTIFIKASI FORM</div>' +
    '<div style="font-size:22px;font-weight:bold;margin-top:4px;">🔔 Pendaftar Baru Masuk!</div>' +
    '<div style="font-size:13px;margin-top:8px;opacity:.9;">🕒 ' + esc_(m.time) + '</div>' +
    '</td></tr>' +

    // Ringkasan sekilas
    '<tr><td style="padding:20px 24px 0;">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" ' +
    'style="background:#f4effb;border-radius:10px;"><tr>' +
    '<td style="padding:14px 16px;font-size:13px;color:#6b6480;">🙋 Penerima<br>' +
    '<span style="font-size:16px;font-weight:bold;color:#1f1b2d;">' + esc_(m.nama) + '</span></td>' +
    '<td style="padding:14px 16px;font-size:13px;color:#6b6480;">🎁 Sample<br>' +
    '<span style="font-size:16px;font-weight:bold;color:#1f1b2d;">' + esc_(m.sample) + '</span></td>' +
    '</tr></table></td></tr>';

  // Bagian-bagian data
  m.sections.forEach(s => {
    h += '<tr><td style="padding:20px 24px 6px;">' +
      '<div style="font-size:13px;font-weight:bold;color:' + C + ';letter-spacing:.5px;' +
      'border-bottom:2px solid #e6def3;padding-bottom:6px;">' + s.icon + ' ' + s.title + '</div></td></tr>' +
      '<tr><td style="padding:0 24px;">' +
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0">';
    s.items.forEach((i, idx) => {
      const bg = idx % 2 ? '#faf8fd' : '#ffffff';
      h += '<tr style="background:' + bg + ';">' +
        '<td width="38%" style="padding:9px 8px;font-size:13px;color:#6b6480;vertical-align:top;">' +
        i.icon + ' ' + esc_(i.label) + '</td>' +
        '<td style="padding:9px 8px;font-size:14px;color:#1f1b2d;font-weight:bold;vertical-align:top;">' +
        esc_(i.value).replace(/\n/g, '<br>') + '</td></tr>';
    });
    h += '</table></td></tr>';
  });

  // Tombol aksi
  const btn = 'display:inline-block;color:#ffffff;text-decoration:none;padding:11px 20px;' +
    'border-radius:8px;font-size:14px;font-weight:bold;margin:4px;';
  let buttons = '';
  if (m.wa) buttons += '<a href="' + esc_(m.wa) + '" style="' + btn + 'background:#25d366;">💬 Chat WhatsApp</a>';
  if (sheetUrl) buttons += '<a href="' + esc_(sheetUrl) + '" style="' + btn + 'background:' + C + ';">📊 Buka Spreadsheet</a>';
  if (buttons) h += '<tr><td align="center" style="padding:24px 24px 8px;">' + buttons + '</td></tr>';

  // Footer
  h += '<tr><td align="center" style="padding:16px 24px 24px;font-size:11px;color:#9b95ad;">' +
    'Notifikasi otomatis · Google Form → Sheets → Apps Script</td></tr>' +
    '</table></div>';
  return h;
}

function sendEmail_(to, subject, plain, html) {
  try {
    const list = String(to || '').split(/[,;]/).map(s => s.trim()).filter(Boolean).join(',');
    if (!list) { console.error('EMAIL_TO kosong'); return; }
    MailApp.sendEmail({ to: list, subject: subject, body: plain, htmlBody: html });
  } catch (err) {
    console.error('Email gagal: ' + err);
  }
}

// ====== TES MANUAL (data dummy) ======
function testManual() {
  onFormSubmit({ namedValues: {
    'Timestamp': [new Date().toString()],
    'Email': ['bagus@example.com'],
    'Nomor WhatsApp': ['081234567890'],
    'Username TikTok': ['@bagus.test'],
    'Username Shopee': ['bagusdarjo'],
    'Pilihan Sample': ['Sample A'],
    'Nama Penerima': ['Bagus Tes'],
    'Alamat Lengkap': ['Jl. Contoh No. 1, RT 02/RW 03'],
    'Kelurahan': ['Kelurahan Contoh'],
    'Kecamatan': ['Kecamatan Contoh'],
    'Kota/Kabupaten': ['Surabaya'],
    'Provinsi': ['Jawa Timur'],
    'Patokan Rumah': ['Dekat pengkolan'],
    'Perjanjian Kerjasama': ['Setuju']
  }});
}