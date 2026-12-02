// ===== Dashboard.gs — tambahkan sebagai FILE BARU di project Apps Script yang sama =====
// Script properties yang dibutuhkan: DASH_PASS, GROQ_KEY  (opsional: GROQ_MODEL)

const FORM_TAB = 'Form Responses 1';
const LIST_TAB = 'Listing KOL';
const OFF = 1; // Listing KOL bergeser 1 kolom ke kanan dari LISTING lama (data mulai kolom B)
const DB_TAB = 'Database KOL', DB_FIRST = 5, DB_KEY_COL = 38; // kunci baris: kolom AL (Username)
const TRACK_TAB = 'TRACKING';
const ZONE = 'Asia/Jakarta';

function doGet() {
  return ContentService.createTextOutput('Dashboard API aktif');
}

function doPost(e) {
  let out;
  const lock = LockService.getScriptLock();
  try {
    const q = JSON.parse(e.postData.contents);
    const pass = PropertiesService.getScriptProperties().getProperty('DASH_PASS');
    if (!pass || q.pass !== pass) throw new Error('Password salah');
    if (['saveTrack', 'saveListing', 'saveDb', 'saveMx', 'delListing', 'delTab', 'upload'].indexOf(q.action) >= 0) lock.waitLock(20000);
    if (q.action === 'all') out = allData_();
    else if (q.action === 'saveTrack') out = saveTrack_(q);
    else if (q.action === 'saveListing') out = saveListing_(q);
    else if (q.action === 'db') out = dbAll_();
    else if (q.action === 'saveDb') out = saveDb_(q);
    else if (q.action === 'mx') out = tabAll_('mx');
    else if (q.action === 'saveMx') out = saveTab_('mx', q);
    else if (q.action === 'delListing') out = delListing_(q);
    else if (q.action === 'delTab') out = delTab_(q);
    else if (q.action === 'upload') out = upload_(q);
    else if (q.action === 'chat') out = chat_(q);
    else throw new Error('Aksi tidak dikenal');
  } catch (err) {
    out = { error: String(err.message || err) };
  } finally {
    try { lock.releaseLock(); } catch (x) {}
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

// ---------- tanggal ----------
function isoJ_(d) { return Utilities.formatDate(d, ZONE, 'yyyy-MM-dd'); }
function addDays_(s, n) {
  if (!s) return '';
  const p = s.split('-');
  return Utilities.formatDate(new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + n)), 'UTC', 'yyyy-MM-dd');
}
function diff_(a, b) {
  const A = a.split('-'), B = b.split('-');
  return Math.round((Date.UTC(+A[0], +A[1] - 1, +A[2]) - Date.UTC(+B[0], +B[1] - 1, +B[2])) / 86400000);
}
// estimasi tiba (hari) dari gudang Jakarta
function eta_(prov) {
  const p = String(prov).toLowerCase();
  if (/jakarta|banten|jawa barat/.test(p)) return 1;
  if (/jawa|yogya/.test(p)) return 2;
  return 3;
}

// ---------- tracking ----------
function trackSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(TRACK_TAB);
  if (!sh) {
    sh = ss.insertSheet(TRACK_TAB);
    sh.getRange('A:D').setNumberFormat('@');
    sh.appendRow(['Key (Timestamp form)', 'Status', 'Tgl Kirim Sample', 'Tgl Terima Sample', 'Review 5 Bintang + Foto', 'Catatan']);
    sh.setFrozenRows(1);
  }
  if (!sh.getRange(1, 7).getValue()) { sh.getRange(1, 7).setValue('CID (manual)'); sh.getRange('G:G').setNumberFormat('@'); }
  if (!sh.getRange(1, 8).getValue()) { sh.getRange(1, 8).setValue('Disembunyikan'); sh.getRange('H:H').setNumberFormat('@'); }
  if (!sh.getRange(1, 9).getValue()) sh.getRange(1, 9).setValue('Folder Foto');
  return sh;
}

function trackMap_() {
  const sh = trackSheet_();
  const map = {};
  if (sh.getLastRow() > 1) {
    sh.getRange(2, 1, sh.getLastRow() - 1, 9).getDisplayValues().forEach(r => {
      map[r[0]] = { status: r[1], kirim: r[2], terima: r[3], review: r[4], catatan: r[5], cid: r[6], hide: r[7], folder: r[8] };
    });
  }
  return map;
}

