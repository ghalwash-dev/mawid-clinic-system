// Functional tests against a live HTTP server (real boot, real DB).
import { spawn } from 'child_process';
import fs from 'fs';

const PORT = 3200, BASE = `http://127.0.0.1:${PORT}`;
const DB = '/tmp/mawid-test-functional.db';
try { fs.unlinkSync(DB); } catch {}
const srv = spawn('node', ['server.js'], { cwd: new URL('..', import.meta.url).pathname,
  env: { ...process.env, PORT, DB_PATH: DB, ADMIN_PASSWORD: 'test-pass', RATE_LIMIT: '1000', DEMO_SEED: '1' }, stdio: 'ignore' });
await new Promise(r => setTimeout(r, 1500));

let pass = 0, fail = 0; const fails = [];
function t(name, cond) { if (cond) { pass++; } else { fail++; fails.push(name); } }
const J = async (u, o) => { const r = await fetch(BASE + u, o); return { s: r.status, b: await r.json().catch(() => null), r }; };
const post = (u, body, tok) => J(u, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, body: JSON.stringify(body) });

// ---- pages ----
const home = await fetch(BASE + '/'); const html = await home.text();
t('GET / is 200', home.status === 200);
t('page is Arabic RTL', html.includes('dir="rtl"') && html.includes('lang="ar"'));
t('no banner text in page', !html.includes('نسخة تجريبية'));
t('SEO title', /<title>[^<]*إشراقة[^<]*<\/title>/.test(html));
t('SEO meta description', html.includes('name="description"'));
t('SEO canonical', html.includes('rel="canonical"'));
t('SEO JSON-LD MedicalClinic', html.includes('"@type":"MedicalClinic"'));
t('og tags', html.includes('property="og:title"'));
t('booking page 200', (await fetch(BASE + '/booking.html')).status === 200);
t('staff page 200', (await fetch(BASE + '/staff.html')).status === 200);
t('privacy page 200 + retention section', (await (await fetch(BASE + '/privacy.html')).text()).includes('الاحتفاظ'));
t('manifest 200 with RTL', /"dir"\s*:\s*"rtl"/.test(await (await fetch(BASE + '/manifest.json')).text()));
t('sw.js 200', (await fetch(BASE + '/sw.js')).status === 200);
t('robots disallows staff', (await (await fetch(BASE + '/robots.txt')).text()).includes('Disallow: /staff.html'));
t('sitemap 200', (await fetch(BASE + '/sitemap.xml')).status === 200);
t('404 for unknown', (await fetch(BASE + '/nope-' + Date.now())).status === 404);
t('path traversal blocked', (await fetch(BASE + '/..%2F..%2Fserver.js')).status !== 200);

// ---- catalog ----
const specs = (await J('/api/specialties')).b;
t('6 specialties with doctors', Array.isArray(specs) && specs.length === 6);
t('every specialty has a doctor', specs.every(s => s.doctors >= 1));
const docs = (await J('/api/doctors')).b;
t('6 doctors seeded', docs.length === 6);
t('doctors have prices', docs.every(d => d.price_new > 0 && d.price_followup > 0));
t('laser filter works', (await J('/api/doctors?specialtyId=3')).b.every(d => d.specialty === 'ليزر إزالة الشعر'));

// ---- schedule ----
const doc1 = docs[0];
const days = (await J('/api/days?doctorId=' + doc1.id)).b;
t('14 booking days', days.length === 14);
t('Friday closed', days.filter(d => d.weekday === 5).every(d => d.closed));
t('has at least 10 open days', days.filter(d => !d.closed).length >= 10);
const openDay = days.find(d => !d.closed && d.open_slots > 5) || days.find(d => !d.closed && d.open_slots > 0);
const av = (await J(`/api/availability?doctorId=${doc1.id}&date=${openDay.date}`)).b;
t('slots generated', av.slots.length > 5);
t('slot duration honored (20min)', av.slot_min === 20);
const times = av.slots.map(s => s.time);
t('midday break excluded (no 13:00-15:xx)', !times.some(x => x >= '13:00' && x < '16:00'));
t('hours within 09:00-21:00', times.every(x => x >= '09:00' && x < '21:00'));
const todayStr = days[0].date;
const avToday = (await J(`/api/availability?doctorId=${doc1.id}&date=${todayStr}`)).b;
const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
t('past slots today excluded', avToday.closed || avToday.slots.every(s => { const [h, m] = s.time.split(':').map(Number); return h * 60 + m > nowMin; }));

