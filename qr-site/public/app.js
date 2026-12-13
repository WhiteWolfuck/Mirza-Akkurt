/* Akkurt QR: satış sitesi betiği */
{
const STORE = 'akq-gen-v1';
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const tl = n => n.toLocaleString('tr-TR');

const { layout, toSVG, toCanvas } = QR;

/* ---------- Oluşturucu ---------- */
const TYPES = [
  { id: 'url', label: 'Link', fields: [
    { k: 'url', label: 'Web adresi', v: 'https://ornek-kafe.com/menu', mode: 'url' }],
    data: f => /^[a-z][\w+.-]*:/i.test(f.url) ? f.url : 'https://' + f.url },
  { id: 'wa', label: 'WhatsApp', fields: [
    { k: 'tel', label: 'Telefon (ülke koduyla)', v: '90 555 123 45 67', mode: 'tel' },
    { k: 'msg', label: 'Hazır mesaj', v: 'Merhaba, rezervasyon yapmak istiyorum.', area: 1 }],
    data: f => 'https://wa.me/' + f.tel.replace(/\D/g, '') + (f.msg ? '?text=' + encodeURIComponent(f.msg) : '') },
  { id: 'wifi', label: 'Wi-Fi', fields: [
    { k: 'ssid', label: 'Ağ adı', v: 'Kafe_Misafir' },
    { k: 'pass', label: 'Şifre', v: 'kahve2026' },
    { k: 'enc', label: 'Güvenlik', v: 'WPA', opts: [['WPA', 'WPA / WPA2'], ['WEP', 'WEP'], ['nopass', 'Şifresiz']] }],
    data: f => { const e = s => s.replace(/([\\;,:"])/g, '\\$1');
      return f.enc === 'nopass' ? `WIFI:T:nopass;S:${e(f.ssid)};;` : `WIFI:T:${f.enc};S:${e(f.ssid)};P:${e(f.pass)};;`; } },
  { id: 'vcard', label: 'Kartvizit', fields: [
    { k: 'name', label: 'Ad soyad', v: 'Ayşe Yılmaz' },
    { k: 'org', label: 'Şirket', v: 'Örnek Ajans' },
    { k: 'tel', label: 'Telefon', v: '+90 555 123 45 67', mode: 'tel' },
    { k: 'mail', label: 'E-posta', v: 'ayse@ornek.com', mode: 'email' }],
    data: f => { const e = s => s.replace(/([\\,;])/g, '\\$1'), p = f.name.trim().split(/\s+/), last = p.length > 1 ? p.pop() : '';
      return ['BEGIN:VCARD', 'VERSION:3.0', `N:${e(last)};${e(p.join(' '))};;;`, `FN:${e(f.name)}`, f.org && `ORG:${e(f.org)}`,
        f.tel && `TEL;TYPE=CELL:${f.tel}`, f.mail && `EMAIL:${f.mail}`, 'END:VCARD'].filter(Boolean).join('\n'); } },
  { id: 'text', label: 'Metin', fields: [
    { k: 'text', label: 'Metin', v: 'Bugünün çorbası: mercimek. Afiyet olsun!', area: 1 }],
    data: f => f.text }
];
const FG = ['#0b0d17', '#1f3cff', '#ff5a36', '#0b7a4b', '#7a2bd9'];

let st = { type: 'url', vals: {}, fg: FG[0], bg: '#ffffff', shape: 'square', eye: 'square' };
try { Object.assign(st, JSON.parse(localStorage.getItem(STORE) || '{}')); } catch (e) {}
if (!TYPES.some(t => t.id === st.type)) st.type = 'url';
let logo = null, last = null;
const save = () => { try { localStorage.setItem(STORE, JSON.stringify(st)); } catch (e) {} };
const cur = () => TYPES.find(t => t.id === st.type);

function drawTabs() {
  $('#tabs').innerHTML = TYPES.map(t =>
    `<button type="button" role="tab" id="tab-${t.id}" data-t="${t.id}" aria-selected="${t.id === st.type}">${t.label}</button>`).join('');
}
function drawFields() {
  const t = cur(), vals = st.vals[t.id] || {};
  $('#fields').innerHTML = t.fields.map(f => {
    const id = `f-${t.id}-${f.k}`;
    const ctl = f.opts ? `<select id="${id}" data-k="${f.k}">${f.opts.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select>`
      : f.area ? `<textarea id="${id}" data-k="${f.k}"></textarea>`
      : `<input id="${id}" data-k="${f.k}" type="${f.mode === 'email' ? 'email' : 'text'}"${f.mode ? ` inputmode="${f.mode}"` : ''} autocomplete="off">`;
    return `<div class="field"><label for="${id}">${f.label}</label>${ctl}</div>`;
  }).join('');
  for (const f of t.fields) $(`#f-${t.id}-${f.k}`).value = vals[f.k] ?? f.v;
}
function drawSwatches() {
  $('#swatches').innerHTML = FG.map(c =>
    `<button type="button" data-c="${c}" style="background:${c}" aria-label="Kod rengi ${c}" aria-pressed="${st.fg === c}"></button>`).join('') +
    `<label>Özel <input type="color" id="fgPick" value="${esc(st.fg)}" aria-label="Özel kod rengi"></label>` +
    `<label>Zemin <input type="color" id="bgPick" value="${esc(st.bg)}" aria-label="Zemin rengi"></label>`;
}
function syncSegs() {
  for (const [id, key] of [['#shape', 'shape'], ['#eye', 'eye']])
    for (const b of $(id).children) b.setAttribute('aria-pressed', b.dataset.v === st[key]);
}

function lum(hex) {
  const v = parseInt(hex.slice(1), 16), ch = [v >> 16, v >> 8 & 255, v & 255].map(c => { c /= 255; return c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; });
  return .2126 * ch[0] + .7152 * ch[1] + .0722 * ch[2];
}

function render() {
  const t = cur(), f = {};
  for (const fd of t.fields) f[fd.k] = $(`#f-${t.id}-${fd.k}`).value;
  st.vals[t.id] = f; save();
  const note = $('#note');
  note.className = 'note';
  const main = t.fields[0].k;
  if (!f[main].trim()) { note.textContent = `${t.fields[0].label} alanını doldurun.`; return; }
  const o = { fg: st.fg, bg: st.bg, shape: st.shape, eye: st.eye, logo };
  let L;
  try { L = layout(t.data(f), o); }
  catch (e) { note.className = 'note warn'; note.textContent = 'İçerik bir QR koda sığmayacak kadar uzun. Kısaltın ya da dinamik QR kullanın.'; return; }
  last = { L, o };
  $('#preview').innerHTML = toSVG(L, o);
  const a = lum(st.fg), b = lum(st.bg), ratio = (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
  if (ratio < 3) { note.className = 'note warn'; note.textContent = 'Renk kontrastı düşük; bazı telefonlar bu kodu okuyamayabilir.'; }
  else if (a > b) { note.className = 'note warn'; note.textContent = 'Kod zeminden açık renkli; bazı okuyucular ters renkli kodu okuyamaz.'; }
  else note.textContent = 'Kod hazır. Basmadan önce telefon kameranızla okutup deneyin.';
}

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

$('#tabs').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  st.type = b.dataset.t; drawTabs(); drawFields(); render();
});
$('#tabs').addEventListener('keydown', e => {
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
  const i = TYPES.findIndex(t => t.id === st.type), j = (i + (e.key === 'ArrowRight' ? 1 : -1) + TYPES.length) % TYPES.length;
  st.type = TYPES[j].id; drawTabs(); drawFields(); render(); $(`#tab-${st.type}`).focus();
});
$('#fields').addEventListener('input', render);
$('#swatches').addEventListener('click', e => {
  const b = e.target.closest('button[data-c]'); if (!b) return;
  st.fg = b.dataset.c; drawSwatches(); render();
});
$('#swatches').addEventListener('input', e => {
  if (e.target.id === 'fgPick') st.fg = e.target.value;
  if (e.target.id === 'bgPick') st.bg = e.target.value;
  for (const b of $('#swatches').querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.c === st.fg);
  render();
});
for (const [id, key] of [['#shape', 'shape'], ['#eye', 'eye']])
  $(id).addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; st[key] = b.dataset.v; syncSegs(); render(); });

$('#logo').addEventListener('change', e => {
  const file = e.target.files[0]; if (!file) return;
  if (file.size > 2e6) { $('#note').className = 'note warn'; $('#note').textContent = 'Logo dosyası 2 MB’tan küçük olmalı.'; return; }
  const r = new FileReader();
  r.onload = () => {
    const img = new Image();
    img.onload = () => { logo = { src: r.result, img }; $('#logoName').textContent = file.name; $('#logoClear').hidden = false; render(); };
    img.src = r.result;
  };
  r.readAsDataURL(file);
});
$('#logoClear').addEventListener('click', () => {
  logo = null; $('#logo').value = ''; $('#logoName').textContent = 'Ortaya logo ekle'; $('#logoClear').hidden = true; render();
});
$('#dlSvg').addEventListener('click', () => {
  if (last) download(new Blob([toSVG(last.L, last.o)], { type: 'image/svg+xml' }), `qr-${st.type}.svg`);
});
$('#dlPng').addEventListener('click', () => {
  if (!last) return;
  try { toCanvas(last.L, last.o, 1024).toBlob(b => b && download(b, `qr-${st.type}.png`), 'image/png'); }
  catch (e) { $('#note').className = 'note warn'; $('#note').textContent = 'PNG oluşturulamadı; SVG olarak indirin.'; }
});

drawTabs(); drawFields(); drawSwatches(); syncSegs(); render();

/* ---------- Dinamik QR akışı ---------- */
const flowL = layout('https://qr.akkurtsoft.com/k7mq', { logo: null });
$('#flowQr').innerHTML = toSVG(flowL, { fg: '#0b0d17', bg: '#ffffff', shape: 'square', eye: 'square' });
const TARGETS = [['kis-menusu.pdf', 'kış menüsünü'], ['yaz-menusu.pdf', 'yaz menüsünü'], ['kampanya-sayfasi', 'kampanya sayfasını']];
let ti = 0;
$('#swap').addEventListener('click', () => {
  ti = (ti + 1) % TARGETS.length;
  const [file, what] = TARGETS[ti], t = $('#target');
  $('#targetName').textContent = file;
  $('#flowMsg').innerHTML = `Aynı QR artık <b>${what}</b> açıyor. Yeniden baskı yok.`;
  t.classList.remove('flash'); void t.offsetWidth; t.classList.add('flash');
  setTimeout(() => t.classList.remove('flash'), 900);
});
const CMP = [
  ['Ücretsiz oluşturma ve indirme', '✓', '✓'],
  ['Bastıktan sonra içeriği değiştirme', '—', '✓'],
  ['Tarama istatistikleri', '—', '✓'],
  ['QR menü ve kartvizit sayfası', '—', '✓'],
  ['İnternet bağlantısı olmadan okunur', '✓', '—']
];
$('#cmp').innerHTML = CMP.map(([l, a, b]) =>
  `<tr><td>${l}</td><td class="${a === '✓' ? 'yes' : 'no'}">${a}</td><td class="${b === '✓' ? 'yes' : 'no'}">${b}</td></tr>`).join('');

/* ---------- Panel önizlemesi (örnek veri) ---------- */
const DAYS = [42, 51, 38, 60, 72, 95, 110, 64, 58, 70, 81, 102, 131, 140];
const CITIES = [['İstanbul', 46], ['Ankara', 18], ['İzmir', 12], ['Bursa', 7], ['Diğer', 17]];
const DEVICES = [['iPhone', 58], ['Android', 42]];
const HOURS = [['12–14', 31], ['19–21', 27], ['09–11', 14]];
const QRS = [['Masa menüsü', null], ['Instagram profili', 'Dinamik · 386 tarama'], ['Kartvizit · Ayşe', 'Dinamik · 212 tarama'], ['Google yorum', 'Dinamik · 97 tarama'], ['Misafir Wi-Fi', 'Statik']];
const total = DAYS.reduce((a, b) => a + b, 0), max = Math.max(...DAYS);
const wk = DAYS.slice(7).reduce((a, b) => a + b, 0), pw = DAYS.slice(0, 7).reduce((a, b) => a + b, 0);
$('#total').textContent = tl(total) + ' tarama';
$('#trend').textContent = `+%${Math.round((wk / pw - 1) * 100)} önceki haftaya göre`;
$('#bars').innerHTML = DAYS.map(d => `<div style="height:${d / max * 100}%" title="${d} tarama"></div>`).join('');
const hrows = a => a.map(([l, v]) => `<div class="hrow"><span>${l}</span><span class="t"><i style="width:${v}%"></i></span><em>%${v}</em></div>`).join('');
$('#cities').innerHTML = hrows(CITIES);
$('#devices').innerHTML = hrows(DEVICES) + '<h4 style="margin-top:14px">Yoğun saat</h4>' + hrows(HOURS);
$('#qrList').innerHTML = QRS.map(([n, s], i) => `<div class="${i ? '' : 'on'}"><span>${n}</span><small>${s || 'Dinamik · ' + tl(total) + ' tarama'}</small></div>`).join('');

/* ---------- Kullanım alanları ---------- */
const ICON = {
  menu: 'M7 3v7M4.5 3v4.5a2.5 2.5 0 0 0 5 0V3M7 10v11M17 21V3c-2.5 1.5-3.5 4.5-3.5 8H17',
  card: 'M3 6h18v12H3zM9 10.5a1.8 1.8 0 1 1 0 .01M6 15.5c.6-1.4 1.7-2 3-2s2.4.6 3 2M14.5 10h4M14.5 13.5h3',
  star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z',
  wifi: 'M2.5 9a14 14 0 0 1 19 0M5.5 12.5a9.5 9.5 0 0 1 13 0M8.8 15.8a4.8 4.8 0 0 1 6.4 0M12 19.5h.01',
  box: 'M3 7.5L12 3l9 4.5-9 4.5zM3 7.5v9L12 21l9-4.5v-9M12 12v9',
  ticket: 'M3 7h18v3.2a1.8 1.8 0 0 0 0 3.6V17H3v-3.2a1.8 1.8 0 0 0 0-3.6zM15 7v2M15 11v2M15 15v2',
  home: 'M3 11l9-7 9 7M5 9.5V20h14V9.5M10 20v-5.5h4V20',
  doc: 'M6 3h8.5L19 7.5V21H6zM14 3v5h5M9 13h7M9 16.5h5'
};
const USES = [
  ['menu', 'Restoran ve kafeler', 'Masadaki QR ile menü. Fiyat değişince yeniden baskı yok.'],
  ['card', 'Dijital kartvizit', 'Tek taramada telefon rehberine kaydedilen iletişim bilgileri.'],
  ['star', 'Google yorumları', 'Kasadaki QR ile müşteriyi doğrudan yorum ekranına götürün.'],
  ['wifi', 'Misafir Wi-Fi', 'Misafirler şifre sormadan ağa bağlanır.'],
  ['box', 'Ürün ve ambalaj', 'Kullanım kılavuzu, tanıtım videosu ve garanti kaydı.'],
  ['ticket', 'Etkinlik ve davetiye', 'Konum, program ve katılım formu tek kodda.'],
  ['home', 'Emlak ilanları', 'Tabeladan ilanın fotoğraflarına ve detaylarına.'],
  ['doc', 'Broşür ve katalog', 'Güncel PDF katalog her zaman aynı QR kodda.']
];
$('#uses').innerHTML = USES.map(([i, h, p]) =>
  `<div class="use"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[i]}"/></svg><h3>${h}</h3><p>${p}</p></div>`).join('');

/* ---------- Fiyatlar ---------- */
const PLANS = [
  { name: 'Ücretsiz', for: 'Tek seferlik kodlar ve denemek için', m: 0, cta: 'Hemen başla', btn: 'ghost',
    feats: ['Sınırsız statik QR', 'PNG ve SVG indirme', 'Renk, şekil ve logo', 'Hesap gerekmez'] },
  { name: 'Başlangıç', for: 'Tek şubeli kafe, mağaza ve serbest çalışanlar', m: 149, cta: '14 gün ücretsiz dene', btn: 'ink',
    feats: ['10 dinamik QR', 'Hedefi istediğiniz an değiştirme', '30 günlük tarama istatistiği', '1 QR menü ya da kartvizit sayfası'] },
  { name: 'Pro', top: 1, for: 'Büyüyen işletmeler ve ajanslar', m: 349, cta: '14 gün ücretsiz dene', btn: 'ink',
    feats: ['100 dinamik QR', 'Sınırsız istatistik geçmişi', 'Sınırsız menü ve kartvizit sayfası', 'CSV ile toplu oluşturma', '3 kullanıcı'] },
  { name: 'İşletme', for: 'Çok şubeli markalar ve kurumlar', m: 999, cta: 'Satış ekibiyle görüş', btn: 'ghost',
    feats: ['Sınırsız dinamik QR', 'Kendi alan adınız (qr.markaniz.com)', 'API ve entegrasyonlar', '10 kullanıcı, şube bazlı yetki', 'Öncelikli destek'] }
];
let yearly = false;
function drawPlans() {
  $('#plans').innerHTML = PLANS.map(p => {
    const per = yearly ? Math.round(p.m * 10 / 12) : p.m;
    const bill = !p.m ? 'Süresiz ücretsiz' : yearly ? `Yıllık ₺${tl(p.m * 10)} faturalandırılır` : 'Aylık faturalandırılır';
    return `<div class="plan${p.top ? ' top' : ''}">${p.top ? '<span class="tag">Önerilen</span>' : ''}
      <h3>${p.name}</h3><p class="for">${p.for}</p>
      <div class="amount"><b>₺${tl(per)}</b><span class="per">/ ay</span></div><p class="bill">${bill}</p>
      <ul>${p.feats.map(f => `<li>${f}</li>`).join('')}</ul>
      <a class="btn ${p.btn}" href="${p.m ? 'panel.html#kayit' : '#olustur'}">${p.cta}</a></div>`;
  }).join('');
}
$('#billing').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  yearly = b.dataset.v === 'y';
  for (const x of $('#billing').children) x.setAttribute('aria-pressed', x === b);
  drawPlans();
});
drawPlans();

