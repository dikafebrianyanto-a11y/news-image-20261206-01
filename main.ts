// THE WORLD — Sunday, 6 December 2026.
// A newspaper front page drawn entirely in code: masthead, lead story with a
// dawn illustration, three secondary stories with drawn panels, a markets and
// sport strip, and a two-line news ticker. Node 22 standard library only, no
// network, fully deterministic — two runs write byte-identical PNGs.
//
// Run: MAKEFUN_OUTPUT_DIR=out node main.ts   (writes out/entry.png, 1024x1024)

import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { join } from 'node:path';

const W = 1024;
const H = 1024;
const buf = new Uint8Array(W * H * 3);

type RGB = [number, number, number];
const PAPER: RGB = [247, 242, 228];
const INK: RGB = [24, 24, 22];
const RED: RGB = [158, 40, 30];
const GREY: RGB = [112, 107, 96];
const WHITE: RGB = [252, 250, 244];
const BLACK: RGB = [12, 12, 12];

// ---- canvas primitives -----------------------------------------------------

function fill(c: RGB): void {
  for (let i = 0; i < W * H; i++) {
    buf[i * 3] = c[0];
    buf[i * 3 + 1] = c[1];
    buf[i * 3 + 2] = c[2];
  }
}

function setPx(x: number, y: number, c: RGB): void {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 3;
  buf[i] = c[0];
  buf[i + 1] = c[1];
  buf[i + 2] = c[2];
}

function rect(x: number, y: number, w: number, h: number, c: RGB): void {
  const x0 = Math.max(0, x);
  const y0 = Math.max(0, y);
  const x1 = Math.min(W, x + w);
  const y1 = Math.min(H, y + h);
  for (let yy = y0; yy < y1; yy++) {
    for (let xx = x0; xx < x1; xx++) {
      const i = (yy * W + xx) * 3;
      buf[i] = c[0];
      buf[i + 1] = c[1];
      buf[i + 2] = c[2];
    }
  }
}

function hline(x: number, y: number, w: number, c: RGB, t = 1): void {
  rect(x, y, w, t, c);
}

function vline(x: number, y: number, h: number, c: RGB, t = 1): void {
  rect(x, y, t, h, c);
}

function frame(x: number, y: number, w: number, h: number, c: RGB, t = 1): void {
  hline(x, y, w, c, t);
  hline(x, y + h - t, w, c, t);
  vline(x, y, h, c, t);
  vline(x + w - t, y, h, c, t);
}

function disc(cx: number, cy: number, r: number, c: RGB): void {
  for (let y = -r; y <= r; y++) {
    const half = Math.floor(Math.sqrt(r * r - y * y));
    for (let x = -half; x <= half; x++) setPx(cx + x, cy + y, c);
  }
}

// Filled triangle by scanline edge walk.
function tri(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, c: RGB): void {
  const minY = Math.min(ay, by, cy);
  const maxY = Math.max(ay, by, cy);
  for (let y = minY; y <= maxY; y++) {
    const xs: number[] = [];
    const edges: [number, number, number, number][] = [[ax, ay, bx, by], [bx, by, cx, cy], [cx, cy, ax, ay]];
    for (const [x1, y1, x2, y2] of edges) {
      if ((y1 <= y && y < y2) || (y2 <= y && y < y1)) {
        xs.push(x1 + ((y - y1) * (x2 - x1)) / (y2 - y1));
      }
    }
    if (xs.length >= 2) {
      const x0 = Math.floor(Math.min(...xs));
      const x1 = Math.ceil(Math.max(...xs));
      for (let x = x0; x <= x1; x++) setPx(x, y, c);
    }
  }
}

