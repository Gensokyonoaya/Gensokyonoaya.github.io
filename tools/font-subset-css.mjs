// 只保留站点实际用到的字符所在的字体切片，生成 src/styles/fonts.css。
// 用法：node tools/font-subset-css.mjs（已挂在 predev / prebuild）
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const outFile = path.join(root, 'src', 'styles', 'fonts.css');

const scanDirs = ['src', 'public'];
const exts = new Set(['.astro', '.ts', '.tsx', '.js', '.mjs', '.md', '.mdx', '.css', '.txt', '.json', '.svg']);

// 字体来源：包名 → 要读的 CSS。subset 为 true 时只保留站点用得到的字符所在的切片
const sources = [
  { pkg: '@fontsource/noto-serif-sc', files: ['400.css', '700.css', '900.css'], subset: true },
  { pkg: '@fontsource/jetbrains-mono', files: ['latin-400.css'], subset: false },
];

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

const field = (block, name) => (block.match(new RegExp(name + ':\\s*([^;}]+)')) || [])[1]?.trim();

let css = '/* 由 tools/font-subset-css.mjs 生成：只保留站点实际用到的字符所在的字体切片。 */\n';
const stats = [];

for (const { pkg, files, subset } of sources) {
  const pkgDir = path.join(root, 'node_modules', ...pkg.split('/'));
  for (const file of files) {
    const src = fs.readFileSync(path.join(pkgDir, file), 'utf8');
    const blocks = src.match(/@font-face\s*\{[\s\S]*?\}/g) || [];
    let kept = 0;
    for (const block of blocks) {
      const range = field(block, 'unicode-range');
      const woff2 = (block.match(/url\(['"]?\.\/([^'")]+?\.woff2)['"]?\)/) || [])[1];
      if (!woff2) continue;
      if (subset) {
        if (!range) continue;
        const ranges = parseRange(range);
        if (!codes.some((cp) => ranges.some(([lo, hi]) => cp >= lo && cp <= hi))) continue;
      }
      kept++;
      css +=
        '@font-face {\n' +
        '  font-family: ' + field(block, 'font-family') + ';\n' +
        '  font-style: ' + (field(block, 'font-style') ?? 'normal') + ';\n' +
        '  font-display: ' + (field(block, 'font-display') ?? 'swap') + ';\n' +
        '  font-weight: ' + field(block, 'font-weight') + ';\n' +
        "  src: url('../../node_modules/" + pkg + '/' + woff2 + "') format('woff2');\n" +
        (range ? '  unicode-range: ' + range + ';\n' : '') +
        '}\n';
    }
    stats.push({ pkg, file, total: blocks.length, kept });
  }
}

fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, css, 'utf8');
console.log(JSON.stringify({ chars: codes.length, stats, outKB: Math.round(css.length / 1024) }));
