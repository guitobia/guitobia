// Desenha cada cartão em profile/cards/ e escreve o README.md. Tema "papel": off-white amarelado e cores quentes.
// Lê profile/config.json, profile/data/github.json (fetch.mjs) e, se existir, profile/work.json (fetch-work.mjs).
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

// Papel: sempre o mesmo tema, independente do tema do GitHub de quem visita
const T = {
  card: '#F5ECD7', border: '#E3D3B0', rule: '#D8C49C', tile: '#EEE1C3', text: '#3A2A1F', sub: '#8B735C',
  dots: ['#E9DBBA', '#EBC284', '#DE9A54', '#C56A3B', '#8F3F24'], // vazio → mostarda → terracota → ferrugem
  langs: ['#C56A3B', '#DE9A54', '#7F8A55', '#8F3F24', '#B8A483'],
};
const ACCENT = T.dots[3];
const W = 1280, HALF = 630;
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

const font = (pkg, file) => readFile(new URL(`../node_modules/@fontsource/${pkg}/files/${file}`, here));
const FONTS = {
  mono: { family: 'J', fallback: 'ui-monospace,Menlo,monospace', faces: { 400: await font('jetbrains-mono', 'jetbrains-mono-latin-400-normal.woff2') } },
  serif: { family: 'S', fallback: 'Georgia,serif', faces: {
    400: await font('fraunces', 'fraunces-latin-400-normal.woff2'),
    600: await font('fraunces', 'fraunces-latin-600-normal.woff2'),
    '400i': await font('fraunces', 'fraunces-latin-400-italic.woff2'),
  } },
};

// ---------- animação ----------
const HIDE = 'opacity:0;transform:scale(.2)', SHOW = 'opacity:1;transform:none';
const loop = (from) => `0%{${from}}6%{${SHOW}}86%{${SHOW}}93%,100%{${from}}`;
// Igual ao loop, com duas ondas no meio do ciclo para o cartão não ficar parado
const wave = (from, peak) => `0%{${from}}6%,34%{${SHOW}}38%{transform:${peak}}42%,62%{${SHOW}}66%{transform:${peak}}70%,86%{${SHOW}}93%,100%{${from}}`;
const KF = {
  pop: { f: wave(HIDE, 'scale(1.25)') },
  fade: { f: loop('opacity:0;transform:none') },
  slide: { f: loop('opacity:0;transform:translateX(-24px)') },
  rise: { f: loop('opacity:0;transform:translateY(14px)') },
  flip: { f: wave('opacity:0;transform:scaleX(0)', 'scale(1.07)') },
  drop: { f: wave('opacity:0;transform:translateY(-90px)', 'translateY(-10px)') },
  grow: { f: '0%{transform:scaleY(0)}22%{transform:none}86%{transform:none}93%,100%{transform:scaleY(0)}', base: 'transform-origin:top' },
  rule: { f: '0%{transform:scaleX(0)}12%{transform:none}86%{transform:none}93%,100%{transform:scaleX(0)}', base: 'transform-origin:left' },
  late: { f: '0%,45%{opacity:0}50%{opacity:1}86%{opacity:1}93%,100%{opacity:0}' },
  lit: { f: `0%,22%{${HIDE}}25%{${SHOW}}86%{${SHOW}}93%,100%{${HIDE}}` },
};

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const r = (n) => +n.toFixed(2);