function saveTrack_(q) {
  const sh = trackSheet_();
  const keys = sh.getRange(1, 1, sh.getLastRow(), 1).getDisplayValues().map(r => r[0]);
  let r = keys.indexOf(q.key) + 1;
  const old = r ? sh.getRange(r, 1, 1, 8).getDisplayValues()[0] : [q.key, 'Menunggu', '', '', 'Belum', '', '', ''];
  if (!r) r = sh.getLastRow() + 1;
  const pick = (v, i) => (v === undefined ? old[i] : v);
  sh.getRange(r, 1, 1, 8).setValues([[q.key, pick(q.status, 1), pick(q.kirim, 2), pick(q.terima, 3), pick(q.review, 4), pick(q.catatan, 5), pick(q.cid, 6), pick(q.hide, 7)]]);
  return { ok: true };
}

// ---------- cocokkan username form dengan LISTING untuk mengambil CID ----------
function cands_(s) {
  s = String(s).toLowerCase().trim();
  const m = s.match(/^(.*?)\s*\((.*?)\)\s*$/);
  const a = [s];
  if (m) { a.push(m[1], m[2]); }
  return a.map(x => x.replace(/^@/, '').trim()).filter(Boolean);
}
function listMap_() {
  const ls = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(LIST_TAB);
  const n = Math.max(ls.getLastRow() - 4, 0);
  const map = {};
  if (n) ls.getRange(5, 1, n, 31).getDisplayValues().forEach(r => { if (r[2]) map[String(r[2]).toLowerCase().replace(/^@/, '').trim()] = r[27]; });
  return map;
}

// ---------- baca data ----------
function allData_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const tr = trackMap_();
  const today = isoJ_(new Date());

  // Form (hanya kolom yang dibutuhkan; alamat/telepon/email sengaja tidak dikirim)
  const fv = ss.getSheetByName(FORM_TAB).getDataRange().getDisplayValues();
  const h = fv[0];
  const ix = n => h.indexOf(n);
  const ls = ss.getSheetByName(LIST_TAB);
  const n = Math.max(ls.getLastRow() - 4, 0);
  checkListing_(ls);
  let disp = [], raw = [];
  if (n) {
    const rg = ls.getRange(5, 1 + OFF, n, 31);
    disp = rg.getDisplayValues();
    raw = rg.getValues().map(r => r.map(x => x instanceof Date ? isoJ_(x) : x));
  }
  const lm = {};
  disp.forEach(r => { if (r[2]) lm[String(r[2]).toLowerCase().replace(/^@/, '').trim()] = r[27]; });
  const form = fv.slice(1).filter(r => r[ix('Timestamp')] && (tr[r[ix('Timestamp')]] || {}).hide !== 'Ya').map(r => {
    const key = r[ix('Timestamp')];
    const t = tr[key] || {};
    const status = t.status || 'Menunggu';
    const prov = r[ix('Provinsi')];
    const est = addDays_(t.kirim, eta_(prov));
    const terima = t.terima || est;
    const dl = addDays_(terima, 7);
    const aktif = status !== 'Batal' && status !== 'Sudah upload';
    return {
      key: key, tgl: key.substring(0, 10), user: r[ix('Username TikTok')], nama: r[ix('Nama Penerima')],
      sample: r[ix('Pilihan Sample')], prov: prov, status: status, kirim: t.kirim || '',
      terimaIn: t.terima || '', terima: terima, estimasi: !t.terima && !!t.kirim,
      deadline: dl, sisa: dl && aktif ? diff_(dl, today) : null,
      review: t.review || 'Belum', catatan: t.catatan || '',
      folder: t.folder || '',
      wa: r[ix('Nomor WhatsApp')],
      cid: t.cid || (cands_(r[ix('Username TikTok')]).map(c => lm[c]).find(Boolean) || '')
    };
  });

  // Listing (data sudah dibaca di atas, cukup sekali)
  const listing = [];
  disp.forEach((r, i) => { if (r[2]) listing.push({ row: i + 5, d: r, r: raw[i] }); });

  return { form: form, listing: listing, today: today, shopId: PropertiesService.getScriptProperties().getProperty('SHOP_ID') || '', sk: PropertiesService.getScriptProperties().getProperty('SEARCH_KEY') || '' };
}

