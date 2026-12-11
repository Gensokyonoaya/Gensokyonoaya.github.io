// 生成文章页的卷草纹花边：角花、藤蔓带瓦片、报头花饰。
// 输出 src/generated/ornaments.ts（内联 SVG 片段；颜色用 CSS 变量，明暗主题自动跟随）。
// 用法：node tools/make-ornaments.mjs
import fs from 'node:fs';
import path from 'node:path';

const outFile = path.join(process.cwd(), 'src', 'generated', 'ornaments.ts');
fs.mkdirSync(path.dirname(outFile), { recursive: true });

const f = (n) => {
  const s = n.toFixed(2);
  return s.includes('.') ? s.replace(/\.?0+$/, '') : s;
};
const INK = 'style="fill:var(--orn-ink)"';
const pt = ([x, y]) => `${f(x)} ${f(y)}`;

// 渐细笔画：沿中心线两侧偏移成闭合多边形。比等宽 stroke 更像手绘的卷须。
const tapered = (pts, w0, w1, power = 1) => {
  const n = pts.length;
  const L = [], R = [];
  for (let i = 0; i < n; i++) {
    const [x, y] = pts[i];
    const [x0, y0] = pts[Math.max(0, i - 1)];
    const [x1, y1] = pts[Math.min(n - 1, i + 1)];
    let tx = x1 - x0, ty = y1 - y0;
    const len = Math.hypot(tx, ty) || 1;
    tx /= len; ty /= len;
    const t = i / (n - 1);
    const w = (w0 + (w1 - w0) * Math.pow(t, power)) / 2;
    L.push([x - ty * w, y + tx * w]);
    R.push([x + ty * w, y - tx * w]);
  }
  return `<path d="M${L.map(pt).join('L')}L${R.reverse().map(pt).join('L')}Z" ${INK}/>`;
};

// 阿基米德螺线：a0 起始角（度，0 = 右，90 = 下），sweep 为扫过的角度（负 = 屏幕上逆时针）
const spiral = (cx, cy, r0, r1, a0, sweep, steps = 32) => {
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = ((a0 + sweep * t) * Math.PI) / 180;
    const r = r0 + (r1 - r0) * t;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return pts;
};

// 三次贝塞尔采样
const bezier = (p0, p1, p2, p3, steps = 12) => {
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, u = 1 - t;
    pts.push([
      u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
    ]);
  }
  return pts;
};

// 叶片：两段二次曲线围成的杏仁形 + 中脉
const leaf = (x, y, ang, len, wid) => {
  const a = (ang * Math.PI) / 180;
  const dx = Math.cos(a), dy = Math.sin(a);
  const nx = -dy, ny = dx;
  const tx = x + dx * len, ty = y + dy * len;
  const mx = x + dx * len * 0.42, my = y + dy * len * 0.42;
  return (
    `<path d="M${f(x)} ${f(y)}Q${f(mx + nx * wid)} ${f(my + ny * wid)} ${f(tx)} ${f(ty)}Q${f(mx - nx * wid)} ${f(my - ny * wid)} ${f(x)} ${f(y)}Z" style="fill:var(--orn-leaf);stroke:var(--orn-ink);stroke-width:.45;stroke-linejoin:round"/>` +
    `<path d="M${f(x + dx * len * 0.1)} ${f(y + dy * len * 0.1)}L${f(x + dx * len * 0.72)} ${f(y + dy * len * 0.72)}" style="fill:none;stroke:var(--orn-ink);stroke-width:.35;stroke-linecap:round;opacity:.55"/>`
  );
};
const berry = (x, y, r) => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" style="fill:var(--seal)"/>`;
const gold = (x, y, r) => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" style="fill:var(--orn-gold)"/>`;

// ---- 藤蔓带瓦片：48×48 一个周期，左右可无缝平铺 ----
const vineTile = () => {
  const out = [];
  const stem = [];
  for (let x = 0; x <= 48; x += 2) stem.push([x, 24 + 6 * Math.sin((2 * Math.PI * x) / 48)]);
  out.push(`<path d="M${stem.map(pt).join('L')}" style="fill:none;stroke:var(--orn-ink);stroke-width:1.25;stroke-linecap:round;stroke-linejoin:round"/>`);
  // 波峰、波谷各分出一支卷须，卷向波谷内侧，卷心一颗浆果
  out.push(tapered(spiral(12, 21, 9, 2.3, 90, -486), 1.15, 0.35));
  out.push(tapered(spiral(36, 27, 9, 2.3, -90, 486), 1.15, 0.35));
  out.push(berry(12, 21, 1.9));
  out.push(berry(36, 27, 1.9));
  // 波节处的对叶
  out.push(leaf(24, 24, -118, 6.5, 2.8));
  out.push(leaf(24, 24, -62, 6.5, 2.8));
  out.push(leaf(0, 24, 58, 6.5, 2.8));
  out.push(leaf(48, 24, 122, 6.5, 2.8));
  out.push(gold(24, 31, 1.25));
  out.push(gold(0, 15, 1.25));
  out.push(gold(48, 15, 1.25));
  return out.join('');
};

