// 生成文章页的羊皮纸、皮革、缝线纹理与毛边遮罩（逐像素合成 → sharp → WebP）
// 用法：node tools/make-assets.mjs
//
// 约定：
// - 羊皮纸纹理是不透明灰度图：明色用 multiply（白 = 不变），暗色用 soft-light（中灰 = 不变）。
// - 皮革纹理以中灰为中心，明暗两套共用，用 soft-light 叠在皮革底色上。
// - 毛边遮罩与纸边条共用同一条轮廓函数，所以纸边的亮线紧贴毛边。
// - 所有瓦片在两个方向上都可平铺。
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const outDir = path.join(process.cwd(), 'src', 'assets');
fs.mkdirSync(outDir, { recursive: true });
const TAU = Math.PI * 2;

const mulberry32 = (a) => () => {
  a |= 0; a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smoothstep = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

// ---------- 可平铺的值噪声 ----------
const lattices = new Map();
const lattice = (period, seed) => {
  const key = period + ':' + seed;
  let g = lattices.get(key);
  if (!g) {
    const rnd = mulberry32(seed * 7919 + period);
    g = new Float32Array(period * period);
    for (let i = 0; i < g.length; i++) g[i] = rnd();
    lattices.set(key, g);
  }
  return g;
};
const valueNoise = (g, period, x, y) => {
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = x - x0, fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const xa = ((x0 % period) + period) % period, xb = (xa + 1) % period;
  const ya = ((y0 % period) + period) % period, yb = (ya + 1) % period;
  const a = g[ya * period + xa], b = g[ya * period + xb], c = g[yb * period + xa], d = g[yb * period + xb];
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
};
// x、y 是瓦片内的归一化坐标；basePeriod 是第一层的格点数（瓦片边长 ÷ 第一层波长）
const fbm = (x, y, basePeriod, octaves, seed) => {
  let amp = 0.5, sum = 0, norm = 0, p = basePeriod;
  for (let o = 0; o < octaves; o++) {
    sum += amp * valueNoise(lattice(p, seed + o * 131), p, x * p, y * p);
    norm += amp; amp *= 0.5; p *= 2;
  }
  return sum / norm;
};

// 矩形格的值噪声：x、y 方向的格数不同，用来拉出纤维
const lattice2 = (px, py, seed) => {
  const rnd = mulberry32(seed * 7919 + px * 31 + py);
  const g = new Float32Array(px * py);
  for (let i = 0; i < g.length; i++) g[i] = rnd();
  return g;
};
const valueNoise2 = (g, px, py, x, y) => {
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = x - x0, fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const xa = ((x0 % px) + px) % px, xb = (xa + 1) % px;
  const ya = ((y0 % py) + py) % py, yb = (ya + 1) % py;
  const a = g[ya * px + xa], b = g[ya * px + xb], c = g[yb * px + xa], d = g[yb * px + xb];
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
};
// 柔边色块（可平铺）：高斯衰减，用于污渍
const blob = (map, W, H, cx, cy, r, alpha) => {
  const x0 = Math.floor(cx - r * 2), x1 = Math.ceil(cx + r * 2);
  const y0 = Math.floor(cy - r * 2), y1 = Math.ceil(cy + r * 2);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const d2 = ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2) / (r * r);
      const a = alpha * Math.exp(-d2 * 1.4);
      if (a < 0.002) continue;
      const i = (((y % H) + H) % H) * W + (((x % W) + W) % W);
      map[i] += a;
    }
  }
};

// ---------- 可平铺的 Worley 距离场 ----------
const worley = (size, cells, jitter, seed) => {
  const rnd = mulberry32(seed);
  const c = size / cells;
  const px = new Float32Array(cells * cells), py = new Float32Array(cells * cells);
  for (let i = 0; i < cells * cells; i++) {
    px[i] = (0.5 + (rnd() - 0.5) * jitter) * c;
    py[i] = (0.5 + (rnd() - 0.5) * jitter) * c;
  }
  const f1 = new Float32Array(size * size), f2 = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const cy = Math.floor(y / c);
    for (let x = 0; x < size; x++) {
      const cx = Math.floor(x / c);
      let d1 = Infinity, d2 = Infinity;
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const gx = cx + ox, gy = cy + oy;
          const wi = (((gy % cells) + cells) % cells) * cells + (((gx % cells) + cells) % cells);
          const d = Math.hypot(x + 0.5 - (gx * c + px[wi]), y + 0.5 - (gy * c + py[wi]));
          if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
        }
      }
      f1[y * size + x] = d1; f2[y * size + x] = d2;
    }
  }
  return { f1, f2, c };
};