// Bresenham line.
function line(x0: number, y0: number, x1: number, y1: number, c: RGB): void {
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  let x = x0;
  let y = y0;
  for (;;) {
    setPx(x, y, c);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
}

// ---- 5x7 bitmap font -------------------------------------------------------
// Each glyph is 7 rows of 5 bits. Uppercase, digits and punctuation only;
// text is authored in capitals so the page reads like a broadsheet.

const FONT: Record<string, string[]> = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '00010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11111', '00010', '00100', '00010', '00001', '10001', '01110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  ',': ['00000', '00000', '00000', '00000', '01100', '00100', '01000'],
  ':': ['00000', '01100', '01100', '00000', '01100', '01100', '00000'],
  ';': ['00000', '01100', '01100', '00000', '01100', '00100', '01000'],
  '!': ['00100', '00100', '00100', '00100', '00100', '00000', '00100'],
  '?': ['01110', '10001', '00001', '00010', '00100', '00000', '00100'],
  "'": ['00100', '00100', '01000', '00000', '00000', '00000', '00000'],
  '"': ['01010', '01010', '01010', '00000', '00000', '00000', '00000'],
  '-': ['00000', '00000', '00000', '01110', '00000', '00000', '00000'],
  '(': ['00010', '00100', '01000', '01000', '01000', '00100', '00010'],
  ')': ['01000', '00100', '00010', '00010', '00010', '00100', '01000'],
  '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
  $: ['00100', '01111', '10100', '01110', '00101', '11110', '00100'],
  '%': ['11001', '11010', '00010', '00100', '01000', '01011', '10011'],
  '&': ['01100', '10010', '10100', '01000', '10101', '10010', '01101'],
  '+': ['00000', '00100', '00100', '11111', '00100', '00100', '00000'],
  '=': ['00000', '00000', '11111', '00000', '11111', '00000', '00000'],
  '*': ['00000', '10101', '01110', '11111', '01110', '10101', '00000'],
  '#': ['01010', '01010', '11111', '01010', '11111', '01010', '01010'],
  _: ['00000', '00000', '00000', '00000', '00000', '00000', '11111'],
};

function textWidth(s: string, scale: number): number {
  return s.length * 6 * scale - scale;
}

// Draw text at (x, y); align 'l' | 'c' | 'r'. Returns the x just past the text.
function text(x: number, y: number, s: string, scale: number, c: RGB, align: 'l' | 'c' | 'r' = 'l'): number {
  let x0 = x;
  if (align === 'c') x0 = x - Math.floor(textWidth(s, scale) / 2);
  if (align === 'r') x0 = x - textWidth(s, scale);
  let cx = x0;
  for (const ch of s) {
    const g = FONT[ch] ?? FONT[' '];
    for (let r = 0; r < 7; r++) {
      const row = g[r]!;
      for (let col = 0; col < 5; col++) {
        if (row[col] === '1') rect(cx + col * scale, y + r * scale, scale, scale, c);
      }
    }
    cx += 6 * scale;
  }
  return cx;
}

// ---- illustrations ---------------------------------------------------------