// ---------- tulis LISTING (hanya kolom input, kolom rumus tidak disentuh) ----------
const COL = { A: 1, B: 2, C: 3, D: 4, E: 5, G: 7, H: 8, I: 9, J: 10, K: 11, L: 12, M: 13, U: 21, V: 22, W: 23, X: 24, Y: 25, Z: 26, AA: 27, AB: 28, AE: 31 };
const NUM = ['D', 'E', 'G', 'H', 'I', 'J', 'K', 'L', 'M'];

function checkListing_(ls) {
  if (!ls) throw new Error('Tab "' + LIST_TAB + '" tidak ditemukan');
  const b = String(ls.getRange(1, 2).getDisplayValue()), d = String(ls.getRange(1, 4).getDisplayValue());
  if (!/bulan/i.test(b) || !/username/i.test(d)) throw new Error('Susunan kolom tab ' + LIST_TAB + ' tidak sesuai (B1 harus "Bulan Listing" dan D1 "Username Tiktok")');
}

function saveListing_(q) {
  const ls = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(LIST_TAB);
  checkListing_(ls);
  let row = Number(q.row) || 0;
  if (!row) {
    const c = ls.getRange(5, 3 + OFF, ls.getMaxRows() - 4, 1).getValues();
    const i = c.findIndex(x => x[0] === '');
    if (i < 0) throw new Error('Baris kosong di Listing KOL sudah habis');
    row = i + 5;
  }
  if (row < 5) throw new Error('Baris tidak valid');
  const d = q.data || {};
  const cur = ls.getRange(row, 1 + OFF, 1, 31).getValues()[0];
  Object.keys(COL).forEach(k => {
    if (!(k in d)) return;
    const v = d[k], i = COL[k] - 1;
    if (k === 'B') {
      cur[1] = v ? Utilities.parseDate(v, ZONE, 'yyyy-MM-dd') : '';
      cur[0] = v ? Utilities.parseDate(v.substring(0, 8) + '01', ZONE, 'yyyy-MM-dd') : '';
    } else if (NUM.indexOf(k) >= 0) cur[i] = v === '' ? '' : Number(v);
    else if (k === 'U' || k === 'V') cur[i] = !!v;
    else cur[i] = String(v);
  });
  ls.getRange(row, 27 + OFF, 1, 2).setNumberFormat('@');
  // hanya kolom input yang ditulis (4 blok), kolom rumus tidak disentuh
  [[1, 5], [7, 13], [21, 28], [31, 31]].forEach(s => {
    ls.getRange(row, s[0] + OFF, 1, s[1] - s[0] + 1).setValues([cur.slice(s[0] - 1, s[1])]);
  });
  SpreadsheetApp.flush();
  const rg = ls.getRange(row, 1 + OFF, 1, 31);
  return { ok: true, row: row, d: rg.getDisplayValues()[0], r: rg.getValues()[0].map(x => x instanceof Date ? isoJ_(x) : x) };
}

// ---------- Tab dengan banyak kolom (Database KOL, Metrics KOL): kolom input dibaca dari label baris atas, kolom rumus tidak pernah ditulis ----------
const TABS = {
  db: { tab: 'Database KOL', first: 5, label: 4, names: [2, 3, 1], key: 38, nc: 50 },   // kunci baris: kolom AL (Username)
  mx: { tab: 'Metrics KOL', first: 8, label: 7, names: [6, 5, 4, 3, 2], key: 4, nc: 40 } // kunci baris: kolom D (ID Kerjasama)
};

function tabSheet_(cfg) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(cfg.tab);
  if (!sh) throw new Error('Tab "' + cfg.tab + '" tidak ditemukan');
  return sh;
}