/* ---------- SSS ---------- */
const FAQ = [
  ['Statik ve dinamik QR arasındaki fark nedir?', 'Statik QR, içeriği (link, Wi-Fi bilgisi, kartvizit) doğrudan kodun içinde taşır; bastıktan sonra değiştirilemez ama hiçbir sunucuya ihtiyaç duymadan çalışır. Dinamik QR ise size ait kısa bir linke yönlenir: hedefi panelden istediğiniz an değiştirir, taramaları izlersiniz.'],
  ['Ücretsiz oluşturduğum QR kodlar bir gün çalışmayı bırakır mı?', 'Hayır. Statik kodlar hiçbir sunucuya bağlı değildir; içerik kodun kendisindedir. Hesabınız olmasa bile okunmaya devam eder.'],
  ['Aboneliğimi iptal edersem dinamik kodlarım ne olur?', 'Ödediğiniz dönemin sonuna kadar çalışmaya devam eder. Sonrasında kodlarınızı silmiyoruz; planınızı yeniden başlattığınızda aynı kodlar aynı hedeflere yönlenir.'],
  ['Logo eklersem QR okunur mu?', 'Evet. Logo eklediğinizde oluşturucu en yüksek hata düzeltme seviyesine (H) geçer; bu seviyede kodun yaklaşık %30’u kapansa bile okunabilir. Logo kodun ortasında küçük tutulur. Basmadan önce birkaç farklı telefonla denemenizi öneririz.'],
  ['Baskı için hangi format ve boyut uygun?', 'Matbaa ve büyük baskılar için SVG kullanın; kalite kaybı olmadan büyütülür. PNG 1024 × 1024 piksel üretilir. Kodun kenarı en az 2 cm olmalı; uzaktan okutulacak afişlerde kod kenarını okutma mesafesinin yaklaşık onda biri kadar tutun.'],
  ['Tarama istatistikleri kişisel veri topluyor mu?', 'Taramayı yapan kişinin kimliğini, telefon numarasını ya da tam konumunu görmeyiz. Tarih ve saat, cihaz türü ve şehir düzeyinde konum toplu olarak raporlanır; veriler KVKK kapsamında işlenir.']
];
$('#faq').innerHTML = FAQ.map(([q, a], i) => `<details${i ? '' : ' open'}><summary>${q}</summary><p>${a}</p></details>`).join('');

/* ---------- Menü ve kayıt ---------- */
$('#menuBtn').addEventListener('click', e => {
  const open = $('#links').classList.toggle('open');
  e.currentTarget.setAttribute('aria-expanded', open);
});
$('#links').addEventListener('click', e => { if (e.target.closest('a')) { $('#links').classList.remove('open'); $('#menuBtn').setAttribute('aria-expanded', false); } });

// Kayıt panelde yapılır; e-posta adresi panel formuna taşınır.
$('#sform').addEventListener('submit', e => {
  e.preventDefault();
  const inp = $('#email');
  if (!inp.value || !inp.checkValidity()) { $('#smsg').textContent = 'Geçerli bir e-posta adresi girin.'; inp.focus(); return; }
  location.href = 'panel.html?email=' + encodeURIComponent(inp.value.trim()) + '#kayit';
});
}