// Fort Hood at dawn: banded dawn sky, rising sun, clouds, flag, barracks
// silhouette and fence. Panel x..x+w, y..y+h.
function drawDawn(x: number, y: number, w: number, h: number): void {
  const skyTop: RGB = [38, 48, 84];
  const skyMid: RGB = [122, 84, 96];
  const skyLow: RGB = [214, 128, 74];
  const horizon: RGB = [238, 172, 84];
  const ground: RGB = [46, 40, 32];
  const sun: RGB = [245, 214, 110];
  // Dawn bands, deep blue at top warming to gold at the horizon.
  const bands: [number, RGB][] = [
    [0.0, skyTop],
    [0.28, skyTop],
    [0.42, skyMid],
    [0.58, skyLow],
    [0.72, horizon],
    [0.8, horizon],
  ];
  for (let yy = 0; yy < h * 0.8; yy++) {
    const t = yy / (h * 0.8);
    let col = bands[0]![1];
    for (let i = 0; i < bands.length - 1; i++) {
      if (t >= bands[i]![0] && t <= bands[i + 1]![0]) {
        const a = bands[i]![1];
        const b = bands[i + 1]![1];
        const f = (t - bands[i]![0]) / (bands[i + 1]![0] - bands[i]![0]);
        col = [
          Math.round(a[0] + (b[0] - a[0]) * f),
          Math.round(a[1] + (b[1] - a[1]) * f),
          Math.round(a[2] + (b[2] - a[2]) * f),
        ];
        break;
      }
    }
    hline(x, y + yy, w, col);
  }
  // Sun, half risen over the horizon line.
  const sx = x + Math.floor(w * 0.68);
  const sy = y + Math.floor(h * 0.78);
  disc(sx, sy, 34, sun);
  disc(sx, sy, 26, [250, 226, 140]);
  // Clouds.
  const cloud: RGB = [226, 196, 168];
  for (const [cx, cy, r] of [[0.18, 0.16, 26], [0.3, 0.2, 18], [0.86, 0.14, 22], [0.5, 0.1, 14]] as const) {
    disc(x + Math.floor(w * cx), y + Math.floor(h * cy), r, cloud);
    disc(x + Math.floor(w * cx) + r, y + Math.floor(h * cy) + 4, Math.floor(r * 0.7), cloud);
  }
  // Ground.
  rect(x, y + Math.floor(h * 0.8), w, h - Math.floor(h * 0.8), ground);
  // Barracks silhouette with lit windows.
  const bx = x + 40;
  const by = y + Math.floor(h * 0.52);
  rect(bx, by, 300, Math.floor(h * 0.8) - Math.floor(h * 0.52), [26, 24, 22]);
  rect(bx + 300, by + 26, 150, Math.floor(h * 0.8) - Math.floor(h * 0.52) - 26, [34, 30, 26]);
  for (let i = 0; i < 8; i++) {
    rect(bx + 18 + i * 34, by + 18, 14, 16, [245, 200, 90]);
    rect(bx + 18 + i * 34, by + 48, 14, 16, [245, 200, 90]);
  }
  for (let i = 0; i < 4; i++) rect(bx + 318 + i * 34, by + 44, 14, 16, [245, 200, 90]);
  // Flagpole and US flag, flying against the dawn.
  const fx = x + w - 130;
  const fy = y + Math.floor(h * 0.34);
  vline(fx, fy, Math.floor(h * 0.8) - Math.floor(h * 0.34), [20, 20, 18], 4);
  disc(fx + 1, fy - 2, 4, [200, 170, 60]);
  // Flag: 7 stripes, blue canton.
  const fw = 96;
  const fh = 52;
  for (let s = 0; s < 7; s++) rect(fx + 4, fy + 4 + s * 8, fw, 8, s % 2 === 0 ? [178, 52, 44] : [244, 240, 230]);
  rect(fx + 4, fy + 4, 40, 28, [40, 58, 110]);
  for (let r = 0; r < 3; r++) for (let c2 = 0; c2 < 4; c2++) setPx(fx + 9 + c2 * 9, fy + 9 + r * 8, WHITE);
  // Fence posts along the ground.
  for (let px2 = x + 12; px2 < x + w - 10; px2 += 46) {
    rect(px2, y + Math.floor(h * 0.84), 5, Math.floor(h * 0.12), [22, 20, 18]);
  }
  hline(x, y + Math.floor(h * 0.88), w, [22, 20, 18], 3);
}