function tabMeta_(sh, cfg) {
  const nc = Math.max(sh.getLastColumn(), cfg.nc);
  const top = sh.getRange(1, 1, cfg.label, nc).getDisplayValues();
  const f = sh.getRange(cfg.first, 1, 1, nc).getFormulas()[0];
  const dv = sh.getRange(cfg.first, 1, 1, nc).getDataValidations()[0];
  const T = SpreadsheetApp.DataValidationCriteria;
  const cols = [];
  for (let c = 0; c < nc; c++) {
    const name = cfg.names.map(r => top[r - 1][c]).find(x => x) || '';
    if (!name) continue;
    let opts = null, chk = false;
    const rule = dv[c];
    if (rule) {
      const t = rule.getCriteriaType();
      if (t === T.VALUE_IN_LIST) opts = rule.getCriteriaValues()[0];
      else if (t === T.CHECKBOX) chk = true;
      else if (t === T.VALUE_IN_RANGE) { try { opts = rule.getCriteriaValues()[0].getValues().map(r => r[0]).filter(x => x !== ''); } catch (e) {} }
    }
    if (opts) opts = opts.map(x => x instanceof Date ? isoJ_(x) : x);
    cols.push({ c: c + 1, name: name, input: !/rumus/i.test(top[cfg.label - 1][c]) && !String(f[c]).startsWith('='), opts: opts, chk: chk });
  }
  return cols;
}

function tabAll_(k) {
  const cfg = TABS[k], sh = tabSheet_(cfg);
  const cols = tabMeta_(sh, cfg);
  const nc = cols.length ? cols[cols.length - 1].c : 1;
  const n = Math.max(sh.getLastRow() - cfg.first + 1, 0);
  const rows = [];
  if (n) {
    const rg = sh.getRange(cfg.first, 1, n, nc);
    const d = rg.getDisplayValues(), r = rg.getValues();
    d.forEach((row, i) => {
      if (row[cfg.key - 1]) rows.push({ row: cfg.first + i, d: row, r: r[i].map(x => x instanceof Date ? isoJ_(x) : x) });
    });
  }
  return { cols: cols, rows: rows };
}

function saveTab_(k, q) {
  const cfg = TABS[k], sh = tabSheet_(cfg);
  const meta = tabMeta_(sh, cfg);
  let row = Number(q.row) || 0;
  if (!row) {
    const kc = sh.getRange(cfg.first, cfg.key, sh.getMaxRows() - cfg.first + 1, 1).getValues();
    const i = kc.findIndex(x => x[0] === '');
    if (i < 0) throw new Error('Baris kosong di ' + cfg.tab + ' sudah habis');
    row = cfg.first + i;
  }
  if (row < cfg.first) throw new Error('Baris tidak valid');
  const d = q.data || {};
  meta.filter(m => m.input && (String(m.c) in d)).forEach(m => {
    const v = d[m.c], cell = sh.getRange(row, m.c);
    if (m.chk) cell.setValue(!!v);
    else if (v === '' || v === null) cell.clearContent();
    else if (/^\d{4}-\d{2}-\d{2}$/.test(v)) cell.setValue(Utilities.parseDate(v, ZONE, 'yyyy-MM-dd'));
    else if (/rekening|hp|handphone|whatsapp|cid|video id|sparks|kerjasama/i.test(m.name)) cell.setNumberFormat('@').setValue(String(v));
    else if (/^-?\d+(\.\d+)?$/.test(v)) cell.setValue(Number(v));
    else cell.setValue(v);
  });
  // kolom bulan/tahun diturunkan dari tanggal bila kolomnya kolom input
  const by = {};
  meta.forEach(m => { by[m.c] = m; });
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  const first = s => Utilities.parseDate(s.substring(0, 8) + '01', ZONE, 'yyyy-MM-dd');
  if (k === 'db' && iso.test(d['4'] || '')) {
    if (by[2] && by[2].input) sh.getRange(row, 2).setValue(Number(d['4'].substring(0, 4)));
    if (by[3] && by[3].input) sh.getRange(row, 3).setValue(first(d['4']));
  }
  if (k === 'mx' && iso.test(d['3'] || '')) {
    if (by[2] && by[2].input) sh.getRange(row, 2).setValue(first(d['3']));
  }
  SpreadsheetApp.flush();
  const nc = meta.length ? meta[meta.length - 1].c : 1;
  const rg = sh.getRange(row, 1, 1, nc);
  return { ok: true, row: row, d: rg.getDisplayValues()[0], r: rg.getValues()[0].map(x => x instanceof Date ? isoJ_(x) : x) };
}

