// Desenha cada cartão (claro e escuro) em profile/cards/ e escreve o README.md.
// Lê profile/config.json e, se existir, profile/data/github.json (gerado por fetch.mjs).
import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import * as si from 'simple-icons';
import subsetFont from 'subset-font';

const here = new URL('./', import.meta.url);
const root = new URL('../', here);
const cfg = JSON.parse(await readFile(new URL('config.json', here), 'utf8'));
const dataFile = new URL('data/github.json', here);
const REAL = existsSync(dataFile);
const data = REAL ? JSON.parse(await readFile(dataFile, 'utf8')) : sampleData();
// Repos e linguagens do trabalho real (inclui privados, sem nome); gerado por fetch-work.mjs no seu computador
const workFile = new URL('work.json', here);
const WORK = existsSync(workFile) ? JSON.parse(await readFile(workFile, 'utf8')) : null;

// Só tema escuro, com fundo preto, independente do tema do GitHub de quem visita
const THEMES = {
  dark: { card: '#000000', border: '#24161A', text: '#FBF3EC', sub: '#A98F8B',
    sq: ['#1A0B0C', '#5A0D12', '#9A1218', '#E1141A', '#FF5A5E'],
    langs: ['#FF5A5E', '#E1141A', '#9A1218', '#5A0D12', '#A98F8B'] },
};
const W = 1280, HALF = 630;
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const FONT_DIR = new URL('../node_modules/@fontsource/jetbrains-mono/files/', here);
const FONTS = {
  400: await readFile(new URL('jetbrains-mono-latin-400-normal.woff2', FONT_DIR)),
  700: await readFile(new URL('jetbrains-mono-latin-700-normal.woff2', FONT_DIR)),
};

// ---------- animação ----------
const HIDE = 'opacity:0;transform:scale(.2)', SHOW = 'opacity:1;transform:none';
const loop = (from) => `0%{${from}}6%{${SHOW}}86%{${SHOW}}93%,100%{${from}}`;
const KF = {
  pop: { f: loop(HIDE) },
  fade: { f: loop('opacity:0;transform:none') },
  slide: { f: loop('opacity:0;transform:translateX(-24px)') },
  flip: { f: loop('opacity:0;transform:scaleX(0)') },
  drop: { f: loop('opacity:0;transform:translateY(-90px)') },
  grow: { f: '0%{transform:scaleY(0)}22%{transform:none}86%{transform:none}93%,100%{transform:scaleY(0)}', base: 'transform-origin:top' },
  late: { f: '0%,45%{opacity:0}50%{opacity:1}86%{opacity:1}93%,100%{opacity:0}' },
  lit: { f: `0%,22%{${HIDE}}25%{${SHOW}}86%{${SHOW}}93%,100%{${HIDE}}` },
};

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const r = (n) => +n.toFixed(2);

class Card {
  constructor(theme, cycle = 12) {
    this.t = THEMES[theme];
    this.cycle = cycle;
    this.chars = new Set(' ');
    this.weights = new Set([400]);
    this.kf = new Map();
  }
  text(x, y, s, { size = 16, fill = this.t.text, weight = 400, anchor = 'start', attrs = '' } = {}) {
    s = String(s);
    for (const ch of s) this.chars.add(ch);
    this.weights.add(weight);
    const a = anchor === 'start' ? '' : ` text-anchor="${anchor}"`;
    return `<text x="${r(x)}" y="${r(y)}" font-size="${size}" font-weight="${weight}" fill="${fill}"${a}${attrs}>${esc(s)}</text>`;
  }
  // Classe de animação + atraso; o @keyframes entra no SVG só se for usado
  a(name, delay = 0) {
    this.kf.set(name, KF[name]);
    return ` class="a-${name}" style="animation-delay:${delay.toFixed(2)}s"`;
  }
  custom(name, f, base = '') {
    KF[name] = { f, base };
    return this.a(name);
  }
  sq(x, y, s, fill, attrs = '', rx = s * 0.18) {
    return `<rect x="${r(x)}" y="${r(y)}" width="${r(s)}" height="${r(s)}" rx="${r(rx)}" fill="${fill}"${attrs}/>`;
  }
  title(s, x = 40, y = 50) {
    return this.text(x, y, s, { size: 18, fill: this.t.sub });
  }
  sampleLabel(w) {
    if (REAL) return '';
    const label = 'dados de exemplo', lw = label.length * 7.8 + 24;
    return `<rect x="${w - lw - 24}" y="24" width="${r(lw)}" height="26" rx="13" fill="${this.t.sq[1]}"/>` +
      this.text(w - lw / 2 - 24, 42, label, { size: 13, anchor: 'middle', fill: this.t.text });
  }
}

