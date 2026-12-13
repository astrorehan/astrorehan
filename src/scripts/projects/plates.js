const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (edge0, edge1, x) => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
const prefersStill = () => motionQuery.matches;

function hexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mixRgb(a, b, t) {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

function scaleRgb(c, k) {
  return [clamp(c[0] * k, 0, 255), clamp(c[1] * k, 0, 255), clamp(c[2] * k, 0, 255)];
}

function rgb(c, alpha = 1) {
  const r = Math.round(c[0]);
  const g = Math.round(c[1]);
  const b = Math.round(c[2]);
  return alpha >= 1 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${Math.max(0, alpha).toFixed(3)})`;
}

// Piecewise-linear ramps, keyed by a number such as the sun's elevation in degrees.
function colorRamp(stops) {
  const parsed = stops.map(([x, hex]) => [x, hexRgb(hex)]);
  return (x) => {
    if (x <= parsed[0][0]) return parsed[0][1];
    for (let i = 1; i < parsed.length; i++) {
      if (x <= parsed[i][0]) {
        const [x0, c0] = parsed[i - 1];
        const [x1, c1] = parsed[i];
        return mixRgb(c0, c1, (x - x0) / (x1 - x0));
      }
    }
    return parsed[parsed.length - 1][1];
  };
}

function mulberry32(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function fitCanvas(canvas, width, height) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.max(1, Math.round(width * dpr));
  canvas.height = Math.max(1, Math.round(height * dpr));
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

function tracePath(ctx, pts) {
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
}

function pointInPolygon(x, y, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function polygonArea(pts) {
  let area = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    area += (pts[j][0] + pts[i][0]) * (pts[j][1] - pts[i][1]);
  }
  return Math.abs(area / 2);
}

function centroid(pts) {
  let x = 0;
  let y = 0;
  for (const p of pts) {
    x += p[0];
    y += p[1];
  }
  return [x / pts.length, y / pts.length];
}

function formatRupiah(value) {
  return value >= 1e6 ? `Rp ${(value / 1e6).toFixed(1)}M` : `Rp ${Math.round(value / 1e3)}K`;
}

// ==========================================================================
// 2. ASTRONOMY (the low-precision formulas popularised by SunCalc)
// ==========================================================================
const RAD = Math.PI / 180;
const SITE = { lat: -7.7956, lng: 110.3695, utcOffsetHours: 7 };
const PHI = SITE.lat * RAD;
const LW = -SITE.lng * RAD;
const OBLIQUITY = 23.4397 * RAD;

const toDays = (date) => date.valueOf() / 86400000 - 0.5 + 2440588 - 2451545;
const rightAscension = (l, b) =>
  Math.atan2(Math.sin(l) * Math.cos(OBLIQUITY) - Math.tan(b) * Math.sin(OBLIQUITY), Math.cos(l));
const declination = (l, b) =>
  Math.asin(Math.sin(b) * Math.cos(OBLIQUITY) + Math.cos(b) * Math.sin(OBLIQUITY) * Math.sin(l));
const siderealTime = (d) => (280.16 + 360.9856235 * d) * RAD - LW;

// Altitude above the horizon and compass azimuth (0 = north, clockwise), in radians.
function toHorizon(hourAngle, dec) {
  const alt = Math.asin(Math.sin(PHI) * Math.sin(dec) + Math.cos(PHI) * Math.cos(dec) * Math.cos(hourAngle));
  const az =
    Math.atan2(Math.sin(hourAngle), Math.cos(hourAngle) * Math.sin(PHI) - Math.tan(dec) * Math.cos(PHI)) + Math.PI;
  return { alt, az };
}

function sunCoords(d) {
  const M = (357.5291 + 0.98560028 * d) * RAD;
  const C = (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M)) * RAD;
  const L = M + C + 102.9372 * RAD + Math.PI;
  return { dec: declination(L, 0), ra: rightAscension(L, 0) };
}

function sunPosition(date) {
  const d = toDays(date);
  const c = sunCoords(d);
  return toHorizon(siderealTime(d) - c.ra, c.dec);
}

function moonCoords(d) {
  const L = (218.316 + 13.176396 * d) * RAD;
  const M = (134.963 + 13.064993 * d) * RAD;
  const F = (93.272 + 13.22935 * d) * RAD;
  const l = L + 6.289 * RAD * Math.sin(M);
  const b = 5.128 * RAD * Math.sin(F);
  return { ra: rightAscension(l, b), dec: declination(l, b), dist: 385001 - 20905 * Math.cos(M) };
}

function moonPosition(date) {
  const d = toDays(date);
  const c = moonCoords(d);
  return toHorizon(siderealTime(d) - c.ra, c.dec);
}

function moonFraction(date) {
  const d = toDays(date);
  const s = sunCoords(d);
  const m = moonCoords(d);
  const sunDist = 149598000;
  const phi = Math.acos(
    Math.sin(s.dec) * Math.sin(m.dec) + Math.cos(s.dec) * Math.cos(m.dec) * Math.cos(s.ra - m.ra)
  );
  const inc = Math.atan2(sunDist * Math.sin(phi), m.dist - sunDist * Math.cos(phi));
  return (1 + Math.cos(inc)) / 2;
}


const clock = { light: null, listeners: [] }
function computeLight() {
  const date = new Date();
  const sun = sunPosition(date);
  const moon = moonPosition(date);
  const fraction = moonFraction(date);
  const sunEl = sun.alt / RAD;
  const moonEl = moon.alt / RAD;
  let source = null;
  if (sunEl > -0.5) {
    source = { kind: "sun", alt: sun.alt, az: sun.az, strength: smoothstep(-0.5, 5, sunEl) };
  } else if (sunEl < -6 && moonEl > 3) {
    source = { kind: "moon", alt: moon.alt, az: moon.az, strength: smoothstep(3, 15, moonEl) * fraction };
  }
  return {
    date,
    sun: { alt: sun.alt, az: sun.az, el: sunEl },
    moon: { alt: moon.alt, az: moon.az, el: moonEl, fraction },
    source,
    theme: sunEl > -3 ? "day" : "night",
    golden: smoothstep(-1, 3, sunEl) * (1 - smoothstep(6, 16, sunEl)),
  };
}
// ---- 6.1 PetaSurya: a city block under the sky over Yogyakarta ----------
function createCityPlate(plate) {
  const canvas = $(".plate-canvas", plate);
  const tip = $(".roof-tip", plate);
  const tipArea = $(".roof-tip-area", plate);
  const tipYield = $(".roof-tip-yield", plate);
  const chip = $(".plate-chip-sun", plate);
  const scanBtn = $('[data-action="scan"]', plate);
  const shadowCanvas = document.createElement("canvas");
  const ANGLE = -0.21;
  const ROOFS = {
    house: ["#3b4569", "#424c71", "#4a547a", "#5d4649", "#644b45", "#574740", "#46526f"],
    shop: ["#505c79", "#58637f", "#47536f"],
  };

  let ctx = null;
  let sctx = null;
  let W = 0;
  let H = 0;
  let pxm = 1;
  let roads = [];
  let buildings = [];
  let trees = [];
  let lamps = [];
  let shadowVec = [0, 0];
  let shadowAlpha = 0;
  let toSun = [0, 1];
  let sunLow = 0;
  let night = 0;
  let selected = null;
  let scanStart = 0;
  let revealStart = 0;
  let revealState = "idle"; // idle, running, done
  let raf = 0;
  let visible = false;

  function build() {
    const rand = mulberry32(20261022);
    pxm = Math.max(W, H) / 280;
    const cos = Math.cos(ANGLE);
    const sin = Math.sin(ANGLE);
    const half = Math.hypot(W, H) / 2 / pxm + 40;
    const toPx = (x, y) => [W / 2 + (x * cos - y * sin) * pxm, H / 2 + (x * sin + y * cos) * pxm];

    const xs = [];
    const ys = [];
    for (let x = -half; x < half + 80; x += 62 + rand() * 40) xs.push(x);
    for (let y = -half; y < half + 60; y += 44 + rand() * 26) ys.push(y);
    const mainX = Math.floor(xs.length * 0.55);
    const mainY = Math.floor(ys.length * 0.42);
    const wx = xs.map((_, i) => (i === mainX ? 12 : 7));
    const wy = ys.map((_, i) => (i === mainY ? 12 : 7));
    const far = half + 90;

    roads = [];
    xs.forEach((x, i) =>
      roads.push({
        main: i === mainX,
        pts: [toPx(x - wx[i] / 2, -far), toPx(x + wx[i] / 2, -far), toPx(x + wx[i] / 2, far), toPx(x - wx[i] / 2, far)],
        line: [toPx(x, -far), toPx(x, far)],
      })
    );
    ys.forEach((y, i) =>
      roads.push({
        main: i === mainY,
        pts: [toPx(-far, y - wy[i] / 2), toPx(far, y - wy[i] / 2), toPx(far, y + wy[i] / 2), toPx(-far, y + wy[i] / 2)],
        line: [toPx(-far, y), toPx(far, y)],
      })
    );

    buildings = [];
    trees = [];
    lamps = [];
    for (let i = 0; i < xs.length - 1; i++) {
      for (let j = 0; j < ys.length - 1; j++) {
        const x0 = xs[i] + wx[i] / 2 + 1.5;
        const x1 = xs[i + 1] - wx[i + 1] / 2 - 1.5;
        const y0 = ys[j] + wy[j] / 2 + 1.5;
        const y1 = ys[j + 1] - wy[j + 1] / 2 - 1.5;
        const nearMain = i === mainX || i + 1 === mainX || j === mainY || j + 1 === mainY;
        fillBlock(x0, y0, x1, y1, nearMain, rand, toPx);
      }
    }
    for (let t = -half; t < half; t += 24) {
      lamps.push(toPx(xs[mainX] - wx[mainX] / 2 + 1, t));
      lamps.push(toPx(t, ys[mainY] + wy[mainY] / 2 - 1));
    }

    const onScreen = (box) => box[2] > -30 && box[0] < W + 30 && box[3] > -30 && box[1] < H + 30;
    buildings = buildings.filter((b) => onScreen(b.box));
    trees = trees.filter((t) => t.x > -30 && t.x < W + 30 && t.y > -30 && t.y < H + 30);
    lamps = lamps.filter(([x, y]) => x > -30 && x < W + 30 && y > -30 && y < H + 30);
  }

  function fillBlock(x0, y0, x1, y1, nearMain, rand, toPx) {
    const alongX = x1 - x0 >= y1 - y0;
    const U = alongX ? x1 - x0 : y1 - y0;
    const V = alongX ? y1 - y0 : x1 - x0;
    if (U < 8 || V < 8) return;
    const rows = V > 24 ? 2 : 1;
    const depth = V / rows;
    const map = (u, v) => (alongX ? toPx(x0 + u, y0 + v) : toPx(x0 + v, y0 + u));

    for (let r = 0; r < rows; r++) {
      let u = 0;
      while (u < U - 5) {
        const roll = rand();
        let kind = "house";
        let lotW = 8 + rand() * 6;
        if (roll < 0.08) {
          kind = "park";
          lotW = 10 + rand() * 10;
        } else if (roll < (nearMain ? 0.32 : 0.14)) {
          kind = "shop";
          lotW = 13 + rand() * 11;
        }
        lotW = Math.min(lotW, U - u);
        if (U - u - lotW < 6) lotW = U - u;
        const v0 = r * depth;
        const v1 = v0 + depth;
        const front = 1 + rand() * 2;
        const back = 0.8 + rand() * 2.5;
        const side = 0.5 + rand();
        const fv0 = r === 0 ? v0 + front : v0 + back;
        const fv1 = r === 0 ? v1 - back : v1 - front;
        const fu0 = u + side;
        const fu1 = u + lotW - side;
        const du = fu1 - fu0;
        const dv = fv1 - fv0;

        if (du > 3 && dv > 3) {
          if (kind === "park") {
            const n = 2 + Math.floor(rand() * 4);
            for (let k = 0; k < n; k++) {
              const [x, y] = map(fu0 + rand() * du, fv0 + rand() * dv);
              trees.push({ x, y, r: (1.6 + rand() * 1.8) * pxm, h: 5 + rand() * 4 });
            }
          } else {
            const h = kind === "shop" ? 6 + rand() * 4 : nearMain && rand() < 0.25 ? 9 + rand() * 5 : 3.5 + rand() * 3;
            let poly;
            if (kind === "house" && rand() < 0.22 && du > 7 && dv > 9) {
              const nu = du * (0.35 + rand() * 0.2);
              const nv = dv * (0.3 + rand() * 0.25);
              poly =
                rand() < 0.5
                  ? [[fu0, fv0], [fu1 - nu, fv0], [fu1 - nu, fv0 + nv], [fu1, fv0 + nv], [fu1, fv1], [fu0, fv1]]
                  : [[fu0, fv0], [fu1, fv0], [fu1, fv1 - nv], [fu1 - nu, fv1 - nv], [fu1 - nu, fv1], [fu0, fv1]];
            } else {
              poly = [[fu0, fv0], [fu1, fv0], [fu1, fv1], [fu0, fv1]];
            }
            const list = ROOFS[kind] || ROOFS.house;
            const b = {
              pts: poly.map(([pu, pv]) => map(pu, pv)),
              h,
              kind,
              area: polygonArea(poly),
              color: hexRgb(list[Math.floor(rand() * list.length)]),
              halves: null,
              normal: null,
              panels: null,
            };
            if (kind === "house" && poly.length === 4) {
              // A gable roof: two planes either side of a ridge along the long side.
              let halves;
              if (du >= dv) {
                const vm = (fv0 + fv1) / 2;
                halves = [
                  [[fu0, fv0], [fu1, fv0], [fu1, vm], [fu0, vm]],
                  [[fu0, vm], [fu1, vm], [fu1, fv1], [fu0, fv1]],
                ];
              } else {
                const um = (fu0 + fu1) / 2;
                halves = [
                  [[fu0, fv0], [um, fv0], [um, fv1], [fu0, fv1]],
                  [[um, fv0], [fu1, fv0], [fu1, fv1], [um, fv1]],
                ];
              }
              b.halves = halves.map((q) => q.map(([a, c]) => map(a, c)));
              const c0 = centroid(b.halves[0]);
              const c1 = centroid(b.halves[1]);
              const nl = Math.hypot(c0[0] - c1[0], c0[1] - c1[1]) || 1;
              b.normal = [(c0[0] - c1[0]) / nl, (c0[1] - c1[1]) / nl];
            }
            let minX = Infinity;
            let minY = Infinity;
            let maxX = -Infinity;
            let maxY = -Infinity;
            for (const [x, y] of b.pts) {
              minX = Math.min(minX, x);
              minY = Math.min(minY, y);
              maxX = Math.max(maxX, x);
              maxY = Math.max(maxY, y);
            }
            b.box = [minX, minY, maxX, maxY];
            b.center = centroid(b.pts);
            b.potential = clamp(b.area / 420, 0.15, 1);
            buildings.push(b);
          }
        }
        u += lotW;
      }
    }
  }

  // Solar panels laid out on the roof, in the street grid's orientation.
  function panelsFor(b) {
    if (b.panels) return b.panels;
    const cx = W / 2;
    const cy = H / 2;
    const cos = Math.cos(-ANGLE);
    const sin = Math.sin(-ANGLE);
    const unrot = ([x, y]) => [cx + (x - cx) * cos - (y - cy) * sin, cy + (x - cx) * sin + (y - cy) * cos];
    const rerot = ([x, y]) => [cx + (x - cx) * Math.cos(ANGLE) - (y - cy) * Math.sin(ANGLE), cy + (x - cx) * Math.sin(ANGLE) + (y - cy) * Math.cos(ANGLE)];
    const local = b.pts.map(unrot);
    const xs = local.map((p) => p[0]);
    const ys = local.map((p) => p[1]);
    const pw = 1.7 * pxm;
    const ph = 1.05 * pxm;
    const gap = 0.22 * pxm;
    const margin = 0.8 * pxm;
    const panels = [];
    for (let y = Math.min(...ys) + margin; y + ph <= Math.max(...ys) - margin; y += ph + gap) {
      for (let x = Math.min(...xs) + margin; x + pw <= Math.max(...xs) - margin; x += pw + gap) {
        const quad = [[x, y], [x + pw, y], [x + pw, y + ph], [x, y + ph]];
        if (quad.every(([qx, qy]) => pointInPolygon(qx, qy, local))) panels.push(quad.map(rerot));
      }
    }
    b.panels = panels;
    return panels;
  }

  function onLight(L) {
    const src = L.source;
    night = 1 - smoothstep(-6, 1, L.sun.el);
    if (src) {
      const cot = clamp(1 / Math.tan(Math.max(src.alt, 3 * RAD)), 0, 5);
      shadowVec = [Math.sin(src.az) * cot * pxm, -Math.cos(src.az) * cot * pxm];
      shadowAlpha = src.kind === "sun" ? 0.62 * src.strength : 0.4 * src.strength;
      toSun = [-Math.sin(src.az), Math.cos(src.az)];
      sunLow = src.kind === "sun" ? 1 - smoothstep(10, 70, src.alt / RAD) : 0.4;
    } else {
      shadowVec = [0, 0];
      shadowAlpha = 0;
      sunLow = 0;
    }
    const text = src
      ? src.kind === "sun"
        ? "Sunlight over Yogyakarta"
        : "Moonlight over Yogyakarta"
      : "The sun is down in Yogyakarta";
    if (chip.textContent !== text) chip.textContent = text;
    chip.style.setProperty("--chip-light", src ? (src.kind === "sun" ? "#ffc24d" : "#dfe6ff") : "#7d88b8");
    if (visible) requestDraw();
  }

  function castPrism(c, pts, dx, dy) {
    for (let i = 0; i < pts.length; i++) {
      const [ax, ay] = pts[i];
      const [bx, by] = pts[(i + 1) % pts.length];
      c.beginPath();
      c.moveTo(ax, ay);
      c.lineTo(bx, by);
      c.lineTo(bx + dx, by + dy);
      c.lineTo(ax + dx, ay + dy);
      c.closePath();
      c.fill();
    }
    c.beginPath();
    tracePath(c, pts.map(([x, y]) => [x + dx, y + dy]));
    c.fill();
  }

  function fillPoly(pts, color) {
    ctx.beginPath();
    tracePath(ctx, pts);
    ctx.fillStyle = color;
    ctx.fill();
  }

  function revealX(now) {
    if (revealState === "idle") return -Infinity;
    if (revealState === "done") return Infinity;
    const t = clamp((now - revealStart) / 1700, 0, 1);
    return lerp(-60, W + 60, easeInOut(t));
  }

  function draw(now) {
    if (!ctx) return;
    const dim = lerp(1, 0.52, night);
    ctx.fillStyle = rgb(mixRgb([19, 28, 56], [9, 14, 32], night));
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = rgb(mixRgb([30, 41, 76], [16, 23, 48], night));
    for (const r of roads) fillPoly(r.pts, ctx.fillStyle);
    ctx.save();
    ctx.strokeStyle = "rgba(255, 214, 140, 0.2)";
    ctx.setLineDash([6, 9]);
    ctx.lineWidth = 1;
    for (const r of roads) {
      if (!r.main) continue;
      ctx.beginPath();
      ctx.moveTo(r.line[0][0], r.line[0][1]);
      ctx.lineTo(r.line[1][0], r.line[1][1]);
      ctx.stroke();
    }
    ctx.restore();

    if (night > 0.05) {
      for (const [x, y] of lamps) {
        const g = ctx.createRadialGradient(x, y, 0, x, y, 9 * pxm);
        g.addColorStop(0, `rgba(255, 196, 120, ${0.26 * night})`);
        g.addColorStop(1, "rgba(255, 196, 120, 0)");
        ctx.fillStyle = g;
        ctx.fillRect(x - 9 * pxm, y - 9 * pxm, 18 * pxm, 18 * pxm);
      }
    }

    if (shadowAlpha > 0.01) {
      sctx.save();
      sctx.setTransform(1, 0, 0, 1, 0, 0);
      sctx.clearRect(0, 0, shadowCanvas.width, shadowCanvas.height);
      sctx.restore();
      sctx.fillStyle = "#000";
      for (const b of buildings) castPrism(sctx, b.pts, shadowVec[0] * b.h, shadowVec[1] * b.h);
      for (const t of trees) {
        sctx.beginPath();
        sctx.arc(t.x + shadowVec[0] * t.h * 0.8, t.y + shadowVec[1] * t.h * 0.8, t.r * 0.9, 0, Math.PI * 2);
        sctx.fill();
      }
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = shadowAlpha;
      ctx.drawImage(shadowCanvas, 0, 0);
      ctx.restore();
    }

    for (const t of trees) {
      ctx.beginPath();
      ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
      ctx.fillStyle = rgb(mixRgb([36, 84, 66], [17, 38, 36], night));
      ctx.fill();
      ctx.beginPath();
      ctx.arc(t.x + toSun[0] * t.r * 0.3, t.y + toSun[1] * t.r * 0.3, t.r * 0.55, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(140, 210, 160, ${0.14 * (1 - night)})`;
      ctx.fill();
    }

    const rx = revealX(now);
    const contrast = (0.16 + 0.34 * sunLow) * (1 - night);
    for (const b of buildings) {
      if (b.halves) {
        const dot = b.normal[0] * toSun[0] + b.normal[1] * toSun[1];
        fillPoly(b.halves[0], rgb(scaleRgb(b.color, clamp(1 + dot * contrast, 0.62, 1.35) * dim)));
        fillPoly(b.halves[1], rgb(scaleRgb(b.color, clamp(1 - dot * contrast, 0.62, 1.35) * dim)));
      } else {
        fillPoly(b.pts, rgb(scaleRgb(b.color, dim)));
        ctx.beginPath();
        tracePath(ctx, b.pts);
        ctx.strokeStyle = "rgba(255, 255, 255, 0.07)";
        ctx.lineWidth = Math.max(1, pxm * 0.5);
        ctx.stroke();
      }
      if (rx > b.center[0]) {
        fillPoly(b.pts, `rgba(245, 165, 36, ${((0.07 + 0.17 * b.potential) * (1 - night * 0.5)).toFixed(3)})`);
      }
    }

    if (revealState === "running") {
      const g = ctx.createLinearGradient(rx - 90, 0, rx, 0);
      g.addColorStop(0, "rgba(255, 196, 92, 0)");
      g.addColorStop(1, "rgba(255, 196, 92, 0.24)");
      ctx.fillStyle = g;
      ctx.fillRect(rx - 90, 0, 90, H);
      ctx.fillStyle = "rgba(255, 214, 140, 0.95)";
      ctx.fillRect(rx - 1, 0, 2, H);
    }

    if (selected) drawScan(selected, now);
  }

  function drawScan(b, now) {
    const t = prefersStill() ? 1 : clamp((now - scanStart) / 650, 0, 1);
    const [x0, y0, x1, y1] = b.box;
    const sx = lerp(x0, x1, easeInOut(t));
    ctx.save();
    ctx.beginPath();
    tracePath(ctx, b.pts);
    ctx.clip();
    ctx.fillStyle = "rgba(245, 165, 36, 0.6)";
    ctx.fillRect(x0 - 2, y0 - 2, sx - x0 + 2, y1 - y0 + 4);
    if (t >= 1) {
      const panels = panelsFor(b);
      const shown = prefersStill() ? panels.length : Math.floor(panels.length * clamp((now - scanStart - 650) / 450, 0, 1));
      ctx.lineWidth = 0.8;
      ctx.strokeStyle = "rgba(170, 196, 255, 0.5)";
      ctx.fillStyle = "rgba(24, 38, 92, 0.92)";
      for (let i = 0; i < shown; i++) {
        ctx.beginPath();
        tracePath(ctx, panels[i]);
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.restore();
    ctx.beginPath();
    tracePath(ctx, b.pts);
    ctx.strokeStyle = "#ffc35a";
    ctx.lineWidth = 1.6;
    ctx.stroke();
    if (t < 1) {
      ctx.fillStyle = "rgba(255, 230, 170, 0.95)";
      ctx.fillRect(sx - 1, y0 - 6, 2, y1 - y0 + 12);
    }
  }

  function animating(now) {
    if (revealState === "running") return true;
    if (selected && !prefersStill() && now - scanStart < 1150) return true;
    return false;
  }

  function frame(now) {
    raf = 0;
    if (revealState === "running" && now - revealStart >= 1700) {
      revealState = "done";
      if (!selected) select(defaultBuilding());
    }
    draw(now);
    if (animating(now)) raf = requestAnimationFrame(frame);
  }

  function requestDraw() {
    if (!raf) raf = requestAnimationFrame(frame);
  }

  function select(b) {
    if (!b || b === selected) return;
    selected = b;
    scanStart = performance.now();
    tipArea.textContent = `${Math.round(b.area)} m² of roof`;
    tipYield.textContent = `${(b.area * 0.0584).toFixed(1)} kWp, about ${formatRupiah(b.area * 49388)} saved a year`;
    tip.hidden = false;
    const tw = tip.offsetWidth;
    const th = tip.offsetHeight;
    let x = b.box[2] + 14;
    if (x + tw > W - 12) x = b.box[0] - tw - 14;
    let y = clamp(b.center[1] - th / 2, 58, H - th - 76);
    if (x < 12) {
      // No room beside the roof, so the card sits below it, or above it.
      x = clamp(b.center[0] - tw / 2, 12, W - tw - 12);
      y = b.box[3] + 12 + th <= H - 76 ? b.box[3] + 12 : Math.max(58, b.box[1] - th - 12);
    }
    tip.style.setProperty("--tip-x", `${Math.round(x)}px`);
    tip.style.setProperty("--tip-y", `${Math.round(y)}px`);
    requestDraw();
  }

  function defaultBuilding() {
    const candidates = buildings.filter(
      (b) => b.area > 170 && b.area < 460 && b.box[0] > W * 0.28 && b.box[2] < W * 0.72 && b.box[1] > H * 0.22 && b.box[3] < H * 0.7
    );
    const list = candidates.length ? candidates : buildings;
    let best = null;
    let bestD = Infinity;
    for (const b of list) {
      const d = Math.hypot(b.center[0] - W * 0.52, b.center[1] - H * 0.45);
      if (d < bestD) {
        bestD = d;
        best = b;
      }
    }
    return best;
  }

  function hit(e) {
    const r = canvas.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    for (let i = buildings.length - 1; i >= 0; i--) {
      const b = buildings[i];
      if (x < b.box[0] || x > b.box[2] || y < b.box[1] || y > b.box[3]) continue;
      if (pointInPolygon(x, y, b.pts)) return b;
    }
    return null;
  }

  canvas.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    const b = hit(e);
    canvas.style.cursor = b ? "pointer" : "";
    if (b) select(b);
  });
  canvas.addEventListener("pointerup", (e) => {
    if (e.pointerType === "mouse") return;
    const b = hit(e);
    if (b) select(b);
  });
  scanBtn.addEventListener("click", () => {
    const pool = buildings.filter(
      (b) => b !== selected && b.area > 110 && b.box[0] > W * 0.08 && b.box[2] < W * 0.92 && b.box[1] > H * 0.15 && b.box[3] < H * 0.75
    );
    if (pool.length) select(pool[Math.floor(Math.random() * pool.length)]);
  });

  function resize() {
    W = plate.clientWidth;
    H = plate.clientHeight;
    if (!W || !H) return;
    ctx = fitCanvas(canvas, W, H);
    sctx = fitCanvas(shadowCanvas, W, H);
    build();
    const wasSelected = selected;
    selected = null;
    tip.hidden = true;
    if (clock.light) onLight(clock.light);
    if (revealState === "done" || wasSelected) select(defaultBuilding());
    requestDraw();
  }

  function setVisible(isVisible, ratio) {
    visible = isVisible;
    if (!isVisible) return;
    if (revealState === "idle" && ratio >= 0.3) {
      if (prefersStill()) {
        revealState = "done";
        select(defaultBuilding());
      } else {
        revealState = "running";
        revealStart = performance.now();
      }
    }
    requestDraw();
  }

  return { resize, onLight, setVisible };
}

