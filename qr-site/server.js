'use strict';
// Akkurt QR sunucusu: siteyi sunar, hesapları ve dinamik QR yönlendirmelerini yönetir.
// Çalıştırma: npm start   (ayarlar için README.md)
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { open, hashPass, checkPass, PLANS, DAY } = require('./db');

const PUBLIC = path.join(__dirname, 'public');
const SESSION_DAYS = 30;
const CODE_ABC = 'abcdefghjkmnpqrstuvwxyz23456789'; // karışan harfler (i, l, o, 0, 1) yok
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.json': 'application/json', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml'
};

function createServer(opts = {}) {
  const env = process.env;
  const port = +(opts.port ?? env.PORT ?? 3000);
  const cfg = {
    port,
    dbFile: opts.dbFile ?? env.DB_FILE ?? path.join(__dirname, 'data', 'qr.db'),
    base: (opts.base ?? env.BASE_URL ?? `http://localhost:${port}`).replace(/\/+$/, ''),
    trustProxy: opts.trustProxy ?? env.TRUST_PROXY === '1',
    cityHeader: (opts.cityHeader ?? env.CITY_HEADER ?? 'cf-ipcity').toLowerCase(),
    tzOffset: +(opts.tzOffset ?? env.TZ_OFFSET_MIN ?? 180) * 6e4, // Türkiye: UTC+3
    trialDays: +(opts.trialDays ?? env.TRIAL_DAYS ?? 14)
  };
  const secure = cfg.base.startsWith('https://');
  const db = open(cfg.dbFile);

  const q = {
    userByEmail: db.prepare('SELECT * FROM users WHERE email = ?'),
    addUser: db.prepare('INSERT INTO users (email, pass, plan, plan_until, created) VALUES (?, ?, ?, ?, ?)'),
    addSession: db.prepare('INSERT INTO sessions (token, user_id, expires) VALUES (?, ?, ?)'),
    session: db.prepare('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires > ?'),
    dropSession: db.prepare('DELETE FROM sessions WHERE token = ?'),
    dropExpired: db.prepare('DELETE FROM sessions WHERE expires < ?'),
    countQrs: db.prepare('SELECT COUNT(*) AS n FROM qrs WHERE user_id = ?'),
    listQrs: db.prepare(`SELECT q.id, q.code, q.name, q.target, q.created, q.updated,
      (SELECT COUNT(*) FROM scans s WHERE s.qr_id = q.id) AS total,
      (SELECT COUNT(*) FROM scans s WHERE s.qr_id = q.id AND s.ts >= ?) AS week
      FROM qrs q WHERE q.user_id = ? ORDER BY q.id DESC`),
    qr: db.prepare('SELECT id, code, name, target, created, updated FROM qrs WHERE id = ? AND user_id = ?'),
    codeTaken: db.prepare('SELECT 1 FROM qrs WHERE code = ?'),
    addQr: db.prepare('INSERT INTO qrs (user_id, code, name, target, created, updated) VALUES (?, ?, ?, ?, ?, ?)'),
    editQr: db.prepare('UPDATE qrs SET name = ?, target = ?, updated = ? WHERE id = ? AND user_id = ?'),
    dropQr: db.prepare('DELETE FROM qrs WHERE id = ? AND user_id = ?'),
    resolve: db.prepare('SELECT q.id, q.target, u.plan_until FROM qrs q JOIN users u ON u.id = q.user_id WHERE q.code = ?'),
    addScan: db.prepare('INSERT INTO scans (qr_id, ts, device, city) VALUES (?, ?, ?, ?)'),
    days: db.prepare('SELECT CAST((ts + ?) / 86400000 AS INTEGER) AS d, COUNT(*) AS n FROM scans WHERE qr_id = ? AND ts >= ? GROUP BY d'),
    devices: db.prepare('SELECT device AS k, COUNT(*) AS n FROM scans WHERE qr_id = ? AND ts >= ? GROUP BY device ORDER BY n DESC'),
    cities: db.prepare("SELECT COALESCE(city, 'Bilinmiyor') AS k, COUNT(*) AS n FROM scans WHERE qr_id = ? AND ts >= ? GROUP BY k ORDER BY n DESC LIMIT 8"),
    hours: db.prepare('SELECT CAST((ts + ?) / 3600000 AS INTEGER) % 24 AS h, COUNT(*) AS n FROM scans WHERE qr_id = ? AND ts >= ? GROUP BY h')
  };

  /* ---------- yardımcılar ---------- */
  const headers = extra => ({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Frame-Options': 'DENY',
    'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
    ...(secure ? { 'Strict-Transport-Security': 'max-age=15552000' } : {}),
    ...extra
  });
  const json = (res, status, body, extra = {}) => {
    res.writeHead(status, headers({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra }));
    res.end(JSON.stringify(body));
  };
  const fail = (res, status, error) => json(res, status, { error });
  const page = (res, status, title, text) => {
    res.writeHead(status, headers({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }));
    res.end(`<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#1f3cff;color:#fff;font:17px/1.55 system-ui,sans-serif;padding:24px;box-sizing:border-box}main{max-width:440px}h1{font-size:30px;line-height:1.1;margin:0 0 12px}a{color:#fff;font-weight:600}</style>
</head><body><main><h1>${title}</h1><p>${text}</p><p><a href="/">Akkurt QR ana sayfası</a></p></main></body></html>`);
  };
  const ip = req => (cfg.trustProxy && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress || '';
  const host = req => (cfg.trustProxy && req.headers['x-forwarded-host']) || req.headers.host || '';
  const cookie = (req, name) => {
    for (const part of String(req.headers.cookie || '').split(';')) {
      const i = part.indexOf('=');
      if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
    }
    return null;
  };
  const sha = s => crypto.createHash('sha256').update(s).digest('hex');
  const sessionCookie = (token, maxAge) => `sid=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;

  function readJson(req) {
    return new Promise((resolve, reject) => {
      let size = 0, over = false; const parts = [];
      req.on('data', c => {
        size += c.length;
        if (over) return; // fazlası okunup atılır
        if (size > 16384) { over = true; parts.length = 0; reject(Object.assign(new Error('büyük'), { status: 413 })); } else parts.push(c);
      });
      req.on('end', () => {
        if (over) return;
        if (!size) return resolve({});
        try { const v = JSON.parse(Buffer.concat(parts).toString('utf8')); if (v && typeof v === 'object' && !Array.isArray(v)) resolve(v); else throw 0; }
        catch { reject(Object.assign(new Error('json'), { status: 400 })); }
      });
      req.on('error', reject);
    });
  }

  // Giriş ve kayıt için IP başına 15 dakikada 20 deneme.
  const hits = new Map();
  const limited = req => {
    const k = ip(req), now = Date.now(), h = hits.get(k);
    if (!h || h.reset < now) { hits.set(k, { n: 1, reset: now + 9e5 }); if (hits.size > 5e4) hits.clear(); return false; }
    return ++h.n > 20;
  };

  const auth = req => {
    const t = cookie(req, 'sid');
    return t ? q.session.get(sha(t), Date.now()) : null;
  };
  const startSession = (res, userId, status, body) => {
    const token = crypto.randomBytes(32).toString('base64url');
    q.addSession.run(sha(token), userId, Date.now() + SESSION_DAYS * DAY);
    json(res, status, body, { 'Set-Cookie': sessionCookie(token, SESSION_DAYS * 86400) });
  };
  const me = u => {
    const plan = PLANS[u.plan] || PLANS.trial;
    return { email: u.email, plan: u.plan, planName: plan.name, planUntil: u.plan_until, active: u.plan_until > Date.now(),
      limit: plan.limit, used: q.countQrs.get(u.id).n, base: cfg.base };
  };

  const cleanEmail = e => String(e || '').trim().toLowerCase();
  const validEmail = e => e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
  function cleanTarget(t) {
    t = String(t || '').trim();
    if (!t) return { error: 'Hedef adres boş olamaz.' };
    if (!/^[a-z][\w+.-]*:/i.test(t)) t = 'https://' + t;
    let u;
    try { u = new URL(t); } catch { return { error: 'Geçerli bir web adresi girin.' }; }
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return { error: 'Yalnızca http ve https adresleri kullanılabilir.' };
    if (u.href.length > 2000) return { error: 'Adres çok uzun.' };
    if (u.host === new URL(cfg.base).host && u.pathname.startsWith('/k/')) return { error: 'Bir dinamik QR başka bir dinamik QR’a yönlenemez.' };
    return { value: u.href };
  }
  const cleanName = n => String(n || '').trim().slice(0, 80);
  function newCode() {
    for (;;) {
      let c = '';
      for (let i = 0; i < 6; i++) c += CODE_ABC[crypto.randomInt(CODE_ABC.length)];
      if (!q.codeTaken.get(c)) return c;
    }
  }
  const device = ua => /iPhone|iPad|iPod/i.test(ua) ? 'iPhone / iPad' : /Android/i.test(ua) ? 'Android'
    : /Windows|Macintosh|Linux|CrOS/i.test(ua) ? 'Bilgisayar' : 'Diğer';
  function city(req) {
    let c = req.headers[cfg.cityHeader];
    if (!c) return null;
    try { c = decodeURIComponent(c); } catch {}
    c = c.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 60);
    return c || null;
  }

  /* ---------- dinamik QR yönlendirmesi ---------- */
  function redirect(req, res, code) {
    if (!/^[a-z0-9]{4,16}$/.test(code)) return page(res, 404, 'QR kodu bulunamadı', 'Bu bağlantıya ait bir QR kodu yok. Kodu basılı olarak aldıysanız işletmeye haber verebilirsiniz.');
    const row = q.resolve.get(code);
    if (!row) return page(res, 404, 'QR kodu bulunamadı', 'Bu bağlantıya ait bir QR kodu yok ya da kodun sahibi onu silmiş.');
    if (row.plan_until <= Date.now()) return page(res, 410, 'Bu QR kodu şu an etkin değil', 'Kodun sahibi planını yenilediğinde aynı kod yeniden çalışacak.');
    // Kişiyi tanımlayan veri (IP, tam konum) saklanmaz; yalnızca zaman, cihaz türü ve şehir.
    if (req.method === 'GET') q.addScan.run(row.id, Date.now(), device(String(req.headers['user-agent'] || '')), city(req));
    res.writeHead(302, headers({ Location: row.target, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }));
    res.end();
  }

  /* ---------- API ---------- */
  async function api(req, res, url) {
    const m = req.method, p = url.pathname;
    if (m !== 'GET') {
      // CSRF koruması: yalnızca aynı siteden gelen JSON istekleri.
      if (!String(req.headers['content-type'] || '').startsWith('application/json')) return fail(res, 415, 'İstek JSON olmalı.');
      const origin = req.headers.origin;
      if (origin) { let oh = ''; try { oh = new URL(origin).host; } catch {} if (oh !== host(req)) return fail(res, 403, 'Bu istek başka bir siteden geldi.'); }
    }
    const body = m === 'POST' || m === 'PATCH' ? await readJson(req) : {};

    if (p === '/api/signup' && m === 'POST') {
      if (limited(req)) return fail(res, 429, 'Çok fazla deneme. 15 dakika sonra tekrar deneyin.');
      const email = cleanEmail(body.email), pw = String(body.password || '');
      if (!validEmail(email)) return fail(res, 400, 'Geçerli bir e-posta adresi girin.');
      if (pw.length < 8 || pw.length > 200) return fail(res, 400, 'Şifre en az 8 karakter olmalı.');
      if (q.userByEmail.get(email)) return fail(res, 409, 'Bu e-posta ile zaten bir hesap var. Giriş yapın.');
      const now = Date.now();
      const { lastInsertRowid } = q.addUser.run(email, await hashPass(pw), 'trial', now + cfg.trialDays * DAY, now);
      return startSession(res, Number(lastInsertRowid), 201, me(q.userByEmail.get(email)));
    }
    if (p === '/api/login' && m === 'POST') {
      if (limited(req)) return fail(res, 429, 'Çok fazla deneme. 15 dakika sonra tekrar deneyin.');
      const u = q.userByEmail.get(cleanEmail(body.email));
      const ok = await checkPass(String(body.password || ''), u ? u.pass : 'scrypt$00$' + '0'.repeat(128));
      if (!u || !ok) return fail(res, 401, 'E-posta ya da şifre hatalı.');
      q.dropExpired.run(Date.now());
      return startSession(res, u.id, 200, me(u));
    }
    if (p === '/api/logout' && m === 'POST') {
      const t = cookie(req, 'sid'); if (t) q.dropSession.run(sha(t));
      return json(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie('', 0) });
    }

    const u = auth(req);
    if (!u) return fail(res, 401, 'Oturum açmanız gerekiyor.');

    if (p === '/api/me' && m === 'GET') return json(res, 200, me(u));
    if (p === '/api/qrs' && m === 'GET') return json(res, 200, q.listQrs.all(Date.now() - 7 * DAY, u.id));
    if (p === '/api/qrs' && m === 'POST') {
      const info = me(u);
      if (!info.active) return fail(res, 403, 'Planınız etkin değil; yeni dinamik QR oluşturmak için planınızı yenileyin.');
      if (info.limit !== null && info.used >= info.limit) return fail(res, 403, `Planınızın dinamik QR sınırına ulaştınız (${info.limit}).`);
      const t = cleanTarget(body.target); if (t.error) return fail(res, 400, t.error);
      const name = cleanName(body.name) || 'Adsız QR', now = Date.now();
      const { lastInsertRowid } = q.addQr.run(u.id, newCode(), name, t.value, now, now);
      return json(res, 201, { ...q.qr.get(Number(lastInsertRowid), u.id), total: 0, week: 0 });
    }

    const mm = p.match(/^\/api\/qrs\/(\d+)(\/stats)?$/);
    if (mm) {
      const id = +mm[1], row = q.qr.get(id, u.id);
      if (!row) return fail(res, 404, 'QR kodu bulunamadı.');
      if (mm[2] && m === 'GET') return json(res, 200, stats(id, Math.min(365, Math.max(1, +url.searchParams.get('days') || 30))));
      if (mm[2]) return fail(res, 405, 'Desteklenmeyen istek.');
      if (m === 'PATCH') {
        let name = row.name, target = row.target;
        if ('name' in body) name = cleanName(body.name) || row.name;
        if ('target' in body) { const t = cleanTarget(body.target); if (t.error) return fail(res, 400, t.error); target = t.value; }
        q.editQr.run(name, target, Date.now(), id, u.id);
        return json(res, 200, q.qr.get(id, u.id));
      }
      if (m === 'DELETE') { q.dropQr.run(id, u.id); return json(res, 200, { ok: true }); }
      if (m === 'GET') return json(res, 200, row);
    }
    return fail(res, 404, 'Böyle bir API yok.');
  }

  function stats(id, days) {
    const off = cfg.tzOffset, today = Math.floor((Date.now() + off) / DAY), first = today - days + 1, since = first * DAY - off;
    const byDay = new Map(q.days.all(off, id, since).map(r => [r.d, r.n]));
    const daily = Array.from({ length: days }, (_, i) => ({ date: new Date((first + i) * DAY).toISOString().slice(0, 10), n: byDay.get(first + i) || 0 }));
    const hours = Array(24).fill(0);
    for (const r of q.hours.all(off, id, since)) hours[r.h] = r.n;
    return { days: daily, total: daily.reduce((a, d) => a + d.n, 0), devices: q.devices.all(id, since).map(r => [r.k, r.n]),
      cities: q.cities.all(id, since).map(r => [r.k, r.n]), hours };
  }

  /* ---------- statik dosyalar ---------- */
  function serveStatic(req, res, pathname) {
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, headers({ Allow: 'GET, HEAD' })); return res.end(); }
    let rel;
    try { rel = decodeURIComponent(pathname); } catch { rel = null; }
    if (rel && rel.endsWith('/')) rel += 'index.html';
    if (rel && !path.extname(rel) && fs.existsSync(path.join(PUBLIC, rel + '.html'))) rel += '.html'; // /panel → panel.html
    const file = rel && path.join(PUBLIC, path.normalize(rel));
    if (!file || !file.startsWith(PUBLIC + path.sep) || file.split(path.sep).some(s => s.startsWith('.'))) return page(res, 404, 'Sayfa bulunamadı', 'Aradığınız sayfa yok.');
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) return page(res, 404, 'Sayfa bulunamadı', 'Aradığınız sayfa yok.');
      const ext = path.extname(file);
      res.writeHead(200, headers({ 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Content-Length': st.size,
        'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600' }));
      if (req.method === 'HEAD') return res.end();
      fs.createReadStream(file).pipe(res);
    });
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://x');
      if (url.pathname.startsWith('/k/')) return redirect(req, res, url.pathname.slice(3));
      if (url.pathname.startsWith('/api/')) return await api(req, res, url);
      serveStatic(req, res, url.pathname);
    } catch (e) {
      if (res.headersSent) return res.destroy();
      if (e.status === 413) return json(res, 413, { error: 'İstek çok büyük.' }, { Connection: 'close' });
      if (e.status) return fail(res, e.status, 'İstek okunamadı.');
      console.error(e);
      fail(res, 500, 'Sunucuda bir hata oluştu.');
    }
  });
  server.on('close', () => db.close());
  return { server, db, cfg };
}

if (require.main === module) {
  const { server, cfg } = createServer();
  server.listen(cfg.port, () => console.log(`Akkurt QR çalışıyor: http://localhost:${cfg.port}  (kısa linkler: ${cfg.base}/k/...)`));
}

module.exports = { createServer };
