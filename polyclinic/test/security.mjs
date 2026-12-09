// Security checks: headers, rate limits, injection resistance, auth boundaries.
import { spawn } from 'child_process';
import fs from 'fs';

const PORT = 3201, BASE = `http://127.0.0.1:${PORT}`;
const DB = '/tmp/mawid-test-security.db';
try { fs.unlinkSync(DB); } catch {}
const srv = spawn('node', ['server.js'], { cwd: new URL('..', import.meta.url).pathname,
  env: { ...process.env, PORT, DB_PATH: DB, ADMIN_PASSWORD: 'test-pass', RATE_LIMIT: '3', LOGIN_RATE_LIMIT: '3' }, stdio: 'ignore' });
await new Promise(r => setTimeout(r, 1500));

let pass = 0, fail = 0; const fails = [];
function t(name, cond) { if (cond) { pass++; } else { fail++; fails.push(name); } }
const J = async (u, o) => { const r = await fetch(BASE + u, o); return { s: r.status, b: await r.json().catch(() => null), r }; };
const post = (u, body, tok) => J(u, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, body: JSON.stringify(body) });

// security headers
const home = await fetch(BASE + '/');
t('nosniff header', home.headers.get('x-content-type-options') === 'nosniff');
t('frame denied', home.headers.get('x-frame-options') === 'DENY');
t('CSP present', (home.headers.get('content-security-policy') || '').includes("default-src 'self'"));
t('referrer policy', home.headers.get('referrer-policy') === 'strict-origin-when-cross-origin');
t('no HSTS outside production', !home.headers.get('strict-transport-security'));

// no cookie usage at all
t('no cookies set', !home.headers.get('set-cookie'));

// rate limit: bookings (RATE_LIMIT=3)
const days = (await J('/api/days?doctorId=2')).b;
const openDay = days.find(d => !d.closed && d.open_slots > 3);
const av = (await J(`/api/availability?doctorId=2&date=${openDay.date}`)).b;
const free = av.slots.filter(s => s.available);
let codes = [];
for (let i = 0; i < 4; i++) {
  const r = await post('/api/appointments', { doctorId: 2, date: openDay.date, time: free[i].time, name: 'فحص المعدل ' + i, phone: '05012345' + (60 + i) });
  codes.push(r.s);
}
t('rate limit: first 3 bookings pass', codes.slice(0, 3).every(c => c === 201));
t('rate limit: 4th booking blocked 429', codes[3] === 429);

// login rate limit (LOGIN_RATE_LIMIT=3)
let logins = [];
for (let i = 0; i < 4; i++) logins.push((await post('/api/staff/login', { username: 'admin', password: 'nope' + i })).s);
t('login limit: 3 fails then 429', logins[0] === 401 && logins[3] === 429);

// SQL-injection-shaped input is treated as data, not executed
const inj = await post('/api/appointments', { doctorId: "1; DROP TABLE doctors;--", date: openDay.date, time: '10:00', name: "اختبار'; DROP--", phone: '0501234500' });
t('injection-shaped doctorId rejected cleanly', inj.s === 400);
t('doctors table intact after injection attempt', (await J('/api/doctors')).s === 200 && (await J('/api/doctors')).b.length >= 6);
const injRef = await J('/api/appointment/' + encodeURIComponent("MD-0000' OR '1'='1"));
t('injection-shaped ref 404 not 500/200', injRef.s === 404 || injRef.s === 400);

// bearer token nonsense
t('garbage token 401', (await J('/api/staff/today', { headers: { Authorization: 'Bearer garbage-token' } })).s === 401);
t('missing bearer scheme 401', (await J('/api/staff/today', { headers: { Authorization: 'garbage' } })).s === 401);

// method not allowed on API
t('POST to GET-only endpoint 404/405', (await post('/api/specialties', {})).s >= 404);

// oversized body protection: server destroys the socket (fetch throws) or rejects
try {
  const big = await fetch(BASE + '/api/appointments', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ note: 'x'.repeat(2e5) }) });
  t('oversized body rejected with 4xx', big.status >= 400);
} catch {
  t('oversized body connection destroyed (protection working)', true);
}
t('server still healthy after oversized body', (await J('/healthz')).s === 200);

// public surface must not leak staff data
t('settings expose no secrets', !JSON.stringify((await J('/api/settings')).b).match(/pass|salt|hash|token/i));
const specs = JSON.stringify((await J('/api/specialties')).b);
t('specialties leak nothing extra', !specs.includes('phone'));

console.log(`\nsecurity: ${pass} passed, ${fail} failed`);
if (fails.length) console.log('FAILED:', fails.join(' | '));
srv.kill();
process.exit(fail ? 1 : 0);