// ---------- 浮雕光照：光从左上来，向右、向下升高的坡受光 ----------
const emboss = (h, size) => {
  const out = new Float32Array(size * size);
  const lx = 0.62, ly = 0.78;
  for (let y = 0; y < size; y++) {
    const yu = ((y - 1 + size) % size) * size, yd = ((y + 1) % size) * size, yc = y * size;
    for (let x = 0; x < size; x++) {
      const xl = (x - 1 + size) % size, xr = (x + 1) % size;
      out[yc + x] = (h[yc + xr] - h[yc + xl]) * 0.5 * lx + (h[yd + x] - h[yu + x]) * 0.5 * ly;
    }
  }
  return out;
};
// 归零均值、缩放到指定标准差
const normalize = (arr, target) => {
  let m = 0;
  for (let i = 0; i < arr.length; i++) m += arr[i];
  m /= arr.length;
  let s = 0;
  for (let i = 0; i < arr.length; i++) s += (arr[i] - m) * (arr[i] - m);
  const k = target / (Math.sqrt(s / arr.length) || 1);
  for (let i = 0; i < arr.length; i++) arr[i] = (arr[i] - m) * k;
  return arr;
};

// ---------- 在 alpha 图上画线段（坐标为像素，可平铺） ----------
const stroke = (map, W, H, x0, y0, x1, y1, width, alpha) => {
  const hw = width / 2;
  const minX = Math.floor(Math.min(x0, x1) - hw - 1), maxX = Math.ceil(Math.max(x0, x1) + hw + 1);
  const minY = Math.floor(Math.min(y0, y1) - hw - 1), maxY = Math.ceil(Math.max(y0, y1) + hw + 1);
  const vx = x1 - x0, vy = y1 - y0, len2 = vx * vx + vy * vy || 1;
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const px = x + 0.5, py = y + 0.5;
      const t = clamp01(((px - x0) * vx + (py - y0) * vy) / len2);
      const cov = clamp01(hw + 0.6 - Math.hypot(px - (x0 + vx * t), py - (y0 + vy * t)));
      if (cov <= 0) continue;
      const i = (((y % H) + H) % H) * W + (((x % W) + W) % W);
      if (alpha * cov > map[i]) map[i] = alpha * cov;
    }
  }
};
// 软边圆点（可平铺）
const dot = (map, W, H, cx, cy, r, alpha) => {
  const x0 = Math.floor(cx - r - 1), x1 = Math.ceil(cx + r + 1);
  const y0 = Math.floor(cy - r - 1), y1 = Math.ceil(cy + r + 1);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const cov = clamp01(r + 0.5 - Math.hypot(x + 0.5 - cx, y + 0.5 - cy));
      if (cov <= 0) continue;
      const i = (((y % H) + H) % H) * W + (((x % W) + W) % W);
      map[i] += alpha * cov;
    }
  }
};

const grayBuf = (f) => {
  const b = Buffer.alloc(f.length);
  for (let i = 0; i < f.length; i++) b[i] = Math.round(clamp01(f[i]) * 255);
  return b;
};
const rgbaBuf = (W, H, fn) => {
  const b = Buffer.alloc(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    const [r, g, bl, a] = fn(i);
    b[i * 4] = r; b[i * 4 + 1] = g; b[i * 4 + 2] = bl; b[i * 4 + 3] = a;
  }
  return b;
};
const transpose = (src, W, H, ch) => {
  const dst = Buffer.alloc(src.length);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      for (let c = 0; c < ch; c++) dst[(x * H + y) * ch + c] = src[(y * W + x) * ch + c];
    }
  }
  return dst;
};
// 上下翻转：外沿从瓦片上边换到下边（下边用）
const flipV = (src, W, H, ch) => {
  const dst = Buffer.alloc(src.length);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      for (let c = 0; c < ch; c++) dst[((H - 1 - y) * W + x) * ch + c] = src[(y * W + x) * ch + c];
    }
  }
  return dst;
};
// 左右翻转：外沿从瓦片左边换到右边（右边用）
const flipH = (src, W, H, ch) => {
  const dst = Buffer.alloc(src.length);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      for (let c = 0; c < ch; c++) dst[(y * W + (W - 1 - x)) * ch + c] = src[(y * W + x) * ch + c];
    }
  }
  return dst;
};

// ---------- 羊皮纸：细颗粒 + 毛囊点 ----------
// 返回"变暗量"，明色版 gray = 1 − d，暗色版 gray = 0.5 − 0.9·d
const parchmentGrain = ({ size = 256, seed = 11 }) => {
  const d = new Float32Array(size * size);
  const rnd = mulberry32(seed);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      d[y * size + x] = (fbm(x / size, y / size, 64, 2, seed) - 0.5) * 0.14 + (rnd() - 0.5) * 0.03;
    }
  }
  // 毛囊：成簇成行的小暗点
  const clusters = Math.round((size * size) / 1500);
  for (let k = 0; k < clusters; k++) {
    const cx = rnd() * size, cy = rnd() * size;
    const ang = rnd() * TAU;
    const n = 3 + Math.floor(rnd() * 3);
    const gap = 1.5 + rnd() * 0.9;
    const a = 0.1 + rnd() * 0.14;
    for (let j = 0; j < n; j++) {
      const off = (j - (n - 1) / 2) * gap;
      dot(d, size, size, cx + Math.cos(ang) * off + (rnd() - 0.5) * 0.4, cy + Math.sin(ang) * off + (rnd() - 0.5) * 0.4, 0.45 + rnd() * 0.25, a * (0.7 + rnd() * 0.6));
    }
  }
  return d;
};

// ---------- 羊皮纸：浮雕光照的起伏 ----------
const parchmentCockle = ({ size = 1024, seed = 23 }) => {
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) h[y * size + x] = fbm(x / size, y / size, 2, 3, seed);
  }
  return normalize(emboss(h, size), 0.035);
};