// Tunnel fire in Fujian: dark tunnel mouth, road, flames and smoke.
function drawTunnel(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, [52, 48, 44]);
  // Tunnel mouth: filled arched opening, darkest at the centre.
  const cx = x + Math.floor(w / 2);
  const cy = y + h - 8;
  for (let dy = 0; dy <= 58; dy++) {
    const f = Math.sqrt(1 - (dy * dy) / (58 * 58));
    const half = Math.floor(112 * f);
    const shade = 10 + Math.floor(dy / 4);
    hline(cx - half, cy - dy, half * 2, [shade, shade, shade]);
  }
  rect(x + 30, cy - 4, w - 60, 12, [14, 14, 14]);
  // Road with centre dashes.
  rect(x, y + h - 26, w, 26, [70, 68, 64]);
  for (let dx = x + 8; dx < x + w - 20; dx += 34) rect(dx, y + h - 14, 18, 3, [240, 230, 200]);
  // Flames rising from the tunnel mouth.
  const flame = (fx: number, fh: number, fw: number, c: RGB): void => {
    tri(fx - fw, cy - 4, fx, cy - 4 - fh, fx + fw, cy - 4, c);
    disc(fx, cy - 4 - Math.floor(fh * 0.55), Math.floor(fw * 0.7), c);
  };
  flame(cx - 52, 66, 26, [200, 60, 20]);
  flame(cx + 8, 84, 32, [240, 110, 20]);
  flame(cx + 58, 58, 22, [200, 60, 20]);
  flame(cx - 10, 56, 20, [250, 200, 40]);
  flame(cx + 26, 40, 15, [250, 220, 80]);
  // Smoke puffs drifting up.
  const smoke: RGB = [150, 146, 140];
  disc(cx - 70, y + 22, 16, smoke);
  disc(cx - 40, y + 12, 20, smoke);
  disc(cx + 30, y + 18, 18, smoke);
  disc(cx + 66, y + 10, 14, smoke);
  // Truck silhouette at the tunnel mouth.
  rect(cx - 118, cy - 34, 52, 30, [30, 30, 30]);
  rect(cx - 132, cy - 22, 14, 18, [30, 30, 30]);
}

// F-16 down near the Strait of Hormuz: sky, sea, jet, rescue parachute.
function drawJet(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, Math.floor(h * 0.62), [126, 178, 214]);
  rect(x, y + Math.floor(h * 0.62), w, h - Math.floor(h * 0.62), [42, 96, 128]);
  // Clouds.
  disc(x + 52, y + 18, 14, WHITE);
  disc(x + 66, y + 22, 10, WHITE);
  disc(x + 240, y + 12, 12, WHITE);
  disc(x + 254, y + 16, 9, WHITE);
  // Sea waves.
  for (let wy = y + Math.floor(h * 0.66); wy < y + h - 6; wy += 12) {
    for (let wx = x + ((wy * 7) % 40); wx < x + w; wx += 44) hline(wx, wy, 22, [190, 220, 235], 2);
  }
  // Jet diving toward the sea.
  const jx = x + 118;
  const jy = y + 52;
  const jet: RGB = [52, 56, 62];
  tri(jx, jy - 6, jx + 96, jy + 10, jx + 8, jy + 12, jet);
  tri(jx + 34, jy - 2, jx + 58, jy - 30, jx + 66, jy - 2, jet);
  tri(jx + 30, jy + 8, jx + 54, jy + 34, jx + 62, jy + 8, jet);
  tri(jx + 88, jy + 2, jx + 108, jy - 12, jx + 106, jy + 12, jet);
  // Smoke trail behind the jet.
  disc(jx - 8, jy - 2, 7, [190, 186, 180]);
  disc(jx - 26, jy - 8, 9, [200, 196, 190]);
  disc(jx - 46, jy - 14, 11, [210, 206, 200]);
  // Rescue parachute over the sea, pilot below it.
  const px2 = x + 238;
  const py = y + 46;
  const chute: RGB = [210, 70, 50];
  for (let a = Math.PI; a <= 2 * Math.PI; a += 0.02) {
    setPx(px2 + Math.floor(Math.cos(a) * 26), py + Math.floor(Math.sin(a) * 14), chute);
  }
  rect(px2 - 26, py - 2, 52, 5, chute);
  line(px2 - 22, py + 2, px2 - 4, py + 30, INK);
  line(px2 + 22, py + 2, px2 + 4, py + 30, INK);
  line(px2, py + 2, px2, py + 30, INK);
  disc(px2, py + 34, 4, INK);
  // Rescue boat.
  rect(x + 208, y + h - 30, 64, 10, [200, 60, 40]);
  tri(x + 208, y + h - 30, x + 272, y + h - 30, x + 240, y + h - 18, [200, 60, 40]);
}