class Card {
  constructor(cycle = 12) {
    this.t = T;
    this.cycle = cycle;
    this.used = {}; // fonte → { chars, faces }
    this.kf = new Map();
  }
  text(x, y, s, { size = 16, fill = T.text, font = 'mono', weight = 400, italic = false, anchor = 'start' } = {}) {
    s = String(s);
    const face = `${weight}${italic ? 'i' : ''}`, u = (this.used[font] ??= { chars: new Set(' '), faces: new Set() });
    for (const ch of s) u.chars.add(ch);
    u.faces.add(face);
    const { family, fallback } = FONTS[font];
    const a = anchor === 'start' ? '' : ` text-anchor="${anchor}"`;
    return `<text x="${r(x)}" y="${r(y)}" font-family="${family},${fallback}" font-size="${size}" font-weight="${weight}"` +
      `${italic ? ' font-style="italic"' : ''} fill="${fill}"${a}>${esc(s)}</text>`;
  }
  // Classe de animação + atraso; o @keyframes entra no SVG só se for usado
  a(name, delay = 0) {
    this.kf.set(name, KF[name]);
    return ` class="a-${name}" style="animation-delay:${delay.toFixed(2)}s"`;
  }
  // Ponto redondo de diâmetro s, com o canto superior esquerdo em (x, y)
  dot(x, y, s, fill, attrs = '') {
    return `<circle cx="${r(x + s / 2)}" cy="${r(y + s / 2)}" r="${r(s / 2)}" fill="${fill}"${attrs}/>`;
  }
  // Cabeçalho editorial: número da seção, título serifado e uma linha fina que se desenha
  head(w, n, title, note = '') {
    return this.text(40, 46, `nº ${String(n).padStart(2, '0')}`, { size: 13, fill: T.sub }) +
      (note ? this.text(w - 40, 46, note, { size: 13, fill: T.sub, anchor: 'end' }) : '') +
      `<g${this.a('rise', 0)}>${this.text(40, 88, title, { font: 'serif', size: 34, weight: 600 })}</g>` +
      `<rect x="40" y="106" width="${w - 80}" height="1.5" fill="${T.rule}"${this.a('rule', 0.15)}/>`;
  }
  sampleLabel(w) {
    if (REAL) return '';
    const label = 'dados de exemplo', lw = label.length * 7.8 + 24;
    return `<rect x="${w - lw - 40}" y="28" width="${r(lw)}" height="24" rx="12" fill="${T.dots[1]}"/>` +
      this.text(w - lw / 2 - 40, 45, label, { size: 13, anchor: 'middle' });
  }
}