// ---------- 羊皮纸：水渍边、血管纹、疤痕、霉点 ----------
const parchmentStain = ({ size = 1024, seed = 41 }) => {
  const d = new Float32Array(size * size);
  const rnd = mulberry32(seed);
  // 水渍：外深内浅的圈
  for (let k = 0; k < 5; k++) {
    const R = 18 + rnd() * 40;
    const cx = R * 1.5 + rnd() * (size - R * 3), cy = R * 1.5 + rnd() * (size - R * 3);
    const ph = [rnd() * TAU, rnd() * TAU, rnd() * TAU];
    const a1 = 0.1 + rnd() * 0.12, a2 = 0.06 + rnd() * 0.08, a3 = 0.04 + rnd() * 0.05;
    const inner = 0.008 + rnd() * 0.014, rim = 0.028 + rnd() * 0.03;
    const x0 = Math.floor(cx - R * 1.5), x1 = Math.ceil(cx + R * 1.5);
    const y0 = Math.floor(cy - R * 1.5), y1 = Math.ceil(cy + R * 1.5);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
        const rho = Math.hypot(dx, dy), th = Math.atan2(dy, dx);
        const edge = R * (1 + a1 * Math.sin(2 * th + ph[0]) + a2 * Math.sin(3 * th + ph[1]) + a3 * Math.sin(5 * th + ph[2]));
        const dist = edge - rho;
        d[y * size + x] += dist > 0
          ? inner + rim * Math.exp(-(((dist - 2) / 3.2) ** 2))
          : rim * 0.55 * Math.exp(-((dist / 3.4) ** 2));
      }
    }
  }
  // 血管纹：短而分叉、越走越淡的细纹
  const vein = (x, y, ang, len, width, depth) => {
    const steps = Math.round(len / 5);
    for (let s = 0; s < steps; s++) {
      ang += (rnd() - 0.5) * 0.5;
      const nx = x + 5 * Math.cos(ang), ny = y + 5 * Math.sin(ang);
      stroke(d, size, size, x, y, nx, ny, width, 0.04 * (1 - s / steps));
      if (depth < 2 && rnd() < 0.07) vein(nx, ny, ang + (rnd() < 0.5 ? -1 : 1) * (0.5 + rnd() * 0.5), len * (0.3 + rnd() * 0.3), width * 0.8, depth + 1);
      x = nx; y = ny;
    }
  };
  for (let k = 0; k < 4; k++) vein(120 + rnd() * (size - 240), 120 + rnd() * (size - 240), rnd() * TAU, 140 + rnd() * 160, 3.4, 0);
  // 疤痕：几道短而直的细痕
  for (let k = 0; k < 6; k++) {
    const x = 60 + rnd() * (size - 120), y = 60 + rnd() * (size - 120);
    const ang = rnd() * TAU, len = 18 + rnd() * 44;
    stroke(d, size, size, x, y, x + Math.cos(ang) * len, y + Math.sin(ang) * len, 0.9, 0.07 + rnd() * 0.06);
  }
  // 霉点
  for (let k = 0; k < 70; k++) {
    dot(d, size, size, rnd() * size, rnd() * size, 0.5 + rnd() * rnd() * 2, 0.08 + rnd() * 0.2);
  }
  return d;
};

// ---------- 毛边轮廓：遮罩与纸边条共用（周期 512） ----------
const deckle = (seed) => {
  const rnd = mulberry32(seed);
  const ph = [rnd() * TAU, rnd() * TAU, rnd() * TAU, rnd() * TAU];
  const tears = [];
  const n = 3 + Math.floor(rnd() * 2);
  for (let i = 0; i < n; i++) {
    tears.push({ c: (i + 0.15 + rnd() * 0.7) * (512 / n), w: 7 + rnd() * 24, d: 2.2 + rnd() * rnd() * 8.5, p: 1.1 + rnd() * 0.9, j: rnd() * TAU });
  }
  for (let i = 0; i < 7; i++) tears.push({ c: rnd() * 512, w: 2.5 + rnd() * 5, d: 0.8 + rnd() * 2.2, p: 1, j: 0 });
  const jit = new Float32Array(1025);
  for (let i = 0; i < 1025; i++) jit[i] = (rnd() - 0.5) * 0.24;
  jit[1024] = jit[0];
  return (x) => {
    const t = (x / 512) * TAU;
    let v = 0.45 + 0.25 * Math.sin(3 * t + ph[0]) + 0.2 * Math.sin(7 * t + ph[1]) + 0.15 * Math.sin(17 * t + ph[2]) + 0.1 * Math.sin(41 * t + ph[3]);
    for (const tr of tears) {
      let dx = Math.abs(x - tr.c);
      dx = Math.min(dx, 512 - dx);
      const u = dx / tr.w;
      if (u < 1) v += tr.d * Math.pow(1 - u, tr.p) * (0.84 + 0.16 * Math.sin(u * 11 + tr.j));
    }
    return Math.max(0.12, v + jit[Math.round(x * 2)]);
  };
};