// Attack on a mining project in Balochistan: mountains, mine buildings, dust.
function drawMountains(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, [222, 226, 228]);
  disc(x + 252, y + 20, 16, [245, 210, 110]);
  // Mountain range with snow caps.
  const rock1: RGB = [96, 104, 116];
  const rock2: RGB = [70, 78, 90];
  const snow: RGB = [246, 248, 250];
  tri(x - 20, y + h, x + 90, y + 18, x + 200, y + h, rock1);
  tri(x + 120, y + h, x + 210, y + 34, x + 310, y + h, rock2);
  tri(x + 76, y + 34, x + 90, y + 18, x + 104, y + 34, snow);
  tri(x + 196, y + 50, x + 210, y + 34, x + 224, y + 50, snow);
  // Foothills.
  rect(x, y + h - 34, w, 34, [120, 104, 84]);
  // Mine buildings and a headframe.
  const bcol: RGB = [60, 52, 44];
  rect(x + 36, y + h - 66, 64, 32, bcol);
  tri(x + 36, y + h - 66, x + 68, y + h - 82, x + 100, y + h - 66, [140, 40, 30]);
  rect(x + 112, y + h - 58, 48, 24, bcol);
  tri(x + 112, y + h - 58, x + 136, y + h - 70, x + 160, y + h - 58, [140, 40, 30]);
  // Headframe tower.
  line(x + 210, y + h - 34, x + 210, y + h - 78, INK);
  line(x + 226, y + h - 34, x + 226, y + h - 78, INK);
  line(x + 210, y + h - 78, x + 226, y + h - 78, INK);
  line(x + 210, y + h - 56, x + 226, y + h - 34, INK);
  line(x + 226, y + h - 56, x + 210, y + h - 34, INK);
  disc(x + 218, y + h - 82, 5, INK);
  // Dust and smoke over the site.
  disc(x + 70, y + h - 88, 12, [170, 162, 150]);
  disc(x + 96, y + h - 96, 15, [180, 172, 160]);
  disc(x + 130, y + h - 84, 10, [170, 162, 150]);
}

// ---- page layout -----------------------------------------------------------
// Content width 28..996. All text is hand-placed so nothing overflows.

