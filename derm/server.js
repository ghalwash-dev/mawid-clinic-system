// موعد | Mawid — نظام حجز وإدارة عيادات (خادم Node واحد + SQLite مدمجة، بدون أي مكتبات خارجية)
// Mawid clinic booking & management. Zero external dependencies: node:http + node:sqlite.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');

const PROD = process.env.NODE_ENV === 'production';
const DEMO_MODE = process.env.DEMO_MODE ? process.env.DEMO_MODE === '1' : !PROD;
const PORT = Number(process.env.PORT) || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || (PROD ? null : 'demo-admin-2026');
if (PROD && !ADMIN_PASSWORD) { console.error('FATAL: ADMIN_PASSWORD env var is required in production (NODE_ENV=production)'); process.exit(1); }
const BOOKING_DAYS = 14; // how far ahead patients can book

// security headers on every response
const SEC_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'",
  ...(PROD ? { 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains' } : {})
};

const db = new DatabaseSync(process.env.DB_PATH || path.join(__dirname, 'data.db'));
db.exec('PRAGMA journal_mode = WAL;');
db.exec(`
CREATE TABLE IF NOT EXISTS specialties(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS doctors(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL, title TEXT NOT NULL DEFAULT 'أخصائي',
  specialty_id INTEGER NOT NULL REFERENCES specialties(id),
  gender TEXT NOT NULL DEFAULT 'male',
  bio TEXT NOT NULL DEFAULT '',
  slot_min INTEGER NOT NULL DEFAULT 20,
  price_new REAL NOT NULL DEFAULT 150,
  price_followup REAL NOT NULL DEFAULT 80,
  active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS doctor_hours(
  doctor_id INTEGER NOT NULL, weekday INTEGER NOT NULL,
  open_min INTEGER, close_min INTEGER, off INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (doctor_id, weekday));
CREATE TABLE IF NOT EXISTS doctor_breaks(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  doctor_id INTEGER NOT NULL, weekday INTEGER NOT NULL,
  start_min INTEGER NOT NULL, end_min INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS doctor_timeoff(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  doctor_id INTEGER NOT NULL, date TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '',
  UNIQUE (doctor_id, date));
CREATE TABLE IF NOT EXISTS patients(
  phone TEXT PRIMARY KEY, name TEXT NOT NULL,
  birth_year INTEGER, gender TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS appointments(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT UNIQUE NOT NULL,
  doctor_id INTEGER NOT NULL REFERENCES doctors(id),
  date TEXT NOT NULL, time TEXT NOT NULL,
  visit_type TEXT NOT NULL DEFAULT 'new',
  price REAL NOT NULL DEFAULT 0,
  name TEXT NOT NULL, phone TEXT NOT NULL,
  birth_year INTEGER, gender TEXT,
  note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'booked',
  created_by TEXT NOT NULL DEFAULT 'online',
  created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE UNIQUE INDEX IF NOT EXISTS uq_appt ON appointments(doctor_id, date, time) WHERE status IN ('booked','arrived');
CREATE INDEX IF NOT EXISTS ix_appt_date ON appointments(date);
CREATE INDEX IF NOT EXISTS ix_appt_phone ON appointments(phone);
CREATE TABLE IF NOT EXISTS patient_notes(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  phone TEXT NOT NULL, doctor_id INTEGER NOT NULL,
  text TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS waitlist(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  doctor_id INTEGER NOT NULL REFERENCES doctors(id),
  date TEXT NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'waiting',
  created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL, passhash TEXT NOT NULL, salt TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'reception', -- admin | reception | doctor
  doctor_id INTEGER REFERENCES doctors(id),
  name TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS reminders(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL DEFAULT 'whatsapp', -- whatsapp | sms
  phone TEXT NOT NULL, text TEXT NOT NULL,
  send_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending', -- pending | sent
  simulated INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL DEFAULT '');
`);

// ---------- helpers ----------
const pad = n => String(n).padStart(2, '0');
const toMin = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const toHM = m => pad(Math.floor(m / 60)) + ':' + pad(m % 60);
// Every date and time on the site is wall-clock time in the clinic's own timezone,
// so "now" has to be read in that timezone too (the host itself runs in UTC).
const SITE_TZ = process.env.SITE_TZ || 'Asia/Riyadh';
const tzFmt = new Intl.DateTimeFormat('en-CA', { timeZone: SITE_TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
function nowLocal() {
  const p = {}; for (const part of tzFmt.formatToParts(new Date())) p[part.type] = part.value;
  return { date: p.year + '-' + p.month + '-' + p.day, min: Number(p.hour) * 60 + Number(p.minute) };
}
function todayLocal() { return nowLocal().date; }
function addDays(iso, n) { const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
function saudiPhone(raw) {
  const p = String(raw || '').replace(/[\s-]/g, '');
  const m = p.match(/^(?:\+?966|00966|0)?(5\d{8})$/);
  return m ? '+966' + m[1] : null;
}
function hashPass(p, salt) { return crypto.scryptSync(String(p), salt, 32).toString('hex'); }
function makeUser(username, password, role, doctorId, name) {
  const salt = crypto.randomBytes(16).toString('hex');
  db.prepare('INSERT INTO users(username,passhash,salt,role,doctor_id,name) VALUES (?,?,?,?,?,?)')
    .run(username.toLowerCase(), hashPass(password, salt), salt, role, doctorId || null, name || username);
}
function getSetting(k) { const r = db.prepare('SELECT value FROM settings WHERE key=?').get(k); return r ? r.value : ''; }
function newRef() {
  for (;;) {
    const r = 'MD-' + (1000 + crypto.randomInt(9000));
    if (!db.prepare('SELECT 1 FROM appointments WHERE ref=?').get(r)) return r;
  }
}
const maskPhone = p => p ? p.slice(0, 5) + '****' + p.slice(-2) : '';

// ---------- first-boot seed (structure + settings only, no patients) ----------
if (db.prepare('SELECT COUNT(*) c FROM specialties').get().c === 0) {
  const insS = db.prepare('INSERT INTO specialties(name) VALUES (?)');
  ['كشف جلدية', 'تنظيف بشرة', 'ليزر إزالة الشعر', 'تنسيق القوام', 'فيلر وبوتوكس', 'تقشير وتفتيح'].forEach(n => insS.run(n));
  const insD = db.prepare('INSERT INTO doctors(name,title,specialty_id,gender,bio,slot_min,price_new,price_followup) VALUES (?,?,?,?,?,?,?,?)');
  const insH = db.prepare('INSERT INTO doctor_hours(doctor_id,weekday,open_min,close_min,off) VALUES (?,?,?,?,?)');
  const insB = db.prepare('INSERT INTO doctor_breaks(doctor_id,weekday,start_min,end_min) VALUES (?,?,?,?)');
  // Generic role titles only (no invented people). Prices benchmarked to real Saudi sources (see README "مصادر الأسعار"):
  // dental 149/50 SAR (tmc.med.sa/offers/dental-general), dermatology 150 SAR (piosoclinics.com), others within the 100-250 SAR band on saudi.vezeeta.com specialty pages.
  // Generic role titles only. Prices from real Saudi sources (README "مصادر الأسعار"): piosoclinics.com (كشف 150), saudi.vezeeta.com/en/offers (تنظيف بشرة 270، ليزر 1699، تنسيق قوام 350)
  const docs = [
    ['أخصائية الجلدية — كشف وتشخيص', '', 1, 'female', 'كشف جلدية دقيق مع خطة علاجية حسب الحالة ومتابعة.', 20, 150, 150],
    ['أخصائية تنظيف وعناية بالبشرة', '', 2, 'female', 'تنظيف بشرة عميق وإزالة الرؤوس وترطيب، مناسب لكل أنواع البشرة.', 45, 270, 270],
    ['أخصائية ليزر إزالة الشعر', '', 3, 'female', 'ليزر إزالة شعر بأحدث الأجهزة وبتبريد مريح لكل مناطق الجسم.', 30, 1699, 1699],
    ['استشارية تنسيق القوام', '', 4, 'female', 'جلسات تنسيق قوام وتذويب دهون موضعية بتقنيات غير جراحية.', 45, 350, 350],
    ['استشارية التجميل غير الجراحي', '', 5, 'female', 'فيلر وبوتوكس بأيدي خبيرة ونتيجة طبيعية غير مبالغ فيها.', 30, 150, 150],
    ['أخصائية تقشير وتفتيح البشرة', '', 6, 'female', 'تقشير كيميائي وتفتيح تصبغات بجلسات مدروسة حسب البشرة.', 40, 270, 270]];
  const ids = [];
  for (const d of docs) { insD.run(...d); ids.push(db.prepare('SELECT last_insert_rowid() id').get().id); }
  // default working pattern: Sat-Thu two shifts (9-13, 16-21), Friday closed
  for (const id of ids) {
    for (let wd = 0; wd <= 6; wd++) {
      if (wd === 5) { insH.run(id, wd, null, null, 1); continue; } // Friday off
      insH.run(id, wd, 9 * 60, 21 * 60, 0);
      insB.run(id, wd, 13 * 60, 16 * 60); // midday break
    }
  }
  // Wednesday evening only for dermatology (realistic variation)
  db.prepare('UPDATE doctor_hours SET close_min=? WHERE doctor_id=? AND weekday=?').run(17 * 60, ids[1], 3);
  const insSet = db.prepare('INSERT INTO settings(key,value) VALUES (?,?)');
  [['clinic_name', 'عيادات إشراقة للجلدية والتجميل'], ['clinic_city', 'جدة'], ['clinic_phone', ''],
   ['whatsapp_number', ''], ['maps_url', ''],
   ['policy_text', 'الإلغاء مجاني حتى 3 ساعات قبل الموعد. الحضور بعد 15 دقيقة من الموعد قد يعني إعادة الجدولة.'],
   ['cancel_hours', '3'], ['reminder_hours', '24,3']]
    .forEach(r => insSet.run(r[0], r[1]));
  // staff accounts: STAFF_SEED env "user:role:pass" (doctor role: user:doctor:doctor_id:pass)
  const staffSeed = process.env.STAFF_SEED || (PROD ? '' : 'admin:admin:' + ADMIN_PASSWORD + ',reception:reception:demo-recep-2026,ahmad:doctor:1:demo-doctor-2026');
  for (const e of staffSeed.split(',')) {
    const p = e.split(':');
    if (p[0] === 'admin') { makeUser('admin', p[2] || ADMIN_PASSWORD, 'admin', null, 'المدير'); continue; }
    if (p[1] === 'doctor') makeUser(p[0], p[3] || p[2], 'doctor', Number(p[2]) || null, '');
    else if (p[1] === 'reception') makeUser(p[0], p[2], 'reception', null, 'الاستقبال');
  }
}
// admin account must always exist (covers production first boot where STAFF_SEED is empty)
if (!db.prepare('SELECT 1 FROM users WHERE username=?').get('admin')) {
  makeUser('admin', ADMIN_PASSWORD, 'admin', null, 'المدير');
}

// ---------- demo content (DEMO_SEED=1, first boot only, clearly fake) ----------
if (process.env.DEMO_SEED === '1' && db.prepare('SELECT COUNT(*) c FROM appointments').get().c === 0) {
  const t0 = todayLocal();
  // Sample rows: first names only, placeholder phone numbers.
  const demo = [
    ['سارة', '+966500000001', 1, 0, '09:20', 'new', 1985, 'male'],
    ['خالد', '+966500000002', 2, 0, '10:00', 'followup', 1990, 'female'],
    ['نورة', '+966500000003', 3, 0, '11:00', 'new', 1979, 'male'],
    ['فهد', '+966500000004', 4, 0, '12:00', 'new', 2016, 'female'],
    ['ريم', '+966500000005', 5, 0, '16:30', 'followup', 1988, 'male'],
    ['عبدالله', '+966500000006', 1, 1, '09:40', 'followup', 1995, 'female'],
    ['هند', '+966500000007', 2, 1, '10:20', 'new', 1982, 'male'],
    ['ماجد', '+966500000008', 3, 1, '16:00', 'followup', 2001, 'female'],
    ['لمى', '+966500000009', 4, 2, '09:00', 'new', 2019, 'male'],
    ['سلطان', '+966500000010', 5, 2, '17:00', 'new', 1975, 'female']];
  const ins = db.prepare("INSERT INTO appointments(ref,doctor_id,date,time,visit_type,price,name,phone,birth_year,gender,status) VALUES (?,?,?,?,?,?,?,?,?,?,'booked')");
  const insP = db.prepare('INSERT INTO patients(phone,name,birth_year,gender) VALUES (?,?,?,?) ON CONFLICT(phone) DO UPDATE SET name=excluded.name');
  const insR = db.prepare("INSERT INTO reminders(kind,phone,text,send_at) VALUES ('whatsapp',?,?,?)");
  for (const [name, phone, did, off, time, vt, by, g] of demo) {
    const doc = db.prepare('SELECT price_new,price_followup FROM doctors WHERE id=?').get(did);
    const price = vt === 'new' ? doc.price_new : doc.price_followup;
    const date = addDays(t0, off);
    const ref = newRef();
    ins.run(ref, did, date, time, vt, price, name, phone, by, g);
    insP.run(phone, name, by, g);
    insR.run(phone, `تذكير بموعدك في ${getSetting('clinic_name')} يوم ${date} الساعة ${time}. رقم الحجز ${ref}`, date + 'T09:00');
  }
  db.prepare("INSERT INTO waitlist(doctor_id,date,name,phone) VALUES (?,?,?,?)").run(1, addDays(t0, 1), 'ليلى', '+966500000099');
  db.prepare("INSERT INTO patient_notes(phone,doctor_id,text) VALUES (?,?,?)").run('+966500000002', 2, 'متابعة جلسة ليزر، الجلسة القادمة بعد أسبوعين.');
  console.log('DEMO_SEED: inserted demo clinic content');
}

// ---------- schedule math ----------
function doctorWindow(doctorId, weekday) {
  const h = db.prepare('SELECT * FROM doctor_hours WHERE doctor_id=? AND weekday=?').get(doctorId, weekday);
  if (!h || h.off) return null;
  return { open: h.open_min, close: h.close_min };
}
function doctorBreaks(doctorId, weekday) {
  return db.prepare('SELECT start_min s, end_min e FROM doctor_breaks WHERE doctor_id=? AND weekday=?').all(doctorId, weekday);
}
function isTimeOff(doctorId, dateISO) {
  return !!db.prepare('SELECT 1 FROM doctor_timeoff WHERE doctor_id=? AND date=?').get(doctorId, dateISO);
}
function daySlots(dateISO, doctor) {
  if (isTimeOff(doctor.id, dateISO)) return { slots: [], closed: true, reason: 'إجازة' };
  const wd = new Date(dateISO + 'T00:00:00').getDay();
  const win = doctorWindow(doctor.id, wd);
  if (!win) return { slots: [], closed: true, reason: 'لا يعمل هذا اليوم' };
  const brks = doctorBreaks(doctor.id, wd);
  const dur = doctor.slot_min || 20;
  const now = nowLocal(); const isToday = dateISO === now.date;
  const nowMin = now.min;
  const slots = [];
  for (let m = win.open; m + dur <= win.close; m += dur) {
    if (isToday && m <= nowMin) continue;
    if (brks.some(b => m < b.e && m + dur > b.s)) continue;
    slots.push(toHM(m));
  }
  return { slots, closed: false };
}

// ---------- rate limits (in-memory) ----------
const hits = new Map();
const LIMIT = Number(process.env.RATE_LIMIT) || 8, WINDOW = 60 * 60 * 1000; // bookings/hour/IP
function rateOk(ip) {
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter(t => now - t < WINDOW);
  hits.set(ip, arr);
  if (arr.length >= LIMIT) return false;
  arr.push(now); return true;
}
const loginHits = new Map();
const LOGIN_LIMIT = Number(process.env.LOGIN_RATE_LIMIT) || 10, LOGIN_WINDOW = 15 * 60 * 1000;
function loginOk(ip) {
  const now = Date.now();
  const arr = (loginHits.get(ip) || []).filter(t => now - t < LOGIN_WINDOW);
  loginHits.set(ip, arr);
  if (arr.length >= LOGIN_LIMIT) return false;
  arr.push(now); return true;
}

// ---------- staff sessions ----------
const tokens = new Map(); // token -> {user_id, role, doctor_id, name, exp}
function auth(req) {
  const h = req.headers.authorization || '';
  const m = h.match(/^Bearer\s+(.+)$/);
  if (!m) return null;
  const s = tokens.get(m[1]);
  if (!s) return null;
  if (Date.now() > s.exp) { tokens.delete(m[1]); return null; }
  return s;
}
function issueToken(u) {
  const t = crypto.randomBytes(24).toString('hex');
  tokens.set(t, { user_id: u.id, role: u.role, doctor_id: u.doctor_id, name: u.name || u.username, exp: Date.now() + 12 * 3600 * 1000 });
  return t;
}
const ROLE_RANK = { doctor: 1, reception: 2, admin: 3 };
function need(req, res, role) {
  const s = auth(req);
  if (!s) { send(res, 401, { error: 'سجل الدخول أولا' }); return null; }
  if (ROLE_RANK[s.role] < ROLE_RANK[role]) { send(res, 403, { error: 'صلاحية غير كافية' }); return null; }
  return s;
}

// ---------- simulated reminders outbox ----------
function queueReminder(phone, text, sendAtISO) {
  db.prepare("INSERT INTO reminders(kind,phone,text,send_at) VALUES ('whatsapp',?,?,?)").run(phone, text, sendAtISO);
}

const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.xml': 'application/xml', '.ico': 'image/x-icon' };
function send(res, code, obj, headers = {}) {
  const body = typeof obj === 'string' ? obj : JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': typeof obj === 'string' ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8', ...SEC_HEADERS, ...headers });
  res.end(body);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let b = ''; req.on('data', c => { b += c; if (b.length > 1e5) req.destroy(); });
    req.on('end', () => { try { resolve(b ? JSON.parse(b) : {}); } catch { reject(new Error('bad json')); } });
    req.on('error', reject);
  });
}
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const STATUS_LABEL = { booked: 'محجوز', arrived: 'حضر', done: 'تمت الزيارة', 'no-show': 'لم يحضر', canceled: 'ملغي' };