const EDGE = { t: 101, b: 202, l: 303, r: 404 };
const EDGE_W = 512, EDGE_H = 64;

// 纸边积尘：不透明灰度，multiply
const edgeGrime = (seed) => {
  const prof = deckle(seed);
  const f = new Float32Array(EDGE_W * EDGE_H);
  for (let x = 0; x < EDGE_W; x++) {
    const dep = prof(x);
    for (let y = 0; y < EDGE_H; y++) {
      const d = y + 0.5 - dep;
      f[y * EDGE_W + x] = d < 0 ? 1 : 1 - (0.06 * Math.exp(-d / 14) + 0.035 * Math.exp(-d / 40)) * (1 - smoothstep(40, 64, d));
    }
  }
  return f;
};

// 纸边线条：RGBA。lit = 受光边（上、左），否则背光边（下、右）
const edgeRim = (seed, lit, mode) => {
  const prof = deckle(seed);
  const W = EDGE_W, H = EDGE_H;
  const dark = new Float32Array(W * H), light = new Float32Array(W * H);
  const rnd = mulberry32(seed + 17);
  for (let x = 0; x < W; x++) {
    const dep = prof(x);
    for (let y = 0; y < H; y++) {
      const d = y + 0.5 - dep;
      if (d < -1) continue;
      const i = y * W + x;
      if (lit) light[i] = 0.8 * Math.exp(-(((d - 0.35) / 0.7) ** 2));
      else {
        dark[i] = 0.32 * Math.exp(-(((d - 0.4) / 0.7) ** 2));
        light[i] = 0.2 * Math.exp(-(((d - 2.6) / 0.9) ** 2));
      }
    }
  }
  // 裂痕：从毛边向纸心伸出，带分叉
  for (let k = 0; k < 10; k++) {
    let x = 20 + rnd() * (W - 40), y = prof(x) - 0.5;
    let a = Math.PI / 2 + (rnd() - 0.5) * 0.7;
    const steps = 3 + Math.floor(rnd() * rnd() * 14);
    const w = 0.5 + rnd() * 0.4, al = 0.3 + rnd() * 0.25;
    for (let s = 0; s < steps; s++) {
      a += (Math.PI / 2 - a) * 0.15 + (rnd() - 0.5) * 0.8;
      const nx = x + 2 * Math.cos(a), ny = y + 2 * Math.sin(a);
      stroke(dark, W, H, x, y, nx, ny, w, al);
      if (rnd() < 0.3) stroke(dark, W, H, nx, ny, nx + 3 * Math.cos(a + 0.9), ny + 3 * Math.sin(a + 0.9), 0.4, al * 0.7);
      x = nx; y = ny;
    }
  }
  // 折印：从毛边伸进纸面的一小段
  for (let k = 0; k < 3; k++) {
    const x = 30 + rnd() * (W - 60), y = prof(x) - 0.5;
    const len = 18 + Math.pow(rnd(), 1.5) * 38;
    const tilt = (rnd() - 0.5) * 6;
    stroke(dark, W, H, x, y, x + tilt, y + len, 2.4, 0.05 + rnd() * 0.03);
    stroke(dark, W, H, x, y, x + tilt, y + len, 0.5, 0.2 + rnd() * 0.14);
  }
  // 细屑
  for (let k = 0; k < 36; k++) {
    const x = rnd() * W, y = prof(x) + 3 + rnd() * 48;
    dot(dark, W, H, x, y, 0.25 + rnd() * 0.35, 0.2 + rnd() * 0.3);
  }
  const L = mode === 'light' ? [255, 251, 240] : [255, 240, 214];
  const D = mode === 'light' ? [52, 34, 14] : [0, 0, 0];
  const dim = mode === 'light' ? 1 : 0.6;
  return rgbaBuf(W, H, (i) => {
    const aL = light[i] * dim, aD = Math.min(0.95, dark[i]) * dim;
    const a = aL + aD * (1 - aL);
    if (a <= 0.004) return [0, 0, 0, 0];
    return [
      Math.round((L[0] * aL + D[0] * aD * (1 - aL)) / a),
      Math.round((L[1] * aL + D[1] * aD * (1 - aL)) / a),
      Math.round((L[2] * aL + D[2] * aD * (1 - aL)) / a),
      Math.round(a * 255),
    ];
  });
};

// 毛边撕口遮罩（2× 分辨率）：白 = 这一条里被撕掉的部分。
// 四张撕口遮罩从一张满幅遮罩里减去（mask-composite: subtract），剩下的就是带毛边的羊皮纸。
// 所有瓦片都按"外沿在上边"生成，再按所在边翻转：下边上下翻，右边转置后左右翻。
const edgeMask = (seed) => {
  const prof = deckle(seed);
  const W = 1024, H = 48;
  return rgbaBuf(W, H, (i) => {
    const x = i % W, row = Math.floor(i / W);
    const keep = clamp01(row / 2 - prof(x / 2) + 0.25);
    return [255, 255, 255, Math.round((1 - keep) * 255)];
  });
};

