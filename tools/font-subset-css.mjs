// 只保留站点实际用到的字符所在的字体切片，生成 src/styles/fonts.css。
// 用法：node tools/font-subset-css.mjs（已挂在 predev / prebuild）
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const pkgDir = path.join(root, 'node_modules', 'lxgw-wenkai-webfont');
const outFile = path.join(root, 'src', 'styles', 'fonts.css');

const scanDirs = ['src', 'public'];
const exts = new Set(['.astro', '.ts', '.tsx', '.js', '.mjs', '.md', '.mdx', '.css', '.txt', '.json', '.svg']);

function walk(dir, acc) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) { walk(p, acc); continue; }
    if (exts.has(path.extname(entry.name))) acc.push(p);
  }
  return acc;
}

const chars = new Set();
const addRange = (lo, hi) => { for (let cp = lo; cp <= hi; cp++) chars.add(String.fromCodePoint(cp)); };
addRange(0x20, 0x7e);      // ASCII；其余字符全部来自 src/ 与 public/ 的实际文本

for (const dir of scanDirs) {
  const abs = path.join(root, dir);
  if (!fs.existsSync(abs)) continue;
  for (const file of walk(abs, [])) {
    for (const ch of fs.readFileSync(file, 'utf8')) chars.add(ch);
  }
}

const codes = [...chars].map((c) => c.codePointAt(0)).filter((cp) => cp > 0x1f);

function parseRange(spec) {
  const out = [];
  for (const part of spec.split(',')) {
    const t = part.trim().replace(/^U\+/i, '');
    if (!t) continue;
    if (t.includes('?')) {
      out.push([parseInt(t.replace(/\?/g, '0'), 16), parseInt(t.replace(/\?/g, 'F'), 16)]);
    } else if (t.includes('-')) {
      const [a, b] = t.split('-');
      out.push([parseInt(a, 16), parseInt(b, 16)]);
    } else {
      const v = parseInt(t, 16);
      out.push([v, v]);
    }
  }
  return out;
}

const weights = [
  { file: 'lxgwwenkai-regular.css', weight: 400 },
  { file: 'lxgwwenkai-bold.css', weight: 700 },
];

let css = '/* 由 tools/font-subset-css.mjs 生成：只保留站点实际用到的字符所在的字体切片。 */\n';
const stats = [];

for (const w of weights) {
  const src = fs.readFileSync(path.join(pkgDir, w.file), 'utf8');
  const blocks = src.match(/@font-face\s*\{[\s\S]*?\}/g) || [];
  let kept = 0;
  for (const block of blocks) {
    const rangeMatch = block.match(/unicode-range:\s*([^;}]+)/);
    const urlMatch = block.match(/url\(['"]?\.\/([^'")]+)['"]?\)/);
    if (!rangeMatch || !urlMatch) continue;
    const ranges = parseRange(rangeMatch[1]);
    const hit = codes.some((cp) => ranges.some(([lo, hi]) => cp >= lo && cp <= hi));
    if (!hit) continue;
    kept++;
    css += block.replace(/url\(['"]?\.\/([^'")]+)['"]?\)/, "url('../../node_modules/lxgw-wenkai-webfont/$1')") + '\n';
  }
  stats.push({ weight: w.weight, total: blocks.length, kept });
}

fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, css, 'utf8');
console.log(JSON.stringify({ chars: codes.length, stats, outKB: Math.round(css.length / 1024) }));