// ---- 6.2 PRAKIRA: rain now, risk later -----------------------------------
function createRainPlate(plate) {
  const canvas = $(".plate-canvas", plate);
  const counters = { low: $('[data-count="low"]', plate), watch: $('[data-count="watch"]', plate), alert: $('[data-count="alert"]', plate) };
  const rainBtn = $('[data-action="rain"]', plate);
  const BASE = [0.84, 0.18, 0.62, 0.26, 0.79, 0.33, 0.2, 0.58, 0.15, 0.86, 0.3, 0.55, 0.22, 0.36, 0.65, 0.12];
  const RISK = colorRamp([
    [0, "#4f9e76"], [0.42, "#80bf8c"], [0.47, "#e9b95b"], [0.72, "#eea24d"], [0.77, "#e0644e"], [1, "#c23f33"],
  ]);
  const levelOf = (r) => (r >= 0.75 ? 2 : r >= 0.45 ? 1 : 0);

  let ctx = null;
  let W = 0;
  let H = 0;
  let coast = [];
  let city = [];
  let cells = [];
  let drops = [];
  let rings = [];
  let auto = null;
  let touching = false;
  let raf = 0;
  let last = 0;
  let visible = false;
  let shown = { low: 9, watch: 4, alert: 3 };
  const cloud = { x: 0, y: 0, tx: 0, ty: 0, alpha: 0, on: false };
  const rand = Math.random;

  function coastY(x) {
    return H * 0.19 + Math.sin((x / W) * 6.1 + 0.8) * H * 0.028 + Math.sin((x / W) * 17 + 2) * H * 0.01;
  }

  function clipHalfPlane(poly, mx, my, nx, ny) {
    const out = [];
    for (let k = 0; k < poly.length; k++) {
      const a = poly[k];
      const b = poly[(k + 1) % poly.length];
      const da = (a[0] - mx) * nx + (a[1] - my) * ny;
      const db = (b[0] - mx) * nx + (b[1] - my) * ny;
      if (da <= 0) out.push(a);
      if (da <= 0 !== db <= 0) {
        const t = da / (da - db);
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
    return out;
  }

  function build() {
    const seeded = mulberry32(1607);
    coast = [];
    for (let x = -12; x <= W + 12; x += 8) coast.push([x, coastY(x)]);

    const cx = W * 0.5;
    const cy = H * 0.57;
    const rx = W * 0.41;
    const ry = H * 0.4;
    city = [];
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * Math.PI * 2;
      const wob = 1 + 0.07 * Math.sin(a * 3 + 1.1) + 0.05 * Math.sin(a * 5 + 0.3) + 0.025 * Math.sin(a * 11);
      const x = cx + Math.cos(a) * rx * wob;
      const y = Math.max(cy + Math.sin(a) * ry * wob, coastY(x) + 3);
      city.push([x, y]);
    }

    const seeds = [];
    let guard = 0;
    while (seeds.length < 16 && guard++ < 400) {
      let best = null;
      let bestD = -1;
      for (let k = 0; k < 40; k++) {
        const p = [cx + (seeded() * 2 - 1) * rx, cy + (seeded() * 2 - 1) * ry];
        if (!pointInPolygon(p[0], p[1], city)) continue;
        let dmin = Infinity;
        for (const s of seeds) dmin = Math.min(dmin, Math.hypot(s[0] - p[0], s[1] - p[1]));
        if (dmin > bestD) {
          bestD = dmin;
          best = p;
        }
      }
      if (best) seeds.push(best);
    }

    const previous = cells;
    cells = seeds.map((seed, i) => {
      let poly = [[-20, -20], [W + 20, -20], [W + 20, H + 20], [-20, H + 20]];
      seeds.forEach((other, j) => {
        if (j === i) return;
        poly = clipHalfPlane(poly, (seed[0] + other[0]) / 2, (seed[1] + other[1]) / 2, other[0] - seed[0], other[1] - seed[1]);
      });
      const old = previous[i];
      return {
        seed,
        poly,
        base: BASE[i % BASE.length],
        rain: old ? old.rain : 0,
        l1: old ? old.l1 : 0,
        l2: old ? old.l2 : 0,
        risk: old ? old.risk : BASE[i % BASE.length],
        level: levelOf(old ? old.risk : BASE[i % BASE.length]),
        flash: 0,
      };
    });
  }

  function cellAt(x, y) {
    if (!pointInPolygon(x, y, city)) return null;
    for (const c of cells) if (pointInPolygon(x, y, c.poly)) return c;
    return null;
  }

  function drawCloud(x, y, alpha, offset) {
    const s = clamp(W / 560, 0.8, 1.5);
    const puffs = [[-26, 4, 17], [-9, -8, 22], [13, -5, 20], [30, 5, 15], [2, 8, 19]];
    if (offset) {
      ctx.fillStyle = `rgba(2, 18, 24, ${(0.22 * alpha).toFixed(3)})`;
      for (const [dx, dy, r] of puffs) {
        ctx.beginPath();
        ctx.arc(x + offset[0] + dx * s, y + offset[1] + dy * s, r * s, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.fillStyle = `rgba(214, 228, 232, ${(0.95 * alpha).toFixed(3)})`;
    for (const [dx, dy, r] of puffs) {
      ctx.beginPath();
      ctx.arc(x + dx * s, y + dy * s + 3, r * s, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = `rgba(250, 253, 255, ${(0.97 * alpha).toFixed(3)})`;
    for (const [dx, dy, r] of puffs) {
      ctx.beginPath();
      ctx.arc(x + dx * s, y + dy * s - 1, r * s * 0.94, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function draw() {
    if (!ctx) return;
    ctx.fillStyle = "#0d3640";
    ctx.fillRect(0, 0, W, H);

    ctx.beginPath();
    ctx.moveTo(-12, -12);
    for (const p of coast) ctx.lineTo(p[0], p[1]);
    ctx.lineTo(W + 12, -12);
    ctx.closePath();
    ctx.fillStyle = "#0a2a32";
    ctx.fill();
    ctx.lineWidth = 1;
    for (let k = 1; k <= 3; k++) {
      ctx.beginPath();
      coast.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1] - k * 13) : ctx.moveTo(p[0], p[1] - k * 13)));
      ctx.strokeStyle = `rgba(150, 214, 220, ${(0.12 - k * 0.03).toFixed(3)})`;
      ctx.stroke();
    }
    ctx.font = 'italic 500 12px "Newsreader", Georgia, serif';
    ctx.fillStyle = "rgba(170, 222, 226, 0.5)";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText("Java Sea", W - 22, coastY(W - 60) * 0.42);

    ctx.save();
    ctx.beginPath();
    tracePath(ctx, city);
    ctx.clip();
    for (const c of cells) {
      ctx.beginPath();
      tracePath(ctx, c.poly);
      ctx.fillStyle = rgb(RISK(c.risk));
      ctx.fill();
      if (c.flash > 0) {
        ctx.fillStyle = `rgba(255, 255, 255, ${(0.4 * c.flash).toFixed(3)})`;
        ctx.fill();
      }
    }
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = "#0d3640";
    for (const c of cells) {
      ctx.beginPath();
      tracePath(ctx, c.poly);
      ctx.stroke();
    }
    ctx.restore();
    ctx.beginPath();
    tracePath(ctx, city);
    ctx.strokeStyle = "rgba(226, 244, 238, 0.4)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    for (const r of rings) {
      ctx.beginPath();
      ctx.ellipse(r.x, r.y, r.r, r.r * 0.45, 0, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(235, 248, 255, ${(0.55 * (1 - r.t)).toFixed(3)})`;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    ctx.strokeStyle = "rgba(228, 242, 255, 0.8)";
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    for (const d of drops) {
      ctx.moveTo(d.x, d.y);
      ctx.lineTo(d.x - 1.2, d.y - 9);
    }
    ctx.stroke();

    if (cloud.alpha > 0.01) {
      const src = clock.light && clock.light.source;
      const offset = src ? [Math.sin(src.az) * 34, -Math.cos(src.az) * 34 + 40] : null;
      drawCloud(cloud.x, cloud.y, cloud.alpha, offset);
    }
  }

  function updateCounts() {
    const next = { low: 0, watch: 0, alert: 0 };
    for (const c of cells) next[["low", "watch", "alert"][c.level]]++;
    for (const key of Object.keys(next)) {
      if (next[key] === shown[key]) continue;
      const el = counters[key];
      el.textContent = String(next[key]);
      el.classList.remove("is-bumped");
      void el.offsetWidth;
      el.classList.add("is-bumped");
    }
    shown = next;
  }

  function samplePath(path, t) {
    const segs = path.length - 1;
    const f = clamp(t, 0, 0.9999) * segs;
    const i = Math.floor(f);
    const k = easeInOut(f - i);
    return [lerp(path[i][0], path[i + 1][0], k), lerp(path[i][1], path[i + 1][1], k)];
  }

  function step(now) {
    const dt = Math.min(0.05, (now - (last || now)) / 1000);
    last = now;
    if (auto) {
      const t = (now - auto.start) / auto.duration;
      if (t >= 1) {
        auto = null;
        cloud.on = false;
      } else {
        const [x, y] = samplePath(auto.path, t);
        cloud.tx = x;
        cloud.ty = y;
      }
    }
    const follow = 1 - Math.exp(-dt * 9);
    cloud.x += (cloud.tx - cloud.x) * follow;
    cloud.y += (cloud.ty - cloud.y) * follow;
    cloud.alpha += ((cloud.on ? 1 : 0) - cloud.alpha) * (1 - Math.exp(-dt * 6));

    if (cloud.on && cloud.alpha > 0.4 && !prefersStill()) {
      const s = clamp(W / 560, 0.8, 1.5);
      const n = Math.round(150 * dt + rand());
      for (let i = 0; i < n; i++) {
        const y = cloud.y + 12 * s;
        drops.push({ x: cloud.x + (rand() - 0.5) * 56 * s, y, land: y + 26 + rand() * 34, vy: 380 + rand() * 160 });
      }
    } else if (cloud.on && prefersStill()) {
      const c = cellAt(cloud.x, cloud.y + 40);
      if (c) c.rain += dt * 0.6;
    }

    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      d.y += d.vy * dt;
      if (d.y >= d.land) {
        drops.splice(i, 1);
        rings.push({ x: d.x, y: d.land, r: 1, t: 0 });
        const c = cellAt(d.x, d.land);
        if (c) c.rain += 0.0045;
      }
    }
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i];
      r.t += dt * 2.6;
      r.r = 1 + r.t * 9;
      if (r.t >= 1) rings.splice(i, 1);
    }

    for (const c of cells) {
      c.rain *= Math.exp(-dt / 0.8);
      c.l1 += (c.rain - c.l1) * (1 - Math.exp(-dt / 0.7));
      c.l2 += (c.l1 - c.l2) * (1 - Math.exp(-dt / (c.l1 > c.l2 ? 0.9 : 4.5)));
      c.risk = clamp(c.base + c.l2 * 2.6, 0, 1);
      const level = levelOf(c.risk);
      if (level > c.level) c.flash = 1;
      c.level = level;
      c.flash = Math.max(0, c.flash - dt * 1.6);
    }
    updateCounts();
  }

  function busy() {
    if (auto || cloud.alpha > 0.01 || drops.length || rings.length) return true;
    return cells.some((c) => c.flash > 0 || c.l2 > 0.002 || c.l1 > 0.002 || c.rain > 0.002);
  }

  function frame(now) {
    raf = 0;
    step(now);
    draw();
    if (busy()) raf = requestAnimationFrame(frame);
    else last = 0;
  }

  function kick() {
    if (!raf) raf = requestAnimationFrame(frame);
  }

  function local(e) {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }

  function moveCloud(x, y, snap) {
    cloud.tx = x;
    cloud.ty = y - 46;
    if (snap || cloud.alpha < 0.05) {
      cloud.x = cloud.tx;
      cloud.y = cloud.ty;
    }
    cloud.on = true;
    auto = null;
    kick();
  }

  canvas.addEventListener("pointermove", (e) => {
    if (e.pointerType === "mouse" || touching) moveCloud(...local(e), false);
  });
  canvas.addEventListener("pointerleave", (e) => {
    if (e.pointerType === "mouse" && !auto) {
      cloud.on = false;
      kick();
    }
  });
  canvas.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse") return;
    touching = true;
    moveCloud(...local(e), true);
  });
  const releaseTouch = () => {
    if (!touching) return;
    touching = false;
    setTimeout(() => {
      if (!touching && !auto) {
        cloud.on = false;
        kick();
      }
    }, 700);
  };
  window.addEventListener("pointerup", releaseTouch);
  window.addEventListener("pointercancel", releaseTouch);

  rainBtn.addEventListener("click", () => {
    if (!cells.length) return;
    const pool = cells.filter((c) => c.level < 2).sort(() => Math.random() - 0.5).slice(0, 3);
    const pts = (pool.length ? pool : cells.slice(0, 3)).map((c) => [c.seed[0], c.seed[1] - 46]).sort((a, b) => a[0] - b[0]);
    const path = [[-60, pts[0][1]], ...pts, [W + 60, pts[pts.length - 1][1]]];
    auto = { path, start: performance.now(), duration: 4600 };
    cloud.x = path[0][0];
    cloud.y = path[0][1];
    cloud.tx = cloud.x;
    cloud.ty = cloud.y;
    cloud.on = true;
    kick();
  });

  function resize() {
    W = plate.clientWidth;
    H = plate.clientHeight;
    if (!W || !H) return;
    ctx = fitCanvas(canvas, W, H);
    build();
    draw();
  }

  function setVisible(isVisible) {
    visible = isVisible;
    if (visible) draw();
  }

  return { resize, setVisible, onLight: () => visible && !raf && draw() };
}

// ---- 6.3 PanenCerdas: run a growing season -------------------------------
function createFieldPlate(plate) {
  const canvas = $(".plate-canvas", plate);
  const dayNum = $(".season-day-num", plate);
  const yieldEl = $(".season-yield", plate);
  const range = $(".season-range", plate);
  const bandCanvas = $(".season-band", plate);
  const RICE = colorRamp([
    [-30, "#5e848f"], [0, "#5f8590"], [6, "#79997e"], [16, "#93c06c"], [34, "#62a247"], [55, "#3f8a37"],
    [74, "#3a7e31"], [87, "#8a9c3c"], [99, "#c9ab45"], [108, "#d8b65a"], [112, "#b49a6c"], [150, "#a6906a"],
  ]);
  const CORN = colorRamp([
    [-30, "#8a7356"], [4, "#8e7a5a"], [18, "#98a35c"], [40, "#6c9b45"], [70, "#5a8a3a"], [92, "#b3a45a"], [106, "#c7ab6a"], [150, "#9c8662"],
  ]);
  const ndvi = (s) => {
    if (s < 0) return 0.12;
    const rise = 1 / (1 + Math.exp(-(s - 30) / 7));
    const fall = 1 / (1 + Math.exp((s - 96) / 6));
    return 0.12 + 0.7 * rise * fall;
  };

  let ctx = null;
  let W = 0;
  let H = 0;
  let cell = 12;
  let cols = 0;
  let rows = 0;
  let grid = [];
  let plots = [];
  let bctx = null;
  let BW = 0;
  let BH = 0;
  let day = 0;
  let target = 0;
  let auto = null;
  let started = false;
  let dragging = false;
  let raf = 0;
  let last = 0;

  function build() {
    const rand = mulberry32(514);
    cell = clamp(Math.round(W / 46), 10, 20);
    cols = Math.ceil(W / cell);
    rows = Math.ceil(H / cell);
    grid = new Array(cols * rows).fill(null);
    const at = (x, y) => y * cols + x;

    for (let x = 0; x < cols; x++) {
      const cy = rows * 0.33 + Math.sin(x * 0.21) * 2.2 + Math.sin(x * 0.07 + 1.3) * 3;
      for (let y = 0; y < rows; y++) if (Math.abs(y - cy) < 0.8) grid[at(x, y)] = { kind: "water", noise: rand() };
    }
    for (let x = 0; x < cols; x++) {
      const y = Math.round(rows * 0.72 - x * 0.09);
      if (y >= 0 && y < rows && !grid[at(x, y)]) grid[at(x, y)] = { kind: "road", noise: rand() };
    }
    const vx = Math.floor(cols * 0.76);
    const vy = Math.floor(rows * 0.06);
    for (let y = vy; y < vy + Math.max(3, Math.round(rows * 0.2)); y++) {
      for (let x = vx; x < Math.min(cols, vx + Math.round(cols * 0.17)); x++) {
        if (y < rows && !grid[at(x, y)] && rand() < 0.86) grid[at(x, y)] = { kind: "village", noise: rand() };
      }
    }

    plots = [];
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        if (grid[at(x, y)]) continue;
        const pw = 2 + Math.floor(rand() * 5);
        const ph = 2 + Math.floor(rand() * 3);
        let w = 0;
        while (w < pw && x + w < cols && !grid[at(x + w, y)]) w++;
        let h = 0;
        let blocked = false;
        while (!blocked && h < ph && y + h < rows) {
          for (let k = 0; k < w; k++) if (grid[at(x + k, y + h)]) blocked = true;
          if (!blocked) h++;
        }
        h = Math.max(1, h);
        const plot = { x, y, w, h, crop: rand() < 0.86 ? "rice" : "corn", offset: (rand() - 0.5) * 24, tone: 0.93 + rand() * 0.12 };
        plots.push(plot);
        for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) grid[at(xx, yy)] = { kind: "plot", plot, noise: rand() };
      }
    }
  }

  // The greenness curve of one season, drawn under the invisible range thumb.
  function drawBand() {
    if (!bctx) return;
    const x0 = 11;
    const x1 = BW - 11;
    const top = 4;
    const base = BH - 18;
    const X = (d) => x0 + (d / 120) * (x1 - x0);
    const Y = (v) => base - ((v - 0.1) / 0.75) * (base - top - 10);
    const curve = () => {
      bctx.beginPath();
      for (let d = 0; d <= 120; d += 2) (d ? bctx.lineTo : bctx.moveTo).call(bctx, X(d), Y(ndvi(d)));
    };
    bctx.clearRect(0, 0, BW, BH);

    bctx.beginPath();
    bctx.moveTo(X(0), base);
    for (let d = 0; d <= 120; d += 2) bctx.lineTo(X(d), Y(ndvi(d)));
    bctx.lineTo(X(120), base);
    bctx.closePath();
    const g = bctx.createLinearGradient(0, top, 0, base);
    g.addColorStop(0, "rgba(196, 238, 128, 0.34)");
    g.addColorStop(1, "rgba(196, 238, 128, 0.03)");
    bctx.fillStyle = g;
    bctx.fill();

    bctx.lineWidth = 1.5;
    bctx.strokeStyle = "rgba(228, 244, 200, 0.5)";
    curve();
    bctx.stroke();
    bctx.save();
    bctx.beginPath();
    bctx.rect(0, 0, X(day), BH);
    bctx.clip();
    bctx.strokeStyle = "#f4ffdc";
    bctx.lineWidth = 2.4;
    curve();
    bctx.stroke();
    bctx.restore();

    bctx.fillStyle = "rgba(255, 255, 255, 0.28)";
    bctx.fillRect(x0, base, x1 - x0, 1);

    const mx = X(day);
    const my = Y(ndvi(day));
    bctx.fillStyle = "rgba(255, 255, 255, 0.6)";
    bctx.fillRect(mx - 0.75, top, 1.5, base - top);
    bctx.beginPath();
    bctx.arc(mx, my, 6.5, 0, Math.PI * 2);
    bctx.fillStyle = "#fff";
    bctx.fill();
    bctx.lineWidth = 2.5;
    bctx.strokeStyle = "#3d7a2c";
    bctx.stroke();

    bctx.font = '500 12px "Archivo", sans-serif';
    bctx.fillStyle = "rgba(255, 255, 255, 0.78)";
    bctx.textBaseline = "alphabetic";
    bctx.textAlign = "left";
    bctx.fillText("Planting", x0, BH - 2);
    bctx.textAlign = "right";
    bctx.fillText("Harvest", x1, BH - 2);
    const right = mx > x1 - 90;
    bctx.textAlign = right ? "right" : "left";
    bctx.fillStyle = "#fff";
    bctx.font = '650 12.5px "Archivo", sans-serif';
    bctx.fillText(`NDVI ${ndvi(day).toFixed(2)}`, mx + (right ? -12 : 12), Math.max(14, my - 6));
  }

  function draw() {
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const g = grid[y * cols + x];
        if (!g) continue;
        let c;
        if (g.kind === "plot") {
          const p = g.plot;
          c = scaleRgb((p.crop === "rice" ? RICE : CORN)(day + p.offset), p.tone * (0.95 + g.noise * 0.1));
        } else if (g.kind === "water") {
          c = scaleRgb([70, 116, 136], 0.94 + g.noise * 0.12);
        } else if (g.kind === "road") {
          c = [178, 162, 134];
        } else {
          c = g.noise < 0.5 ? scaleRgb([150, 88, 66], 0.9 + g.noise * 0.3) : g.noise < 0.75 ? [118, 122, 130] : [44, 92, 52];
        }
        ctx.fillStyle = rgb(c);
        ctx.fillRect(x * cell, y * cell, cell + 0.5, cell + 0.5);
      }
    }
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "rgba(236, 224, 186, 0.45)";
    for (const p of plots) ctx.strokeRect(p.x * cell + 0.75, p.y * cell + 0.75, p.w * cell - 1.5, p.h * cell - 1.5);
    drawBand();
  }

  function updateReadout() {
    const d = Math.round(day);
    let text;
    if (day < 8) text = "Planting. Too early to call.";
    else if (day < 108) {
      const spread = 0.08 + 1.4 * (1 - smoothstep(8, 96, day));
      const mid = 5.84 - 0.35 * (1 - smoothstep(10, 85, day));
      text = `Forecast ${(mid - spread).toFixed(1)}–${(mid + spread).toFixed(1)} t/ha, harvest in ${Math.max(1, Math.round(110 - day))} days`;
    } else text = "Harvested. 5.84 t/ha, as forecast.";
    dayNum.textContent = String(d);
    if (yieldEl.textContent !== text) yieldEl.textContent = text;
    if (document.activeElement !== range) range.value = String(d);
    range.setAttribute("aria-valuetext", `Day ${d}. ${text}`);
  }

  function frame(now) {
    raf = 0;
    const dt = Math.min(0.05, (now - (last || now)) / 1000);
    last = now;
    if (auto) {
      const t = clamp((now - auto.start) / auto.duration, 0, 1);
      target = lerp(auto.from, auto.to, easeInOut(t));
      if (t >= 1) auto = null;
    }
    day += (target - day) * (1 - Math.exp(-dt * 9));
    if (Math.abs(target - day) < 0.02) day = target;
    draw();
    updateReadout();
    if (auto || day !== target) raf = requestAnimationFrame(frame);
    else last = 0;
  }

  function kick() {
    if (!raf) raf = requestAnimationFrame(frame);
  }

  function setTargetFromX(clientX) {
    const r = bandCanvas.getBoundingClientRect();
    target = clamp(((clientX - r.left - 11) / (r.width - 22)) * 120, 0, 120);
    auto = null;
    if (prefersStill()) day = target;
    kick();
  }

  plate.addEventListener("pointermove", (e) => {
    if (e.pointerType === "mouse" || dragging) setTargetFromX(e.clientX);
  });
  canvas.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse") return;
    dragging = true;
    setTargetFromX(e.clientX);
  });
  window.addEventListener("pointerup", () => (dragging = false));
  window.addEventListener("pointercancel", () => (dragging = false));
  range.addEventListener("input", () => {
    auto = null;
    target = Number(range.value);
    if (prefersStill()) day = target;
    kick();
  });

  function resize() {
    W = plate.clientWidth;
    H = plate.clientHeight;
    if (!W || !H) return;
    ctx = fitCanvas(canvas, W, H);
    BW = bandCanvas.clientWidth;
    BH = bandCanvas.clientHeight;
    bctx = fitCanvas(bandCanvas, BW, BH);
    build();
    draw();
    updateReadout();
  }

  function setVisible(isVisible, ratio) {
    if (!isVisible || started || ratio < 0.35) return;
    started = true;
    if (prefersStill()) {
      day = target = 64;
      draw();
      updateReadout();
      return;
    }
    auto = { from: 0, to: 64, start: performance.now(), duration: 2600 };
    kick();
  }

  return { resize, setVisible, onLight: () => {} };
}

// ---- 6.4 Figlo: tags on a Figma layer become behavior in Roblox ---------
function createFigloPlate(plate) {
  const ORDER = ["_button", "_smooth", "_float", "_pulse", "_wobble", "_sheen"];
  const tags = $$(".figlo-tag", plate);
  const layerName = $(".figlo-layer-name", plate);
  const wrap = $(".game-buy-wrap", plate);
  const buy = $(".game-buy", plate);
  const toast = $(".game-toast", plate);
  const packet = $(".figlo-packet", plate);
  const game = $(".game", plate);
  let toastTimer = 0;

  function restart(el, cls) {
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
  }

  function sync(animate) {
    const active = ORDER.filter((tag) => tags.some((t) => t.dataset.tag === tag && t.getAttribute("aria-pressed") === "true"));
    layerName.textContent = `Buy${active.length ? active.join("") : "_frame"}`;
    buy.classList.toggle("is-button", active.includes("_button"));
    buy.classList.toggle("is-smooth", active.includes("_smooth"));
    buy.classList.toggle("is-pulse", active.includes("_pulse"));
    buy.classList.toggle("is-sheen", active.includes("_sheen"));
    wrap.classList.toggle("is-float", active.includes("_float"));
    wrap.classList.toggle("is-wobble", active.includes("_wobble"));
    if (animate) {
      restart(packet, "is-sending");
      restart(layerName, "is-renamed");
    }
  }

  function say(text) {
    toast.textContent = text;
    toast.classList.add("is-shown");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("is-shown"), 1600);
  }

  tags.forEach((tag) =>
    tag.addEventListener("click", () => {
      tag.setAttribute("aria-pressed", String(tag.getAttribute("aria-pressed") !== "true"));
      sync(true);
    })
  );

  buy.addEventListener("click", () => {
    if (!buy.classList.contains("is-button")) {
      say("Add _button to make it clickable");
      return;
    }
    say("Purchased");
    if (prefersStill()) return;
    const g = game.getBoundingClientRect();
    const b = buy.getBoundingClientRect();
    for (let i = 0; i < 8; i++) {
      const coin = document.createElement("span");
      coin.className = "coin-burst";
      coin.style.left = `${b.left - g.left + b.width / 2}px`;
      coin.style.top = `${b.top - g.top + b.height / 2}px`;
      const angle = -Math.PI / 2 + (i / 7 - 0.5) * 2.2;
      coin.style.setProperty("--bx", `${Math.cos(angle) * (70 + Math.random() * 50)}px`);
      coin.style.setProperty("--by", `${Math.sin(angle) * (70 + Math.random() * 50)}px`);
      coin.addEventListener("animationend", () => coin.remove());
      game.appendChild(coin);
    }
  });

  sync(false);
  return { resize() {}, setVisible() {}, onLight() {} };
}

// ---- 6.5 agent-council: four roles, one ruling ---------------------------
function createCouncilPlate(plate) {
  const ROLES = {
    believer: { name: "Believer", color: "#3fb950", tier: "Fact", line: "It already runs in 45+ agent clients, from one file." },
    skeptic: { name: "Skeptic", color: "#f85149", tier: "Fact", line: "Four personas on one model share the same blind spots." },
    investor: { name: "Investor", color: "#58a6ff", tier: "Fact", line: "It costs about four times the tokens of a single answer." },
    judge: { name: "Judge", color: "#e3b341", tier: "Ruling", line: "Proceed, with conditions. Cheapest test: five blind A/B runs on real decisions." },
  };
  const seats = $$(".seat", plate);
  const arcs = $$(".council-arc", plate);
  const verdict = $(".council-verdict", plate);
  const confidence = $(".council-confidence", plate);
  const who = $(".caption-who", plate);
  const text = $(".caption-text", plate);
  const convene = $('[data-action="convene"]', plate);
  let timers = [];

  function clearTimers() {
    timers.forEach(clearTimeout);
    timers = [];
  }

  function caption(label, color, tier, line) {
    who.textContent = label;
    who.style.setProperty("--who", color);
    if (tier) {
      const t = document.createElement("span");
      t.className = "tier";
      t.textContent = tier;
      who.appendChild(t);
    }
    text.textContent = line;
  }

  function rule(on) {
    plate.classList.toggle("is-ruled", on);
    verdict.hidden = !on;
    confidence.hidden = !on;
  }

  function speak(key) {
    const role = ROLES[key];
    seats.forEach((s) => s.classList.toggle("is-speaking", s.dataset.role === key));
    caption(role.name, role.color, role.tier, role.line);
    if (key === "judge") rule(true);
  }

  function reset() {
    clearTimers();
    seats.forEach((s) => s.classList.remove("is-speaking"));
    arcs.forEach((a) => a.classList.remove("is-drawn"));
    rule(false);
  }

  seats.forEach((seat) =>
    seat.addEventListener("click", () => {
      reset();
      convene.disabled = false;
      convene.textContent = "Convene";
      speak(seat.dataset.role);
    })
  );

  convene.addEventListener("click", () => {
    reset();
    const fast = prefersStill() ? 0.35 : 1;
    convene.disabled = true;
    convene.textContent = "In session";
    caption("Round one", "rgba(255, 255, 255, 0.6)", null, "Each role argues blind, without seeing the others.");
    const at = (ms, fn) => timers.push(setTimeout(fn, ms * fast));
    at(1300, () => speak("believer"));
    at(3300, () => speak("skeptic"));
    at(5300, () => speak("investor"));
    at(7300, () => {
      seats.forEach((s) => s.classList.remove("is-speaking"));
      caption("Round two", "rgba(255, 255, 255, 0.6)", null, "Each role quotes the others word for word, then answers.");
      arcs.forEach((a, i) => timers.push(setTimeout(() => a.classList.add("is-drawn"), i * 260 * fast)));
    });
    at(9600, () => {
      speak("judge");
      convene.disabled = false;
      convene.textContent = "Convene again";
    });
  });

  return { resize() {}, setVisible() {}, onLight() {} };
}
export function bootPlates() {
  const factories = { city: createCityPlate, rain: createRainPlate, field: createFieldPlate, figlo: createFigloPlate, council: createCouncilPlate };
  const plates = [];
  $$("[data-plate]").forEach((el) => {
    const make = factories[el.dataset.plate];
    if (!make) return;
    const api = make(el);
    plates.push({ el, api });
    clock.listeners.push((L) => api.onLight(L));
  });

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        const p = plates.find((x) => x.el === entry.target);
        if (p) p.api.setVisible(entry.isIntersecting, entry.intersectionRatio);
      });
    },
    { threshold: [0, 0.35, 0.6] }
  );
  const sizer = new ResizeObserver((entries) => {
    entries.forEach((entry) => {
      const p = plates.find((x) => x.el === entry.target);
      if (p) p.api.resize();
    });
  });
  plates.forEach((p) => {
    observer.observe(p.el);
    sizer.observe(p.el);
  });

  function updateLighting() {
    clock.light = computeLight()
    clock.listeners.forEach((onLight) => onLight(clock.light))
  }
  updateLighting()
  setInterval(updateLighting, 60000)
}