// ---------- 皮革外侧（粒面）：Voronoi 荔枝纹，胞格约 5.5px，带细折痕 ----------
const leatherOuter = ({ size = 192, cells = 35, seed = 53 }) => {
  const w = worley(size, cells, 0.85, seed);
  const h = new Float32Array(size * size);
  for (let i = 0; i < h.length; i++) {
    h[i] = smoothstep(0, w.c * 0.55, w.f2[i] - w.f1[i]) * (1 - 0.35 * Math.min(1, (w.f1[i] / (w.c * 0.6)) ** 2));
  }
  const e = normalize(emboss(h, size), 0.075);
  const rnd = mulberry32(seed + 5);
  const g = new Float32Array(size * size);
  let creaseMean = 0;
  for (let i = 0; i < g.length; i++) {
    const crease = 1 - smoothstep(0, 1.8, w.f2[i] - w.f1[i]);
    g[i] = crease;
    creaseMean += crease;
  }
  creaseMean /= g.length;
  // 细折痕：几条略弯的暗线加亮边（粒面起折）
  const dark = new Float32Array(size * size), light = new Float32Array(size * size);
  for (let k = 0; k < 5; k++) {
    let x = rnd() * size, y = rnd() * size, a = rnd() * TAU;
    const steps = 14 + Math.floor(rnd() * 22);
    for (let s = 0; s < steps; s++) {
      a += (rnd() - 0.5) * 0.3;
      const nx = x + 3 * Math.cos(a), ny = y + 3 * Math.sin(a);
      const fade = 1 - s / steps;
      stroke(dark, size, size, x, y, nx, ny, 0.8, 0.07 * fade + 0.02);
      stroke(light, size, size, x + 0.9, y + 0.9, nx + 0.9, ny + 0.9, 0.6, 0.04 * fade + 0.01);
      x = nx; y = ny;
    }
  }
  // 减去沟纹的均值，保持整体以中灰为中心（soft-light 下不改变皮革底色的明度）
  for (let i = 0; i < g.length; i++) g[i] = 0.5 + e[i] - 0.1 * (g[i] - creaseMean) + light[i] - dark[i] + (rnd() - 0.5) * 0.025;
  return g;
};

// ---------- 皮革内侧（肉面）：细纤维绒面，哑光 ----------
const leatherInner = ({ size = 192, seed = 61 }) => {
  const g = new Float32Array(size * size);
  const A = lattice2(43, 192, seed), B = lattice2(192, 54, seed + 1), C = lattice2(96, 96, seed + 2);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      const a = valueNoise2(A, 43, 192, u * 43, v * 192);   // 横向纤维：长约 4.5px、宽约 1px
      const b = valueNoise2(B, 192, 54, u * 192, v * 54);   // 纵向纤维
      const c = valueNoise2(C, 96, 96, u * 96, v * 96);     // 细颗粒
      g[y * size + x] = (a - 0.5) * 0.6 + (b - 0.5) * 0.35 + (c - 0.5) * 0.25;
    }
  }
  normalize(g, 0.035);
  const rnd = mulberry32(seed + 7);
  const pores = new Float32Array(size * size);
  for (let k = 0; k < 70; k++) dot(pores, size, size, rnd() * size, rnd() * size, 0.4 + rnd() * 0.25, 0.05 + rnd() * 0.05);
  for (let i = 0; i < g.length; i++) g[i] = 0.5 + g[i] - pores[i] + (rnd() - 0.5) * 0.02;
  return g;
};

// ---------- 皮革：包浆（大尺度深浅、污渍、圆润的长折痕、磨痕、局部细裂纹） ----------
const leatherPatina = ({ size = 512, seed = 71 }) => {
  const g = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      g[y * size + x] = 0.5 + (fbm(u, v, 2, 3, seed) - 0.5) * 0.75 + (fbm(u, v, 16, 2, seed + 9) - 0.5) * 0.14;
    }
  }
  const rnd = mulberry32(seed + 3);
  const dark = new Float32Array(size * size), light = new Float32Array(size * size);
  // 污渍
  for (let k = 0; k < 7; k++) blob(dark, size, size, rnd() * size, rnd() * size, 18 + rnd() * 28, 0.05 + rnd() * 0.05);
  // 圆润的长折痕：暗带加亮边
  for (let k = 0; k < 6; k++) {
    let x = rnd() * size, y = rnd() * size;
    let a = rnd() * TAU;
    const steps = 50 + Math.floor(rnd() * 60);
    for (let s = 0; s < steps; s++) {
      a += (rnd() - 0.5) * 0.22;
      const nx = x + 4 * Math.cos(a), ny = y + 4 * Math.sin(a);
      stroke(dark, size, size, x, y, nx, ny, 3.2, 0.09);
      stroke(light, size, size, x + 1.7, y + 1.7, nx + 1.7, ny + 1.7, 1.4, 0.07);
      x = nx; y = ny;
    }
  }
  // 磨痕
  for (let k = 0; k < 18; k++) {
    const x = rnd() * size, y = rnd() * size;
    const a = rnd() * TAU, len = 8 + rnd() * 22;
    stroke(light, size, size, x, y, x + Math.cos(a) * len, y + Math.sin(a) * len, 0.8, 0.05 + rnd() * 0.05);
  }
  // 局部细裂纹：只在低频噪声高于阈值的区域出现
  const wc = worley(size, 12, 0.9, seed + 33);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const m = smoothstep(0.56, 0.66, fbm(x / size, y / size, 4, 2, seed + 21));
      const edge = wc.f2[i] - wc.f1[i];
      if (m > 0 && edge < 0.8) {
        const a = 0.05 * m * (1 - edge / 0.8);
        if (a > dark[i]) dark[i] = a;
      }
    }
  }
  for (let i = 0; i < g.length; i++) g[i] += light[i] - dark[i];
  return g;
};

