// "The perfect pour": a scroll-driven 3D scene (CSS 3D planes, no WebGL, no library).
// A real 3D tumbler (glass walls, thick base, rim), ice cubes that drop and tumble in, our 3D bottle that
// tips and pours cold brew, then cold milk that clouds and mixes, while the camera orbits the glass.
// buildPourScene() builds the DOM once; render(t) places everything for scroll progress t (0..1).
// Timing lives in logic.js (pourScene), so it is unit-tested; this file only turns numbers into transforms.
import { buildBottle } from "./bottle.js";
import { pourScene, POUR_ICE } from "./logic.js";

const N = 40;                       // faces per cylinder
const R = 62, H = 196, BASE = 16;   // glass radius, height, thick-base height (px, before --gs scaling)
const LR = R - 3, LH = H - BASE - 6; // liquid radius and maximum height
const BOTTLE_S = 0.8;               // bottle size relative to the glass
const MOUTH_STAND = { x: 175, y: -278 * BOTTLE_S, a: 0 };    // rig origin = bottle mouth
const MOUTH_POUR = { x: 6, y: -H - 64, a: -118 };
const ICE = [                       // resting place of each cube: x, y (cube centre), z, rotations
  { x: -20, y: -BASE - 18, z: 14, rx: 8, ry: 20 },
  { x: 21, y: -BASE - 20, z: -10, rx: -10, ry: -15 },
  { x: 2, y: -BASE - 52, z: 16, rx: 22, ry: 35 },
  { x: -14, y: -BASE - 84, z: -8, rx: -16, ry: -30 },
  { x: 16, y: -BASE - 112, z: 6, rx: 12, ry: 50 },
].slice(0, POUR_ICE);
const C = 36;                       // ice cube edge

const div = (cls, css = "") => {
  const d = document.createElement("div");
  d.className = cls;
  if (css) d.style.cssText = css;
  return d;
};

/** One flat face of a cylinder: centred on the axis at height y, turned to angle i, pushed out by r. */
function ring(parent, cls, r, h, y, paint, overlap = 1) {          // overlap hides seams on opaque faces; 0 for clear glass
  const w = 2 * r * Math.tan(Math.PI / N) + overlap;
  for (let i = 0; i < N; i++) {
    const a = (i * 360) / N;
    const f = div(`p3 ${cls}`, `width:${w}px;height:${h}px;margin:${-h / 2}px 0 0 ${-w / 2}px;`
      + `transform:translate3d(0,${y}px,0) rotateY(${a}deg) translateZ(${r}px);`);
    paint(f, (a * Math.PI) / 180, i, w);
    parent.append(f);
  }
}

/** A flat disc lying in the floor plane (rotateX 90) at height y. */
function disc(cls, r, y) {
  return div(`p3 ${cls}`, `width:${2 * r}px;height:${2 * r}px;margin:${-r}px 0 0 ${-r}px;transform:translate3d(0,${y}px,0) rotateX(90deg);`);
}

/** Smooth shading on flat faces: each face gets a left-to-right gradient between the values at its two edges,
 *  so neighbouring faces meet with the same value and the cylinder looks round, not striped. */
const half = Math.PI / N;
const across = (fn, a, rgb) => `linear-gradient(90deg, rgba(${rgb},${fn(a - half).toFixed(3)}), rgba(${rgb},${fn(a).toFixed(3)}), rgba(${rgb},${fn(a + half).toFixed(3)}))`;

/** Glass: clear in the middle, bright towards the edges (Fresnel), a crisp key-light streak and a softer rim
 *  light on the far side, and a thin darker line right at the silhouette so the glass reads against the page. */
const glassLight = (a) => 0.06 + 0.4 * Math.abs(Math.sin(a)) ** 4 + 0.7 * Math.max(0, Math.cos(a + 0.62)) ** 60
  + 0.35 * Math.max(0, Math.cos(a - 0.95)) ** 90;
const glassEdge = (a) => 0.3 * Math.max(0, (Math.abs(Math.sin(a)) - 0.93) / 0.07);
function glassPaint(f, a) {
  f.style.backgroundImage = `${across(glassEdge, a, "96,112,122")}, ${across(glassLight, a, "255,255,255")}`;
}

/** Liquid: darker towards the sides, with a soft reflection of the key light. Colour comes from CSS (--liq). */
const liqShade = (a) => 0.55 * Math.abs(Math.sin(a)) ** 1.6;
const liqLight = (a) => 0.32 * Math.max(0, Math.cos(a + 0.6)) ** 10;
function liquidPaint(f, a) {
  f.style.backgroundImage = `${across(liqShade, a, "0,0,0")}, ${across(liqLight, a, "255,236,214")},`
    + " linear-gradient(to top, rgba(0,0,0,.22), transparent 70%)";
}

function buildGlass() {
  const g = div("g3");
  ring(g, "glass-wall", R, H, -H / 2, glassPaint, 0.15);
  ring(g, "glass-base", R - 0.5, BASE, -BASE / 2, (f, a) => { f.style.setProperty("--e", Math.abs(Math.sin(a)).toFixed(3)); });
  g.append(disc("glass-floor", R, 0), disc("glass-inner", R - 3, -BASE), disc("glass-rim", R, -H));
  return g;
}

function buildLiquid() {
  const liquid = div("liquid3");
  ring(liquid, "liq-wall", LR, LH, -LH / 2, liquidPaint);
  const clouds = div("clouds3");
  ring(clouds, "cloud", LR - 1, LH, -LH / 2, (f, a, i, w) => { f.style.backgroundPosition = `${(-i * (w - 1)).toFixed(1)}px 0`; });   // pattern wraps round continuously
  liquid.append(clouds, disc("liq-top", LR, -LH));
  return { liquid, clouds };
}