function dbAll_() { return tabAll_('db'); }
function saveDb_(q) { return saveTab_('db', q); }

function delListing_(q) {
  const ls = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(LIST_TAB);
  checkListing_(ls);
  const row = Number(q.row);
  if (!row || row < 5) throw new Error('Baris tidak valid');
  // hanya kolom input yang dikosongkan, kolom rumus tidak disentuh
  [[1, 5], [7, 13], [21, 28], [31, 31]].forEach(s => ls.getRange(row, s[0] + OFF, 1, s[1] - s[0] + 1).clearContent());
  return { ok: true };
}

function delTab_(q) {
  const cfg = TABS[q.t];
  if (!cfg) throw new Error('Tab tidak dikenal');
  const sh = tabSheet_(cfg), row = Number(q.row);
  if (!row || row < cfg.first) throw new Error('Baris tidak valid');
  const ins = tabMeta_(sh, cfg).filter(m => m.input).map(m => m.c);
  let s = 0;
  while (s < ins.length) {
    let e = s;
    while (e + 1 < ins.length && ins[e + 1] === ins[e] + 1) e++;
    sh.getRange(row, ins[s], 1, ins[e] - ins[s] + 1).clearContent();
    s = e + 1;
  }
  return { ok: true };
}

// ---------- Unggah foto bukti ke Google Drive: satu subfolder per username di dalam folder induk ----------
function upload_(q) {
  const id = PropertiesService.getScriptProperties().getProperty('PHOTO_FOLDER_ID');
  if (!id) throw new Error('PHOTO_FOLDER_ID belum diisi di Script properties');
  if (!q.key) throw new Error('Data tidak lengkap');
  const files = Array.isArray(q.files) ? q.files : (q.data ? [{ name: q.name, data: q.data }] : []);
  if (!files.length) throw new Error('Tidak ada foto');
  if (files.length > 12) throw new Error('Maksimal 12 foto per permintaan');
  const total = files.reduce((s, f) => s + String((f && f.data) || '').length, 0);
  if (!total || total > 6000000) throw new Error('Foto kosong atau ukuran gabungan terlalu besar');
  const parent = DriveApp.getFolderById(id);
  const fname = String(q.user || 'tanpa-nama').replace(/^@/, '').replace(/[\\/:*?"<>|]/g, '_').trim().substring(0, 80) || 'tanpa-nama';
  const it = parent.getFoldersByName(fname);
  const folder = it.hasNext() ? it.next() : parent.createFolder(fname);
  const stamp = Utilities.formatDate(new Date(), ZONE, 'yyyyMMdd-HHmmss');
  let n = 0;
  files.forEach((f, i) => {
    if (!f || !f.data) return;
    const nm = String(f.name || 'foto').replace(/[\\/:*?"<>|]/g, '_').substring(0, 80);
    folder.createFile(Utilities.newBlob(Utilities.base64Decode(f.data), 'image/jpeg', stamp + '_' + String(i + 1).padStart(2, '0') + '_' + nm));
    n++;
  });
  const url = folder.getUrl();
  saveTrack_({ key: q.key }); // pastikan baris TRACKING ada
  const sh = trackSheet_();
  const keys = sh.getRange(1, 1, sh.getLastRow(), 1).getDisplayValues().map(r => r[0]);
  const row = keys.indexOf(q.key) + 1;
  if (row) sh.getRange(row, 9).setFormula('=HYPERLINK("' + url + '","' + url + '")');
  return { ok: true, folder: url, n: n };
}

// Jalankan sekali dari editor untuk memberi izin Drive dan mengecek akses ke folder induk
function tesFolder() {
  const id = PropertiesService.getScriptProperties().getProperty('PHOTO_FOLDER_ID');
  console.log('Folder induk: ' + DriveApp.getFolderById(id).getName());
}

// ---------- pilih model Groq yang masih aktif di akunmu ----------
function pickModel_(key) {
  const forced = PropertiesService.getScriptProperties().getProperty('GROQ_MODEL');
  if (forced) return forced;
  const cache = CacheService.getScriptCache();
  const c = cache.get('groq_model');
  if (c) return c;
  const res = UrlFetchApp.fetch('https://api.groq.com/openai/v1/models', { headers: { Authorization: 'Bearer ' + key }, muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('Groq models: ' + res.getContentText().substring(0, 200));
  const ids = JSON.parse(res.getContentText()).data.map(m => m.id);
  const pref = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'llama-3.3-70b-versatile', 'llama-3.1-8b-instant'];
  const pick = pref.find(p => ids.indexOf(p) >= 0) || ids.find(i => !/whisper|guard|tts|playai|orpheus|embed|safeguard|compound/i.test(i));
  if (!pick) throw new Error('Tidak ada model chat di akun Groq');
  cache.put('groq_model', pick, 21600);
  return pick;
}

// ---------- chat AI (Groq) — kunci API tetap di server ----------
function chat_(q) {
  const props = PropertiesService.getScriptProperties();
  const key = props.getProperty('GROQ_KEY');
  if (!key) throw new Error('GROQ_KEY belum diisi di Script properties');
  const D = allData_();

  const f = D.form.slice(-30).map(r =>
    '@' + String(r.user).replace(/^@/, '') + ' (' + r.nama + ') | status ' + r.status +
    ' | kirim ' + (r.kirim || '-') + ' | terima ' + (r.terima || '-') + (r.estimasi ? ' (estimasi)' : '') +
    ' | deadline upload ' + (r.deadline || '-') + ' | sisa ' + (r.sisa == null ? '-' : r.sisa + ' hari') +
    ' | review ' + r.review);
  const l = D.listing.slice(-20).map(x =>
    '@' + String(x.d[2]).replace(/^@/, '') + ' | followers ' + x.d[3] + ' | type ' + x.d[22] +
    ' | kategori ' + x.d[23] + ' | CPM mean ' + x.d[18] + ' | PIC ' + x.d[30]);

  let dbl = [];
  try { dbl = dbAll_().rows.slice(-40).map(r => '@' + r.d[37] + ' | status ' + r.d[47] + ' | PIC ' + r.d[12] + ' | slot ' + r.d[10] + ' | sisa slot ' + r.d[21] + ' | rencana upload ' + r.r.slice(26, 36).filter(Boolean).join(', ')); } catch (e) {}
  let mxl = [];
  try { mxl = tabAll_('mx').rows.slice(-30).map(r => '@' + r.d[8] + ' | upload ' + r.d[2] + ' | reminder ' + r.d[22] + ' | views ' + r.d[25] + ' | likes ' + r.d[26]); } catch (e) {}
  const sys = 'Kamu asisten dashboard kolaborasi creator TikTok Shop. Jawab singkat dalam Bahasa Indonesia, ' +
    'hanya berdasarkan DATA di bawah. Hari ini: ' + D.today + '. ' +
    'Aturan: deadline upload konten = tanggal sample diterima + 7 hari; jika belum diterima, dipakai estimasi ' +
    '(tanggal kirim + 1 sampai 3 hari). Jika data tidak ada, katakan tidak ada; jangan mengarang. ' +
    'Cocokkan username tanpa memedulikan huruf besar/kecil dan tanda @.\n\nPENGAJUAN SAMPLE:\n' +
    f.join('\n') + '\n\nLISTING:\n' + l.join('\n') + '\n\nDATABASE KOL (status kerja sama dan rencana upload per video):\n' + dbl.join('\n') + '\n\nMETRICS KOL (hasil video H+7 dan reminder isi metrik):\n' + mxl.join('\n');

  const msgs = [{ role: 'system', content: sys }];
  (q.history || []).slice(-6).forEach(m => {
    if (m && (m.role === 'user' || m.role === 'assistant')) msgs.push({ role: m.role, content: String(m.content).substring(0, 800) });
  });
  msgs.push({ role: 'user', content: String(q.q).substring(0, 800) });

  const res = UrlFetchApp.fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + key },
    payload: JSON.stringify({ model: pickModel_(key), temperature: 0.2, messages: msgs }),
    muteHttpExceptions: true
  });
  const j = JSON.parse(res.getContentText());
  if (res.getResponseCode() !== 200) CacheService.getScriptCache().remove('groq_model');
  if (res.getResponseCode() !== 200) throw new Error('Groq: ' + ((j.error && j.error.message) || res.getResponseCode()));
  return { answer: j.choices[0].message.content };
}