// ---------- 皮革边缘：起伏、缺口（周期 512），遮罩与切口亮线共用 ----------
// 轮廓在页面上按皮革的实际高度纵向拉伸（从上到下不重复），所以缺口按 1/3 宽度画
const leatherEdge = (seed) => {
  const rnd = mulberry32(seed);
  const ph = [rnd() * TAU, rnd() * TAU, rnd() * TAU, rnd() * TAU];
  const notches = [];
  const n = 6 + Math.floor(rnd() * 3);
  for (let i = 0; i < n; i++) notches.push({ c: (i + 0.1 + rnd() * 0.8) * (512 / n), w: 2 + rnd() * 5, d: 1.5 + rnd() * 4.5 });
  for (let i = 0; i < 2 + Math.floor(rnd() * 2); i++) notches.push({ c: rnd() * 512, w: 3.5 + rnd() * 4, d: 7 + rnd() * 5 });
  const jit = new Float32Array(1025);
  for (let i = 0; i < 1025; i++) jit[i] = (rnd() - 0.5) * 0.6;
  jit[1024] = jit[0];
  return (x) => {
    const t = (x / 512) * TAU;
    let v = 0.8 + 1.1 * Math.sin(t + ph[0]) + 0.9 * Math.sin(2 * t + ph[1]) + 0.5 * Math.sin(3 * t + ph[2]) + 0.35 * Math.sin(8 * t + ph[3]);
    for (const nt of notches) {
      let dx = Math.abs(x - nt.c);
      dx = Math.min(dx, 512 - dx);
      const u = dx / nt.w;
      if (u < 1) v += nt.d * Math.pow(1 - u * u, 1.5);   // 圆底缺口
    }
    // 最深不超过 13px：距边缘 0.9rem 的压线不会被缺口切断
    return Math.min(13, Math.max(0.2, v + jit[Math.round(x * 2)]));
  };
};

// 皮革边缘条（RGBA，外沿在上边）：往里约 30px 的发暗、褶皱、磨痕、细裂纹。
// 切口上的皮芯亮线与压边在 leatherCoreLine 里：那张要跟着遮罩一起纵向拉伸，边缘条本身按 512px 平铺
const leatherEdgeStrip = (seed) => {
  const W = 512, H = 72;
  const dark = new Float32Array(W * H), light = new Float32Array(W * H);
  const rnd = mulberry32(seed + 11);
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) {
      const d = y + 0.5;
      dark[y * W + x] = (0.16 * Math.exp(-d / 18) + 0.06 * Math.exp(-d / 45)) * (1 - smoothstep(48, 72, d));
    }
  }
  // 褶皱：从边缘向内弯的短折痕
  for (let k = 0; k < 6; k++) {
    let x = 20 + rnd() * (W - 40), y = 2 + rnd() * 6;
    let a = Math.PI / 2 + (rnd() - 0.5) * 1.2;
    const steps = Math.round((10 + rnd() * 30) / 3);
    for (let s = 0; s < steps; s++) {
      a += (rnd() < 0.5 ? -1 : 1) * 0.12 + (rnd() - 0.5) * 0.2;
      const nx = x + 3 * Math.cos(a), ny = y + 3 * Math.sin(a);
      const fade = 1 - s / steps;
      stroke(dark, W, H, x, y, nx, ny, 1.2, 0.22 * fade);
      stroke(light, W, H, x + 1.2, y - 0.6, nx + 1.2, ny - 0.6, 0.8, 0.14 * fade);
      x = nx; y = ny;
    }
  }
  // 磨痕
  for (let k = 0; k < 5; k++) {
    const x = 20 + rnd() * (W - 40), y = 6 + rnd() * 36;
    const a = rnd() * TAU, len = 6 + rnd() * 16;
    stroke(light, W, H, x, y, x + Math.cos(a) * len, y + Math.sin(a) * len, 1, 0.14);
  }
  // 细裂纹
  for (let k = 0; k < 8; k++) {
    let x = 20 + rnd() * (W - 40), y = 0;
    let a = Math.PI / 2 + (rnd() - 0.5) * 0.9;
    const steps = 2 + Math.floor(rnd() * 5);
    for (let s = 0; s < steps; s++) {
      a += (rnd() - 0.5) * 0.7;
      const nx = x + 2.4 * Math.cos(a), ny = y + 2.4 * Math.sin(a);
      stroke(dark, W, H, x, y, nx, ny, 0.5, 0.3);
      x = nx; y = ny;
    }
  }
  const L = [214, 180, 138], D = [26, 14, 7];
  return rgbaBuf(W, H, (i) => {
    const aL = light[i], aD = Math.min(0.95, dark[i]);
    const a = aL + aD * (1 - aL);
    if (a <= 0.004) return [0, 0, 0, 0];
    return [
      Math.round((L[0] * aL + D[0] * aD * (1 - aL)) / a),
      Math.round((L[1] * aL + D[1] * aD * (1 - aL)) / a),
      Math.round((L[2] * aL + D[2] * aD * (1 - aL)) / a),
      Math.round(a * 255),
    ];
  });
};