// ---- 角花：48×48，卷角（画心双线框的角）在右下角 (48,48)；绕对角线镜像 ----
const corner = () => {
  const out = [];
  const [cx, cy] = [31, 17];
  // 两支卷须：从角花沿框边外侧上行 / 左行，再卷向角内
  out.push(tapered(spiral(cx, cy, 10.5, 2.4, -15, -475, 40), 1.2, 0.35));
  out.push(tapered(spiral(cy, cx, 10.5, 2.4, 105, 475, 40), 1.2, 0.35));
  out.push(berry(cx, cy, 2));
  out.push(berry(cy, cx, 2));
  out.push(tapered(bezier([42.6, 41.5], [43.6, 33], [43.2, 22], [41.14, 14.28]), 1.35, 1.15));
  out.push(tapered(bezier([41.5, 42.6], [33, 43.6], [22, 43.2], [14.28, 41.14]), 1.35, 1.15));
  // 茎上的叶
  out.push(leaf(43, 28, 200, 7, 3));
  out.push(leaf(28, 43, -110, 7, 3));
  out.push(leaf(43.2, 22, -20, 4.6, 2.4));
  out.push(leaf(22, 43.2, 110, 4.6, 2.4));
  // 角花：四瓣 + 朱红花心，压在框角上
  for (const a of [45, 135, 225, 315]) out.push(leaf(43.5, 43.5, a, 5.2, 3.2));
  out.push(berry(43.5, 43.5, 1.8));
  // 对角线上的对叶与金点
  out.push(leaf(40.5, 40.5, 214, 8, 3));
  out.push(leaf(40.5, 40.5, 236, 8, 3));
  out.push(gold(20, 20, 1.3));
  out.push(gold(13.5, 13.5, 0.9));
  return out.join('');
};

// ---- 报头花饰：120×28，左右对称 ----
const sprig = () => {
  const out = [];
  out.push(tapered(bezier([57.5, 14.5], [52, 14.5], [46, 6.5], [40, 6.5]), 1.3, 1.1));
  out.push(tapered(bezier([62.5, 14.5], [68, 14.5], [74, 6.5], [80, 6.5]), 1.3, 1.1));
  out.push(tapered(spiral(40, 15, 8.5, 2.2, -90, -450), 1.1, 0.35));
  out.push(tapered(spiral(80, 15, 8.5, 2.2, -90, 450), 1.1, 0.35));
  out.push(berry(40, 15, 1.9));
  out.push(berry(80, 15, 1.9));
  out.push(berry(60, 14.5, 2.2));
  out.push(leaf(60, 14.5, -150, 8, 3.4));
  out.push(leaf(60, 14.5, -30, 8, 3.4));
  out.push(leaf(31.6, 15, 180, 5, 2.4));
  out.push(leaf(88.4, 15, 0, 5, 2.4));
  out.push(gold(27, 21, 1.2));
  out.push(gold(93, 21, 1.2));
  return out.join('');
};

// ---- 卷口：20×100 的椭圆截面。皮革卷成的螺旋，圈心偏下、圈距不等，最外一圈的末端从轮廓上拖出去 ----
const rollEnd = () => {
  const pts = [];
  const turns = 3.6, steps = 130;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = ((-104 + turns * 360 * t) * Math.PI) / 180;
    const k = Math.pow(t, 0.86);
    const tail = Math.exp(-t * 30); // 起始一小段贴着轮廓：外层皮的自由边
    const rx = 8.6 * (1 - 0.84 * k) + 0.8 * tail;
    const ry = 47 * (1 - 0.87 * k) + 2.3 * tail;
    pts.push([10 + 0.6 * k + rx * Math.cos(a), 50 + 3 * k + ry * Math.sin(a)]);
  }
  return (
    `<ellipse cx="10" cy="50" rx="9.4" ry="49.3" style="fill:var(--leather-outer)"/>` +
    `<path d="M${pts.map(pt).join('L')}" style="fill:none;stroke:var(--leather-core);stroke-width:1.1;stroke-linecap:round;stroke-linejoin:round"/>` +
    `<ellipse cx="10" cy="50" rx="9.4" ry="49.3" style="fill:none;stroke:rgba(0,0,0,.4);stroke-width:1"/>` +
    `<ellipse cx="10.6" cy="53" rx="1.3" ry="5.6" style="fill:var(--wood)"/>`
  );
};

const file = `// 由 tools/make-ornaments.mjs 生成，请勿手改。
// 坐标系：角花 48×48（框角在右下角 (48,48)）；藤蔓瓦片 48×48 一个周期；报头花饰 120×28；卷口螺旋 20×100。
export const CORNER = ${JSON.stringify(corner())};
export const VINE_TILE = ${JSON.stringify(vineTile())};
export const SPRIG = ${JSON.stringify(sprig())};
export const ROLL_END = ${JSON.stringify(rollEnd())};
`;
fs.writeFileSync(outFile, file);
console.log('ornaments.ts', (file.length / 1024).toFixed(1), 'KB');
