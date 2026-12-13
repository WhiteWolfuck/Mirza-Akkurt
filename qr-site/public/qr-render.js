/* Akkurt QR: ortak QR çizici. Site (app.js) ve panel (panel.js) kullanır. qrcode.min.js'den sonra yükleyin. */
window.QR = (() => {
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8'];

function matrix(text, ecc) {
  const q = qrcode(0, ecc);
  q.addData(text, 'Byte');
  q.make();
  return { n: q.getModuleCount(), dark: (r, c) => q.isDark(r, c) };
}

// Ortak şekil listesi: SVG ve PNG aynı listeden çizilir.
function layout(text, o) {
  const m = matrix(text, o.logo ? 'H' : 'M');
  const n = m.n, q = 4, S = n + q * 2;
  const eyes = [[0, 0], [n - 7, 0], [0, n - 7]];
  const inEye = (r, c) => eyes.some(([x, y]) => c >= x && c < x + 7 && r >= y && r < y + 7);
  let hole = null;
  if (o.logo) {
    const w = Math.round(n * 0.22) | 1, a = (n - w) / 2;
    hole = { a: Math.floor(a), b: Math.ceil(a + w) };
  }
  const inHole = (r, c) => hole && r >= hole.a && r < hole.b && c >= hole.a && c < hole.b;
  // Hizalama desenleri okuyucunun yön bulmasına yarar: şekil ne olursa olsun düz kare çizilir.
  const v = (n - 17) / 4, al = [];
  if (v >= 2) {
    const k = Math.floor(v / 7) + 2, step = v === 32 ? 26 : Math.ceil((v * 4 + 4) / (k * 2 - 2)) * 2, pos = [6];
    for (let p = n - 7; pos.length < k; p -= step) pos.splice(1, 0, p);
    for (const a of pos) for (const b of pos) if (!(a === 6 && b === 6) && !(a === 6 && b === n - 7) && !(a === n - 7 && b === 6)) al.push([a, b]);
  }
  const inAl = (r, c) => al.some(([a, b]) => Math.abs(r - a) <= 2 && Math.abs(c - b) <= 2);
  const mods = [], solid = [];
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++)
    if (m.dark(r, c) && !inEye(r, c) && !inHole(r, c)) (inAl(r, c) ? solid : mods).push([c + q, r + q]);
  return { S, mods, solid, eyes: eyes.map(([x, y]) => [x + q, y + q]), hole: hole && { x: hole.a + q, w: hole.b - hole.a } };
}

function toSVG(L, o) {
  const f = esc(o.fg), b = esc(o.bg), rnd = o.eye === 'round';
  const sq = a => a.map(([x, y]) => `M${x} ${y}h1v1h-1z`).join('');
  let mods = `<path fill="${f}" shape-rendering="crispEdges" d="${sq(L.solid)}${o.shape === 'square' ? sq(L.mods) : ''}"/>`;
  if (o.shape === 'round') mods += `<g fill="${f}">${L.mods.map(([x, y]) => `<rect x="${x + .02}" y="${y + .02}" width=".96" height=".96" rx=".3"/>`).join('')}</g>`;
  else if (o.shape === 'dot') mods += `<g fill="${f}">${L.mods.map(([x, y]) => `<circle cx="${x + .5}" cy="${y + .5}" r=".47"/>`).join('')}</g>`;
  const eyes = L.eyes.map(([x, y]) =>
    `<rect x="${x + .5}" y="${y + .5}" width="6" height="6" rx="${rnd ? 1.8 : 0}" fill="none" stroke="${f}" stroke-width="1"/>` +
    `<rect x="${x + 2}" y="${y + 2}" width="3" height="3" rx="${rnd ? .9 : 0}" fill="${f}"/>`).join('');
  let logo = '';
  if (L.hole && o.logo) {
    const { x, w } = L.hole, p = .5;
    logo = `<rect x="${x}" y="${x}" width="${w}" height="${w}" rx="1" fill="${b}"/>` +
      `<image xlink:href="${esc(o.logo.src)}" x="${x + p}" y="${x + p}" width="${w - p * 2}" height="${w - p * 2}" preserveAspectRatio="xMidYMid meet"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${L.S} ${L.S}" width="1024" height="1024"><rect width="${L.S}" height="${L.S}" fill="${b}"/>${mods}${eyes}${logo}</svg>`;
}

function toCanvas(L, o, px) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = px;
  const x = cv.getContext('2d'), k = px / L.S, P = v => Math.round(v * k);
  const rr = (a, b, w, h, r) => { x.beginPath(); x.roundRect ? x.roundRect(a, b, w, h, r) : x.rect(a, b, w, h); };
  x.fillStyle = o.bg; x.fillRect(0, 0, px, px);
  x.fillStyle = x.strokeStyle = o.fg;
  for (const [c, r] of L.solid) x.fillRect(P(c), P(r), P(c + 1) - P(c), P(r + 1) - P(r));
  for (const [c, r] of L.mods) {
    if (o.shape === 'square') x.fillRect(P(c), P(r), P(c + 1) - P(c), P(r + 1) - P(r));
    else if (o.shape === 'round') { rr((c + .02) * k, (r + .02) * k, .96 * k, .96 * k, .3 * k); x.fill(); }
    else { x.beginPath(); x.arc((c + .5) * k, (r + .5) * k, .47 * k, 0, Math.PI * 2); x.fill(); }
  }
  const rnd = o.eye === 'round';
  x.lineWidth = k;
  for (const [c, r] of L.eyes) {
    rr((c + .5) * k, (r + .5) * k, 6 * k, 6 * k, rnd ? 1.8 * k : 0); x.stroke();
    rr((c + 2) * k, (r + 2) * k, 3 * k, 3 * k, rnd ? .9 * k : 0); x.fill();
  }
  if (L.hole && o.logo) {
    const { x: h, w } = L.hole, p = .5;
    x.fillStyle = o.bg; rr(h * k, h * k, w * k, w * k, k); x.fill();
    const img = o.logo.img, box = (w - p * 2) * k, s = Math.min(box / img.width, box / img.height);
    const iw = img.width * s, ih = img.height * s;
    x.drawImage(img, (h + p) * k + (box - iw) / 2, (h + p) * k + (box - ih) / 2, iw, ih);
  }
  return cv;
}

return { layout, toSVG, toCanvas, esc };
})();