// 皮革边缘撕口遮罩（2× 分辨率）：白 = 被切掉的部分
const leatherEdgeMask = (seed) => {
  const prof = leatherEdge(seed);
  const W = 1024, H = 48;
  return rgbaBuf(W, H, (i) => {
    const x = i % W, row = Math.floor(i / W);
    const keep = clamp01(row / 2 - prof(x / 2) + 0.25);
    return [255, 255, 255, Math.round((1 - keep) * 255)];
  });
};

// 皮革切口（RGBA，2× 分辨率，外沿在上边）：皮芯亮线与压边，轮廓与遮罩共用
const leatherCoreLine = (seed) => {
  const prof = leatherEdge(seed);
  const W = 1024, H = 48;
  const dark = new Float32Array(W * H), light = new Float32Array(W * H);
  for (let x = 0; x < W; x++) {
    const dep = prof(x / 2);
    for (let row = 0; row < H; row++) {
      const d = row / 2 + 0.25 - dep;
      if (d < -1) continue;
      const i = row * W + x;
      light[i] = 0.85 * Math.exp(-(((d - 0.8) / 0.8) ** 2));
      dark[i] = 0.34 * Math.exp(-(((d - 2.6) / 0.9) ** 2));
    }
  }
  const L = [214, 180, 138], D = [26, 14, 7];
  return rgbaBuf(W, H, (i) => {
    const aL = light[i], aD = Math.min(0.95, dark[i]);
    const a = aL + aD * (1 - aL);
    if (a <= 0.004) return [0, 0, 0, 0];
    return [
      Math.round((L[0] * aL + D[0] * aD * (1 - aL)) / a),
      Math.round((L[1] * aL + D[1] * aD * (1 - aL)) / a),
      Math.round((L[2] * aL + D[2] * aD * (1 - aL)) / a),
      Math.round(a * 255),
    ];
  });
};

// ---------- 地杆卷：外层皮的自由边（沿卷身一道略弯、时隐时现的细线） ----------
const rollSeam = () => {
  const W = 512, H = 12;
  const dark = new Float32Array(W * H), light = new Float32Array(W * H);
  const rnd = mulberry32(91);
  const p1 = rnd() * TAU, p2 = rnd() * TAU, p3 = rnd() * TAU;
  const yAt = (x) => 6 + 1.2 * Math.sin((x / W) * TAU * 2 + p1) + 0.6 * Math.sin((x / W) * TAU * 5 + p2);
  for (let x = 0; x < W - 1; x++) {
    const k = 0.55 + 0.45 * Math.sin((x / W) * TAU + p3);
    stroke(dark, W, H, x, yAt(x), x + 1, yAt(x + 1), 1, 0.42 * k);
    stroke(light, W, H, x, yAt(x) - 1.2, x + 1, yAt(x + 1) - 1.2, 0.8, 0.2 * k);
  }
  const L = [255, 214, 150], D = [20, 10, 4];
  return rgbaBuf(W, H, (i) => {
    const aL = light[i], aD = dark[i];
    const a = aL + aD * (1 - aL);
    if (a <= 0.004) return [0, 0, 0, 0];
    return [
      Math.round((L[0] * aL + D[0] * aD * (1 - aL)) / a),
      Math.round((L[1] * aL + D[1] * aD * (1 - aL)) / a),
      Math.round((L[2] * aL + D[2] * aD * (1 - aL)) / a),
      Math.round(a * 255),
    ];
  });
};

// ---------- 两道卷的上缘遮罩（2× 分辨率）：白 = 被切掉的部分 ----------
const rollTopMask = () => {
  const rnd = mulberry32(97);
  const p = [rnd() * TAU, rnd() * TAU, rnd() * TAU];
  const bumps = [];
  for (let i = 0; i < 3; i++) bumps.push({ c: (i + 0.2 + rnd() * 0.6) * (512 / 3), w: 6 + rnd() * 8, d: 1.2 + rnd() * 0.6 });
  const W = 1024, H = 16;
  return rgbaBuf(W, H, (i) => {
    const x = i % W, row = Math.floor(i / W);
    const t = (x / W) * TAU;
    let dep = 0.6 + 0.35 * Math.sin(3 * t + p[0]) + 0.3 * Math.sin(7 * t + p[1]) + 0.15 * Math.sin(13 * t + p[2]);
    for (const b of bumps) {
      let dx = Math.abs(x / 2 - b.c);
      dx = Math.min(dx, 512 - dx);
      const u = dx / b.w;
      if (u < 1) dep += b.d * (1 - u * u);
    }
    const keep = clamp01(row / 2 - dep + 0.25);
    return [255, 255, 255, Math.round((1 - keep) * 255)];
  });
};