// one-off rename of earlier placeholder labels so existing databases match the seed
try {
  const OLD = ['١','٢','٣','٤','٥','٦','٧','٨','٩','١٠'], NEW = ["سارة", "خالد", "نورة", "فهد", "ريم", "عبدالله", "هند", "ماجد", "لمى", "سلطان"];
  OLD.forEach((o, i) => { for (const t of ['appointments', 'patients']) { try { db.prepare('UPDATE ' + t + ' SET name=? WHERE name=?').run(NEW[i], 'حجز تجريبي ' + o); } catch (e) {} } });
  try { db.prepare('UPDATE waitlist SET name=? WHERE name=?').run('ليلى', 'انتظار تجريبي'); } catch (e) {}
  try { db.prepare('UPDATE patient_notes SET text=replace(text, ?, ?)').run(' (ملاحظة تجريبية)', ''); } catch (e) {}
} catch (e) {}
const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || '?';
  try {
    // ================= public API =================
    if (u.pathname === '/healthz') return send(res, 200, { ok: true });

    if (u.pathname === '/api/settings' && req.method === 'GET') {
      return send(res, 200, {
        clinic_name: getSetting('clinic_name'), clinic_city: getSetting('clinic_city'),
        whatsapp_number: getSetting('whatsapp_number'), maps_url: getSetting('maps_url'),
        policy_text: getSetting('policy_text'), cancel_hours: getSetting('cancel_hours'),
        reminders_connected: false, demo_mode: DEMO_MODE ? '1' : '0'
      });
    }
    if (u.pathname === '/api/specialties' && req.method === 'GET') {
      return send(res, 200, db.prepare(`SELECT s.id, s.name, COUNT(d.id) doctors FROM specialties s
        JOIN doctors d ON d.specialty_id=s.id AND d.active=1 WHERE s.active=1 GROUP BY s.id ORDER BY s.id`).all());
    }
    if (u.pathname === '/api/doctors' && req.method === 'GET') {
      const sid = Number(u.searchParams.get('specialtyId')) || null;
      const rows = sid
        ? db.prepare('SELECT d.id,d.name,d.title,d.gender,d.bio,d.slot_min,d.price_new,d.price_followup,s.name specialty FROM doctors d JOIN specialties s ON s.id=d.specialty_id WHERE d.active=1 AND d.specialty_id=? ORDER BY d.id').all(sid)
        : db.prepare('SELECT d.id,d.name,d.title,d.gender,d.bio,d.slot_min,d.price_new,d.price_followup,s.name specialty FROM doctors d JOIN specialties s ON s.id=d.specialty_id WHERE d.active=1 ORDER BY d.id').all();
      return send(res, 200, rows);
    }
    if (u.pathname === '/api/days' && req.method === 'GET') {
      const did = Number(u.searchParams.get('doctorId'));
      const doc = db.prepare('SELECT * FROM doctors WHERE id=? AND active=1').get(did);
      if (!doc) return send(res, 400, { error: 'طبيب غير صالح' });
      const t = todayLocal(); const days = [];
      for (let i = 0; i < BOOKING_DAYS; i++) {
        const d = addDays(t, i);
        const { slots, closed, reason } = daySlots(d, doc);
        days.push({ date: d, weekday: new Date(d + 'T00:00:00').getDay(), closed, reason: closed ? reason : null, open_slots: slots.length });
      }
      return send(res, 200, days);
    }
    if (u.pathname === '/api/availability' && req.method === 'GET') {
      const did = Number(u.searchParams.get('doctorId'));
      const date = u.searchParams.get('date');
      const doc = db.prepare('SELECT * FROM doctors WHERE id=? AND active=1').get(did);
      if (!doc) return send(res, 400, { error: 'طبيب غير صالح' });
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || isNaN(new Date(date + 'T00:00:00'))) return send(res, 400, { error: 'date' });
      if (date < todayLocal()) return send(res, 200, { closed: true, past: true, slots: [] });
      const { slots, closed, reason } = daySlots(date, doc);
      if (closed) return send(res, 200, { closed: true, reason, slots: [] });
      const taken = new Set(db.prepare("SELECT time FROM appointments WHERE doctor_id=? AND date=? AND status IN ('booked','arrived')").all(did, date).map(r => r.time));
      return send(res, 200, { closed: false, slot_min: doc.slot_min, slots: slots.map(t => ({ time: t, available: !taken.has(t) })) });
    }

    if (u.pathname === '/api/appointments' && req.method === 'POST') {
      const b = await readBody(req);
      if (b.website) return send(res, 400, { error: 'rejected' }); // honeypot
      const phone = saudiPhone(b.phone);
      if (!phone) return send(res, 400, { error: 'رقم الجوال لازم يكون سعودي صحيح (05xxxxxxxx)' });
      const name = String(b.name || '').trim();
      if (name.length < 2 || name.length > 60) return send(res, 400, { error: 'الاسم غير صالح' });
      const doc = db.prepare('SELECT * FROM doctors WHERE id=? AND active=1').get(Number(b.doctorId));
      if (!doc) return send(res, 400, { error: 'طبيب غير صالح' });
      const vt = b.visitType === 'followup' ? 'followup' : 'new';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(b.date || '') || isNaN(new Date(b.date + 'T00:00:00')) || !/^\d{2}:\d{2}$/.test(b.time || '')) return send(res, 400, { error: 'تاريخ أو وقت غير صالح' });
      const now = nowLocal();
      if (b.date < now.date) return send(res, 400, { error: 'هذا التاريخ مضى، اختر تاريخا من اليوم أو بعده' });
      if (b.date > addDays(now.date, BOOKING_DAYS - 1)) return send(res, 400, { error: `الحجز متاح خلال ${BOOKING_DAYS} يوما فقط` });
      if (b.date === now.date && toMin(b.time) <= now.min) return send(res, 400, { error: 'هذا الوقت مضى، اختر وقتا آخر' });
      const { slots, closed } = daySlots(b.date, doc);
      if (closed || !slots.includes(b.time)) return send(res, 400, { error: 'الموعد غير متاح' });
      const by = b.birthYear ? Number(b.birthYear) : null;
      if (by !== null && (!Number.isInteger(by) || by < 1920 || by > new Date().getFullYear())) return send(res, 400, { error: 'سنة الميلاد غير صالحة' });
      const gender = b.gender === 'female' ? 'female' : (b.gender === 'male' ? 'male' : null);
      const note = String(b.note || '').trim().slice(0, 200);
      if (!rateOk(ip)) return send(res, 429, { error: 'كثرة محاولات، جرب بعد ساعة' });
      const price = vt === 'new' ? doc.price_new : doc.price_followup;
      const ref = newRef();
      try {
        db.prepare("INSERT INTO appointments(ref,doctor_id,date,time,visit_type,price,name,phone,birth_year,gender,note,status,created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,'booked','online')")
          .run(ref, doc.id, b.date, b.time, vt, price, name, phone, by, gender, note);
        db.prepare('INSERT INTO patients(phone,name,birth_year,gender) VALUES (?,?,?,?) ON CONFLICT(phone) DO UPDATE SET name=excluded.name, birth_year=COALESCE(excluded.birth_year,patients.birth_year), gender=COALESCE(excluded.gender,patients.gender)').run(phone, name, by, gender);
      } catch (e) {
        if (String(e).includes('UNIQUE')) return send(res, 409, { error: 'هذا الموعد اتحجز للتو، اختر وقتا آخر' });
        throw e;
      }
      const clinic = getSetting('clinic_name');
      const dayBefore = addDays(b.date, -1);
      if (dayBefore >= todayLocal()) queueReminder(phone, `تذكير بموعدك غدا في ${clinic} مع ${doc.name} الساعة ${b.time}. رقم الحجز ${ref}. للإلغاء من صفحة "حجزي".`, dayBefore + 'T18:00');
      const before3h = toMin(b.time) - 180;
      if (b.date > now.date || before3h > now.min) queueReminder(phone, `موعدك اليوم في ${clinic} الساعة ${b.time} مع ${doc.name}. نتمنى لك دوام الصحة.`, b.date + 'T' + toHM(Math.max(0, before3h)));
      const waNum = getSetting('whatsapp_number');
      const waText = encodeURIComponent(`حجز جديد: ${doc.name} (${vt === 'new' ? 'كشف جديد' : 'متابعة'}) يوم ${b.date} الساعة ${b.time}. رقم الحجز ${ref}. الاسم: ${name}`);
      return send(res, 201, {
        ref, doctor: doc.name, specialty: db.prepare('SELECT name FROM specialties WHERE id=?').get(doc.specialty_id).name,
        visitType: vt, date: b.date, time: b.time, price,
        whatsappUrl: waNum ? `https://wa.me/${waNum}?text=${waText}` : null,
        reminders: { simulated: true, note: 'تذكيرات محاكاة — لا يوجد إرسال حقيقي في هذه النسخة' }
      });
    }

    if (u.pathname === '/api/waitlist' && req.method === 'POST') {
      const b = await readBody(req);
      if (b.website) return send(res, 400, { error: 'rejected' });
      const phone = saudiPhone(b.phone);
      if (!phone) return send(res, 400, { error: 'رقم الجوال لازم يكون سعودي صحيح (05xxxxxxxx)' });
      const name = String(b.name || '').trim();
      if (name.length < 2 || name.length > 60) return send(res, 400, { error: 'الاسم غير صالح' });
      const doc = db.prepare('SELECT id FROM doctors WHERE id=? AND active=1').get(Number(b.doctorId));
      if (!doc) return send(res, 400, { error: 'طبيب غير صالح' });
      if (!/^\d{4}-\d{2}-\d{2}$/.test(b.date || '') || isNaN(new Date(b.date + 'T00:00:00'))) return send(res, 400, { error: 'تاريخ غير صالح' });
      if (b.date < todayLocal()) return send(res, 400, { error: 'هذا التاريخ مضى، اختر تاريخا من اليوم أو بعده' });
      if (b.date > addDays(todayLocal(), BOOKING_DAYS - 1)) return send(res, 400, { error: `خلال ${BOOKING_DAYS} يوما فقط` });
      if (!rateOk(ip)) return send(res, 429, { error: 'كثرة محاولات، جرب بعد ساعة' });
      db.prepare('INSERT INTO waitlist(doctor_id,date,name,phone) VALUES (?,?,?,?)').run(doc.id, b.date, name, phone);
      return send(res, 201, { ok: true, note: 'لو اتاح موعد هنوصلك برسالة (محاكاة في هذه النسخة)' });
    }

    const mAppt = u.pathname.match(/^\/api\/appointment\/(MD-\d{4})$/);
    if (mAppt && req.method === 'GET') {
      const a = db.prepare(`SELECT a.ref,a.date,a.time,a.visit_type,a.price,a.status,a.name,a.phone,d.name doctor,s.name specialty
        FROM appointments a JOIN doctors d ON d.id=a.doctor_id JOIN specialties s ON s.id=d.specialty_id WHERE a.ref=?`).get(mAppt[1]);
      if (!a) return send(res, 404, { error: 'الحجز غير موجود' });
      a.phone = maskPhone(a.phone);
      a.status_label = STATUS_LABEL[a.status] || a.status;
      return send(res, 200, a);
    }
    const mIcs = u.pathname.match(/^\/api\/appointment\/(MD-\d{4})\.ics$/);
    if (mIcs && req.method === 'GET') {
      const a = db.prepare(`SELECT a.ref,a.date,a.time,a.status,d.name doctor FROM appointments a JOIN doctors d ON d.id=a.doctor_id WHERE a.ref=?`).get(mIcs[1]);
      if (!a || a.status === 'canceled') return send(res, 404, { error: 'الحجز غير موجود' });
      const dur = (db.prepare('SELECT slot_min FROM doctors d JOIN appointments a ON a.doctor_id=d.id WHERE a.ref=?').get(a.ref) || { slot_min: 20 }).slot_min;
      const dt = a.date.replace(/-/g, '') + 'T' + a.time.replace(':', '') + '00';
      const endM = toMin(a.time) + dur;
      const dtEnd = a.date.replace(/-/g, '') + 'T' + toHM(endM).replace(':', '') + '00';
      const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Mawid//Clinic//AR', 'BEGIN:VEVENT',
        'UID:' + a.ref + '@mawid.invalid', 'DTSTART:' + dt, 'DTEND:' + dtEnd,
        'SUMMARY:موعد ' + a.doctor + ' | ' + getSetting('clinic_name'),
        'LOCATION:' + getSetting('clinic_city'), 'DESCRIPTION:رقم الحجز ' + a.ref, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
      res.writeHead(200, { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'attachment; filename="' + a.ref + '.ics"', ...SEC_HEADERS });
      return res.end(ics);
    }
    const mCancel = u.pathname.match(/^\/api\/appointment\/(MD-\d{4})\/cancel$/);
    if (mCancel && req.method === 'POST') {
      const b = await readBody(req);
      const phone = saudiPhone(b.phone);
      const a = db.prepare('SELECT * FROM appointments WHERE ref=?').get(mCancel[1]);
      if (!a) return send(res, 404, { error: 'الحجز غير موجود' });
      if (!phone || phone !== a.phone) return send(res, 403, { error: 'رقم الجوال غير مطابق للحجز' });
      if (a.status === 'canceled') return send(res, 200, { ok: true, already: true });
      if (a.status === 'done') return send(res, 400, { error: 'زيارة مكتملة لا تلغى' });
      db.prepare("UPDATE appointments SET status='canceled' WHERE ref=?").run(a.ref);
      queueReminder(a.phone, `تم إلغاء حجزك ${a.ref} في ${getSetting('clinic_name')}.`, todayLocal() + 'T' + toHM(nowLocal().min));
      // waitlist promotion (simulated notification to everyone waiting on this doctor+date)
      const wl = db.prepare("SELECT * FROM waitlist WHERE doctor_id=? AND date=? AND status='waiting'").all(a.doctor_id, a.date);
      for (const w of wl) {
        queueReminder(w.phone, `اتاح موعد مع ${db.prepare('SELECT name FROM doctors WHERE id=?').get(a.doctor_id).name} يوم ${a.date} في ${getSetting('clinic_name')}، احجز قبل ما يتاخد.`, todayLocal() + 'T' + toHM(nowLocal().min));
        db.prepare("UPDATE waitlist SET status='notified' WHERE id=?").run(w.id);
      }
      return send(res, 200, { ok: true, waitlist_notified: wl.length, reminders: 'simulated' });
    }

    // ================= staff API =================
    if (u.pathname === '/api/staff/login' && req.method === 'POST') {
      const b = await readBody(req);
      if (!loginOk(ip)) return send(res, 429, { error: 'محاولات كثيرة، جرب بعد ربع ساعة' });
      const usr = db.prepare('SELECT * FROM users WHERE username=?').get(String(b.username || '').trim().toLowerCase());
      if (!usr || usr.passhash !== hashPass(String(b.password || ''), usr.salt)) return send(res, 401, { error: 'بيانات الدخول غير صحيحة' });
      return send(res, 200, { token: issueToken(usr), role: usr.role, name: usr.name || usr.username, doctor_id: usr.doctor_id });
    }

    if (u.pathname === '/api/staff/today' && req.method === 'GET') {
      const s = need(req, res, 'doctor'); if (!s) return;
      const date = u.searchParams.get('date') || todayLocal();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return send(res, 400, { error: 'date' });
      let rows;
      if (s.role === 'doctor') {
        rows = db.prepare(`SELECT a.*, d.name doctor FROM appointments a JOIN doctors d ON d.id=a.doctor_id WHERE a.date=? AND a.doctor_id=? ORDER BY a.time`).all(date, s.doctor_id);
      } else {
        const did = Number(u.searchParams.get('doctorId')) || null;
        rows = did
          ? db.prepare(`SELECT a.*, d.name doctor FROM appointments a JOIN doctors d ON d.id=a.doctor_id WHERE a.date=? AND a.doctor_id=? ORDER BY a.time`).all(date, did)
          : db.prepare(`SELECT a.*, d.name doctor FROM appointments a JOIN doctors d ON d.id=a.doctor_id WHERE a.date=? ORDER BY a.time`).all(date);
      }
      rows.forEach(r => { r.status_label = STATUS_LABEL[r.status] || r.status; });
      const stats = {
        total: rows.filter(r => r.status !== 'canceled').length,
        booked: rows.filter(r => r.status === 'booked').length,
        arrived: rows.filter(r => r.status === 'arrived').length,
        done: rows.filter(r => r.status === 'done').length,
        no_show: rows.filter(r => r.status === 'no-show').length,
        canceled: rows.filter(r => r.status === 'canceled').length
      };
      return send(res, 200, { date, stats, appointments: rows });
    }

    const mStatus = u.pathname.match(/^\/api\/staff\/appointment\/(\d+)\/status$/);
    if (mStatus && req.method === 'POST') {
      const s = need(req, res, 'doctor'); if (!s) return;
      const b = await readBody(req);
      const ok = ['booked', 'arrived', 'done', 'no-show', 'canceled'];
      if (!ok.includes(b.status)) return send(res, 400, { error: 'حالة غير صالحة' });
      const a = db.prepare('SELECT * FROM appointments WHERE id=?').get(Number(mStatus[1]));
      if (!a) return send(res, 404, { error: 'غير موجود' });
      if (s.role === 'doctor' && a.doctor_id !== s.doctor_id) return send(res, 403, { error: 'هذا الموعد لطبيب آخر' });
      db.prepare('UPDATE appointments SET status=? WHERE id=?').run(b.status, a.id);
      if (b.status === 'canceled') {
        const wl = db.prepare("SELECT * FROM waitlist WHERE doctor_id=? AND date=? AND status='waiting'").all(a.doctor_id, a.date);
        for (const w of wl) {
          queueReminder(w.phone, `اتاح موعد يوم ${a.date} في ${getSetting('clinic_name')}، احجز قبل ما يتاخد.`, todayLocal() + 'T' + toHM(nowLocal().min));
          db.prepare("UPDATE waitlist SET status='notified' WHERE id=?").run(w.id);
        }
      }
      return send(res, 200, { ok: true });
    }

    if (u.pathname === '/api/staff/appointments' && req.method === 'POST') {
      const s = need(req, res, 'reception'); if (!s) return; // reception/admin only (doctors don't book for walk-ins)
      const b = await readBody(req);
      const phone = saudiPhone(b.phone);
      if (!phone) return send(res, 400, { error: 'رقم جوال غير صالح' });
      const name = String(b.name || '').trim();
      if (name.length < 2 || name.length > 60) return send(res, 400, { error: 'الاسم غير صالح' });
      const doc = db.prepare('SELECT * FROM doctors WHERE id=? AND active=1').get(Number(b.doctorId));
      if (!doc) return send(res, 400, { error: 'طبيب غير صالح' });
      const vt = b.visitType === 'followup' ? 'followup' : 'new';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(b.date || '') || !/^\d{2}:\d{2}$/.test(b.time || '')) return send(res, 400, { error: 'تاريخ أو وقت غير صالح' });
      if (b.date < todayLocal()) return send(res, 400, { error: 'هذا التاريخ مضى، اختر تاريخا من اليوم أو بعده' });
      if (b.date > addDays(todayLocal(), BOOKING_DAYS - 1)) return send(res, 400, { error: `خلال ${BOOKING_DAYS} يوما فقط` });
      if (b.date === todayLocal() && toMin(b.time) <= nowLocal().min) return send(res, 400, { error: 'هذا الوقت مضى، اختر وقتا آخر' });
      const { slots, closed } = daySlots(b.date, doc);
      if (closed || !slots.includes(b.time)) return send(res, 400, { error: 'الموعد غير متاح' });
      const price = vt === 'new' ? doc.price_new : doc.price_followup;
      const ref = newRef();
      try {
        db.prepare("INSERT INTO appointments(ref,doctor_id,date,time,visit_type,price,name,phone,note,status,created_by) VALUES (?,?,?,?,?,?,?,?,?,'booked',?)")
          .run(ref, doc.id, b.date, b.time, vt, price, name, phone, String(b.note || '').slice(0, 200), 'staff:' + s.name);
      } catch (e) {
        if (String(e).includes('UNIQUE')) return send(res, 409, { error: 'هذا الموعد محجوز' });
        throw e;
      }
      db.prepare('INSERT INTO patients(phone,name) VALUES (?,?) ON CONFLICT(phone) DO UPDATE SET name=excluded.name').run(phone, name);
      return send(res, 201, { ref, price });
    }

    if (u.pathname === '/api/staff/patients' && req.method === 'GET') {
      const s = need(req, res, 'doctor'); if (!s) return;
      const q = String(u.searchParams.get('q') || '').trim();
      let rows;
      const base = `SELECT p.phone,p.name,p.birth_year,p.gender,p.created_at,
        (SELECT COUNT(*) FROM appointments a WHERE a.phone=p.phone AND a.status!='canceled') visits,
        (SELECT MAX(date) FROM appointments a WHERE a.phone=p.phone AND a.status='done') last_visit
        FROM patients p`;
      if (s.role === 'doctor') {
        rows = q
          ? db.prepare(base + ` WHERE p.phone IN (SELECT DISTINCT phone FROM appointments WHERE doctor_id=?) AND (p.name LIKE ? OR p.phone LIKE ?) ORDER BY p.created_at DESC LIMIT 50`).all(s.doctor_id, '%' + q + '%', '%' + q + '%')
          : db.prepare(base + ` WHERE p.phone IN (SELECT DISTINCT phone FROM appointments WHERE doctor_id=?) ORDER BY p.created_at DESC LIMIT 50`).all(s.doctor_id);
      } else {
        rows = q
          ? db.prepare(base + ` WHERE p.name LIKE ? OR p.phone LIKE ? ORDER BY p.created_at DESC LIMIT 50`).all('%' + q + '%', '%' + q + '%')
          : db.prepare(base + ` ORDER BY p.created_at DESC LIMIT 50`).all();
      }
      return send(res, 200, rows);
    }

    const mPatient = u.pathname.match(/^\/api\/staff\/patient\/(\+9665\d{8})$/);
    if (mPatient && req.method === 'GET') {
      const s = need(req, res, 'doctor'); if (!s) return;
      const p = db.prepare('SELECT * FROM patients WHERE phone=?').get(mPatient[1]);
      if (!p) return send(res, 404, { error: 'مريض غير موجود' });
      let appts;
      if (s.role === 'doctor') {
        const own = db.prepare('SELECT 1 FROM appointments WHERE phone=? AND doctor_id=?').get(p.phone, s.doctor_id);
        if (!own) return send(res, 403, { error: 'هذا المريض ليس من مرضاك' });
        appts = db.prepare(`SELECT a.ref,a.date,a.time,a.visit_type,a.price,a.status,a.note,a.doctor_id,d.name doctor FROM appointments a JOIN doctors d ON d.id=a.doctor_id WHERE a.phone=? AND a.doctor_id=? ORDER BY a.date DESC, a.time DESC`).all(p.phone, s.doctor_id);
      } else {
        appts = db.prepare(`SELECT a.ref,a.date,a.time,a.visit_type,a.price,a.status,a.note,a.doctor_id,d.name doctor FROM appointments a JOIN doctors d ON d.id=a.doctor_id WHERE a.phone=? ORDER BY a.date DESC, a.time DESC`).all(p.phone);
      }
      // clinical notes: doctor (own patients) and admin only — reception never sees them
      const notes = s.role === 'reception' ? null
        : db.prepare(`SELECT n.id,n.text,n.created_at,d.name doctor FROM patient_notes n JOIN doctors d ON d.id=n.doctor_id WHERE n.phone=? ORDER BY n.created_at DESC`).all(p.phone);
      return send(res, 200, { patient: p, appointments: appts, notes, notes_hidden: s.role === 'reception' });
    }
    if (mPatient && req.method === 'POST') {
      const s = need(req, res, 'doctor'); if (!s) return;
      if (s.role === 'reception') return send(res, 403, { error: 'الملاحظات الطبية للأطباء فقط' });
      const b = await readBody(req);
      const text = String(b.text || '').trim();
      if (text.length < 2 || text.length > 2000) return send(res, 400, { error: 'نص غير صالح' });
      const p = db.prepare('SELECT phone FROM patients WHERE phone=?').get(mPatient[1]);
      if (!p) return send(res, 404, { error: 'مريض غير موجود' });
      let doctorId = s.role === 'doctor' ? s.doctor_id : Number(b.doctorId);
      if (!doctorId) return send(res, 400, { error: 'doctorId' });
      if (s.role === 'doctor') {
        const own = db.prepare('SELECT 1 FROM appointments WHERE phone=? AND doctor_id=?').get(p.phone, doctorId);
        if (!own) return send(res, 403, { error: 'هذا المريض ليس من مرضاك' });
      }
      db.prepare('INSERT INTO patient_notes(phone,doctor_id,text) VALUES (?,?,?)').run(p.phone, doctorId, text);
      return send(res, 201, { ok: true });
    }

    if (u.pathname === '/api/staff/reminders' && req.method === 'GET') {
      const s = need(req, res, 'reception'); if (!s) return;
      const rows = db.prepare('SELECT * FROM reminders ORDER BY send_at DESC LIMIT 100').all();
      rows.forEach(r => { r.phone = maskPhone(r.phone); r.simulated = true; });
      return send(res, 200, { simulated: true, rows });
    }
    if (u.pathname === '/api/staff/reminders/run' && req.method === 'POST') {
      const s = need(req, res, 'reception'); if (!s) return;
      const now = nowLocal();
      const nowISO = now.date + 'T' + toHM(now.min);
      const due = db.prepare("SELECT COUNT(*) c FROM reminders WHERE status='pending' AND send_at<=?").get(nowISO).c;
      db.prepare("UPDATE reminders SET status='sent' WHERE status='pending' AND send_at<=?").run(nowISO);
      return send(res, 200, { ok: true, sent: due, simulated: true, note: 'محاكاة — لم تُرسل رسائل حقيقية' });
    }

    if (u.pathname === '/api/staff/waitlist' && req.method === 'GET') {
      const s = need(req, res, 'reception'); if (!s) return;
      const rows = db.prepare(`SELECT w.*, d.name doctor FROM waitlist w JOIN doctors d ON d.id=w.doctor_id ORDER BY w.created_at DESC LIMIT 100`).all();
      rows.forEach(r => { r.phone = maskPhone(r.phone); });
      return send(res, 200, rows);
    }

    if (u.pathname === '/api/staff/reports/summary' && req.method === 'GET') {
      const s = need(req, res, 'reception'); if (!s) return;
      const from = /^\d{4}-\d{2}-\d{2}$/.test(u.searchParams.get('from') || '') ? u.searchParams.get('from') : addDays(todayLocal(), -6);
      const to = /^\d{4}-\d{2}-\d{2}$/.test(u.searchParams.get('to') || '') ? u.searchParams.get('to') : todayLocal();
      const byDay = db.prepare(`SELECT date,
        SUM(status='booked') booked, SUM(status='arrived') arrived, SUM(status='done') done,
        SUM(status='no-show') no_show, SUM(status='canceled') canceled, SUM(CASE WHEN status IN ('done','arrived','booked') THEN price ELSE 0 END) expected_revenue
        FROM appointments WHERE date BETWEEN ? AND ? GROUP BY date ORDER BY date`).all(from, to);
      const byDoctor = db.prepare(`SELECT d.name doctor, s2.name specialty,
        COUNT(*) total, SUM(a.status='done') done, SUM(a.status='no-show') no_show, SUM(a.status='canceled') canceled,
        SUM(CASE WHEN a.status='done' THEN a.price ELSE 0 END) revenue
        FROM appointments a JOIN doctors d ON d.id=a.doctor_id JOIN specialties s2 ON s2.id=d.specialty_id
        WHERE a.date BETWEEN ? AND ? GROUP BY a.doctor_id ORDER BY total DESC`).all(from, to);
      const byType = db.prepare(`SELECT visit_type, COUNT(*) c FROM appointments WHERE date BETWEEN ? AND ? AND status!='canceled' GROUP BY visit_type`).all(from, to);
      const tot = db.prepare(`SELECT COUNT(*) total, SUM(status='done') done, SUM(status='no-show') no_show, SUM(status='canceled') canceled FROM appointments WHERE date BETWEEN ? AND ?`).get(from, to);
      const finished = (tot.done || 0) + (tot.no_show || 0);
      return send(res, 200, {
        from, to, by_day: byDay, by_doctor: byDoctor, by_type: byType,
        totals: { ...tot, attendance_rate: finished ? Math.round(100 * (tot.done || 0) / finished) : null }
      });
    }
    if (u.pathname === '/api/staff/reports.csv' && req.method === 'GET') {
      const s = need(req, res, 'reception'); if (!s) return;
      const from = /^\d{4}-\d{2}-\d{2}$/.test(u.searchParams.get('from') || '') ? u.searchParams.get('from') : addDays(todayLocal(), -6);
      const to = /^\d{4}-\d{2}-\d{2}$/.test(u.searchParams.get('to') || '') ? u.searchParams.get('to') : todayLocal();
      const rows = db.prepare(`SELECT a.ref,a.date,a.time,d.name doctor,a.visit_type,a.price,a.status,a.name,a.phone,a.created_by,a.created_at
        FROM appointments a JOIN doctors d ON d.id=a.doctor_id WHERE a.date BETWEEN ? AND ? ORDER BY a.date,a.time`).all(from, to);
      const csvRows = [['ref', 'date', 'time', 'doctor', 'visit_type', 'price_sar', 'status', 'patient', 'phone', 'created_by', 'created_at'].join(',')];
      for (const r of rows) csvRows.push([r.ref, r.date, r.time, '"' + r.doctor.replace(/"/g, '""') + '"', r.visit_type, r.price, r.status, '"' + r.name.replace(/"/g, '""') + '"', r.phone, r.created_by, r.created_at].join(','));
      res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="mawid-report-${from}_${to}.csv"`, ...SEC_HEADERS });
      return res.end('﻿' + csvRows.join('\r\n'));
    }

    // ---------- admin: doctors, schedules, time off ----------
    if (u.pathname === '/api/admin/doctors' && req.method === 'GET') {
      const s = need(req, res, 'admin'); if (!s) return;
      const rows = db.prepare('SELECT d.*, s.name specialty FROM doctors d JOIN specialties s ON s.id=d.specialty_id ORDER BY d.id').all();
      return send(res, 200, rows);
    }
    if (u.pathname === '/api/admin/doctors' && req.method === 'POST') {
      const s = need(req, res, 'admin'); if (!s) return;
      const b = await readBody(req);
      const name = String(b.name || '').trim();
      if (name.length < 3 || name.length > 60) return send(res, 400, { error: 'اسم غير صالح' });
      const spec = db.prepare('SELECT id FROM specialties WHERE id=?').get(Number(b.specialtyId));
      if (!spec) return send(res, 400, { error: 'تخصص غير صالح' });
      const slot = [15, 20, 30, 45, 60].includes(Number(b.slotMin)) ? Number(b.slotMin) : 20;
      const pn = Number(b.priceNew) || 150, pf = Number(b.priceFollowup) || 80;
      if (pn < 0 || pn > 10000 || pf < 0 || pf > 10000) return send(res, 400, { error: 'سعر غير صالح' });
      db.prepare('INSERT INTO doctors(name,title,specialty_id,gender,bio,slot_min,price_new,price_followup) VALUES (?,?,?,?,?,?,?,?)')
        .run(name, ['استشاري', 'أخصائي', 'أخصائية', 'استشارية'].includes(b.title) ? b.title : 'أخصائي', spec.id, b.gender === 'female' ? 'female' : 'male', String(b.bio || '').slice(0, 300), slot, pn, pf);
      const id = db.prepare('SELECT last_insert_rowid() id').get().id;
      const insH = db.prepare('INSERT INTO doctor_hours(doctor_id,weekday,open_min,close_min,off) VALUES (?,?,?,?,?)');
      const insB = db.prepare('INSERT INTO doctor_breaks(doctor_id,weekday,start_min,end_min) VALUES (?,?,?,?)');
      for (let wd = 0; wd <= 6; wd++) {
        if (wd === 5) { insH.run(id, wd, null, null, 1); continue; }
        insH.run(id, wd, 9 * 60, 21 * 60, 0);
        insB.run(id, wd, 13 * 60, 16 * 60);
      }
      return send(res, 201, { id });
    }
    const mDoc = u.pathname.match(/^\/api\/admin\/doctors\/(\d+)$/);
    if (mDoc && req.method === 'PATCH') {
      const s = need(req, res, 'admin'); if (!s) return;
      const b = await readBody(req);
      const doc = db.prepare('SELECT * FROM doctors WHERE id=?').get(Number(mDoc[1]));
      if (!doc) return send(res, 404, { error: 'غير موجود' });
      const upd = (k, v) => db.prepare(`UPDATE doctors SET ${k}=? WHERE id=?`).run(v, doc.id);
      if (b.name !== undefined) { const n = String(b.name).trim(); if (n.length < 3 || n.length > 60) return send(res, 400, { error: 'اسم غير صالح' }); upd('name', n); }
      if (b.bio !== undefined) upd('bio', String(b.bio).slice(0, 300));
      if (b.priceNew !== undefined) { const v = Number(b.priceNew); if (!(v >= 0 && v <= 10000)) return send(res, 400, { error: 'سعر' }); upd('price_new', v); }
      if (b.priceFollowup !== undefined) { const v = Number(b.priceFollowup); if (!(v >= 0 && v <= 10000)) return send(res, 400, { error: 'سعر' }); upd('price_followup', v); }
      if (b.slotMin !== undefined) { if (![15, 20, 30, 45, 60].includes(Number(b.slotMin))) return send(res, 400, { error: 'مدة الموعد' }); upd('slot_min', Number(b.slotMin)); }
      if (b.active !== undefined) upd('active', b.active ? 1 : 0);
      return send(res, 200, { ok: true });
    }
    const mHours = u.pathname.match(/^\/api\/admin\/doctors\/(\d+)\/hours$/);
    if (mHours && req.method === 'PUT') {
      const s = need(req, res, 'admin'); if (!s) return;
      const did = Number(mHours[1]);
      if (!db.prepare('SELECT 1 FROM doctors WHERE id=?').get(did)) return send(res, 404, { error: 'غير موجود' });
      const b = await readBody(req); // {days:[{weekday,off,open,close}], breaks:[{weekday,start,end}]}
      if (!Array.isArray(b.days)) return send(res, 400, { error: 'days' });
      db.prepare('DELETE FROM doctor_hours WHERE doctor_id=?').run(did);
      db.prepare('DELETE FROM doctor_breaks WHERE doctor_id=?').run(did);
      const insH = db.prepare('INSERT INTO doctor_hours(doctor_id,weekday,open_min,close_min,off) VALUES (?,?,?,?,?)');
      const insB = db.prepare('INSERT INTO doctor_breaks(doctor_id,weekday,start_min,end_min) VALUES (?,?,?,?)');
      for (const d of b.days) {
        const wd = Number(d.weekday);
        if (!(wd >= 0 && wd <= 6)) return send(res, 400, { error: 'weekday' });
        if (d.off) { insH.run(did, wd, null, null, 1); continue; }
        const o = toMin(String(d.open || '09:00')), c = toMin(String(d.close || '21:00'));
        if (o >= c) return send(res, 400, { error: 'الفتح قبل الإغلاق' });
        insH.run(did, wd, o, c, 0);
      }
      for (const br of (Array.isArray(b.breaks) ? b.breaks : [])) {
        const wd = Number(br.weekday), s0 = toMin(String(br.start)), e0 = toMin(String(br.end));
        if (wd >= 0 && wd <= 6 && s0 < e0) insB.run(did, wd, s0, e0);
      }
      return send(res, 200, { ok: true });
    }
    const mOff = u.pathname.match(/^\/api\/admin\/doctors\/(\d+)\/timeoff$/);
    if (mOff && req.method === 'POST') {
      const s = need(req, res, 'admin'); if (!s) return;
      const b = await readBody(req);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(b.date || '')) return send(res, 400, { error: 'date' });
      db.prepare('INSERT INTO doctor_timeoff(doctor_id,date,reason) VALUES (?,?,?) ON CONFLICT(doctor_id,date) DO UPDATE SET reason=excluded.reason')
        .run(Number(mOff[1]), b.date, String(b.reason || '').slice(0, 100));
      const affected = db.prepare("SELECT COUNT(*) c FROM appointments WHERE doctor_id=? AND date=? AND status IN ('booked','arrived')").get(Number(mOff[1]), b.date).c;
      return send(res, 200, { ok: true, booked_that_day: affected, warning: affected ? 'يوجد حجوزات قائمة هذا اليوم — ألغها أو أعد جدولتها يدويا' : null });
    }
    if (mOff && req.method === 'DELETE') {
      const s = need(req, res, 'admin'); if (!s) return;
      const b = await readBody(req);
      db.prepare('DELETE FROM doctor_timeoff WHERE doctor_id=? AND date=?').run(Number(mOff[1]), String(b.date || ''));
      return send(res, 200, { ok: true });
    }

    // ---------- static ----------
    if (req.method !== 'GET') return send(res, 405, { error: 'method' });
    let p = decodeURIComponent(u.pathname);
    if (p === '/') p = '/index.html';
    if (p.includes('..')) return send(res, 403, { error: 'forbidden' });
    const file = path.join(__dirname, 'public', p);
    if (!file.startsWith(path.join(__dirname, 'public'))) return send(res, 403, { error: 'forbidden' });
    fs.readFile(file, (err, data) => {
      if (err) return send(res, 404, { error: 'غير موجود' });
      const ext = path.extname(file).toLowerCase();
      const cache = ext === '.html' ? 'no-cache' : 'public, max-age=86400';
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': cache, ...SEC_HEADERS });
      res.end(data);
    });
  } catch (e) {
    console.error('request error:', e.message);
    if (!res.headersSent) send(res, 500, { error: 'خطأ داخلي' });
  }
});

server.listen(PORT, () => {
  console.log(`Mawid clinic server on :${PORT} — ${PROD ? 'PRODUCTION' : DEMO_MODE ? 'DEMO MODE' : 'dev'}`);
});
module.exports = server;
