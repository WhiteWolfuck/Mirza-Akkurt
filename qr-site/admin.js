'use strict';
// Yönetim komutları (ödeme entegrasyonu gelene kadar planları elle açmak için).
//   node admin.js users
//   node admin.js plan <e-posta> <trial|start|pro|biz> <gün>
const path = require('node:path');
const { open, PLANS, DAY } = require('./db');

const db = open(process.env.DB_FILE || path.join(__dirname, 'data', 'qr.db'));
const [cmd, email, plan, days] = process.argv.slice(2);
const date = ms => new Date(ms).toLocaleDateString('tr-TR');

if (cmd === 'users') {
  const rows = db.prepare('SELECT u.email, u.plan, u.plan_until, u.created, (SELECT COUNT(*) FROM qrs WHERE user_id = u.id) AS qrs FROM users u ORDER BY u.id').all();
  for (const r of rows) console.log(`${r.email}\t${PLANS[r.plan]?.name || r.plan}\t${r.plan_until > Date.now() ? 'etkin' : 'bitti'} (${date(r.plan_until)})\t${r.qrs} QR`);
  if (!rows.length) console.log('Henüz kullanıcı yok.');
} else if (cmd === 'plan' && email && PLANS[plan] && +days > 0) {
  const until = Date.now() + +days * DAY;
  const r = db.prepare('UPDATE users SET plan = ?, plan_until = ? WHERE email = ?').run(plan, until, email.trim().toLowerCase());
  console.log(r.changes ? `${email}: ${PLANS[plan].name}, ${date(until)} tarihine kadar.` : `Kullanıcı bulunamadı: ${email}`);
  process.exitCode = r.changes ? 0 : 1;
} else {
  console.log('Kullanım:\n  node admin.js users\n  node admin.js plan <e-posta> <trial|start|pro|biz> <gün>');
  process.exitCode = 1;
}
db.close();