async function wrap(c, w, h, body) {
  const faces = [];
  for (const [name, u] of Object.entries(c.used)) {
    const text = [...u.chars].join('');
    for (const face of u.faces) {
      const buf = await subsetFont(FONTS[name].faces[face], text, { targetFormat: 'woff2' });
      faces.push(`@font-face{font-family:${FONTS[name].family};src:url(data:font/woff2;base64,${buf.toString('base64')}) format("woff2");` +
        `font-weight:${parseInt(face)};font-style:${face.endsWith('i') ? 'italic' : 'normal'}}`);
    }
  }
  for (const n of ['pop', 'fade']) c.kf.set(n, KF[n]); // usadas no lugar de drop/slide/rise com movimento reduzido
  const kf = [...c.kf].map(([n, { f, base = '' }]) =>
    `@keyframes k-${n}{${f}}.a-${n}{animation:k-${n} ${c.cycle}s cubic-bezier(.2,.7,.3,1) infinite backwards;${base}}`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
    `<style>${faces.join('')}[class^="a-"]{transform-box:fill-box;transform-origin:center}${kf}` +
    // "Reduzir movimento" ligado: a montagem continua, mas no lugar; nada cai nem desliza pela tela
    `@media (prefers-reduced-motion:reduce){.a-drop{animation-name:k-pop}.a-slide,.a-rise{animation-name:k-fade}}</style>` +
    `<rect x=".75" y=".75" width="${w - 1.5}" height="${h - 1.5}" rx="22" fill="${T.card}" stroke="${T.border}" stroke-width="1.5"/>${body}</svg>`;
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
  code: 'M8 7l-5 5 5 5 M16 7l5 5-5 5 M14 5l-4 14',
  java: 'M5 11h11v4a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5z M16 12h1.5a2.5 2.5 0 0 1 0 5H16 M3 22h15 M8 3c-1 1.5 1 2.5 0 4.5 M11.5 3c-1 1.5 1 2.5 0 4.5',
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
// Repos onde você mais trabalhou (commits + PRs em 12 meses); privados aparecem sem nome
function worked(c) {
  const repos = WORK.repos, top = 156, H = top + repos.length * 52 - 10;
  const max = Math.max(...repos.map((x) => x.contributions), 1);
  let out = c.head(W, 1, 'Onde mais trabalho', 'commits e PRs · últimos 12 meses');
  repos.forEach((x, i) => {
    const y = top + i * 52, d = 0.3 + i * 0.3, n = Math.max(1, Math.round((x.contributions / max) * 26));
    out += `<g${c.a('slide', d)}>` +
      (x.private
        ? c.text(40, y + 8, 'repositório privado', { font: 'serif', size: 22, italic: true, fill: T.sub })
        : c.text(40, y + 8, x.name, { font: 'serif', size: 22, weight: 600 })) +
      c.text(470, y + 6, x.language, { size: 14, fill: T.sub }) + '</g>';
    for (let k = 0; k < n; k++) out += c.dot(640 + k * 20, y - 8, 14, T.dots[Math.min(4, 1 + Math.floor((k / 26) * 4))], c.a('pop', d + k * 0.03));
    out += `<g${c.a('fade', d + n * 0.03)}>` + c.text(W - 40, y + 8, `${x.contributions}`, { font: 'serif', size: 24, weight: 600, fill: ACCENT, anchor: 'end' }) + '</g>';
  });
  return [W, H, out];
}

function stack(c) {
  const items = cfg.stack, tile = 136, gap = 16, rows = Math.ceil(items.length / 8), top = 136;
  const H = top + rows * (tile + gap) - gap + 40;
  let out = c.head(W, 2, 'Ferramentas');
  items.forEach((it, i) => {
    const row = Math.floor(i / 8), inRow = Math.min(8, items.length - row * 8);
    const x = 40 + (8 - inRow) * (tile + gap) / 2 + (i % 8) * (tile + gap), y = top + row * (tile + gap);
    out += `<g${c.a('flip', 0.3 + i * 0.1)}>` +
      `<rect x="${r(x)}" y="${y}" width="${tile}" height="${tile}" rx="20" fill="${T.tile}"/>` +
      icon(it.icon, x + tile / 2 - 24, y + 28, 48, ACCENT) +
      c.text(x + tile / 2, y + tile - 24, it.name, { size: 14, anchor: 'middle' }) + '</g>';
  });
  return [W, H, out];
}

function stats(c) {
  const base = 330, H = 392;
  // Commits: a API pública não vê os privados; o work.json (gerado com seu token) vê
  const commits = Math.max(data.commits, WORK?.totals?.commits ?? 0);
  const prs = Math.max(data.prs, WORK?.totals?.prs ?? 0);
  const items = [['commits', commits], ['PRs', prs], ['issues', Math.max(data.issues, WORK?.totals?.issues ?? 0)], ['estrelas', data.stars], ['repos', data.repos]];
  let out = c.head(HALF, 3, 'Números') + c.sampleLabel(HALF);
  items.forEach(([label, n], i) => {
    // Escala log: números pequenos ainda viram pelo menos uma fileira
    const rows = n > 0 ? Math.min(7, 1 + Math.round(Math.log2(n))) : 0;
    const cx = 40 + i * 110 + 55, x = cx - 32;
    for (let b = 0; b < rows; b++) {
      const y = base - (b + 1) * 24, fill = T.dots[Math.max(1, 4 - Math.floor(b / 2))];
      out += `<g${c.a('drop', 0.3 + i * 0.2 + b * 0.1)}>${[0, 1, 2].map((k) => c.dot(x + k * 22, y, 20, fill)).join('')}</g>`;
    }
    out += `<g${c.a('fade', 0.6 + i * 0.2 + rows * 0.1)}>` +
      c.text(cx, base - rows * 24 - 14, fmtNum(n), { font: 'serif', size: 30, weight: 600, anchor: 'middle' }) + '</g>' +
      c.text(cx, base + 34, label, { size: 13, fill: T.sub, anchor: 'middle' });
  });
  return [HALF, H, out];
}

function languages(c) {
  const H = 392;
  const langs = WORK ? WORK.languages.map((l) => ({ name: l.name, size: l.share })) : data.languages ?? [];
  const top = langs.slice(0, 5);
  if (langs.length > 5) top[4] = { name: 'Outras', size: langs.slice(4).reduce((s, l) => s + l.size, 0) };
  const pct = percents(top.map((l) => l.size));
  if (top.length) assert.equal(pct.reduce((a, b) => a + b, 0), 100);
  const colors = []; pct.forEach((p, i) => { for (let k = 0; k < p; k++) colors.push(T.langs[i]); });
  let out = c.head(HALF, 4, 'Linguagens', WORK ? '12 meses' : '') + (WORK ? '' : c.sampleLabel(HALF));
  for (let i = 0; i < 100; i++) {
    const x = 40 + (i % 10) * 24, y = 132 + Math.floor(i / 10) * 24;
    out += c.dot(x, y, 20, T.dots[0]);
    if (colors[i]) out += c.dot(x, y, 20, colors[i], c.a('pop', 0.3 + i * 0.018));
  }
  top.forEach((l, i) => {
    const y = 158 + i * 42;
    out += `<g${c.a('slide', 0.6 + i * 0.25)}>` + c.dot(320, y - 15, 16, T.langs[i]) +
      c.text(348, y, l.name, { font: 'serif', size: 21 }) + c.text(HALF - 40, y, `${pct[i]}%`, { size: 15, fill: T.sub, anchor: 'end' }) + '</g>';
  });
  if (!top.length) out += c.text(320, 158, 'sem dados ainda', { font: 'serif', size: 20, italic: true, fill: T.sub });
  return [HALF, H, out];
}

function streak(c) {
  const cal = data.calendar ?? [];
  const { longest, current } = streaks(cal);
  const startDow = cal.length ? new Date(cal[0].date + 'T00:00:00Z').getUTCDay() : 0;
  const pos = (i) => [Math.floor((i + startDow) / 7), (i + startDow) % 7];
  // Gráfico na largura toda do cartão; os números ficam numa linha acima dele
  const weeks = Math.max(1, Math.ceil((cal.length + startDow) / 7));
  const P = Math.min(22, (W - 80) / weeks), S = r(P * 0.78), x0 = 40, y0 = 268, H = y0 + 7 * P + 62;
  let out = c.head(W, 5, 'Contribuições', 'último ano') + c.sampleLabel(W), months = '', lastW = -9, lastM = -1;
  cal.forEach((d, i) => {
    const [w, dow] = pos(i), m = new Date(d.date + 'T00:00:00Z').getUTCMonth();
    if (dow === 0 && m !== lastM && w - lastW >= 3) { months += c.text(x0 + w * P, y0 - 14, MONTHS[m], { size: 13, fill: T.sub }); lastM = m; lastW = w; }
    out += c.dot(x0 + w * P, y0 + dow * P, S, T.dots[d.level], c.a('pop', 0.3 + w * 0.04));
  });
  // A maior sequência ganha um anel, um dia por vez; a cor do dia continua a real
  const step = longest.len ? Math.min(0.15, 4 / longest.len) : 0;
  for (let i = longest.from ?? 0, k = 0; longest.len && i <= longest.to; i++, k++) {
    const [w, dow] = pos(i);
    out += c.dot(x0 + w * P - 2, y0 + dow * P - 2, S + 4, 'none', ` stroke="${T.text}" stroke-width="2"${c.a('lit', k * step)}`);
  }
  const ly = y0 + 7 * P + 26;
  if (longest.len) out += c.dot(x0, ly - 10, 14, 'none', ` stroke="${T.text}" stroke-width="2"`) + c.text(x0 + 24, ly + 4, 'maior sequência', { size: 13, fill: T.sub });
  out += months + c.text(W - 40 - 5 * 20 - 52, ly + 4, 'menos', { size: 13, fill: T.sub, anchor: 'end' }) +
    T.dots.map((s, i) => c.dot(W - 40 - 5 * 20 - 40 + i * 20, ly - 10, 14, s)).join('') +
    c.text(W - 40, ly + 4, 'mais', { size: 13, fill: T.sub, anchor: 'end' });
  const range = (s) => (s.len ? (s.from === s.to ? fmtDate(cal[s.from].date) : `${fmtDate(cal[s.from].date)} – ${fmtDate(cal[s.to].date)}`) : '—');
  const days = (n) => `${n} ${n === 1 ? 'dia' : 'dias'}`;
  out += `<g${c.a('fade', 0.5)}>` + c.text(40, 192, fmtNum(data.totalContributions ?? 0), { font: 'serif', size: 64, weight: 600, fill: ACCENT }) +
    c.text(40, 220, 'contribuições no último ano', { size: 13, fill: T.sub }) + '</g>' +
    `<g${c.a('fade', 0.8)}>` + c.text(460, 178, days(current.len), { font: 'serif', size: 32, weight: 600 }) +
    c.text(460, 204, `sequência atual · ${range(current)}`, { size: 13, fill: T.sub }) + '</g>' +
    `<g${c.a('fade', 1.1)}>` + c.text(860, 178, days(longest.len), { font: 'serif', size: 32, weight: 600 }) +
    c.text(860, 204, `maior sequência · ${range(longest)}`, { size: 13, fill: T.sub }) + '</g>';
  return [W, r(H), out];
}

function projectsTitle(c) {
  return [W, 128, c.head(W, 6, 'Projetos', `${cfg.projects.length} ${cfg.projects.length === 1 ? 'público' : 'públicos'}`)];
}

// Um projeto sozinho ocupa a largura toda; dois ou mais dividem a linha
const SOLO = cfg.projects.length === 1;
function project(p) {
  return (c) => {
    let out = `<g${c.a('rise', 0.1)}>` + c.text(40, 62, p.name, { font: 'serif', size: 28, weight: 600, fill: ACCENT }) + '</g>';
    wrapText(p.description, 50).slice(0, 2).forEach((line, i) => {
      out += `<g${c.a('fade', 0.4 + i * 0.15)}>` + c.text(40, 104 + i * 28, line, { font: 'serif', size: 20, italic: true, fill: T.sub }) + '</g>';
    });
    out += `<g${c.a('fade', 0.7)}>` + c.dot(40, 158, 14, ACCENT) + c.text(62, 170, p.language, { size: 14 }) + '</g>';
    let x = 62 + p.language.length * 8.4 + 24;
    (p.tags ?? []).forEach((tag, i) => {
      const w = tag.length * 7.8 + 26;
      out += `<g${c.a('pop', 0.9 + i * 0.15)}><rect x="${r(x)}" y="150" width="${r(w)}" height="28" rx="14" fill="${T.tile}"/>` +
        c.text(x + w / 2, 169, tag, { size: 13, anchor: 'middle' }) + '</g>';
      x += w + 10;
    });
    return [SOLO ? W : HALF, 212, out];
  };
}

function link(l) {
  return (c) => [300, 84,
    `<g${c.a('pop', 0)}>${icon(l.icon, 28, 28, 28, ACCENT)}</g>` +
    `<g${c.a('slide', 0.2)}>${c.text(72, 50, l.label, { font: 'serif', size: 22, weight: 600 })}</g>`];
}

function footer(c) {
  let out = `<g${c.a('rise', 0)}>` + c.text(40, 78, 'Obrigado pela visita.', { font: 'serif', size: 36, italic: true }) + '</g>' +
    `<g${c.a('late', 0)}>` + c.text(40, 116, 'esta página se atualiza sozinha todo dia', { size: 13, fill: T.sub }) + '</g>';
  for (let i = 0; i < 36; i++) out += c.dot(W - 40 - (36 - i) * 20 + 6, 60, 12, T.dots[1 + Math.floor((i / 36) * 4)], c.a('pop', 0.6 + i * 0.05));
  return [W, 160, out];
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
  ...(WORK?.repos.length ? [{ id: 'repos', draw: worked, alt: 'Onde mais trabalho: ' + WORK.repos.map((x) => `${x.name ?? 'privado'} (${x.language}, ${x.contributions})`).join('; ') }] : []),
  { id: 'stack', draw: stack, alt: 'Ferramentas: ' + cfg.stack.map((s) => s.name).join(', ') },
  { id: 'stats', draw: stats, alt: `Números: ${Math.max(data.commits, WORK?.totals?.commits ?? 0)} commits, ${Math.max(data.prs, WORK?.totals?.prs ?? 0)} PRs, ${Math.max(data.issues, WORK?.totals?.issues ?? 0)} issues, ${data.stars} estrelas, ${data.repos} repos`, half: true },
  { id: 'languages', draw: languages, alt: 'Linguagens: ' + (WORK?.languages ?? data.languages ?? []).slice(0, 5).map((l) => l.name).join(', '), half: true },
  { id: 'streak', draw: streak, alt: `${data.totalContributions} contribuições no último ano`, cycle: 14 },
  { id: 'projects', draw: projectsTitle, alt: 'Projetos' },
  ...cfg.projects.map((p, i) => ({ id: `project-${i + 1}`, draw: project(p), alt: `${p.name}: ${p.description}`, href: p.url, half: !SOLO })),
  ...cfg.links.map((l, i) => ({ id: `link-${i + 1}`, draw: link(l), alt: l.label, href: l.url, button: true })),
  { id: 'footer', draw: footer, alt: 'Obrigado pela visita' },
];

const cardsDir = new URL('cards/', here);
await rm(cardsDir, { recursive: true, force: true }); // some com cartões de projetos/links removidos do config
await mkdir(cardsDir, { recursive: true });
for (const card of cards) {
  const c = new Card(card.cycle);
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
