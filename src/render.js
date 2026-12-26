import { W, H, N, T, IS_PAVED, DAY_START, DAY_HOURS, DAY_SECONDS, RACK_CAP, RACK_REACH } from './sim.js';
import { PERSONAS } from './personas.js';
import { mulberry32 } from './rng.js';

const SUB = 4;                       // ground texture sub-cells per metre
const GW = W * SUB, GH = H * SUB;

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

// Static noise for the grass texture.
const NOISE = (() => {
  const r = mulberry32(42);
  const cw = Math.ceil(GW / 6) + 2, ch = Math.ceil(GH / 6) + 2;
  const coarse = Float32Array.from({ length: cw * ch }, () => r());
  const out = new Float32Array(GW * GH);
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
    const gx = x / 6, gy = y / 6, x0 = gx | 0, y0 = gy | 0, fx = gx - x0, fy = gy - y0;
    const c = mix(mix(coarse[y0 * cw + x0], coarse[y0 * cw + x0 + 1], fx), mix(coarse[(y0 + 1) * cw + x0], coarse[(y0 + 1) * cw + x0 + 1], fx), fy);
    out[y * GW + x] = c * 0.65 + r() * 0.35;
  }
  return out;
})();

// Surface colours [fill r,g,b, edge r,g,b]: beige footpath pavers, pale concrete shared path, red-asphalt cycleway.
const SURFACE = [];
SURFACE[T.PATH] = [214, 206, 188, 162, 150, 125];
SURFACE[T.PLAZA] = [214, 206, 188, 162, 150, 125];
SURFACE[T.GATE] = [214, 206, 188, 162, 150, 125];
SURFACE[T.SHARED] = [190, 196, 190, 128, 136, 130];
SURFACE[T.CYCLEWAY] = [170, 70, 56, 112, 44, 36];
SURFACE[T.CROSSING] = [170, 70, 56, 112, 44, 36];   // under the zebra, it's still cycleway

