// Builds public/foods.json from the 日本食品標準成分表（八訂）本表.
//
// 1. Download the Excel of 本表 from the MEXT site (文部科学省 日本食品標準成分表（八訂）増補2023年).
// 2. In Excel: save the 本表 sheet as "CSV UTF-8".
// 3. node scripts/build-foods.mjs path/to/honpyo.csv
//
// Columns are detected from the header rows: 食品番号, 食品名, エネルギー(kcal), たんぱく質, 脂質, 炭水化物.
// Values such as "Tr", "(0.1)", "-", "*" are handled (Tr/- → 0, parentheses removed).
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const src = process.argv[2];
if (!src) { console.error('usage: node scripts/build-foods.mjs <本表.csv>'); process.exit(1); }

function parseCsv(text) {
  const rows = []; let row = []; let cell = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (ch !== '\r') cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

const rows = parseCsv(readFileSync(src, 'utf8').replace(/^﻿/, ''));
const head = rows.slice(0, 15);
const colText = (c) => head.map((r) => (r[c] ?? '').replace(/\s/g, '')).join('|');
const width = Math.max(...head.map((r) => r.length));
const cols = Array.from({ length: width }, (_, c) => colText(c));
const find = (pred) => cols.findIndex(pred);

const C = {
  id: find((t) => t.includes('食品番号')),
  name: find((t) => t.includes('食品名')),
  kcal: find((t) => t.includes('エネルギー') && t.includes('kcal')),
  p: find((t) => /たんぱく質/.test(t) && !/アミノ酸/.test(t)),
  f: find((t) => /脂質/.test(t) && !/トリアシル|脂肪酸|コレステロール/.test(t)),
  c: find((t) => /炭水化物/.test(t) && !/利用可能|単糖|質量|差引|繊維|糖アルコール/.test(t)),
};
for (const [k, v] of Object.entries(C)) if (v < 0) { console.error(`column not found: ${k}`); process.exit(1); }

const num = (s) => {
  const t = String(s ?? '').replace(/[()（）\s]/g, '');
  if (!t || t === '-' || t === 'Tr' || t === '*' || t === '−') return 0;
  const n = Number(t);
  return Number.isFinite(n) ? n : 0;
};
const clean = (s) => s.replace(/\s+/g, ' ').replace(/[＜<]([^＞>]*)[＞>]/g, '$1 ').replace(/［|］/g, ' ').trim();

const foods = [];
for (const r of rows) {
  const id = (r[C.id] ?? '').trim();
  if (!/^\d{5}$/.test(id)) continue;
  const name = clean(r[C.name] ?? '');
  if (!name) continue;
  foods.push({ id, name, per100: { kcal: num(r[C.kcal]), p: num(r[C.p]), f: num(r[C.f]), c: num(r[C.c]) }, source: 'mext8' });
}

// keep the hand-written aliases / units from the seed list for foods with the same name
const out = fileURLToPath(new URL('../public/foods.json', import.meta.url));
let seed = [];
try { seed = JSON.parse(readFileSync(out, 'utf8')).foods.filter((f) => f.source === 'seed'); } catch { /* none */ }
writeFileSync(out, JSON.stringify({
  source: '日本食品標準成分表（八訂）増補2023年（文部科学省）',
  built: new Date().toISOString().slice(0, 10),
  foods: [...seed.map((f) => ({ ...f })), ...foods],
}));
console.log(`wrote ${foods.length} foods (+${seed.length} seed) to public/foods.json`);
