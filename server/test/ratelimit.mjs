// Ограничение частоты. Против сервера с включённым лимитом: npx wrangler dev --var RATE_LIMIT:on (свежая база), затем node test/ratelimit.mjs
const API = 'http://localhost:8787';
const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exitCode = 1; } else console.log('ok  ', m); };
const count = async (n, f) => { const c = {}; for (let i = 0; i < n; i++) { const s = (await f()).status; c[s] = (c[s] || 0) + 1; } return c; };
let c = await count(110, () => fetch(API + '/transfer/AAAA-BBBB'));
ok(c[404] === 100 && c[429] === 10, 'перебор кодов переноса: 100 попыток за 10 минут, дальше 429 ' + JSON.stringify(c));
ok((await fetch(API + '/invites/xxxxxxxx')).status === 429, 'приглашения — тот же счётчик');
const g = await fetch(API + '/auth/google', { method: 'POST', redirect: 'manual', body: new URLSearchParams({ credential: 'x' }) });
ok(g.status === 303 && g.headers.get('location').endsWith('#loginError=1'), 'вход при превышении — обратно в приложение с ошибкой входа');
const r = await fetch(API + '/transfer/AAAA-BBBB', { headers: { Origin: 'https://apstudiomobile.pl' } });
ok(r.status === 429 && r.headers.get('access-control-allow-origin') === 'https://apstudiomobile.pl', '429 видно приложению (CORS)');
ok((await fetch(API + '/transfer/AAAA-BBBB', { headers: { 'CF-Connecting-IP': '9.9.9.9' } })).status === 404, 'другой IP не затронут');
c = await count(330, () => fetch(API + '/health', { headers: { 'CF-Connecting-IP': '8.8.8.8' } }));
ok(c[200] === 300 && c[429] === 30, 'общий лимит: 300 в минуту ' + JSON.stringify(c));