const FLOWER_COLS = ['#f06aa0', '#ffd23f', '#b07cf0', '#ffffff', '#ff8b5e'];

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.ground = document.createElement('canvas');
    this.ground.width = GW; this.ground.height = GH;
    this.gctx = this.ground.getContext('2d');
    this.gimg = this.gctx.createImageData(GW, GH);
    this.heatC = document.createElement('canvas');
    this.heatC.width = W; this.heatC.height = H;
    this.hctx = this.heatC.getContext('2d');
    this.himg = this.hctx.createImageData(W, H);
    this.staticC = document.createElement('canvas');
    this.canopyC = document.createElement('canvas');
    this.staticKey = '';
    this.s = 10; this.dpr = 1;
    this.frame = 0;
  }

  resize(cssW, cssH) {
    const s = Math.max(3, Math.min(cssW / W, cssH / H));
    this.s = s;
    this.dpr = Math.min(2.5, window.devicePixelRatio || 1);
    const pw = Math.round(W * s * this.dpr), ph = Math.round(H * s * this.dpr);
    this.canvas.width = pw; this.canvas.height = ph;
    this.canvas.style.width = `${W * s}px`; this.canvas.style.height = `${H * s}px`;
    this.staticKey = '';
  }

  // ------------------------------------------------------------------ ground
  updateGround(sim) {
    const d = this.gimg.data, wear = sim.wear;
    for (let py = 0; py < GH; py++) {
      const v = (py + 0.5) / SUB - 0.5;
      const y0 = Math.max(0, Math.min(H - 1, Math.floor(v))), y1 = Math.min(H - 1, y0 + 1), fy = Math.min(1, Math.max(0, v - y0));
      for (let px = 0; px < GW; px++) {
        const u = (px + 0.5) / SUB - 0.5;
        const x0 = Math.max(0, Math.min(W - 1, Math.floor(u))), x1 = Math.min(W - 1, x0 + 1), fx = Math.min(1, Math.max(0, u - x0));
        const w = mix(mix(wear[y0 * W + x0], wear[y0 * W + x1], fx), mix(wear[y1 * W + x0], wear[y1 * W + x1], fx), fy);
        const n = NOISE[py * GW + px];
        const wn = w + (n - 0.5) * 0.24;
        // lush → dry → dirt → mud
        let r = mix(74, 110, n), g = mix(132, 168, n), b = mix(56, 74, n);
        const t1 = smooth(0.16, 0.48, wn), t2 = smooth(0.45, 0.8, wn), t3 = smooth(0.86, 1.02, wn);
        r = mix(r, 168 + n * 18, t1); g = mix(g, 156 + n * 14, t1); b = mix(b, 96 + n * 10, t1);
        r = mix(r, 132 + n * 22, t2); g = mix(g, 101 + n * 16, t2); b = mix(b, 66 + n * 12, t2);
        r = mix(r, 104, t3); g = mix(g, 78, t3); b = mix(b, 54, t3);
        const o = (py * GW + px) * 4;
        d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = 255;
      }
    }
    this.gctx.putImageData(this.gimg, 0, 0);
  }

  // ------------------------------------------------------------------ static layers
  buildStatic(sim, showSignRadius) {
    const key = `${sim.version}|${this.s}|${this.dpr}|${showSignRadius}`;
    if (key === this.staticKey) return;
    this.staticKey = key;
    const s = this.s * this.dpr;
    for (const c of [this.staticC, this.canopyC]) { c.width = this.canvas.width; c.height = this.canvas.height; }
    const g = this.staticC.getContext('2d');
    const { type, health } = sim;
    const rnd = mulberry32(7);

    this.paintPathMask(g, sim);   // writes raw pixels, so it must come first

    // water
    for (let i = 0; i < N; i++) if (type[i] === T.WATER) {
      const x = i % W, y = (i / W) | 0;
      g.fillStyle = '#3f86a8'; g.fillRect(x * s, y * s, s + 0.5, s + 0.5);
    }
    // water edge highlight
    g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = Math.max(1, s * 0.12);
    this.edges(g, sim, (t) => t === T.WATER, s);

    // paving: paths come from a blended mask thresholded per pixel, so a staircase of
    // cells reads as a smooth ribbon with clean diagonal edges. Plazas stay as tiles.
    for (let i = 0; i < N; i++) {
      const t = type[i];
      if (t !== T.PLAZA && t !== T.GATE) continue;
      const x = i % W, y = (i / W) | 0;
      g.fillStyle = t === T.PLAZA ? '#cdc4b0' : sim.gates[sim.gateOf[i] - 1]?.cycle ? '#b04a3c' : '#d6cdb8';
      g.fillRect(x * s, y * s, s + 0.5, s + 0.5);
      if (t === T.PLAZA && s > 5) {
        g.strokeStyle = 'rgba(120,108,88,0.18)'; g.lineWidth = 1;
        g.strokeRect(x * s + 0.5, y * s + 0.5, s - 1, s - 1);
      }
    }
    g.strokeStyle = '#a2967d'; g.lineWidth = Math.max(1, s * 0.1);
    this.edges(g, sim, (t) => IS_PAVED[t] === 1 || t === T.BUILDING || t === T.WALL, s, (t) => t === T.PLAZA || t === T.GATE);

    // road markings: small bike symbols on cycleways, bike + walker on shared paths
    if (s >= 6) {
      for (let i = 0; i < N; i++) {
        const t = type[i];
        if (t !== T.CYCLEWAY && t !== T.SHARED) continue;
        const x = i % W, y = (i / W) | 0;
        if ((x * 7 + y * 13) % 17 !== 0) continue;
        let around = 0;
        for (const j of [i - 1, i + 1, i - W, i + W]) if (type[j] === t) around++;
        if (around < 3) continue;
        this.drawMarking(g, (x + 0.5) * s, (y + 0.5) * s, s, t === T.SHARED);
      }
    }

    // zebra crossings: drawn whole, on top of the path surfaces, so they read as one crossing
    for (const c of sim.crossings) this.drawCrossing(g, c, s);

    // walls
    for (let i = 0; i < N; i++) if (type[i] === T.WALL) {
      const x = i % W, y = (i / W) | 0;
      g.fillStyle = '#857f72'; g.fillRect(x * s, y * s, s + 0.5, s + 0.5);
      g.fillStyle = '#9c968a'; g.fillRect(x * s, y * s, s + 0.5, s * 0.45);
    }

    // flowerbeds
    for (let i = 0; i < N; i++) if (type[i] === T.FLOWERS) {
      const x = i % W, y = (i / W) | 0;
      const alive = health[i] > 0.2;
      g.fillStyle = alive ? '#5d4330' : '#7a5c3f';
      g.fillRect(x * s, y * s, s + 0.5, s + 0.5);
      const dots = alive ? 3 : 1;
      for (let k = 0; k < dots; k++) {
        g.fillStyle = alive ? FLOWER_COLS[(i * 7 + k * 3) % FLOWER_COLS.length] : '#4f6b33';
        const fx = (x + 0.2 + rnd() * 0.6) * s, fy = (y + 0.2 + rnd() * 0.6) * s;
        g.beginPath(); g.arc(fx, fy, s * (alive ? 0.17 : 0.08), 0, 7); g.fill();
      }
    }

    // hedges
    for (let i = 0; i < N; i++) if (type[i] === T.HEDGE && health[i] > 0.15) {
      const x = i % W, y = (i / W) | 0;
      g.fillStyle = health[i] > 0.6 ? '#2d5a2a' : '#46703a';
      g.beginPath(); g.arc((x + 0.5) * s, (y + 0.5) * s, s * 0.68, 0, 7); g.fill();
    }
    for (let i = 0; i < N; i++) if (type[i] === T.HEDGE && health[i] > 0.15) {
      const x = i % W, y = (i / W) | 0;
      g.fillStyle = 'rgba(160,210,120,0.28)';
      g.beginPath(); g.arc((x + 0.38) * s, (y + 0.36) * s, s * 0.3, 0, 7); g.fill();
    }

    // fences: rails between neighbouring fence cells, then posts
    g.strokeStyle = '#6b4a2b'; g.lineWidth = Math.max(1, s * 0.16); g.lineCap = 'round';
    g.beginPath();
    for (let i = 0; i < N; i++) if (type[i] === T.FENCE) {
      const x = i % W, y = (i / W) | 0;
      for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [-1, 1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H || type[ny * W + nx] !== T.FENCE) continue;
        if (dx && dy && (type[y * W + nx] === T.FENCE || type[ny * W + x] === T.FENCE)) continue;
        g.moveTo((x + 0.5) * s, (y + 0.5) * s); g.lineTo((nx + 0.5) * s, (ny + 0.5) * s);
      }
    }
    g.stroke();
    g.fillStyle = '#4e3520';
    for (let i = 0; i < N; i++) if (type[i] === T.FENCE) {
      const x = i % W, y = (i / W) | 0;
      g.fillRect((x + 0.5) * s - s * 0.14, (y + 0.5) * s - s * 0.14, s * 0.28, s * 0.28);
    }

    // labels painted on the ground
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const l of sim.labels) {
      g.font = `italic ${Math.max(9, s * 1.05)}px "Atkinson Hyperlegible", system-ui, sans-serif`;
      g.fillStyle = 'rgba(30,40,25,0.55)';
      g.fillText(l.text, l.x * s, l.y * s);
    }

    // buildings
    for (const b of sim.buildings) this.drawBuilding(g, b, s);

    // trees: trunk shadows here, canopies on their own layer above walkers
    const c = this.canopyC.getContext('2d');
    for (const t of sim.trees) {
      g.fillStyle = 'rgba(20,40,10,0.28)';
      g.beginPath(); g.ellipse((t.x + 0.9) * s, (t.y + 1.0) * s, t.r * s, t.r * s * 0.8, 0, 0, 7); g.fill();
      const base = ['#3e7a35', '#4b8a3a', '#356d33'][t.hue];
      const grad = c.createRadialGradient((t.x - t.r * 0.3) * s, (t.y - t.r * 0.35) * s, t.r * s * 0.1, t.x * s, t.y * s, t.r * s);
      grad.addColorStop(0, '#79b45a'); grad.addColorStop(0.55, base); grad.addColorStop(1, '#24502a');
      c.fillStyle = grad; c.globalAlpha = 0.94;
      c.beginPath(); c.arc(t.x * s, t.y * s, t.r * s, 0, 7); c.fill();
      c.globalAlpha = 0.22; c.fillStyle = '#c8f0a0';
      for (let k = 0; k < 4; k++) {
        const a = k * 1.7 + t.x, rr = t.r * 0.45;
        c.beginPath(); c.arc((t.x + Math.cos(a) * rr * 0.6) * s, (t.y + Math.sin(a) * rr * 0.6) * s, rr * 0.55 * s, 0, 7); c.fill();
      }
      c.globalAlpha = 1;
    }

    // signs
    for (const sg of sim.signs) {
      if (showSignRadius) {
        g.fillStyle = 'rgba(242,194,48,0.12)'; g.strokeStyle = 'rgba(242,194,48,0.6)'; g.lineWidth = 1;
        g.setLineDash([4, 4]);
        g.beginPath(); g.arc(sg.x * s, sg.y * s, 8 * s, 0, 7); g.fill(); g.stroke();
        g.setLineDash([]);
      }
      c.fillStyle = '#5b4026'; c.fillRect(sg.x * s - s * 0.08, sg.y * s - s * 0.2, s * 0.16, s * 0.9);
      c.fillStyle = '#f7f3e6'; c.strokeStyle = '#7a1f1f'; c.lineWidth = Math.max(1, s * 0.12);
      const sw = s * 2.2, sh = s * 1.15;
      c.fillRect(sg.x * s - sw / 2, sg.y * s - s * 1.2, sw, sh); c.strokeRect(sg.x * s - sw / 2, sg.y * s - s * 1.2, sw, sh);
      if (s > 6) {
        c.fillStyle = '#7a1f1f'; c.font = `bold ${s * 0.42}px "Atkinson Hyperlegible", sans-serif`;
        c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText('KEEP OFF', sg.x * s, sg.y * s - s * 0.85);
        c.fillText('THE GRASS', sg.x * s, sg.y * s - s * 0.38);
      }
    }
  }

  paintPathMask(g, sim) {
    const cw = this.staticC.width, ch = this.staticC.height;
    const img = g.createImageData(cw, ch), d = img.data;
    const m = new Float32Array(N);
    for (let i = 0; i < N; i++) m[i] = IS_PAVED[sim.type[i]] ? 1 : 0;
    const sx = W / cw, sy = H / ch;
    for (let py = 0; py < ch; py++) {
      const v = (py + 0.5) * sy - 0.5;
      const y0 = Math.max(0, Math.floor(v)), y1 = Math.min(H - 1, y0 + 1), fy = Math.min(1, Math.max(0, v - y0));
      for (let px = 0; px < cw; px++) {
        const u = (px + 0.5) * sx - 0.5;
        const x0 = Math.max(0, Math.floor(u)), x1 = Math.min(W - 1, x0 + 1), fx = Math.min(1, Math.max(0, u - x0));
        const a = m[y0 * W + x0], b = m[y0 * W + x1], c = m[y1 * W + x0], e = m[y1 * W + x1];
        if (a + b + c + e === 0) continue;
        const p = (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + e * fx) * fy;
        if (p < 0.36) continue;
        const o = (py * cw + px) * 4;
        // surface of the paved corner that contributes most to this pixel
        const wa = a * (1 - fx) * (1 - fy), wb = b * fx * (1 - fy), wc = c * (1 - fx) * fy, we = e * fx * fy;
        let ti = y0 * W + x0, wm = wa;
        if (wb > wm) { wm = wb; ti = y0 * W + x1; }
        if (wc > wm) { wm = wc; ti = y1 * W + x0; }
        if (we > wm) { ti = y1 * W + x1; }
        const col = SURFACE[sim.type[ti]] || SURFACE[T.PATH];
        if (p < 0.47) { d[o] = col[3]; d[o + 1] = col[4]; d[o + 2] = col[5]; d[o + 3] = 255; }
        else {
          const n = NOISE[(Math.floor(v * 4 + 2) % GH) * GW + (Math.floor(u * 4 + 2) % GW)] || 0.5;
          d[o] = col[0] + n * 14; d[o + 1] = col[1] + n * 12; d[o + 2] = col[2] + n * 10; d[o + 3] = 255;
        }
      }
    }
    g.putImageData(img, 0, 0);
  }

  drawMarking(g, cx, cy, s, shared) {
    g.save();
    g.strokeStyle = shared ? 'rgba(70,78,74,0.7)' : 'rgba(255,255,255,0.85)';
    g.fillStyle = g.strokeStyle;
    g.lineWidth = Math.max(1, s * 0.09);
    const r = s * 0.22, ox = shared ? s * 0.25 : 0;
    g.beginPath(); g.arc(cx - r * 1.3 + ox, cy + r * 0.4, r, 0, 7); g.stroke();
    g.beginPath(); g.arc(cx + r * 1.3 + ox, cy + r * 0.4, r, 0, 7); g.stroke();
    g.beginPath(); g.moveTo(cx - r * 1.3 + ox, cy + r * 0.4); g.lineTo(cx - r * 0.2 + ox, cy - r * 0.8); g.lineTo(cx + r * 1.3 + ox, cy + r * 0.4); g.stroke();
    if (shared) {
      g.beginPath(); g.arc(cx - s * 0.5, cy - s * 0.22, s * 0.09, 0, 7); g.fill();
      g.beginPath(); g.moveTo(cx - s * 0.5, cy - s * 0.1); g.lineTo(cx - s * 0.5, cy + s * 0.25); g.stroke();
    }
    g.restore();
  }

  // Outline the boundary of a region (cells where pred is true) against cells where it is not.
  edges(g, sim, region, s, drawFor = region) {
    const { type } = sim;
    g.beginPath();
    for (let i = 0; i < N; i++) {
      if (!drawFor(type[i])) continue;
      const x = i % W, y = (i / W) | 0;
      if (y > 0 && !region(type[i - W])) { g.moveTo(x * s, y * s); g.lineTo((x + 1) * s, y * s); }
      if (y < H - 1 && !region(type[i + W])) { g.moveTo(x * s, (y + 1) * s); g.lineTo((x + 1) * s, (y + 1) * s); }
      if (x > 0 && !region(type[i - 1])) { g.moveTo(x * s, y * s); g.lineTo(x * s, (y + 1) * s); }
      if (x < W - 1 && !region(type[i + 1])) { g.moveTo((x + 1) * s, y * s); g.lineTo((x + 1) * s, (y + 1) * s); }
    }
    g.stroke();
  }

  drawBuilding(g, b, s) {
    const x = b.x * s, y = b.y * s, w = b.w * s, h = b.h * s;
    if (b.roof === 'statue') {
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.ellipse(x + w / 2 + s * 0.4, y + h / 2 + s * 0.5, w * 0.6, h * 0.5, 0, 0, 7); g.fill();
      g.fillStyle = '#9aa0a6'; g.fillRect(x, y, w, h);
      g.fillStyle = '#6d7379'; g.beginPath(); g.arc(x + w / 2, y + h / 2, w * 0.3, 0, 7); g.fill();
      return;
    }
    g.fillStyle = 'rgba(15,30,10,0.3)';
    g.fillRect(x + s * 0.6, y + s * 0.7, w, h);
    g.fillStyle = b.color; g.fillRect(x, y, w, h);
    const inset = Math.min(w, h) * 0.12;
    g.fillStyle = 'rgba(255,255,255,0.16)'; g.fillRect(x + inset, y + inset, w - inset * 2, h - inset * 2);
    g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = Math.max(1, s * 0.12); g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    // ridge
    g.strokeStyle = 'rgba(0,0,0,0.12)'; g.beginPath();
    if (w >= h) { g.moveTo(x + inset, y + h / 2); g.lineTo(x + w - inset, y + h / 2); }
    else { g.moveTo(x + w / 2, y + inset); g.lineTo(x + w / 2, y + h - inset); }
    g.stroke();
    if (b.label) {
      const size = Math.max(10, Math.min(s * 2, (w / b.label.length) * 1.5, h * 0.4));
      g.save();
      g.translate(x + w / 2, y + h / 2);
      if (h > w * 1.6) g.rotate(-Math.PI / 2);
      g.font = `${size}px "Young Serif", Georgia, serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = 'rgba(30,25,15,0.78)';
      g.fillText(b.label, 0, 0);
      g.restore();
    }
  }

  // ------------------------------------------------------------------ heatmap
  updateHeat(sim, mode) {
    const d = this.himg.data, src = mode === 2 ? sim.bikeHeat : sim.heat;
    let max = 1;
    for (let i = 0; i < N; i++) if (src[i] > max) max = src[i];
    const lm = Math.log1p(max);
    for (let i = 0; i < N; i++) {
      const v = Math.log1p(src[i]) / lm;
      const o = i * 4;
      if (mode === 2) {
        // cyclists: deep blue → cyan → white
        d[o] = mix(20, 240, smooth(0.5, 1, v)); d[o + 1] = mix(60, 250, smooth(0.15, 0.8, v)); d[o + 2] = mix(170, 255, smooth(0, 0.5, v));
      } else {
        // everyone: violet → magenta → orange → yellow
        d[o] = mix(90, 255, smooth(0, 0.6, v));
        d[o + 1] = mix(30, 230, smooth(0.5, 1, v));
        d[o + 2] = mix(160, 60, smooth(0.2, 0.9, v));
      }
      d[o + 3] = v < 0.04 ? 0 : 60 + 170 * v;
    }
    this.hctx.putImageData(this.himg, 0, 0);
  }

  // ------------------------------------------------------------------ frame
  draw(sim, ui) {
    const ctx = this.ctx, s = this.s * this.dpr;
    this.frame++;
    if (this.frame % (ui.speed >= 10 ? 1 : 3) === 1 || ui.forceGround) { this.updateGround(sim); ui.forceGround = false; }
    this.buildStatic(sim, ui.tool === 'sign');

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(this.ground, 0, 0, this.canvas.width, this.canvas.height);
    ctx.drawImage(this.staticC, 0, 0);

    // water shimmer
    const tt = performance.now() / 1000;
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    for (let i = 0; i < N; i += 7) if (sim.type[i] === T.WATER) {
      const x = i % W, y = (i / W) | 0;
      const a = Math.sin(tt * 1.3 + x * 0.7 + y * 1.1);
      if (a > 0.6) ctx.fillRect((x + 0.2) * s, (y + 0.5) * s, s * 0.6 * a, Math.max(1, s * 0.08));
    }

    if (ui.heat) {
      if (this.frame % 10 === 1 || ui.heat !== this.heatMode) { this.updateHeat(sim, ui.heat); this.heatMode = ui.heat; }
      ctx.globalAlpha = 0.85;
      ctx.drawImage(this.heatC, 0, 0, this.canvas.width, this.canvas.height);
      ctx.globalAlpha = 1;
    }

    if (ui.tool === 'parking') this.drawRackReach(ctx, sim, s);

    // followed walker's route so far
    if (ui.trail?.length > 1) {
      ctx.strokeStyle = '#f2c230'; ctx.lineWidth = Math.max(2, s * 0.22); ctx.setLineDash([s * 0.5, s * 0.45]); ctx.lineCap = 'round';
      ctx.beginPath();
      ui.trail.forEach(([x, y], k) => (k ? ctx.lineTo(x * s, y * s) : ctx.moveTo(x * s, y * s)));
      ctx.stroke(); ctx.setLineDash([]);
    }

    // walkers
    for (const w of sim.walkers) this.drawWalker(ctx, w, s, w.id === ui.hoverId);

    ctx.drawImage(this.canopyC, 0, 0);
    for (const r of sim.racks) this.drawRack(ctx, r, s);   // above canopies so racks under trees stay visible

    // gate pins
    if (!ui.hideGates) this.drawGates(ctx, sim, s);

    // daylight tint
    const h = sim.hour();
    const morning = 1 - smooth(6, 7.6, h), evening = smooth(18.6, 21, h);
    if (morning > 0) { ctx.fillStyle = `rgba(255,170,120,${0.18 * morning})`; ctx.fillRect(0, 0, this.canvas.width, this.canvas.height); }
    if (evening > 0) { ctx.fillStyle = `rgba(40,30,90,${0.3 * evening})`; ctx.fillRect(0, 0, this.canvas.width, this.canvas.height); }

    // brush preview
    if (ui.preview?.cells?.length) {
      const ok = ui.preview.ok;
      for (const i of ui.preview.cells) {
        const x = i % W, y = (i / W) | 0;
        ctx.fillStyle = ok.has(i) ? ui.preview.color : 'rgba(200,40,40,0.35)';
        ctx.fillRect(x * s, y * s, s, s);
      }
    }

    // crossing preview: outline of the zebra that a click would paint
    if (ui.crossingPlan?.ok) {
      const c = ui.crossingPlan.rect;
      ctx.save();
      ctx.globalAlpha = 0.85;
      this.drawCrossing(ctx, c, s);
      ctx.restore();
      ctx.fillStyle = 'rgba(240,232,210,0.6)';
      for (const i of ui.crossingPlan.gap) ctx.fillRect((i % W) * s, ((i / W) | 0) * s, s, s);
    }

    // speech bubbles
    for (const b of ui.bubbles) this.drawBubble(ctx, b, s);
  }

  drawWalker(ctx, w, s, hover) {
    const P = PERSONAS[w.persona];
    const lift = Math.sin(Math.min(1, w.z) * Math.PI) * 0.7 * s;
    const x = w.x * s, y = w.y * s;
    const ang = Math.atan2(w.hy, w.hx);
    // shadow
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath(); ctx.ellipse(x + s * 0.15, y + s * 0.2, s * 0.5, s * 0.36, 0, 0, 7); ctx.fill();

    if (P.dog) {
      const dx = w.dogX * s, dy = w.dogY * s;
      const da = Math.atan2(dy - y, dx - x);
      ctx.strokeStyle = 'rgba(40,30,20,0.6)'; ctx.lineWidth = Math.max(1, s * 0.06);
      ctx.beginPath(); ctx.moveTo(x, y - lift); ctx.lineTo(dx, dy); ctx.stroke();
      ctx.fillStyle = '#c08a4a';
      ctx.beginPath(); ctx.ellipse(dx, dy, s * 0.32, s * 0.2, da, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.arc(dx + Math.cos(da) * s * 0.3, dy + Math.sin(da) * s * 0.3, s * 0.14, 0, 7); ctx.fill();
    }

    ctx.save();
    ctx.translate(x, y - lift);
    ctx.rotate(ang);
    if (P.bike) {
      ctx.strokeStyle = '#2a2a2a'; ctx.lineWidth = Math.max(1.2, s * 0.16); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-s * 0.85, 0); ctx.lineTo(s * 0.85, 0); ctx.stroke();
      ctx.lineWidth = Math.max(1, s * 0.1);
      ctx.beginPath(); ctx.moveTo(s * 0.5, -s * 0.3); ctx.lineTo(s * 0.5, s * 0.3); ctx.stroke();
    }
    if (P.pram) {
      ctx.fillStyle = '#5a6a7a';
      ctx.beginPath(); ctx.roundRect(s * 0.4, -s * 0.32, s * 0.75, s * 0.64, s * 0.2); ctx.fill();
    }
    ctx.fillStyle = P.color;
    ctx.beginPath(); ctx.ellipse(0, 0, s * 0.3, s * 0.52, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = Math.max(1, s * 0.06); ctx.stroke();
    ctx.fillStyle = w.age > 65 ? '#d9d9d9' : (w.id % 3 === 0 ? '#3b2a1e' : w.id % 3 === 1 ? '#7a4f2a' : '#1d1d1d');
    ctx.beginPath(); ctx.arc(s * 0.05, 0, s * 0.24, 0, 7); ctx.fill();
    ctx.restore();

    if (hover) {
      ctx.strokeStyle = '#f2c230'; ctx.lineWidth = Math.max(2, s * 0.15);
      ctx.beginPath(); ctx.arc(x, y - lift, s * 1.1, 0, 7); ctx.stroke();
    }
  }

  // Dark band straight across the cycleway with white bars running along it (the classic zebra).
  drawCrossing(g, c, s) {
    const ang = Math.atan2(c.uy, c.ux);
    const w = c.a + c.b + 0.5;               // across the cycleway, a little over each edge
    g.save();
    g.translate(c.cx * s, c.cy * s);
    g.rotate(ang);
    g.fillStyle = 'rgba(0,0,0,0.18)';
    g.fillRect(-c.half * s + s * 0.08, -w / 2 * s + s * 0.1, c.half * 2 * s, w * s);
    g.fillStyle = '#4a4d52';
    g.fillRect(-c.half * s, -w / 2 * s, c.half * 2 * s, w * s);
    g.fillStyle = '#f7f6f0';
    const bar = 0.32, step = 0.62;
    const count = Math.max(2, Math.floor((w - 0.2) / step));
    const start = -((count - 1) * step) / 2;
    for (let k = 0; k < count; k++) g.fillRect(-c.half * 0.86 * s, (start + k * step - bar / 2) * s, c.half * 1.72 * s, bar * s);
    g.restore();
  }

  drawRackReach(ctx, sim, s) {
    ctx.save();
    ctx.setLineDash([s * 0.6, s * 0.5]);
    ctx.lineWidth = Math.max(1.5, s * 0.14);
    for (const g of sim.gates) {
      if (g.cycle) continue;
      ctx.strokeStyle = 'rgba(242,194,48,0.85)'; ctx.fillStyle = 'rgba(242,194,48,0.1)';
      ctx.beginPath(); ctx.arc(g.cx * s, g.cy * s, RACK_REACH * s, 0, 7); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }

  // A row of four steel hoops; each parked bike shows as a small bike leaning in.
  drawRack(ctx, r, s) {
    const x = r.x * s, y = r.y * s, w = s * 3;
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(x - w / 2 + s * 0.15, y - s * 0.2 + s * 0.2, w, s * 0.5);
    ctx.fillStyle = '#5d636b'; ctx.fillRect(x - w / 2, y - s * 0.2, w, s * 0.4);
    ctx.strokeStyle = '#c9ced6'; ctx.lineWidth = Math.max(1, s * 0.12);
    for (let k = 0; k < 4; k++) {
      const hx = x - w / 2 + (k + 0.5) * (w / 4);
      ctx.beginPath(); ctx.moveTo(hx, y - s * 0.35); ctx.lineTo(hx, y + s * 0.35); ctx.stroke();
    }
    const n = Math.min(RACK_CAP, r.parked.length);
    const cols = ['#e5b400', '#2f5fd0', '#e0245e', '#159f92', '#ff7a1a', '#7a7f87', '#9b5fc9', '#2a2a2a'];
    for (let k = 0; k < n; k++) {
      const side = k % 2 ? 1 : -1, slot = k >> 1;
      const bx = x - w / 2 + (slot + 0.5) * (w / 4), by = y + side * s * 0.75;
      ctx.strokeStyle = cols[k]; ctx.lineWidth = Math.max(1.5, s * 0.2); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(bx, by - s * 0.65); ctx.lineTo(bx, by + s * 0.65); ctx.stroke();
      ctx.strokeStyle = '#222'; ctx.lineWidth = Math.max(1, s * 0.08);
      ctx.beginPath(); ctx.moveTo(bx - s * 0.22, by - side * s * 0.25); ctx.lineTo(bx + s * 0.22, by - side * s * 0.25); ctx.stroke();
    }
    if (n >= RACK_CAP) {
      ctx.fillStyle = '#b8322a'; ctx.beginPath(); ctx.arc(x + w / 2 + s * 0.3, y - s * 0.5, s * 0.32, 0, 7); ctx.fill();
    }
  }

  drawGates(ctx, sim, s) {
    const fs = Math.max(10, Math.min(13, s * 1.2)) * this.dpr;
    ctx.font = `600 ${fs}px "Atkinson Hyperlegible", system-ui, sans-serif`;
    ctx.textBaseline = 'middle';
    for (const g of sim.gates) {
      let { cx, cy } = g;
      // push the label inward from the edge of the park
      const tw = ctx.measureText(g.label).width + fs * 1.1;
      let lx = cx * s, ly = cy * s;
      if (cy < 2) ly += fs * 1.3; else if (cy > H - 2) ly -= fs * 1.3;
      if (cx < 2) lx += tw / 2 + fs * 0.4; else if (cx > W - 2) lx -= tw / 2 + fs * 0.4;
      lx = Math.max(tw / 2 + 4, Math.min(this.canvas.width - tw / 2 - 4, lx));
      ctx.fillStyle = g.cycle ? 'rgba(150,52,40,0.94)' : 'rgba(23,48,34,0.86)';
      ctx.beginPath(); ctx.roundRect(lx - tw / 2, ly - fs * 0.75, tw, fs * 1.5, fs * 0.3); ctx.fill();
      ctx.fillStyle = g.cycle ? '#ffffff' : '#f2c230';
      ctx.textAlign = 'center';
      ctx.fillText(g.label, lx, ly + fs * 0.05);
    }
  }

  drawBubble(ctx, b, s) {
    const age = (performance.now() - b.born) / 1000;
    const a = Math.min(1, age * 5) * Math.min(1, (b.life - age) * 2);
    if (a <= 0) return;
    const fs = Math.max(11, Math.min(14, s * 1.25)) * this.dpr;
    ctx.font = `${fs}px "Atkinson Hyperlegible", system-ui, sans-serif`;
    const tw = Math.min(ctx.measureText(b.text).width, fs * 18);
    const pad = fs * 0.55, bw = tw + pad * 2, bh = fs * 1.6;
    let x = b.x * s, y = b.y * s - s * 1.4 - bh;
    const bx = Math.max(4, Math.min(this.canvas.width - bw - 4, x - bw / 2));
    if (y < 4) y = b.y * s + s * 1.4;
    ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(255,253,246,0.96)';
    ctx.strokeStyle = 'rgba(30,40,25,0.5)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.roundRect(bx, y, bw, bh, bh / 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - fs * 0.3, y + bh - 0.5); ctx.lineTo(x, y + bh + fs * 0.45); ctx.lineTo(x + fs * 0.3, y + bh - 0.5); ctx.fill();
    ctx.fillStyle = '#1d2a1f'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(b.text, bx + pad, y + bh / 2, tw);
    ctx.globalAlpha = 1;
  }
}

export { DAY_START, DAY_HOURS, DAY_SECONDS };