// ---------- 缝线：一枚斜针脚（横向 28×16；纵向为其顺时针旋转 90°） ----------
const stitchTile = () => {
  const W = 28, H = 16;
  const a = new Float32Array(W * H);
  stroke(a, W, H, 5, 12, 23, 4, 3.4, 1);
  return rgbaBuf(W, H, (i) => [255, 255, 255, Math.round(clamp01(a[i]) * 255)]);
};

const results = [];
const save = async (name, buf, w, h, ch, opt) => {
  const file = path.join(outDir, name);
  const img = sharp(buf, { raw: { width: w, height: h, channels: ch } });
  if (opt.png) await img.png({ compressionLevel: 9 }).toFile(file);
  else if (opt.lossless) await img.webp({ lossless: true }).toFile(file);
  else await img.webp({ quality: opt.quality, alphaQuality: 100 }).toFile(file);
  results.push(name.padEnd(34) + (fs.statSync(file).size / 1024).toFixed(1) + ' KB');
};

// 羊皮纸：明色 multiply（1 − d），暗色 soft-light（0.5 − 0.9·d）
const paper = (d, mode) => {
  const f = new Float32Array(d.length);
  for (let i = 0; i < d.length; i++) f[i] = mode === 'light' ? 1 - d[i] : 0.5 - 0.9 * d[i];
  return f;
};

const grain = parchmentGrain({});
const cockle = parchmentCockle({});
const stain = parchmentStain({});
for (const mode of ['light', 'dark']) {
  await save('parchment-grain-' + mode + '.webp', grayBuf(paper(grain, mode)), 256, 256, 1, { quality: 82 });
  await save('parchment-cockle-' + mode + '.webp', grayBuf(paper(cockle, mode)), 1024, 1024, 1, { quality: 82 });
  await save('parchment-stain-' + mode + '.webp', grayBuf(paper(stain, mode)), 1024, 1024, 1, { quality: 84 });
}

// 纸边：积尘（灰度）与线条（RGBA），四边各一份；左右两边由横向缓冲转置得到
const orient = (buf, side, W, H, ch) => {
  if (side === 't') return buf;
  if (side === 'b') return flipV(buf, W, H, ch);
  if (side === 'l') return transpose(buf, W, H, ch);
  return flipH(transpose(buf, W, H, ch), H, W, ch);
};
for (const side of ['t', 'b', 'l', 'r']) {
  const seed = EDGE[side];
  const lit = side === 't' || side === 'l';
  const vertical = side === 'l' || side === 'r';
  const w = vertical ? EDGE_H : EDGE_W, h = vertical ? EDGE_W : EDGE_H;
  await save('parchment-grime-' + side + '.webp', orient(grayBuf(edgeGrime(seed)), side, EDGE_W, EDGE_H, 1), w, h, 1, { quality: 84 });
  for (const mode of ['light', 'dark']) {
    await save('parchment-edge-' + side + '-' + mode + '.webp', orient(edgeRim(seed, lit, mode), side, EDGE_W, EDGE_H, 4), w, h, 4, { quality: 90 });
  }
  const mw = vertical ? 48 : 1024, mh = vertical ? 1024 : 48;
  await save('mask-parchment-' + side + '.webp', orient(edgeMask(seed), side, 1024, 48, 4), mw, mh, 4, { lossless: true });
}

await save('leather-inner.webp', grayBuf(leatherInner({})), 192, 192, 1, { quality: 84 });
await save('leather-outer.webp', grayBuf(leatherOuter({})), 192, 192, 1, { quality: 84 });
await save('leather-patina.webp', grayBuf(leatherPatina({})), 512, 512, 1, { quality: 82 });

// 皮革边缘：左边的条、切口与遮罩由横向缓冲转置得到，右边再左右翻
for (const [side, seed] of [['l', 211], ['r', 223]]) {
  let strip = transpose(leatherEdgeStrip(seed), 512, 72, 4);
  let core = transpose(leatherCoreLine(seed), 1024, 48, 4);
  let mask = transpose(leatherEdgeMask(seed), 1024, 48, 4);
  if (side === 'r') {
    strip = flipH(strip, 72, 512, 4);
    core = flipH(core, 48, 1024, 4);
    mask = flipH(mask, 48, 1024, 4);
  }
  await save('leather-edge-' + side + '.webp', strip, 72, 512, 4, { quality: 90 });
  await save('leather-core-' + side + '.webp', core, 48, 1024, 4, { lossless: true });
  await save('mask-leather-' + side + '.webp', mask, 48, 1024, 4, { lossless: true });
}
await save('roll-seam.webp', rollSeam(), 512, 12, 4, { quality: 90 });
await save('mask-roll-top.webp', rollTopMask(), 1024, 16, 4, { lossless: true });

const stitchH = stitchTile();
await save('stitch-h.webp', stitchH, 28, 16, 4, { lossless: true });
const stitchV = Buffer.alloc(16 * 28 * 4);
for (let y = 0; y < 16; y++) {
  for (let x = 0; x < 28; x++) {
    const src = (y * 28 + x) * 4, dst = (x * 16 + (15 - y)) * 4;
    for (let c = 0; c < 4; c++) stitchV[dst + c] = stitchH[src + c];
  }
}
await save('stitch-v.webp', stitchV, 16, 28, 4, { lossless: true });

console.log(results.join('\n'));