async function wrap(c, w, h, body) {
  const text = [...c.chars].join('');
  const faces = await Promise.all([...c.weights].map(async (wt) => {
    const buf = await subsetFont(FONTS[wt], text, { targetFormat: 'woff2' });
    return `@font-face{font-family:J;src:url(data:font/woff2;base64,${buf.toString('base64')}) format("woff2");font-weight:${wt}}`;
  }));
  const kf = [...c.kf].map(([n, { f, base = '' }]) =>
    `@keyframes k-${n}{${f}}.a-${n}{animation:k-${n} ${c.cycle}s cubic-bezier(.2,.7,.3,1) infinite backwards;${base}}`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
    `<style>${faces.join('')}text{font-family:J,ui-monospace,SFMono-Regular,Menlo,monospace}` +
    `[class^="a-"]{transform-box:fill-box;transform-origin:center}${kf}` +
    `@media (prefers-reduced-motion:reduce){*{animation:none!important}}</style>` +
    `<rect x=".5" y=".5" width="${w - 1}" height="${h - 1}" rx="16" fill="${c.t.card}" stroke="${c.t.border}"/>${body}</svg>`;
}

// ---------- ajudantes ----------
function rng(seed) {
  let a = createHash('sha1').update(seed).digest().readUInt32LE(0);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const LINE_ICONS = {
  cloud: 'M7 18h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.2 9.1 4.5 4.5 0 0 0 7 18z',
  mail: 'M3 6h18v12H3z M3 7l9 6 9-6',
  linkedin: 'M4 4h16v16H4z M8 11v5 M8 8v.01 M12 16v-5 M12 13.5a2.5 2.5 0 0 1 5 0V16',
  repo: 'M5 4h12a2 2 0 0 1 2 2v14H7a2 2 0 0 1-2-2z M5 18a2 2 0 0 1 2-2h12',
  code: 'M8 7l-5 5 5 5 M16 7l5 5-5 5 M14 5l-4 14',
};
function icon(slug, x, y, size, fill) {
  const s = si['si' + slug.charAt(0).toUpperCase() + slug.slice(1)];
  const tr = `translate(${r(x)} ${r(y)}) scale(${r(size / 24)})`;
  if (s) return `<path transform="${tr}" d="${s.path}" fill="${fill}"/>`;
  // Sem logo no simple-icons: desenha um ícone de linha simples
  const d = LINE_ICONS[slug] ?? LINE_ICONS.code;
  return `<path transform="${tr}" d="${d}" fill="none" stroke="${fill}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`;
}

function wrapText(s, max) {
  const lines = [''];
  for (const word of s.split(' ')) {
    const cur = lines.at(-1);
    if (cur && (cur + ' ' + word).length > max) lines.push(word);
    else lines[lines.length - 1] = cur ? cur + ' ' + word : word;
  }
  return lines;
}

const fmtDate = (iso) => { const d = new Date(iso + 'T00:00:00Z'); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
const fmtNum = (n) => n.toLocaleString('pt-BR');

export function streaks(cal) {
  let longest = { len: 0 }, run = 0, start = 0;
  cal.forEach((d, i) => {
    if (d.count > 0) {
      if (!run) start = i;
      run++;
      if (run > longest.len) longest = { len: run, from: start, to: i };
    } else run = 0;
  });
  // Atual: termina hoje, ou ontem se hoje ainda está zerado
  let end = cal.length - 1;
  if (end >= 0 && cal[end].count === 0) end--;
  let cur = 0;
  for (let i = end; i >= 0 && cal[i].count > 0; i--) cur++;
  return { longest, current: cur ? { len: cur, from: end - cur + 1, to: end } : { len: 0 } };
}

export function percents(sizes) {
  const total = sizes.reduce((a, b) => a + b, 0);
  if (!total) return sizes.map(() => 0);
  const raw = sizes.map((s) => (s * 100) / total), out = raw.map(Math.floor);
  const left = 100 - out.reduce((a, b) => a + b, 0);
  raw.map((v, i) => [v - out[i], i]).sort((a, b) => b[0] - a[0]).slice(0, left).forEach(([, i]) => out[i]++);
  return out;
}

// Autoteste rápido das duas contas que mais podem dar errado
{
  const c = (n) => n.map((count, i) => ({ date: `2026-01-${String(i + 1).padStart(2, '0')}`, count }));
  assert.deepEqual(streaks(c([1, 1, 0, 1, 1, 1, 0])).longest, { len: 3, from: 3, to: 5 });
  assert.equal(streaks(c([1, 0, 1, 1, 0])).current.len, 2);
  assert.equal(streaks(c([1, 0, 1, 1, 1])).current.len, 3);
  assert.equal(streaks(c([0, 0])).current.len, 0);
  assert.deepEqual(percents([1, 1, 1]), [34, 33, 33]);
  assert.deepEqual(percents([0, 0]), [0, 0]);
}

// ---------- cartões ----------
function about(c) {
  const t = c.t, items = cfg.about, H = 110 + items.length * 58 + 10;
  let out = c.sq(40, 30, 14, t.sq[2]) + c.sq(60, 30, 14, t.sq[3]) + c.sq(80, 30, 14, t.sq[4]) +
    c.title('~/sobre  $ git log --graph --oneline', 110, 43);
  const cy = (i) => 110 + i * 58;
  if (items.length > 1) out += `<rect x="58.5" y="${cy(0)}" width="3" height="${cy(items.length - 1) - cy(0)}" fill="${t.sq[2]}"${c.a('grow', 0.2)}/>`;
  items.forEach((it, i) => {
    const d = 0.3 + i * 0.45, hash = createHash('sha1').update(it.message).digest('hex').slice(0, 7);
    out += c.sq(52, cy(i) - 8, 16, i === 0 ? t.sq[3] : t.sq[2], c.a('pop', d), 3);
    const head = i === 0 ? '(HEAD -> main) ' : '';
    out += `<g${c.a('slide', d)}>` +
      c.text(96, cy(i) + 7, hash, { size: 20, fill: t.sq[3], weight: 700 }) +
      (head ? c.text(196, cy(i) + 7, head, { size: 20, fill: t.sq[3] }) : '') +
      c.text(196 + head.length * 12, cy(i) + 7, it.message, { size: 20 }) +
      c.text(W - 40, cy(i) + 7, it.date, { size: 18, fill: t.sub, anchor: 'end' }) + '</g>';
  });
  return [W, H, out];
}

function stack(c) {
  const t = c.t, items = cfg.stack, tile = 136, gap = 16, rows = Math.ceil(items.length / 8);
  const H = 80 + rows * (tile + gap) - gap + 40;
  let out = c.title('~/stack');
  items.forEach((it, i) => {
    const row = Math.floor(i / 8), inRow = Math.min(8, items.length - row * 8);
    const x = 40 + (8 - inRow) * (tile + gap) / 2 + (i % 8) * (tile + gap), y = 80 + row * (tile + gap);
    out += `<g${c.a('flip', i * 0.12)}>` +
      `<rect x="${r(x)}" y="${y}" width="${tile}" height="${tile}" rx="14" fill="${t.sq[0]}" stroke="${t.border}"/>` +
      icon(it.icon, x + tile / 2 - 26, y + 24, 52, t.sq[3]) +
      c.text(x + tile / 2, y + tile - 22, it.name, { size: 16, anchor: 'middle' }) + '</g>';
  });
  return [W, H, out];
}

function stats(c) {
  const t = c.t, H = 360, base = 288;
  // Commits: a API pública não vê os privados; o work.json (gerado com seu token) vê
  const commits = Math.max(data.commits, WORK?.totals?.commits ?? 0);
  const items = [['commits', commits], ['PRs', data.prs], ['issues', data.issues], ['estrelas', data.stars], ['repos', data.repos]];
  let out = c.title('~/stats') + c.sampleLabel(HALF);
  items.forEach(([label, n], i) => {
    // Escala log: números pequenos ainda viram pelo menos um bloco
    const blocks = n > 0 ? Math.min(9, 1 + Math.round(Math.log2(n))) : 0;
    const cx = 40 + i * 110 + 55, x = cx - 34;
    for (let b = 0; b < blocks; b++) {
      const y = base - (b + 1) * 24, fill = t.sq[Math.max(1, 4 - Math.floor(b / 2))];
      out += `<g${c.a('drop', i * 0.2 + b * 0.1)}>${[0, 1, 2].map((k) => c.sq(x + k * 24, y, 20, fill)).join('')}</g>`;
    }
    out += `<rect x="${x}" y="${base + 4}" width="68" height="4" rx="2" fill="${t.sq[0]}"/>`;
    out += `<g${c.a('fade', i * 0.2 + blocks * 0.1 + 0.3)}>` +
      c.text(cx, base - blocks * 24 - 12, fmtNum(n), { size: 26, weight: 700, anchor: 'middle' }) + '</g>' +
      c.text(cx, base + 36, label, { size: 15, fill: t.sub, anchor: 'middle' });
  });
  return [HALF, H, out];
}

function languages(c) {
  const t = c.t, H = 360;
  const langs = WORK ? WORK.languages.map((l) => ({ name: l.name, size: l.share })) : data.languages ?? [];
  const top = langs.slice(0, 5);
  if (langs.length > 5) top[4] = { name: 'Outras', size: langs.slice(4).reduce((s, l) => s + l.size, 0) };
  const pct = percents(top.map((l) => l.size));
  if (top.length) assert.equal(pct.reduce((a, b) => a + b, 0), 100);
  const colors = []; pct.forEach((p, i) => { for (let k = 0; k < p; k++) colors.push(t.langs[i]); });
  let out = c.title(WORK ? '~/linguagens · 12 meses' : '~/linguagens') + (WORK ? '' : c.sampleLabel(HALF));
  for (let i = 0; i < 100; i++) {
    const x = 40 + (i % 10) * 24, y = 80 + Math.floor(i / 10) * 24;
    out += c.sq(x, y, 20, t.sq[0]);
    if (colors[i]) out += c.sq(x, y, 20, colors[i], c.a('pop', i * 0.018));
  }
  top.forEach((l, i) => {
    const y = 104 + i * 42;
    out += `<g${c.a('slide', 0.4 + i * 0.25)}>` + c.sq(320, y - 15, 18, t.langs[i]) +
      c.text(350, y, l.name, { size: 18 }) + c.text(HALF - 40, y, `${pct[i]}%`, { size: 18, fill: t.sub, anchor: 'end' }) + '</g>';
  });
  if (!top.length) out += c.text(320, 104, 'sem dados ainda', { size: 18, fill: t.sub });
  return [HALF, H, out];
}

// Repos onde você mais trabalhou (commits + PRs em 12 meses); privados aparecem sem nome
function worked(c) {
  const t = c.t, repos = WORK.repos, H = 100 + repos.length * 50 + 10;
  const max = Math.max(...repos.map((r) => r.contributions), 1);
  let out = c.title('~/repos  $ git shortlog -sn --all');
  repos.forEach((r, i) => {
    const y = 100 + i * 50, d = 0.2 + i * 0.3, n = Math.max(1, Math.round((r.contributions / max) * 28));
    out += `<g${c.a('slide', d)}>` +
      c.text(40, y + 6, r.name ?? 'repositório privado', { size: 20, weight: 700, fill: r.private ? t.sub : t.text }) +
      c.text(470, y + 6, r.language, { size: 16, fill: t.sub }) + '</g>';
    for (let k = 0; k < n; k++) out += c.sq(640 + k * 18, y - 8, 14, t.sq[Math.min(4, 1 + Math.floor((k / 28) * 4))], c.a('pop', d + k * 0.03));
    out += `<g${c.a('fade', d + n * 0.03)}>` + c.text(W - 40, y + 6, `${r.contributions}`, { size: 20, weight: 700, fill: t.sq[3], anchor: 'end' }) + '</g>';
  });
  return [W, H, out];
}

function streak(c) {
  const t = c.t, H = 290, cal = data.calendar ?? [];
  const { longest, current } = streaks(cal);
  const startDow = cal.length ? new Date(cal[0].date + 'T00:00:00Z').getUTCDay() : 0;
  const pos = (i) => [Math.floor((i + startDow) / 7), (i + startDow) % 7];
  const P = 14, x0 = 40, y0 = 100;
  let out = c.title('~/contribuições') + c.sampleLabel(W), months = '', lastM = -1;
  cal.forEach((d, i) => {
    const [w, dow] = pos(i), m = new Date(d.date + 'T00:00:00Z').getUTCMonth();
    if (dow === 0 && m !== lastM && w < 52) { months += c.text(x0 + w * P, y0 - 12, MONTHS[m], { size: 13, fill: t.sub }); lastM = m; }
    out += c.sq(x0 + w * P, y0 + dow * P, 11, t.sq[d.level], c.a('pop', w * 0.02), 2);
  });
  // A maior sequência acende um dia por vez
  const step = longest.len ? Math.min(0.15, 4 / longest.len) : 0;
  for (let i = longest.from ?? 0, k = 0; longest.len && i <= longest.to; i++, k++) {
    const [w, dow] = pos(i);
    out += c.sq(x0 + w * P - 1.5, y0 + dow * P - 1.5, 14, t.sq[4], c.a('lit', k * step), 3);
  }
  out += months + c.text(x0, y0 + 7 * P + 30, 'menos', { size: 13, fill: t.sub }) +
    t.sq.map((s, i) => c.sq(x0 + 52 + i * 15, y0 + 7 * P + 19, 11, s, '', 2)).join('') +
    c.text(x0 + 52 + 5 * 15 + 6, y0 + 7 * P + 30, 'mais', { size: 13, fill: t.sub });
  const range = (s) => (s.len ? (s.from === s.to ? fmtDate(cal[s.from].date) : `${fmtDate(cal[s.from].date)} – ${fmtDate(cal[s.to].date)}`) : '—');
  const days = (n) => `${n} ${n === 1 ? 'dia' : 'dias'}`;
  const X = 850;
  out += `<g${c.a('fade', 0.4)}>` + c.text(X, 108, fmtNum(data.totalContributions ?? 0), { size: 44, weight: 700, fill: t.sq[3] }) +
    c.text(X, 134, 'contribuições no último ano', { size: 15, fill: t.sub }) + '</g>' +
    `<g${c.a('fade', 0.7)}>` + c.text(X, 180, days(current.len), { size: 24, weight: 700 }) +
    c.text(X, 202, `sequência atual · ${range(current)}`, { size: 14, fill: t.sub }) + '</g>' +
    `<g${c.a('fade', 1)}>` + c.text(X, 242, days(longest.len), { size: 24, weight: 700 }) +
    c.text(X, 264, `maior sequência · ${range(longest)}`, { size: 14, fill: t.sub }) + '</g>';
  return [W, H, out];
}

function projectsTitle(c) {
  const t = c.t;
  let out = c.text(40, 60, '~/projetos', { size: 26, weight: 700 }) + c.text(220, 60, '$ ls -la', { size: 18, fill: t.sub });
  for (let i = 0; i < 24; i++) out += c.sq(W - 40 - (24 - i) * 20, 44, 14, t.sq[1 + (i % 4)], c.a('pop', i * 0.05));
  return [W, 96, out];
}

function project(p) {
  return (c) => {
    const t = c.t;
    let out = `<g${c.a('pop', 0)}>${icon('repo', 36, 36, 26, t.sq[3])}</g>` +
      `<g${c.a('slide', 0.2)}>` + c.text(76, 58, p.name, { size: 24, weight: 700, fill: t.sq[3] }) + '</g>';
    wrapText(p.description, 52).slice(0, 2).forEach((line, i) => {
      out += `<g${c.a('fade', 0.4 + i * 0.15)}>` + c.text(40, 102 + i * 26, line, { size: 17, fill: t.sub }) + '</g>';
    });
    out += `<g${c.a('fade', 0.7)}>` + c.sq(40, 156, 14, t.sq[3]) + c.text(62, 168, p.language, { size: 16 }) + '</g>';
    let x = 62 + p.language.length * 9.6 + 24;
    (p.tags ?? []).forEach((tag, i) => {
      const w = tag.length * 8.4 + 24;
      out += `<g${c.a('pop', 0.9 + i * 0.15)}><rect x="${r(x)}" y="148" width="${r(w)}" height="28" rx="14" fill="${t.sq[0]}" stroke="${t.border}"/>` +
        c.text(x + w / 2, 167, tag, { size: 14, anchor: 'middle' }) + '</g>';
      x += w + 10;
    });
    return [HALF, 210, out];
  };
}

function link(l) {
  return (c) => [300, 84,
    `<g${c.a('pop', 0)}>${icon(l.icon, 26, 28, 28, c.t.sq[3])}</g>` +
    `<g${c.a('slide', 0.2)}>${c.text(70, 50, l.label, { size: 20, weight: 700 })}</g>`];
}

function footer(c) {
  const t = c.t, cmd = 'git push origin main';
  let out = c.text(40, 64, '$', { size: 22, fill: t.sq[3], weight: 700 });
  [...cmd].forEach((ch, i) => { if (ch !== ' ') out += `<g${c.a('fade', i * 0.06)}>${c.text(68 + i * 13.2, 64, ch, { size: 22 })}</g>`; });
  out += c.text(40, 116, 'Writing objects:', { size: 18, fill: t.sub });
  for (let i = 0; i < 40; i++) out += c.sq(230 + i * 18, 102, 14, t.sq[0]) + c.sq(230 + i * 18, 102, 14, t.sq[3], c.a('pop', 1.4 + i * 0.05));
  out += `<g${c.a('late', 0)}>${c.text(970, 116, '100% (40/40), done.', { size: 18, fill: t.sub })}</g>` +
    `<g${c.a('late', 0.5)}>${c.text(40, 168, 'Everything up-to-date', { size: 22, weight: 700, fill: t.sq[3] })}</g>`;
  return [W, 210, out];
}

function sampleData() {
  const rand = rng('sample'), today = new Date();
  const calendar = Array.from({ length: 365 }, (_, i) => {
    const d = new Date(today); d.setUTCDate(d.getUTCDate() - 364 + i);
    const count = rand() < 0.45 ? 0 : Math.ceil(rand() * 8);
    return { date: d.toISOString().slice(0, 10), count, level: count ? Math.min(4, Math.ceil(count / 2)) : 0 };
  });
  return {
    commits: 240, prs: 18, issues: 9, stars: 12, repos: 8, followers: 5,
    totalContributions: calendar.reduce((s, d) => s + d.count, 0), calendar,
    languages: [{ name: 'Python', size: 60 }, { name: 'TypeScript', size: 25 }, { name: 'HTML', size: 15 }],
  };
}

// ---------- montagem ----------
const cards = [
  { id: 'about', draw: about, alt: 'Sobre mim em formato git log: ' + cfg.about.map((a) => a.message).join('; ') },
  ...(WORK?.repos.length ? [{ id: 'repos', draw: worked, alt: 'Repositórios onde mais trabalho: ' + WORK.repos.map((r) => `${r.name ?? 'privado'} (${r.language}, ${r.contributions})`).join('; ') }] : []),
  { id: 'stack', draw: stack, alt: 'Stack: ' + cfg.stack.map((s) => s.name).join(', ') },
  { id: 'stats', draw: stats, alt: `Stats: ${Math.max(data.commits, WORK?.totals?.commits ?? 0)} commits, ${data.prs} PRs, ${data.issues} issues, ${data.stars} estrelas, ${data.repos} repos`, half: true },
  { id: 'languages', draw: languages, alt: 'Linguagens: ' + (WORK?.languages ?? data.languages ?? []).slice(0, 5).map((l) => l.name).join(', '), half: true },
  { id: 'streak', draw: streak, alt: `${data.totalContributions} contribuições no último ano`, cycle: 14 },
  { id: 'projects', draw: projectsTitle, alt: 'Projetos' },
  ...cfg.projects.map((p, i) => ({ id: `project-${i + 1}`, draw: project(p), alt: `${p.name}: ${p.description}`, href: p.url, half: true })),
  ...cfg.links.map((l, i) => ({ id: `link-${i + 1}`, draw: link(l), alt: l.label, href: l.url, button: true })),
  { id: 'footer', draw: footer, alt: 'git push origin main: Everything up-to-date' },
];

const cardsDir = new URL('cards/', here);
await rm(cardsDir, { recursive: true, force: true }); // some com cartões de projetos/links removidos do config
await mkdir(cardsDir, { recursive: true });
for (const card of cards) {
  const c = new Card('dark', card.cycle);
  const [w, h, body] = card.draw(c);
  const svg = await wrap(c, w, h, body);
  await sharp(Buffer.from(svg)).metadata(); // falha aqui se o SVG for inválido
  await writeFile(new URL(`${card.id}.svg`, cardsDir), svg);
}

const pic = (c, width) => {
  const p = `<img src="profile/cards/${c.id}.svg" width="${width}" alt="${esc(c.alt)}">`;
  return c.href ? `<a href="${c.href}">${p}</a>` : p;
};
const rows = [];
for (let i = 0; i < cards.length; i++) {
  const c = cards[i];
  if (c.button) {
    const group = [];
    while (cards[i]?.button) group.push(cards[i++]);
    i--;
    rows.push(group.map((b) => pic(b, '23%')).join('\n'));
  } else if (c.half && cards[i + 1]?.half) {
    rows.push(pic(c, '49%') + '\n' + pic(cards[++i], '49%'));
  } else rows.push(pic(c, c.half ? '49%' : '100%'));
}
const readme = `<!-- Gerado por profile/render.mjs: edite profile/config.json, não este arquivo. -->\n` +
  rows.map((row) => `<p align="center">\n${row}\n</p>`).join('\n\n') + '\n';
await writeFile(new URL('README.md', root), readme);
console.log(`${cards.length} cartões em profile/cards/ e README.md escritos${REAL ? '' : ' (dados de exemplo)'}.`);