function drawPage(): void {
  fill(PAPER);
  frame(14, 14, 996, 996, INK, 2);

  // Masthead.
  text(512, 34, 'THE WORLD', 10, INK, 'c');
  hline(28, 116, 968, INK, 3);
  hline(28, 122, 968, INK, 1);
  text(28, 134, 'VOL. I - NO. 340', 2, GREY);
  text(512, 134, 'SUNDAY, 6 DECEMBER 2026', 2, INK, 'c');
  text(996, 134, 'PRICE: FREE', 2, GREY, 'r');
  hline(28, 156, 968, INK, 1);

  // ---- Lead story: Fort Hood execution ------------------------------------
  text(28, 168, 'LEAD STORY - TEXAS, USA', 2, RED);
  text(28, 192, 'FORT HOOD GUNMAN', 4, INK);
  text(28, 226, 'EXECUTED BY FIRING SQUAD', 4, INK);
  text(28, 266, 'NIDAL HASAN, WHO KILLED 13 IN THE 2009 SHOOTING, WAS PUT TO DEATH', 2, INK);
  text(28, 290, 'ON SATURDAY - THE US MILITARY\'S FIRST EXECUTION IN 60 YEARS.', 2, INK);
  drawDawn(28, 316, 968, 188);
  frame(28, 316, 968, 188, INK, 2);
  text(28, 512, 'FORT HOOD, TEXAS, AT DAWN - THE BASE WHERE HASAN OPENED FIRE IN 2009.', 2, GREY);
  hline(28, 538, 968, INK, 2);

  // ---- Three secondary stories --------------------------------------------
  const cols = [28, 357, 686];
  const colW = 310;

  // 1. Fujian tunnel fire.
  drawTunnel(cols[0]!, 552, colW, 128);
  frame(cols[0]!, 552, colW, 128, INK, 2);
  text(cols[0]!, 690, 'CHINA', 2, RED);
  text(cols[0]!, 712, '26 KILLED IN TUNNEL', 2, INK);
  text(cols[0]!, 736, 'FIRE IN FUJIAN', 2, INK);
  text(cols[0]!, 762, 'A TRUCK CAUGHT FIRE', 2, INK);
  text(cols[0]!, 786, 'INSIDE AN EXPRESSWAY', 2, INK);
  text(cols[0]!, 810, 'TUNNEL IN FUJIAN.', 2, INK);

  // 2. F-16 down near Hormuz.
  drawJet(cols[1]!, 552, colW, 128);
  frame(cols[1]!, 552, colW, 128, INK, 2);
  text(cols[1]!, 690, 'MIDDLE EAST', 2, RED);
  text(cols[1]!, 712, 'F-16 DOWN NEAR', 2, INK);
  text(cols[1]!, 736, 'STRAIT OF HORMUZ', 2, INK);
  text(cols[1]!, 762, 'A US FIGHTER JET WENT', 2, INK);
  text(cols[1]!, 786, 'DOWN NEAR THE STRAIT', 2, INK);
  text(cols[1]!, 810, 'OF HORMUZ. PILOT SAVED.', 2, INK);

  // 3. Balochistan attack.
  drawMountains(cols[2]!, 552, colW, 128);
  frame(cols[2]!, 552, colW, 128, INK, 2);
  text(cols[2]!, 690, 'PAKISTAN', 2, RED);
  text(cols[2]!, 712, '8 KILLED IN ATTACK', 2, INK);
  text(cols[2]!, 736, 'ON PAKISTAN MINE', 2, INK);
  text(cols[2]!, 762, 'MILITANTS HIT A MINING', 2, INK);
  text(cols[2]!, 786, 'PROJECT: 8 KILLED,', 2, INK);
  text(cols[2]!, 810, 'HOSTAGES SEIZED.', 2, INK);

  hline(28, 836, 968, INK, 1);

  // ---- Markets and sport strip ---------------------------------------------
  text(28, 848, 'MARKETS & SPORT', 2, RED);
  const strip = [28, 270, 512, 754];
  text(strip[0]!, 872, 'BITCOIN', 2, GREY);
  text(strip[0]!, 894, 'BELOW $50,000', 2, INK);
  text(strip[1]!, 872, 'NVIDIA', 2, GREY);
  text(strip[1]!, 894, 'BRUTAL WEEK', 2, INK);
  text(strip[2]!, 872, 'INDONESIA', 2, GREY);
  text(strip[2]!, 894, '$194BN PIPELINE', 2, INK);
  text(strip[3]!, 872, 'CHESS', 2, GREY);
  text(strip[3]!, 894, 'GUKESH DRAWS', 2, INK);
  text(strip[3]!, 916, 'GAME 8', 2, INK);

  // ---- News ticker ----------------------------------------------------------
  rect(28, 940, 968, 56, INK);
  text(512, 948, 'UK SPY CHIEF: 600,000 RUSSIAN TROOPS KILLED - SAROV FIRE KILLS 5', 2, WHITE, 'c');
  text(512, 974, 'WALTZ NAMED PRESS SECRETARY - PUTIN UNLIKELY AT G20 - $194BN FOR INDONESIA', 2, WHITE, 'c');
}

// ---- PNG encoder -----------------------------------------------------------
// Truecolour PNG, filter 0 on every row, zlib level 9. Deterministic.

const CRC_TABLE: Uint32Array = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(b: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

function encodePng(): Buffer {
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0;
    Buffer.from(buf.buffer, y * W * 3, W * 3).copy(raw, y * (1 + W * 3) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type: truecolour RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---- main ------------------------------------------------------------------

drawPage();
const png = encodePng();
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'entry.png'), png);
console.error(`wrote entry.png: ${png.length} bytes, ${W}x${H}`);