// ---- booking ----
const slot = av.slots.find(s => s.available);
const bad1 = await post('/api/appointments', { doctorId: doc1.id, date: openDay.date, time: slot.time, name: 'اختبار', phone: '12345' });
t('non-Saudi phone rejected', bad1.s === 400);
const bad2 = await post('/api/appointments', { doctorId: doc1.id, date: openDay.date, time: slot.time, name: 'x', phone: '0501234567' });
t('short name rejected', bad2.s === 400);
const bad3 = await post('/api/appointments', { doctorId: doc1.id, date: '2020-01-01', time: '10:00', name: 'اختبار مريض', phone: '0501234567' });
t('past date rejected', bad3.s === 400);
const bad4 = await post('/api/appointments', { doctorId: doc1.id, date: openDay.date, time: slot.time, name: 'اختبار مريض', phone: '0501234567', website: 'spam' });
t('honeypot rejected', bad4.s === 400);
const bad5 = await post('/api/appointments', { doctorId: doc1.id, date: openDay.date, time: slot.time, name: 'اختبار مريض', phone: '0501234567', birthYear: 1800 });
t('bad birth year rejected', bad5.s === 400);
const bad6 = await post('/api/appointments', { doctorId: 999, date: openDay.date, time: slot.time, name: 'اختبار مريض', phone: '0501234567' });
t('unknown doctor rejected', bad6.s === 400);

const ok = await post('/api/appointments', { doctorId: doc1.id, date: openDay.date, time: slot.time, name: 'اختبار مريض', phone: '0501234567', visitType: 'new', birthYear: 1990, gender: 'male', note: 'أول زيارة' });
t('booking created 201', ok.s === 201);
t('ref format MD-XXXX', /^MD-\d{4}$/.test(ok.b.ref));
t('new-visit price charged', ok.b.price === doc1.price_new);
t('reminders flagged simulated', ok.b.reminders && ok.b.reminders.simulated === true);
const ref = ok.b.ref;

const dup = await post('/api/appointments', { doctorId: doc1.id, date: openDay.date, time: slot.time, name: 'مكرر اختبار', phone: '0507654321' });
t('double booking blocked 409', dup.s === 409);
const av2 = (await J(`/api/availability?doctorId=${doc1.id}&date=${openDay.date}`)).b;
t('slot now taken in availability', av2.slots.find(s => s.time === slot.time).available === false);

const fu = await post('/api/appointments', { doctorId: doc1.id, date: openDay.date, time: av2.slots.find(s => s.available).time, name: 'اختبار مريض', phone: '0501234567', visitType: 'followup' });
t('follow-up price charged', fu.s === 201 && fu.b.price === doc1.price_followup);

// lookup + phone masking
const look = await J('/api/appointment/' + ref);
t('lookup by ref works', look.s === 200 && look.b.doctor === doc1.name);
t('phone masked in public lookup', /\*{4}/.test(look.b.phone));
const ics = await fetch(BASE + '/api/appointment/' + ref + '.ics');
t('ics download works', ics.status === 200 && (await ics.text()).includes('BEGIN:VCALENDAR'));

// waitlist + promotion on cancel
const wl = await post('/api/waitlist', { doctorId: doc1.id, date: openDay.date, name: 'منتظر تجريبي', phone: '0501112222' });
t('waitlist join 201', wl.s === 201);
const wrongPhone = await post(`/api/appointment/${ref}/cancel`, { phone: '0500000000' });
t('cancel with wrong phone 403', wrongPhone.s === 403);
const cancel = await post(`/api/appointment/${ref}/cancel`, { phone: '0501234567' });
t('cancel with right phone 200', cancel.s === 200);
t('waitlist notified on cancel', cancel.b.waitlist_notified >= 1);
const cancel2 = await post(`/api/appointment/${ref}/cancel`, { phone: '0501234567' });
t('second cancel idempotent', cancel2.s === 200 && cancel2.b.already === true);

// ---- auth & roles ----
const noTok = await J('/api/staff/today');
t('staff endpoint rejects no token 401', noTok.s === 401);
const badLogin = await post('/api/staff/login', { username: 'admin', password: 'wrong' });
t('bad login 401', badLogin.s === 401);
const adminTok = (await post('/api/staff/login', { username: 'admin', password: 'test-pass' })).b.token;
const recepTok = (await post('/api/staff/login', { username: 'reception', password: 'demo-recep-2026' })).b.token;
const docTok = (await post('/api/staff/login', { username: 'ahmad', password: 'demo-doctor-2026' })).b.token;
t('three roles log in', !!(adminTok && recepTok && docTok));

const todayA = await J('/api/staff/today', { headers: { Authorization: 'Bearer ' + adminTok } });
t('admin sees today list', todayA.s === 200 && Array.isArray(todayA.b.appointments));
t('today stats shape', typeof todayA.b.stats.total === 'number');

// doctor isolation: doctor 1 (ahmad) must not see doctor 3 appointments in today
const docToday = await J('/api/staff/today', { headers: { Authorization: 'Bearer ' + docTok } });
t('doctor sees only own appointments', docToday.s === 200 && docToday.b.appointments.every(a => a.doctor_id === 1));

// status transitions
const anAppt = todayA.b.appointments.find(a => a.status === 'booked');
if (anAppt) {
  t('mark arrived', (await post(`/api/staff/appointment/${anAppt.id}/status`, { status: 'arrived' }, adminTok)).s === 200);
  t('mark done', (await post(`/api/staff/appointment/${anAppt.id}/status`, { status: 'done' }, adminTok)).s === 200);
  t('invalid status 400', (await post(`/api/staff/appointment/${anAppt.id}/status`, { status: 'xyz' }, adminTok)).s === 400);
} else { t('an appointment exists to transition', false); }

