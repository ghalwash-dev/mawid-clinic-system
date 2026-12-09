// Production-mode checks: refuses to boot without ADMIN_PASSWORD; HSTS on; no demo banner; no demo creds.
import { spawn } from 'child_process';
import fs from 'fs';

let pass = 0, fail = 0; const fails = [];
function t(name, cond) { if (cond) { pass++; } else { fail++; fails.push(name); } }

// 1) boot without ADMIN_PASSWORD must fail
const dead = spawn('node', ['server.js'], { cwd: new URL('..', import.meta.url).pathname,
  env: { ...process.env, NODE_ENV: 'production', PORT: '3299', DB_PATH: '/tmp/mawid-test-prod1.db', ADMIN_PASSWORD: '' }, stdio: 'pipe' });
let errOut = '';
dead.stderr.on('data', d => errOut += d);
const code = await new Promise(r => dead.on('exit', r));
t('prod boot without ADMIN_PASSWORD exits non-zero', code !== 0);
t('fatal message explains why', errOut.includes('ADMIN_PASSWORD'));
try { fs.unlinkSync('/tmp/mawid-test-prod1.db'); } catch {}

// 2) boot with ADMIN_PASSWORD works and is strict
const PORT = 3202, BASE = `http://127.0.0.1:${PORT}`;
const DB = '/tmp/mawid-test-prod2.db';
try { fs.unlinkSync(DB); } catch {}
const srv = spawn('node', ['server.js'], { cwd: new URL('..', import.meta.url).pathname,
  env: { ...process.env, NODE_ENV: 'production', PORT, DB_PATH: DB, ADMIN_PASSWORD: 'real-prod-pass', TZ: 'Asia/Riyadh' }, stdio: 'ignore' });
await new Promise(r => setTimeout(r, 1500));

const home = await fetch(BASE + '/');
const html = await home.text();
t('prod boots and serves 200', home.status === 200);
t('HSTS enabled in production', !!home.headers.get('strict-transport-security'));
t('demo banner stays hidden in production (hidden attr)', /id="demoRibbon" hidden/.test(html));
t('demo credentials do NOT work in prod', (await (await fetch(BASE + '/api/staff/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'admin', password: 'demo-admin-2026' }) })).json()).error !== undefined);
const goodLogin = await fetch(BASE + '/api/staff/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'admin', password: 'real-prod-pass' }) });
t('real ADMIN_PASSWORD works in prod', goodLogin.status === 200);
t('settings says not demo', (await (await fetch(BASE + '/api/settings')).json()).demo_mode === '0');
t('no seeded appointments in prod', (await (await fetch(BASE + '/api/staff/today', { headers: { Authorization: 'Bearer ' + (await goodLogin.json()).token } })).json()).stats.total === 0);

srv.kill();
console.log(`\nprod: ${pass} passed, ${fail} failed`);
if (fails.length) console.log('FAILED:', fails.join(' | '));
process.exit(fail ? 1 : 0);