function buildCube(s) {
  const cube = div("ice3");
  const h = C / 2;
  for (const t of [`translateZ(${h}px)`, `rotateY(180deg) translateZ(${h}px)`, `rotateY(90deg) translateZ(${h}px)`,
    `rotateY(-90deg) translateZ(${h}px)`, `rotateX(90deg) translateZ(${h}px)`, `rotateX(-90deg) translateZ(${h}px)`]) {
    cube.append(div("p3 ice-face", `width:${C}px;height:${C}px;margin:${-h}px 0 0 ${-h}px;transform:${t};`));
  }
  cube.dataset.i = s;
  return cube;
}

/** A liquid column made of two crossed planes, so it looks round from any camera angle. */
function buildStream(cls) {
  const s = div(`stream3 ${cls}`);
  s.append(div("p3 col"), div("p3 col", "transform:rotateY(90deg)"));
  return s;
}

/** Build the scene for a product. Returns the stage element and render(t). */
export function buildPourScene(theme) {
  const stage = div("pour-stage");
  stage.setAttribute("aria-hidden", "true");
  stage.style.setProperty("--coffee", theme.liquid);
  const cam = div("cam");
  const scene = div("scene3");
  const floor = disc("floor3", 210, 0);
  floor.style.transform = "translate3d(86px,1px,0) rotateX(90deg)";   // soft shadow under the whole set
  const contact = (x, r) => { const d = disc("contact3", r, 0); d.style.transform = `translate3d(${x}px,0.5px,0) rotateX(90deg)`; return d; };
  const glass = buildGlass();
  const { liquid, clouds } = buildLiquid();
  const cubes = ICE.map((_, i) => buildCube(i));
  const coffee = buildStream("coffee-stream");
  const milk = buildStream("milk-stream");
  const rig = div("rig3");
  const bottle = buildBottle(theme, theme.label_text);
  const bp = div("bottle-pos3");
  bp.append(bottle);
  rig.append(bp);
  const bottleShadow = contact(MOUTH_STAND.x, 52);
  scene.append(floor, contact(0, R + 14), bottleShadow, liquid, ...cubes, coffee, milk, glass, rig);
  cam.append(scene);
  stage.append(cam);
  const spin = bottle.querySelector(".bottle-spin");

  let last = -1;
  function render(t) {
    if (Math.abs(t - last) < 1e-4) return;
    last = t;
    const s = pourScene(t);
    scene.style.transform = `scale3d(var(--gs),var(--gs),var(--gs)) rotateX(-13deg) rotateY(${s.orbit.toFixed(2)}deg)`;

    // bottle: arcs up and over to the pour pose, mouth leading; kept facing the camera, spun to match the orbit
    const k = s.tip, lift = Math.sin(Math.PI * k) * 46;
    const x = MOUTH_STAND.x + (MOUTH_POUR.x - MOUTH_STAND.x) * k;
    const y = MOUTH_STAND.y + (MOUTH_POUR.y - MOUTH_STAND.y) * k - lift;
    rig.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) rotateY(${(-s.orbit).toFixed(2)}deg)`
      + ` rotateZ(${(MOUTH_POUR.a * k).toFixed(2)}deg) scale(${BOTTLE_S})`;
    bottleShadow.style.opacity = (1 - k).toFixed(3);        // the shadow leaves with the bottle
    if (spin) spin.style.transform = `rotateY(${(-20 + s.orbit * 0.5).toFixed(2)}deg)`;

    // ice: falls with gravity and tumbles, then rests
    cubes.forEach((c, i) => {
      const e = s.ice[i], p = ICE[i], fall = 1 - e;
      c.style.opacity = e > 0 ? 1 : 0;
      c.style.transform = `translate3d(${p.x}px,${(p.y - fall * 430).toFixed(1)}px,${p.z}px)`
        + ` rotateX(${(p.rx + fall * 320).toFixed(1)}deg) rotateY(${(p.ry + fall * 210).toFixed(1)}deg)`;
    });

    // liquid rises from the inner base; milk changes its colour and swirls in as clouds
    const fill = Math.max(s.fill, 0.001);
    liquid.style.transform = `translate3d(0,${-BASE}px,0) scaleY(${fill.toFixed(4)})`;
    liquid.style.visibility = s.fill > 0.002 ? "visible" : "hidden";
    stage.style.setProperty("--milk", s.milk.toFixed(3));
    clouds.style.opacity = (Math.sin(Math.PI * Math.min(1, s.milk * 1.15)) * 0.85 + s.milk * 0.15).toFixed(3);
    clouds.style.transform = `rotateY(${(s.milk * 280).toFixed(1)}deg)`;

    // streams run from their source to the liquid surface
    const surface = -BASE - s.fill * LH;
    placeStream(coffee, s.coffeeStream, MOUTH_POUR.y + 6, surface, t, 0.31, 0.58);
    placeStream(milk, s.milkStream, -H - 420, surface, t, 0.645, 0.86, -14);
  }
  return { stage, render };
}

/** Show a stream between y0 and the surface y1; it grows down when it starts and lets go from the top at the end. */
function placeStream(el, on, y0, y1, t, a, b, x = 0) {
  if (!on) { el.style.visibility = "hidden"; return; }
  const head = Math.min(1, (t - a) / 0.02), tail = Math.max(0, (t - (b - 0.02)) / 0.02);
  const top = y0 + (y1 - y0) * tail, bottom = y0 + (y1 - y0) * head;
  el.style.visibility = "visible";
  el.style.transform = `translate3d(${x}px,${top.toFixed(1)}px,0) scaleY(${Math.max(0.001, (bottom - top) / 100).toFixed(4)})`;
}
