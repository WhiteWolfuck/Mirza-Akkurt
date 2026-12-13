/* Akkurt QR: kullanıcı paneli */
{
const $ = s => document.querySelector(s);
const { layout, toSVG, toCanvas, esc } = QR;
const tl = n => n.toLocaleString('tr-TR');
const STYLE = { fg: '#0b0d17', bg: '#ffffff', shape: 'square', eye: 'square', logo: null };
const DAY = 864e5;

let me = null, qrs = [], mode = 'login', editing = null, sureDel = null, statId = null, statDays = 30;

/* ---------- sunucu ---------- */
async function call(method, url, body) {
  let r;
  try {
    r = await fetch(url, { method, credentials: 'same-origin',
      headers: method === 'GET' ? {} : { 'Content-Type': 'application/json' },
      body: method === 'GET' ? undefined : JSON.stringify(body || {}) });
  } catch (e) { throw Object.assign(new Error('Sunucuya ulaşılamadı. İnternet bağlantınızı kontrol edin.'), { status: 0 }); }
  let data = null;
  try { data = await r.json(); } catch (e) {}
  if (!r.ok) throw Object.assign(new Error(data?.error || 'Beklenmeyen bir hata oluştu.'), { status: r.status });
  return data;
}

function toast(text) {
  const t = $('#toast');
  t.textContent = text; t.classList.add('on');
  clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), 2200);
}

const short = q => `${me.base}/k/${q.code}`;
const qrSvg = q => toSVG(layout(short(q), STYLE), STYLE);

/* ---------- giriş ---------- */
function setMode(m) {
  mode = m;
  for (const b of $('#authTabs').children) b.setAttribute('aria-pressed', b.dataset.m === m);
  $('#authTitle').textContent = m === 'signup' ? 'Ücretsiz hesap açın' : 'Giriş yapın';
  $('#authBtn').textContent = m === 'signup' ? 'Hesap aç' : 'Giriş yap';
  $('#aPass').autocomplete = m === 'signup' ? 'new-password' : 'current-password';
  $('#authHint').hidden = m !== 'signup';
  $('#authErr').textContent = '';
}

function showAuth(note) {
  me = null;
  $('#boot').hidden = true; $('#app').hidden = true; $('#user').hidden = true; $('#auth').hidden = false;
  const email = new URLSearchParams(location.search).get('email');
  if (email && !$('#aEmail').value) $('#aEmail').value = email;
  setMode(location.hash === '#kayit' ? 'signup' : 'login');
  if (note) $('#authErr').textContent = note;
}