// role guards
t('reception cannot list doctors admin', (await J('/api/admin/doctors', { headers: { Authorization: 'Bearer ' + recepTok } })).s === 403);
t('doctor cannot book walk-in', (await post('/api/staff/appointments', { doctorId: 1, date: openDay.date, time: '10:00', name: 'اختبار', phone: '0501112233' }, docTok)).s === 403);
t('reception cannot write clinical notes', (await post('/api/staff/patient/+966500000003', { text: 'ملاحظة' }, recepTok)).s === 403);

// reception books a walk-in
let wDate = openDay.date, wTime = '09:00', freeW = [];
for (const d of days) {
  const av = (await J(`/api/availability?doctorId=2&date=${d.date}`)).b;
  freeW = (av.slots || []).filter(x => x.available !== false && !x.taken && !x.booked);
  if (freeW.length) { wDate = d.date; wTime = freeW[freeW.length - 1].time; break; }
}
const walkin = await post('/api/staff/appointments', { doctorId: 2, date: wDate, time: wTime, name: 'زائر الاستقبال', phone: '0503334455' }, recepTok);
t('reception walk-in booked', walkin.s === 201 && /^MD-/.test(walkin.b.ref));

// patient privacy: reception gets no clinical notes; doctor gets own patients only
const pRecep = await J('/api/staff/patient/+966500000002', { headers: { Authorization: 'Bearer ' + recepTok } });
t('reception opens patient', pRecep.s === 200);
t('reception sees NO clinical notes', pRecep.b.notes === null && pRecep.b.notes_hidden === true);
const pDoc = await J('/api/staff/patient/+966500000002', { headers: { Authorization: 'Bearer ' + docTok } });
t('doctor 1 blocked from doctor 2 patient', pDoc.s === 403);
const pAdmin = await J('/api/staff/patient/+966500000002', { headers: { Authorization: 'Bearer ' + adminTok } });
t('admin sees clinical notes', pAdmin.s === 200 && Array.isArray(pAdmin.b.notes) && pAdmin.b.notes.length >= 1);

// doctor adds note to own patient (demo seed: +966500000001 is doctor 1 patient)
const noteAdd = await post('/api/staff/patient/+966500000001', { text: 'ملاحظة اختبار من الطبيب' }, docTok);
t('doctor adds clinical note', noteAdd.s === 201);

// reminders outbox
const rems = await J('/api/staff/reminders', { headers: { Authorization: 'Bearer ' + recepTok } });
t('reminders listed and simulated', rems.s === 200 && rems.b.simulated === true && rems.b.rows.length > 0);
t('reminder phones masked', rems.b.rows.every(r => /\*{4}/.test(r.phone)));
const run = await post('/api/staff/reminders/run', {}, recepTok);
t('reminder run reports simulated', run.s === 200 && run.b.simulated === true);

// reports
const rep = await J('/api/staff/reports/summary', { headers: { Authorization: 'Bearer ' + recepTok } });
t('report summary shape', rep.s === 200 && Array.isArray(rep.b.by_day) && Array.isArray(rep.b.by_doctor));
t('report totals consistent', rep.b.totals.total === rep.b.by_day.reduce((a, d) => a + d.booked + d.arrived + d.done + d.no_show + d.canceled, 0));
const csv = await fetch(BASE + '/api/staff/reports.csv', { headers: { Authorization: 'Bearer ' + recepTok } });
const csvText = await csv.text();
t('CSV export works', csv.status === 200 && csvText.includes('ref,date,time') && csvText.includes('MD-'));
t('CSV requires auth', (await fetch(BASE + '/api/staff/reports.csv')).status === 401);

// admin doctor management
const newDoc = await post('/api/admin/doctors', { name: 'د. تجريبي جديد', specialtyId: 1, slotMin: 30, priceNew: 300, priceFollowup: 150 }, adminTok);
t('admin adds doctor', newDoc.s === 201);
const ndAv = (await J(`/api/days?doctorId=${newDoc.b.id}`)).b;
t('new doctor gets default schedule', ndAv.some(d => !d.closed));
t('admin toggles doctor off', (await J(`/api/admin/doctors/${newDoc.b.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + adminTok }, body: JSON.stringify({ active: 0 }) })).s === 200);
t('inactive doctor hidden from public', !(await J('/api/doctors')).b.some(d => d.id === newDoc.b.id));
const toff = await post(`/api/admin/doctors/1/timeoff`, { date: openDay.date }, adminTok);
t('time-off recorded with booking warning', toff.s === 200 && toff.b.booked_that_day >= 1);
const avOff = (await J(`/api/availability?doctorId=1&date=${openDay.date}`)).b;
t('time-off closes the day', avOff.closed === true);

console.log(`\nfunctional: ${pass} passed, ${fail} failed`);
if (fails.length) console.log('FAILED:', fails.join(' | '));
srv.kill();
process.exit(fail ? 1 : 0);
