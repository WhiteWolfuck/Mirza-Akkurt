'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('../server');

let srv, base;
test.before(async () => {
  const s = createServer({ dbFile: ':memory:', base: 'https://qr.example.test', port: 0 });
  srv = s;
  await new Promise(r => s.server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${s.server.address().port}`;
});
test.after(() => new Promise(r => srv.server.close(r)));

// Basit istemci: çerezi saklar.
function client() {
  let cookie = '';
  return async (method, path, body, extra = {}) => {
    const read = method === 'GET' || method === 'HEAD';
    const res = await fetch(base + path, {
      method, redirect: 'manual',
      headers: { ...(read ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}), ...extra },
      body: read ? undefined : JSON.stringify(body ?? {})
    });
    const set = res.headers.getSetCookie();
    if (set.length) cookie = set[0].split(';')[0];
    const type = res.headers.get('content-type') || '';
    return { status: res.status, headers: res.headers, body: type.includes('json') ? await res.json() : await res.text() };
  };
}

test('kayıt, oturum ve plan bilgisi', async () => {
  const c = client();
  assert.equal((await c('GET', '/api/me')).status, 401);
  assert.equal((await c('POST', '/api/signup', { email: 'yok', password: '12345678' })).status, 400);
  assert.equal((await c('POST', '/api/signup', { email: 'a@b.co', password: 'kisa' })).status, 400);
  const r = await c('POST', '/api/signup', { email: ' Ayse@Ornek.com ', password: 'gizli-sifre' });
  assert.equal(r.status, 201);
  assert.equal(r.body.email, 'ayse@ornek.com');
  assert.equal(r.body.plan, 'trial');
  assert.equal(r.body.active, true);
  assert.equal(r.body.base, 'https://qr.example.test');
  assert.match(r.headers.get('set-cookie'), /HttpOnly; SameSite=Lax; Max-Age=\d+; Secure/);
  assert.equal((await c('GET', '/api/me')).body.email, 'ayse@ornek.com');
  assert.equal((await c('POST', '/api/signup', { email: 'ayse@ornek.com', password: 'baska-sifre' })).status, 409);
  await c('POST', '/api/logout');
  assert.equal((await c('GET', '/api/me')).status, 401);
  assert.equal((await c('POST', '/api/login', { email: 'ayse@ornek.com', password: 'yanlis-sifre' })).status, 401);
  assert.equal((await c('POST', '/api/login', { email: 'yok@ornek.com', password: 'gizli-sifre' })).status, 401);
  assert.equal((await c('POST', '/api/login', { email: 'AYSE@ornek.com', password: 'gizli-sifre' })).status, 200);
  assert.equal((await c('GET', '/api/me')).status, 200);
});

test('dinamik QR: oluştur, yönlendir, hedef değiştir, istatistik, sil', async () => {
  const c = client();
  await c('POST', '/api/signup', { email: 'kafe@ornek.com', password: 'gizli-sifre' });
  assert.equal((await c('POST', '/api/qrs', { name: 'x', target: 'javascript:alert(1)' })).status, 400);
  assert.equal((await c('POST', '/api/qrs', { name: 'x', target: 'https://qr.example.test/k/abcd' })).status, 400);
  const made = await c('POST', '/api/qrs', { name: 'Masa menüsü', target: 'ornek-kafe.com/menu' });
  assert.equal(made.status, 201);
  assert.equal(made.body.target, 'https://ornek-kafe.com/menu');
  assert.match(made.body.code, /^[a-z2-9]{6}$/);
  const { id, code } = made.body;

  const anon = client();
  const go = await anon('GET', `/k/${code}`, undefined, { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)', 'CF-IPCity': encodeURIComponent('İzmir') });
  assert.equal(go.status, 302);
  assert.equal(go.headers.get('location'), 'https://ornek-kafe.com/menu');
  assert.equal(go.headers.get('cache-control'), 'no-store');
  await anon('GET', `/k/${code}`, undefined, { 'User-Agent': 'Mozilla/5.0 (Linux; Android 14)' });
  await anon('HEAD', `/k/${code}`);

  const edit = await c('PATCH', `/api/qrs/${id}`, { target: 'https://ornek-kafe.com/yaz-menusu' });
  assert.equal(edit.status, 200);
  assert.equal((await anon('GET', `/k/${code}`)).headers.get('location'), 'https://ornek-kafe.com/yaz-menusu');

  const list = await c('GET', '/api/qrs');
  assert.equal(list.body[0].total, 3); // HEAD sayılmaz
  assert.equal(list.body[0].week, 3);

  const st = await c('GET', `/api/qrs/${id}/stats?days=7`);
  assert.equal(st.status, 200);
  assert.equal(st.body.days.length, 7);
  assert.equal(st.body.total, 3);
  assert.equal(st.body.days[6].n, 3);
  assert.deepEqual(Object.fromEntries(st.body.devices), { 'iPhone / iPad': 1, Android: 1, 'Diğer': 1 });
  assert.deepEqual(Object.fromEntries(st.body.cities), { 'İzmir': 1, Bilinmiyor: 2 });
  assert.equal(st.body.hours.reduce((a, b) => a + b, 0), 3);

  // Başka kullanıcı bu QR'a dokunamaz.
  const other = client();
  await other('POST', '/api/signup', { email: 'baska@ornek.com', password: 'gizli-sifre' });
  assert.equal((await other('PATCH', `/api/qrs/${id}`, { target: 'https://kotu.example' })).status, 404);
  assert.equal((await other('GET', `/api/qrs/${id}/stats`)).status, 404);
  assert.equal((await other('DELETE', `/api/qrs/${id}`)).status, 404);

  assert.equal((await c('DELETE', `/api/qrs/${id}`)).status, 200);
  assert.equal((await anon('GET', `/k/${code}`)).status, 404);
});

test('plan süresi bitince kod durur, yenilenince aynı kod çalışır', async () => {
  const c = client();
  await c('POST', '/api/signup', { email: 'sure@ornek.com', password: 'gizli-sifre' });
  const { code } = (await c('POST', '/api/qrs', { name: 'Kampanya', target: 'https://ornek.com/kampanya' })).body;
  srv.db.prepare('UPDATE users SET plan_until = ? WHERE email = ?').run(Date.now() - 1000, 'sure@ornek.com');
  const anon = client();
  assert.equal((await anon('GET', `/k/${code}`)).status, 410);
  assert.equal((await c('GET', '/api/me')).body.active, false);
  assert.equal((await c('POST', '/api/qrs', { name: 'Yeni', target: 'https://ornek.com' })).status, 403);
  srv.db.prepare("UPDATE users SET plan = 'start', plan_until = ? WHERE email = ?").run(Date.now() + 864e5, 'sure@ornek.com');
  assert.equal((await anon('GET', `/k/${code}`)).status, 302);
});

test('plan sınırı uygulanır', async () => {
  const c = client();
  await c('POST', '/api/signup', { email: 'sinir@ornek.com', password: 'gizli-sifre' });
  srv.db.prepare("UPDATE users SET plan = 'start' WHERE email = ?").run('sinir@ornek.com');
  for (let i = 0; i < 10; i++) assert.equal((await c('POST', '/api/qrs', { name: `Masa ${i}`, target: 'https://ornek.com' })).status, 201);
  const r = await c('POST', '/api/qrs', { name: 'Fazla', target: 'https://ornek.com' });
  assert.equal(r.status, 403);
  assert.match(r.body.error, /sınır/);
});

test('güvenlik: CSRF, dosya yolu, bilinmeyen kod', async () => {
  const c = client();
  await c('POST', '/api/signup', { email: 'guvenlik@ornek.com', password: 'gizli-sifre' });
  // JSON olmayan istek reddedilir (form ile CSRF denemesi).
  const form = await fetch(base + '/api/qrs', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'target=https://kotu.example' });
  assert.equal(form.status, 415);
  // Başka siteden gelen istek reddedilir.
  assert.equal((await c('POST', '/api/qrs', { target: 'https://ornek.com' }, { Origin: 'https://kotu.example' })).status, 403);
  // Sunucu kodu ve veritabanı dışarı verilmez.
  for (const p of ['/../server.js', '/%2e%2e/server.js', '/..%2fdb.js', '/.env', '/data/qr.db'])
    assert.equal((await fetch(base + p)).status, 404, p);
  assert.equal((await fetch(base + '/k/YOKBOYLE')).status, 404);
  assert.equal((await fetch(base + '/k/zzzzzz')).status, 404);
  const home = await fetch(base + '/');
  assert.equal(home.status, 200);
  assert.match(home.headers.get('content-security-policy'), /script-src 'self'/);
  assert.equal((await fetch(base + '/panel')).status, 200);
  const big = await c('POST', '/api/qrs', { name: 'x'.repeat(20000), target: 'https://ornek.com' });
  assert.equal(big.status, 413);
});

test('istatistik günleri Türkiye saatine göre ayrılır', async () => {
  const c = client();
  await c('POST', '/api/signup', { email: 'saat@ornek.com', password: 'gizli-sifre' });
  const { id } = (await c('POST', '/api/qrs', { name: 'Saat', target: 'https://ornek.com' })).body;
  const off = 3 * 36e5, DAY = 864e5;
  const midnight = Math.floor((Date.now() + off) / DAY) * DAY - off; // bugün 00:00 (TSİ)
  const add = srv.db.prepare("INSERT INTO scans (qr_id, ts, device) VALUES (?, ?, 'Android')");
  add.run(id, midnight + 30 * 6e4);     // bugün 00:30
  add.run(id, midnight - 30 * 6e4);     // dün 23:30
  add.run(id, midnight - 30 * 6e4 + 1);
  const st = (await c('GET', `/api/qrs/${id}/stats?days=2`)).body;
  assert.deepEqual(st.days.map(d => d.n), [2, 1]);
  assert.equal(st.hours[0], 1);
  assert.equal(st.hours[23], 2);
});