$('#authTabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setMode(b.dataset.m); });
$('#authForm').addEventListener('submit', async e => {
  e.preventDefault();
  const email = $('#aEmail').value.trim(), password = $('#aPass').value, err = $('#authErr');
  if (!$('#aEmail').checkValidity() || !email) { err.textContent = 'Geçerli bir e-posta adresi girin.'; return; }
  if (password.length < 8) { err.textContent = 'Şifre en az 8 karakter olmalı.'; return; }
  $('#authBtn').disabled = true; err.textContent = '';
  try {
    me = await call('POST', mode === 'signup' ? '/api/signup' : '/api/login', { email, password });
    $('#aPass').value = '';
    history.replaceState(null, '', location.pathname);
    showApp();
  } catch (x) { err.textContent = x.message; }
  finally { $('#authBtn').disabled = false; }
});

$('#logout').addEventListener('click', async () => {
  try { await call('POST', '/api/logout'); } catch (e) {}
  qrs = []; statId = null; showAuth();
});

/* ---------- panel ---------- */
async function showApp() {
  $('#boot').hidden = true; $('#auth').hidden = true; $('#app').hidden = false; $('#user').hidden = false;
  $('#userEmail').textContent = me.email;
  drawPlan();
  try { qrs = await call('GET', '/api/qrs'); } catch (e) { if (e.status === 401) return showAuth(); toast(e.message); }
  drawList();
}

function drawPlan() {
  const left = Math.ceil((me.planUntil - Date.now()) / DAY);
  const status = me.active ? `${left} gün kaldı` : 'süresi doldu';
  const use = me.limit === null ? `${tl(me.used)} dinamik QR · sınırsız` : `${tl(me.used)} / ${tl(me.limit)} dinamik QR`;
  const pct = me.limit ? Math.min(100, me.used / me.limit * 100) : 0;
  $('#plan').innerHTML = `<span><b>${esc(me.planName)}</b> · ${status}</span>` +
    (me.limit ? `<span class="meter" aria-hidden="true"><i style="width:${pct}%"></i></span>` : '') +
    `<span>${use}</span><a href="/#fiyatlar">Planı yükselt</a>`;
  $('#expired').hidden = me.active;
  const full = !me.active || (me.limit !== null && me.used >= me.limit);
  $('#newForm button').disabled = full;
  $('#newErr').textContent = !me.active ? 'Planınız etkin olmadığı için yeni dinamik QR oluşturamazsınız.'
    : full ? `Planınızın sınırına ulaştınız (${me.limit}). Daha fazlası için planınızı yükseltin.` : '';
}

function card(q) {
  const ed = editing === q.id, sure = sureDel === q.id;
  const body = ed ? `<div class="pn-edit">
      <div class="field"><label for="eName${q.id}">Ad</label><input id="eName${q.id}" maxlength="80" value="${esc(q.name)}"></div>
      <div class="field"><label for="eTarget${q.id}">Hedef adres</label><input id="eTarget${q.id}" inputmode="url" value="${esc(q.target)}"></div>
      <p class="pn-err" id="eErr${q.id}"></p>
      <div class="row"><button type="button" class="btn ghost sm" data-act="cancel">Vazgeç</button><button type="button" class="btn hot sm" data-act="save">Kaydet</button></div>
    </div>` : `<div class="pn-acts">
      <button type="button" data-act="stats">İstatistik</button>
      <button type="button" data-act="edit">Hedefi değiştir</button>
      <button type="button" data-act="png">PNG</button>
      <button type="button" data-act="svg">SVG</button>
      ${sure ? '<button type="button" data-act="nodel">Vazgeç</button><button type="button" class="danger sure" data-act="del">Evet, sil</button>'
        : '<button type="button" class="danger" data-act="ask">Sil</button>'}
    </div>`;
  return `<article class="pn-card${statId === q.id ? ' sel' : ''}" data-id="${q.id}">
    <div class="pn-qr">${qrSvg(q)}</div>
    <div class="pn-body">
      <h3>${esc(q.name)}</h3>
      <div class="pn-short"><span>${esc(short(q).replace(/^https?:\/\//, ''))}</span><button type="button" class="mini" data-act="copy">Kopyala</button></div>
      <div class="pn-target" title="${esc(q.target)}">→ <a href="${esc(q.target)}" target="_blank" rel="noopener noreferrer">${esc(q.target.replace(/^https?:\/\//, ''))}</a></div>
      <div class="pn-nums"><span><b>${tl(q.total)}</b>tarama</span><span><b>${tl(q.week)}</b>son 7 gün</span></div>
    </div>
    ${body}
  </article>`;
}

function drawList() {
  $('#list').innerHTML = qrs.length ? qrs.map(card).join('')
    : '<div class="pn-empty"><b>Henüz dinamik QR kodunuz yok</b>İlk kodunuzu yukarıdaki formla oluşturun. Hedefini istediğiniz zaman değiştirebilirsiniz.</div>';
  if (editing) $(`#eTarget${editing}`)?.focus();
}

$('#newForm').addEventListener('submit', async e => {
  e.preventDefault();
  const target = $('#nTarget').value.trim(), err = $('#newErr');
  if (!target) { err.textContent = 'Hedef adresi girin.'; $('#nTarget').focus(); return; }
  err.textContent = '';
  try {
    const q = await call('POST', '/api/qrs', { name: $('#nName').value, target });
    qrs.unshift(q); me.used++;
    $('#nName').value = ''; $('#nTarget').value = '';
    drawPlan(); drawList(); toast('QR kodunuz hazır.');
  } catch (x) { if (x.status === 401) return showAuth('Oturumunuzun süresi doldu, tekrar giriş yapın.'); err.textContent = x.message; }
});

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
const fileName = q => (q.name.toLocaleLowerCase('tr-TR').replace(/[^a-z0-9çğıöşü]+/g, '-').replace(/^-|-$/g, '') || 'qr') + '-' + q.code;

$('#list').addEventListener('click', async e => {
  const b = e.target.closest('button[data-act]'); if (!b) return;
  const id = +b.closest('[data-id]').dataset.id, q = qrs.find(x => x.id === id), act = b.dataset.act;
  if (act === 'copy') {
    try { await navigator.clipboard.writeText(short(q)); toast('Kısa link kopyalandı.'); } catch (x) { toast(short(q)); }
  } else if (act === 'png') {
    toCanvas(layout(short(q), STYLE), STYLE, 1024).toBlob(blob => blob && download(blob, fileName(q) + '.png'), 'image/png');
  } else if (act === 'svg') {
    download(new Blob([qrSvg(q)], { type: 'image/svg+xml' }), fileName(q) + '.svg');
  } else if (act === 'edit') { editing = id; sureDel = null; drawList(); }
  else if (act === 'cancel') { editing = null; drawList(); }
  else if (act === 'save') {
    try {
      const r = await call('PATCH', `/api/qrs/${id}`, { name: $(`#eName${id}`).value, target: $(`#eTarget${id}`).value });
      Object.assign(q, r); editing = null; drawList(); toast('Hedef güncellendi. Basılı kod aynı kaldı.');
    } catch (x) { if (x.status === 401) return showAuth(); $(`#eErr${id}`).textContent = x.message; }
  } else if (act === 'ask') { sureDel = id; drawList(); }
  else if (act === 'nodel') { sureDel = null; drawList(); }
  else if (act === 'del') {
    try {
      await call('DELETE', `/api/qrs/${id}`);
      qrs = qrs.filter(x => x.id !== id); me.used--; sureDel = null;
      if (statId === id) { statId = null; $('#stats').hidden = true; }
      drawPlan(); drawList(); toast('QR kodu silindi.');
    } catch (x) { toast(x.message); }
  } else if (act === 'stats') { statId = id; drawList(); loadStats(true); }
});

/* ---------- istatistik ---------- */
async function loadStats(scroll) {
  const q = qrs.find(x => x.id === statId); if (!q) return;
  const box = $('#stats');
  let s;
  try { s = await call('GET', `/api/qrs/${q.id}/stats?days=${statDays}`); }
  catch (x) { toast(x.message); return; }
  const max = Math.max(1, ...s.days.map(d => d.n)), hmax = Math.max(1, ...s.hours);
  const pct = rows => { const t = rows.reduce((a, r) => a + r[1], 0) || 1; return rows.map(([k, n]) => [k, Math.round(n / t * 100)]); };
  const hrows = rows => rows.length ? pct(rows).map(([k, v]) =>
    `<div class="hrow"><span title="${esc(k)}">${esc(k)}</span><span class="t"><i style="width:${v}%"></i></span><em>%${v}</em></div>`).join('')
    : '<p class="pn-none">Henüz tarama yok.</p>';
  const fmt = d => new Date(d + 'T12:00:00').toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
  box.innerHTML = `
    <div class="pn-stats-head">
      <div><small>${esc(q.name)} · son ${statDays} gün</small><h2>${tl(s.total)} tarama</h2></div>
      <div class="row">
        <div class="seg" id="range">${[7, 30, 90].map(d => `<button type="button" data-d="${d}" aria-pressed="${d === statDays}">${d} gün</button>`).join('')}</div>
        <button type="button" class="close" id="closeStats">Kapat</button>
      </div>
    </div>
    <div>
      <div class="pn-daybars" style="grid-template-columns:repeat(${s.days.length},minmax(0,1fr))">${s.days.map(d =>
        `<div class="${d.n ? '' : 'z'}" style="height:${d.n / max * 100}%" title="${fmt(d.date)}: ${d.n} tarama"></div>`).join('')}</div>
      <div class="pn-axis"><span>${fmt(s.days[0].date)}</span><span>${fmt(s.days[s.days.length - 1].date)}</span></div>
    </div>
    <div class="pn-cols">
      <div><h3>Cihaz</h3>${hrows(s.devices)}</div>
      <div><h3>Şehir</h3>${hrows(s.cities)}</div>
      <div><h3>Saat</h3><div class="pn-hours">${s.hours.map((n, h) => `<div style="height:${n / hmax * 100}%" title="${h}:00 · ${n} tarama"></div>`).join('')}</div>
        <div class="pn-axis"><span>00</span><span>12</span><span>23</span></div></div>
    </div>`;
  box.hidden = false;
  if (scroll) box.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
}

$('#stats').addEventListener('click', e => {
  const r = e.target.closest('#range button');
  if (r) { statDays = +r.dataset.d; loadStats(false); return; }
  if (e.target.closest('#closeStats')) { statId = null; $('#stats').hidden = true; drawList(); }
});

/* ---------- başlangıç ---------- */
(async () => {
  try { me = await call('GET', '/api/me'); showApp(); }
  catch (e) { showAuth(e.status === 401 ? '' : e.status === 0 ? 'Sunucuya ulaşılamadı. Panel, Akkurt QR sunucusu (npm start) ile çalışır.' : e.message); }
})();
addEventListener('hashchange', () => { if (!me) setMode(location.hash === '#kayit' ? 'signup' : 'login'); });
}
