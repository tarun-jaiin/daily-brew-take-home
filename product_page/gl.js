// Real-time 3D for the product page (WebGL through three.js, vendored as vendor/three.js; see vendor/README.md).
// Every model is built in code from a few profiles (no model files to download), coloured from the product JSON:
//   hero  - the bottle beside a glass of iced cold brew, turning slowly under studio light
//   pour  - "The perfect pour": ice drops, the bottle pours, cold milk clouds in   (timeline: logic.pourScene)
//   brew  - "How it's made": beans, cold water, the steep, filter, bottle          (timeline: logic.brewScene)
// Each world owns one <canvas>. render(t, time) draws a frame and returns true while something still moves
// on its own (a stream, ripples), so effects.js can stop the frame loop the moment everything is still.
// Glass is drawn as reflections only (alpha rises with brightness and at grazing angles), which looks like real
// glass on any background and costs one pass, unlike physical transmission.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, InstancedMesh, Object3D, Color, Vector2, Vector3, Plane,
  LatheGeometry, CylinderGeometry, SphereGeometry, CircleGeometry, PlaneGeometry, RingGeometry, BoxGeometry,
  MeshPhysicalMaterial, MeshBasicMaterial, CanvasTexture, DirectionalLight, PMREMGenerator,
  NeutralToneMapping, SRGBColorSpace, DoubleSide, RepeatWrapping, RoomEnvironment, RoundedBoxGeometry,
} from "./vendor/three.js";
import { pourScene, brewScene, POUR_ICE, BEANS, beanDrop } from "./logic.js";

const V2 = (x, y) => new Vector2(x, y);
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const span = (t, a, b) => clamp01((t - a) / (b - a));
const smooth = (x) => x * x * (3 - 2 * x);
const lerp = (a, b, k) => a + (b - a) * k;
const DEG = Math.PI / 180;
const SANS = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", sans-serif';

/** Mix two colours as the eye sees them (in sRGB). Color.lerp mixes in linear light, where a near-black coffee
 *  barely shows until the very end, so water would stay grey-blue for most of the steep. */
const _a = { r: 0, g: 0, b: 0 }, _b = { r: 0, g: 0, b: 0 };
function mixColor(out, a, b, k) {
  a.getRGB(_a, SRGBColorSpace); b.getRGB(_b, SRGBColorSpace);
  return out.setRGB(lerp(_a.r, _b.r, k), lerp(_a.g, _b.g, k), lerp(_a.b, _b.b, k), SRGBColorSpace);
}

/** Small seeded random generator, so every visit (and every screenshot) builds the same scene. */
function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------- materials and textures ---------- */

/** Make a transparent material look like glass: opacity grows with reflected brightness and at grazing angles
 *  (Fresnel). material.userData.fade (0..1) fades the whole thing out. */
function fresnelAlpha(mat, edge, spec) {
  const fade = { value: 1 };
  mat.userData.fade = fade;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uFade = fade;
    sh.fragmentShader = "uniform float uFade;\n" + sh.fragmentShader.replace("#include <opaque_fragment>", `
      float fr = pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 3.0);
      float lum = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b));
      gl_FragColor = vec4(outgoingLight, clamp(diffuseColor.a + fr * ${edge.toFixed(2)} + lum * ${spec.toFixed(2)}, 0.0, 1.0) * uFade);`);
  };
  mat.customProgramCacheKey = () => `fresnel-${edge}-${spec}`;
  return mat;
}

const glassMaterial = (tint = 0x0d0d0d, opacity = 0.05) => fresnelAlpha(new MeshPhysicalMaterial({
  color: tint, roughness: 0.03, ior: 1.5, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.5,
  transparent: true, opacity, depthWrite: false, side: DoubleSide,
}), 0.5, 0.85);

function canvasTexture(w, h, draw, repeat = false) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  if (repeat) tex.wrapS = tex.wrapT = RepeatWrapping;
  return tex;
}

/** Soft round blob (contact shadows, the pool of light on the floor). */
const radialTexture = (rgb, a) => canvasTexture(128, 128, (g, w, h) => {
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, `rgba(${rgb},${a})`); r.addColorStop(0.45, `rgba(${rgb},${a * 0.5})`); r.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = r; g.fillRect(0, 0, w, h);
});

/** Wavy marbled bands that wrap around a cylinder (milk clouding into coffee; coffee leaving the grounds). */
const marbleTexture = (rgb, seed) => canvasTexture(512, 512, (g, w, h) => {
  const rand = rng(seed);
  g.filter = "blur(5px)";
  for (let k = 0; k < 46; k++) {
    const y0 = rand() * h, amp = 10 + rand() * 40, n1 = 1 + Math.floor(rand() * 3), n2 = 2 + Math.floor(rand() * 4);
    const p1 = rand() * 6.28, p2 = rand() * 6.28;
    g.beginPath();
    for (let x = -8; x <= w + 8; x += 8) {
      const y = y0 + amp * Math.sin((x / w) * 6.283 * n1 + p1) + amp * 0.4 * Math.sin((x / w) * 6.283 * n2 + p2);
      if (x < 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.lineWidth = 4 + rand() * 22;
    g.strokeStyle = `rgba(${rgb},${(0.12 + rand() * 0.4).toFixed(2)})`;
    g.stroke();
  }
}, true);

/** Spiral arms for the liquid's top surface while milk swirls in. */
const swirlTexture = (rgb) => canvasTexture(512, 512, (g) => {
  const rand = rng(11);
  g.translate(256, 256);
  g.filter = "blur(4px)";
  for (let arm = 0; arm < 5; arm++) {
    g.beginPath();
    for (let r = 4; r < 250; r += 4) {
      const a = arm * 1.2566 + r * 0.022;
      if (r === 4) g.moveTo(r * Math.cos(a), r * Math.sin(a)); else g.lineTo(r * Math.cos(a), r * Math.sin(a));
    }
    g.lineWidth = 10 + rand() * 26;
    g.strokeStyle = `rgba(${rgb},${(0.25 + rand() * 0.35).toFixed(2)})`;
    g.stroke();
  }
});

/** Faint vertical streaks; scrolled down a stream so it visibly flows even when the page is still. */
const flowTexture = () => canvasTexture(64, 256, (g, w, h) => {
  g.fillStyle = "#fff"; g.fillRect(0, 0, w, h);
  const rand = rng(3);
  for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(0,0,0,${0.05 + rand() * 0.2})`; g.fillRect(rand() * w, rand() * h, 1 + rand() * 4, 30 + rand() * 120); }
}, true);

/** Bottle label from the product theme: brand, product word, volume. Centred on the front of the bottle. */
const labelTexture = (theme, volume) => canvasTexture(1280, 384, (g, w, h) => {
  g.fillStyle = theme.label; g.fillRect(0, 0, w, h);
  g.fillStyle = theme.label_ink; g.textAlign = "center"; g.textBaseline = "middle";
  g.globalAlpha = 0.35; g.fillRect(0, 16, w, 2); g.fillRect(0, h - 18, w, 2); g.globalAlpha = 1;
  g.font = `600 30px ${SANS}`; g.letterSpacing = "10px";
  g.fillText("DAILY BREW", w / 2, 78);
  let size = 118;
  g.letterSpacing = "-2px";
  g.font = `750 ${size}px ${SANS}`;
  const wide = g.measureText(theme.label_text).width;
  if (wide > 400) { size = Math.floor((size * 400) / wide); g.font = `750 ${size}px ${SANS}`; }
  g.fillText(theme.label_text, w / 2, 176);
  g.globalAlpha = 0.5; g.fillRect(w / 2 - 170, 250, 340, 2); g.globalAlpha = 1;
  g.font = `500 24px ${SANS}`; g.letterSpacing = "6px";
  g.fillText(`COLD BREW COFFEE${volume ? ` · ${volume}` : ""}`, w / 2, 290);
});

/* ---------- models ---------- */

/** A thick-walled vessel (tumbler glass, steeping jar) from one outline turned on a lathe. */
function vessel({ rb, rt, h, base, wall }) {
  const ri = (y) => lerp(rb, rt, y / h) - wall;                   // inner radius at height y
  const outline = [V2(0, 0), V2(rb - 0.05, 0), V2(rb - 0.012, 0.01), V2(rb, 0.045), V2(rt, h - 0.012), V2(rt - 0.008, h),
    V2(rt - wall + 0.008, h), V2(rt - wall, h - 0.012), V2(ri(base + 0.05), base + 0.05), V2(ri(base) - 0.03, base + 0.004), V2(0, base)];
  const mesh = new Mesh(new LatheGeometry(outline, 96), glassMaterial());
  mesh.renderOrder = 5;
  const inside = [V2(0, base + 0.003), V2(ri(base) - 0.034, base + 0.006), V2(ri(base + 0.05) - 0.006, base + 0.05), V2(ri(h - 0.02) - 0.006, h - 0.02)];
  return { mesh, ri, insideGeometry: new LatheGeometry(inside, 96) };
}

/** Liquid inside a vessel: the body is clipped by a horizontal plane (so the surface stays level whatever the
 *  vessel does), a disc is the surface, and an optional marbled layer shows clouds (milk, or coffee leaving the grounds). */
function liquid(v, color, { transparent = false, cloud = null, swirl = null } = {}) {
  const plane = new Plane(new Vector3(0, -1, 0), 0);
  const body = new MeshPhysicalMaterial({ color, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.1,
    clippingPlanes: [plane], side: DoubleSide, transparent, depthWrite: !transparent });
  const top = new MeshPhysicalMaterial({ color, roughness: 0.05, clearcoat: 1, envMapIntensity: 1.4, transparent, depthWrite: !transparent });
  const group = new Group();
  const bodyMesh = new Mesh(v.insideGeometry, body);
  const topMesh = new Mesh(new CircleGeometry(1, 72).rotateX(-Math.PI / 2), top);
  bodyMesh.renderOrder = topMesh.renderOrder = transparent ? 3 : 0;
  group.add(bodyMesh, topMesh);
  const out = { group, plane, body, top, topMesh, cloud: null, swirl: null };
  if (cloud) {
    const m = new MeshPhysicalMaterial({ map: cloud, transparent: true, opacity: 0, roughness: 0.3, depthWrite: false, clippingPlanes: [plane] });
    out.cloud = new Mesh(v.insideGeometry, m);
    out.cloud.scale.set(1.004, 1, 1.004);
    out.cloud.renderOrder = 1;
    group.add(out.cloud);
  }
  if (swirl) {
    out.swirl = new Mesh(new CircleGeometry(1, 72).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map: swirl, transparent: true, opacity: 0, depthWrite: false }));
    out.swirl.renderOrder = 1;
    group.add(out.swirl);
  }
  /** Set the surface height (in the vessel's own units; vessels here only move sideways and turn about Y). */
  out.level = (y, ri, worldY = 0) => {
    plane.constant = y + worldY;
    group.visible = y > v.base0 + 0.004;
    topMesh.position.y = y;
    topMesh.scale.setScalar(Math.max(0.01, ri(y) - 0.006));
    if (out.swirl) { out.swirl.position.y = y + 0.001; out.swirl.scale.copy(topMesh.scale); }
  };
  return out;
}

/** The serving glass: a heavy-based tumbler. */
const GLASS = { rb: 0.5, rt: 0.58, h: 1.45, base: 0.15, wall: 0.035 };

/** Ice: rounded cubes with a cloudy core, like real freezer ice. */
function iceCube(seed) {
  const g = new Group();
  const mat = fresnelAlpha(new MeshPhysicalMaterial({ color: 0xeaf6ff, roughness: 0.05, ior: 1.31, clearcoat: 1,
    envMapIntensity: 1.8, transparent: true, opacity: 0.16 }), 0.8, 0.9);
  const cube = new Mesh(new RoundedBoxGeometry(0.24, 0.24, 0.24, 3, 0.05), mat);
  const core = new Mesh(new BoxGeometry(0.12, 0.13, 0.11), new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.2, depthWrite: false }));
  cube.renderOrder = 2; core.renderOrder = 1;
  g.add(core, cube);
  const rand = rng(seed);
  g.userData.rest = [rand() * 6.28, rand() * 6.28, rand() * 6.28];
  g.userData.spin = [rand() * 8 - 4, rand() * 8 - 4, rand() * 8 - 4];
  return g;
}

/** Cold condensation: small flattened droplets scattered on the outside of the glass. */
function droplets({ rb, rt, h }, n = 150) {
  const mat = fresnelAlpha(new MeshPhysicalMaterial({ color: 0x1a1a1a, roughness: 0.02, clearcoat: 1, envMapIntensity: 2.2,
    transparent: true, opacity: 0.04, depthWrite: false }), 0.6, 1.0);
  const mesh = new InstancedMesh(new SphereGeometry(1, 10, 8), mat, n);
  const rand = rng(21), o = new Object3D();
  for (let i = 0; i < n; i++) {
    const y = 0.06 + rand() * (h - 0.2), a = rand() * 6.283, r = lerp(rb, rt, y / h) + 0.003, s = 0.007 + rand() * rand() * 0.02;
    o.position.set(r * Math.sin(a), y, r * Math.cos(a));
    o.rotation.set(0, a, 0);
    o.scale.set(s, s * 1.35, s * 0.45);
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
  }
  mesh.renderOrder = 6;
  return mesh;
}

/** The Daily Brew bottle: clear glass, cold brew inside (level-clipped), a paper label, a dark cap. */
const BOTTLE_H = 1.6;
const BOTTLE_OUTLINE = [V2(0, 0), V2(0.3, 0), V2(0.33, 0.012), V2(0.34, 0.06), V2(0.34, 1.0), V2(0.325, 1.1), V2(0.27, 1.2),
  V2(0.19, 1.29), V2(0.145, 1.36), V2(0.135, 1.42), V2(0.135, 1.5), V2(0.148, 1.51), V2(0.148, 1.57), V2(0.13, 1.6), V2(0.112, 1.6), V2(0.112, 1.5)];
function bottle(theme, volume, coffee) {
  const group = new Group();
  const shell = new Mesh(new LatheGeometry(BOTTLE_OUTLINE, 72), glassMaterial(0x140d08, 0.06));
  shell.renderOrder = 5;
  const plane = new Plane(new Vector3(0, -1, 0), 0);
  const inside = BOTTLE_OUTLINE.slice(1, 11).map((p) => V2(p.x * 0.9, Math.max(0.03, p.y)));
  const liq = new Mesh(new LatheGeometry([V2(0, 0.03), ...inside, V2(0, 1.42)], 72),
    new MeshPhysicalMaterial({ color: coffee, roughness: 0.2, clearcoat: 1, clippingPlanes: [plane], side: DoubleSide }));
  const arc = Math.PI * 2 * 0.92;
  const label = new Mesh(new CylinderGeometry(0.345, 0.345, 0.62, 96, 1, true, -arc / 2, arc),
    new MeshPhysicalMaterial({ map: labelTexture(theme, volume), roughness: 0.55, clearcoat: 0.25 }));
  label.position.y = 0.53;
  const cap = new Mesh(new CylinderGeometry(0.158, 0.158, 0.13, 64),
    new MeshPhysicalMaterial({ color: 0x15100c, metalness: 0.6, roughness: 0.35, clearcoat: 0.6 }));
  cap.position.y = 1.555;
  group.add(liq, label, shell, cap);
  const probe = [new Vector3(0.31, 0.03, 0), new Vector3(-0.31, 0.03, 0), new Vector3(0.12, 1.45, 0), new Vector3(-0.12, 1.45, 0)];
  const tmp = new Vector3();
  /** Liquid surface at `full` (0..1) of the bottle's current height in the world, whatever its tilt. */
  const setFill = (full) => {
    group.updateMatrixWorld(true);
    let lo = Infinity, hi = -Infinity;
    for (const p of probe) { const y = tmp.copy(p).applyMatrix4(group.matrixWorld).y; lo = Math.min(lo, y); hi = Math.max(hi, y); }
    plane.constant = lerp(lo, hi, full);
    liq.visible = full > 0.004;
  };
  return { group, cap, setFill };
}

/** A falling stream (coffee, milk, water): a tapered tube hung from its top end, with flowing streaks. */
function stream(color, radius, { transparent = false } = {}) {
  const tex = flowTexture();
  tex.repeat.set(1, 3);
  const m = new Mesh(new CylinderGeometry(1, 0.8, 1, 20, 1, true).translate(0, -0.5, 0),
    new MeshPhysicalMaterial({ color, map: tex, roughness: 0.1, clearcoat: 1, envMapIntensity: 1.3,
      transparent, opacity: transparent ? 0.55 : 1, depthWrite: !transparent }));
  m.renderOrder = 3;
  m.visible = false;
  /** Show the stream between world heights yTop and yBottom at (x, z). */
  m.userData.place = (on, x, z, yTop, yBottom, time) => {
    m.visible = on && yTop - yBottom > 0.004;
    if (!m.visible) return;
    m.position.set(x, yTop, z);
    m.scale.set(radius, yTop - yBottom, radius);
    tex.offset.y = time * 1.8;
  };
  return m;
}

/** Window of a stream inside a timeline: it grows down from its source, then its tail falls away. */
function streamWindow(t, a, b) {
  return { on: t > a && t < b + 0.02, head: span(t, a, a + 0.02), tail: span(t, b, b + 0.02) };
}

/** Two ripple rings that spread where a stream hits the surface. */
function ripples() {
  const rings = [0, 1].map(() => {
    const r = new Mesh(new RingGeometry(0.85, 1, 48).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: 0xfff6ea, transparent: true, opacity: 0, depthWrite: false }));
    r.renderOrder = 4;
    return r;
  });
  const update = (on, x, y, z, time) => rings.forEach((r, k) => {
    const phase = (time * 0.9 + k * 0.5) % 1;
    r.visible = on;
    r.position.set(x, y + 0.002, z);
    r.scale.setScalar(0.03 + phase * 0.17);
    r.material.opacity = on ? (1 - phase) * 0.45 : 0;
  });
  return { rings, update };
}

function blob(texture, w, d, opacity = 1) {
  const m = new Mesh(new PlaneGeometry(w, d).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, opacity }));
  m.position.y = 0.002;
  m.renderOrder = -1;
  return m;
}

/* ---------- stage: renderer, studio light, camera ---------- */

function stage(canvas) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.toneMapping = NeutralToneMapping;
  renderer.localClippingEnabled = true;
  renderer.setClearColor(0x000000, 0);
  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;   // soft studio reflections
  pmrem.dispose();
  scene.environmentIntensity = 0.85;
  const key = new DirectionalLight(0xfff0dc, 2.4);
  key.position.set(-3, 5, 4);
  const rim = new DirectionalLight(0xffffff, 3);
  rim.position.set(3, 2.5, -4);
  scene.add(key, rim);
  const camera = new PerspectiveCamera(26, 1, 0.1, 60);
  const resize = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));   // 1.5x looks sharp and draws ~44% fewer pixels than 2x on Retina
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    resized = true;
  };
  let resized = false;
  new ResizeObserver(resize).observe(canvas);
  resize();
  /** Point the camera at `target` from just far enough away that a sphere of `radius` fits the frame. */
  const frame = (target, radius, elev = 0.2) => {
    const v = camera.fov * DEG, hf = 2 * Math.atan(Math.tan(v / 2) * camera.aspect);
    const d = radius / Math.sin(Math.min(v, hf) / 2);
    camera.position.set(target.x, target.y + Math.sin(elev) * d, target.z + Math.cos(elev) * d);
    camera.lookAt(target);
  };
  const draw = () => { renderer.render(scene, camera); const r = resized; resized = false; return r; };
  return { renderer, scene, camera, rim, frame, draw };
}

/* ---------- the serving set: glass, ice, bottle (hero + "The perfect pour") ---------- */

const ICE_REST = [[-0.17, 0, 0.07], [0.16, 0, -0.09], [0.03, 0, 0.2], [-0.04, 1, -0.06], [0.1, 1, 0.12]];   // x, layer, z

function serveSet(st, theme, volume) {
  const coffee = new Color(theme.liquid);
  const world = new Group();
  st.scene.add(world);
  world.add(blob(radialTexture("255,196,130", 0.13), 7, 7), blob(radialTexture("12,6,2", 0.7), 1.75, 1.75));
  const glassGroup = new Group();
  const v = vessel(GLASS);
  v.base0 = GLASS.base;
  const liq = liquid(v, coffee.clone(), { cloud: marbleTexture("246,234,218", 7), swirl: swirlTexture("246,234,218") });
  const drops = droplets(GLASS);
  const ice = Array.from({ length: POUR_ICE }, (_, i) => iceCube(40 + i));
  glassGroup.add(liq.group, ...ice, v.mesh, drops);
  world.add(glassGroup);
  const b = bottle(theme, volume, coffee);
  const bottleShadow = blob(radialTexture("12,6,2", 0.65), 1.1, 1.1);
  world.add(b.group, bottleShadow);
  return { world, glassGroup, v, liq, drops, ice, b, bottleShadow, coffee };
}

/** Place the ice: dropping from above (e = 0..1), then floating up with the liquid (level). */
function placeIce(ice, drops, level, time) {
  ice.forEach((cube, i) => {
    const [x, layer, z] = ICE_REST[i];
    const rest = GLASS.base + 0.12 + layer * 0.21;
    const float = level - 0.08 - (layer ? 0 : 0.2);
    const settled = Math.max(rest, float);
    const e = drops[i];
    const bob = float > rest ? Math.sin(time * 1.3 + i * 1.7) * 0.006 : 0;
    cube.visible = e > 0;
    cube.position.set(x, lerp(2.9 + i * 0.12, settled, e) + bob, z);
    const [rx, ry, rz] = cube.userData.rest, [sx, sy, sz] = cube.userData.spin;
    cube.rotation.set(rx + (1 - e) * sx, ry + (1 - e) * sy + bob * 4, rz + (1 - e) * sz);
  });
}

const glassLevel = (fill) => GLASS.base + 0.004 + fill * (GLASS.h - GLASS.base - 0.22);

/** Hero: the bottle (capped) beside a glass of iced black cold brew, turning gently; the pointer steers it. */
export function createHeroWorld(canvas, theme, volume) {
  const st = stage(canvas);
  const s = serveSet(st, theme, volume);
  s.b.group.position.set(0.98, 0, -0.2);
  s.bottleShadow.position.set(0.98, 0.002, -0.2);
  s.b.setFill(0.84);
  const level = glassLevel(0.8);
  s.liq.level(level, s.v.ri);
  const target = new Vector3(0.42, 0.74, 0);
  const glint = new DirectionalLight(new Color(theme.accent), 0);    // already in the vendored bundle, no rebuild
  st.scene.add(glint);
  return {
    render(_t, time, pointer = { x: 0, y: 0 }) {
      s.world.rotation.y = -0.3 + Math.sin(time * 0.25) * 0.16 + pointer.x * 0.25;
      placeIce(s.ice, Array(POUR_ICE).fill(1), level, time);
      st.rim.position.set(Math.cos(time * 0.3) * 4, 2.5, -4);       // a slow light sweep across the glass
      const g = Math.sin(time * 0.5);                                   // a warm glint in the product colour glides across the label
      glint.position.set(g * 4, 1.2, 3);
      glint.intensity = 1.6 * (1 - Math.abs(g) * 0.5);
      st.frame(target, 1.25, 0.2 + pointer.y * 0.08);
      s.b.setFill(0.84);
      st.draw();
      return true;
    },
  };
}

/** "The perfect pour" (timeline: logic.pourScene). */
export function createPourWorld(canvas, theme, volume) {
  const st = stage(canvas);
  const s = serveSet(st, theme, volume);
  const latte = new Color("#a47650");
  const coffeeStream = stream(s.coffee, 0.028), milkStream = stream(new Color("#f4ede2"), 0.03);
  const rip = ripples();
  st.scene.add(coffeeStream, milkStream, ...rip.rings);
  // The bottle is open: its cap lies on the table.
  s.world.add(s.b.cap);
  s.b.cap.position.set(1.05, 0.158, 0.62);
  s.b.cap.rotation.set(Math.PI / 2, 0, 0.5);
  // Rest pose beside the glass, and the pour pose that puts the bottle's lip just above the glass centre.
  const P0 = new Vector3(1.0, 0, -0.2), A1 = 118 * DEG, lip = V2(-0.11, BOTTLE_H - 0.01);
  const mouthAt = new Vector3(0.06, 1.86, 0);
  const P1 = new Vector3(mouthAt.x - (lip.x * Math.cos(A1) - lip.y * Math.sin(A1)), mouthAt.y - (lip.x * Math.sin(A1) + lip.y * Math.cos(A1)), 0);
  const mouth = new Vector3(), tmp = new Vector3(), target = new Vector3();
  return {
    render(t, time) {
      const p = pourScene(t);
      s.world.rotation.y = p.orbit * DEG;
      // bottle: lift, arc over, tip; the liquid inside stays level and runs out as it pours
      const k = p.tip;
      s.b.group.position.lerpVectors(P0, P1, k).y += Math.sin(Math.PI * k) * 0.25;
      s.b.group.rotation.z = A1 * k;
      s.bottleShadow.position.set(P0.x, 0.002, P0.z);
      s.bottleShadow.material.opacity = 1 - k;
      s.b.setFill(lerp(0.84, 0.82, k) * (1 - 0.92 * p.coffee));
      // glass: level, colour (black -> latte), milk clouds swirling in
      const level = glassLevel(p.fill);
      s.liq.level(level, s.v.ri);
      const mix = 0.5 * p.milk;                                   // 1 part milk in 2 parts drink
      mixColor(s.liq.body.color, s.coffee, latte, mix * 2);
      s.liq.top.color.copy(s.liq.body.color);
      const clouds = Math.sin(Math.PI * Math.min(1, p.milk * 1.25)) * 0.85 + 0.15 * p.milk;
      s.liq.cloud.material.opacity = clouds;
      s.liq.cloud.rotation.y = time * 0.15 + p.milk * 4;
      s.liq.swirl.material.opacity = clouds * 0.9;
      s.liq.swirl.rotation.y = -p.milk * 5 - time * 0.12;
      placeIce(s.ice, p.ice, level, time);
      s.drops.material.userData.fade.value = smooth(span(t, 0.08, 0.45));
      // streams, from the bottle's lip (coffee) and from above the frame (milk), down to the surface
      st.scene.updateMatrixWorld(true);
      s.b.group.localToWorld(mouth.set(lip.x, lip.y, 0));
      const surfaceY = level;
      const cw = streamWindow(t, 0.31, 0.575);
      const cLen = Math.max(0, mouth.y - surfaceY);
      coffeeStream.userData.place(cw.on, mouth.x, mouth.z, mouth.y - cw.tail * cLen, mouth.y - cw.head * cLen, time);
      const mw = streamWindow(t, 0.645, 0.855);
      s.world.localToWorld(tmp.set(-0.12, 4.2, 0.05));
      const mLen = tmp.y - surfaceY;
      milkStream.userData.place(mw.on, tmp.x, tmp.z, tmp.y - mw.tail * mLen, tmp.y - mw.head * mLen, time);
      const hit = coffeeStream.visible ? mouth : milkStream.visible ? tmp : null;
      rip.update(Boolean(hit) && (cw.head === 1 || mw.head === 1), hit?.x ?? 0, surfaceY, hit?.z ?? 0, time);
      // camera: frames the pour, then settles close on the finished drink
      const settle = smooth(span(t, 0.86, 1));
      target.set(lerp(lerp(0.32, 0.5, k), 0.34, settle), lerp(lerp(0.9, 1.42, k), 0.74, settle), 0);
      st.frame(target, lerp(lerp(1.22, 1.72, k), 1.08, settle), 0.2);
      st.rim.position.set(Math.cos(time * 0.3) * 4, 2.5, -4);
      st.draw();
      return coffeeStream.visible || milkStream.visible;
    },
  };
}

/* ---------- "How it's made": jar on a stone block, tap, paper filter, bottle (timeline: logic.brewScene) ---------- */

const JAR = { rb: 0.55, rt: 0.58, h: 1.15, base: 0.1, wall: 0.03 };
const BLOCK_H = 2.2, JAR_X = -0.78, BOTTLE_X = 0.25;

function beanGeometry() {
  const g = new SphereGeometry(1, 18, 14);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    let y = p.getY(i);
    if (y > 0) { const c = x - 0.12 * Math.sin(z * 2.2); y -= 0.5 * Math.exp(-(c * c) / 0.02) * y; y *= 0.75; }   // the crease
    p.setXYZ(i, x * 0.055, y * 0.04, z * 0.075);
  }
  g.computeVertexNormals();
  return g;
}

export function createBrewWorld(canvas, theme, volume) {
  const st = stage(canvas);
  const coffee = new Color(theme.liquid), water = new Color("#bcd8e4");
  const world = new Group();
  st.scene.add(world);
  world.add(blob(radialTexture("255,196,130", 0.12), 8, 8));
  // stone block and the jar on it
  const block = new Mesh(new RoundedBoxGeometry(1.25, BLOCK_H, 1.1, 4, 0.04),
    new MeshPhysicalMaterial({ color: 0x2b221c, roughness: 0.55, clearcoat: 0.2 }));
  block.position.set(JAR_X, BLOCK_H / 2, 0);
  const blockShadow = blob(radialTexture("12,6,2", 0.7), 2.1, 1.8);
  blockShadow.position.x = JAR_X;
  world.add(block, blockShadow);
  const jar = new Group();
  jar.position.set(JAR_X, BLOCK_H, 0);
  const v = vessel(JAR);
  v.base0 = JAR.base;
  const liq = liquid(v, water.clone(), { transparent: true, cloud: marbleTexture("70,38,18", 9) });
  // beans
  const beans = new InstancedMesh(beanGeometry(), new MeshPhysicalMaterial({ color: 0x4a2c1a, roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.3 }), BEANS);
  const rand = rng(5), o = new Object3D();
  const bean = Array.from({ length: BEANS }, (_, i) => {
    const r = 0.42 * Math.sqrt(rand()), a = rand() * 6.283, u = rand();
    return { x: r * Math.cos(a), z: r * Math.sin(a), y: JAR.base + 0.035 + (i / BEANS) * 0.14 * (1 - r / 0.5) + u * 0.02,
      sx: r * 0.25 * Math.cos(a), sz: r * 0.25 * Math.sin(a), sy: 2.1 + rand() * 0.9,
      rot: [rand() * 6.28, rand() * 6.28, rand() * 6.28], spin: [rand() * 9, rand() * 9, rand() * 9] };
  });
  jar.add(beans, liq.group, v.mesh);
  world.add(jar);
  // tap on the jar's right side
  const metal = new MeshPhysicalMaterial({ color: 0xc9b49a, metalness: 1, roughness: 0.25 });
  const tapY = BLOCK_H + 0.16, armL = BOTTLE_X - (JAR_X + JAR.rb - 0.04);
  const arm = new Mesh(new CylinderGeometry(0.035, 0.035, armL, 24).rotateZ(Math.PI / 2), metal);
  arm.position.set(BOTTLE_X - armL / 2, tapY, 0);
  const spout = new Mesh(new CylinderGeometry(0.03, 0.028, 0.14, 24), metal);
  spout.position.set(BOTTLE_X, tapY - 0.07, 0);
  const handle = new Mesh(new BoxGeometry(0.03, 0.16, 0.03), metal);
  handle.position.set(BOTTLE_X - 0.12, tapY + 0.09, 0);
  world.add(arm, spout, handle);
  // bottle, paper filter in a glass funnel, cap waiting above
  const b = bottle(theme, volume, coffee);
  b.group.position.set(BOTTLE_X, 0, 0);
  const bottleShadow = blob(radialTexture("12,6,2", 0.65), 1.1, 1.1);
  bottleShadow.position.x = BOTTLE_X;
  world.add(b.group, bottleShadow);
  world.add(b.cap);
  const funnel = new Group();
  const funnelGlass = new Mesh(new LatheGeometry([V2(0.035, 0), V2(0.04, 0.1), V2(0.3, 0.42), V2(0.31, 0.45)], 64), glassMaterial());
  funnelGlass.renderOrder = 5;
  const paper = new Mesh(new LatheGeometry([V2(0.03, 0.12), V2(0.27, 0.43)], 24),
    new MeshPhysicalMaterial({ color: 0xf3ece1, roughness: 1, side: DoubleSide, transparent: true }));
  const pool = new Mesh(new CircleGeometry(1, 48).rotateX(-Math.PI / 2), new MeshPhysicalMaterial({ color: coffee, roughness: 0.08, clearcoat: 1 }));
  pool.position.y = 0.3;
  pool.scale.setScalar(0.2);
  funnel.add(paper, pool, funnelGlass);
  funnel.position.set(BOTTLE_X, 1.5, 0);
  world.add(funnel);
  // streams
  const waterStream = stream(new Color("#dcedf5"), 0.04, { transparent: true });
  const tapStream = stream(coffee, 0.018);
  const rip = ripples();
  st.scene.add(waterStream, tapStream, ...rip.rings);
  const target = new Vector3(), tmp = new Vector3();
  return {
    render(t, time) {
      const p = brewScene(t);
      world.rotation.y = lerp(-0.32, 0.28, smooth(t));
      // beans fall in, tumbling
      for (let i = 0; i < BEANS; i++) {
        const q = bean[i], e = beanDrop(t, i);
        o.position.set(lerp(q.sx, q.x, e), lerp(q.sy, q.y, e), lerp(q.sz, q.z, e));
        o.rotation.set(q.rot[0] + (1 - e) * q.spin[0], q.rot[1] + (1 - e) * q.spin[1], q.rot[2] + (1 - e) * q.spin[2]);
        o.scale.setScalar(e > 0 ? 1 : 0.0001);
        o.updateMatrix();
        beans.setMatrixAt(i, o.matrix);
      }
      beans.instanceMatrix.needsUpdate = true;
      // water in, steep to cold brew, drain into the bottle
      const full = JAR.base + 0.004 + p.water * (JAR.h - JAR.base - 0.2);
      const level = lerp(full, JAR.base + 0.05, p.drain);
      liq.level(level, v.ri, BLOCK_H);
      const brewed = Math.sqrt(p.steep);                         // colour comes out fast at first, then deepens
      mixColor(liq.body.color, water, coffee, brewed);
      liq.top.color.copy(liq.body.color);
      liq.body.opacity = lerp(0.3, 0.95, brewed);
      liq.top.opacity = lerp(0.45, 0.97, brewed);
      liq.cloud.material.opacity = Math.min(1, Math.sin(Math.PI * Math.min(1, p.steep * 1.4)) * 1.2);
      liq.cloud.rotation.y = time * 0.06 + p.steep * 1.5;
      b.setFill(0.84 * p.drain);
      funnel.position.y = 1.5 + p.funnelOff * 1.4;
      funnel.visible = p.funnelOff < 1;
      funnelGlass.material.userData.fade.value = 1 - p.funnelOff;
      paper.material.opacity = 1 - p.funnelOff;
      pool.visible = p.tapStream;
      b.cap.visible = p.funnelOff >= 1;
      b.cap.position.set(BOTTLE_X, 1.555 + (1 - p.cap) * 0.9, 0);
      b.cap.rotation.set(0, (1 - p.cap) * Math.PI * 4, 0);
      // streams: cold water from above into the jar; cold brew from the tap into the filter
      st.scene.updateMatrixWorld(true);
      const ww = streamWindow(t, 0.26, 0.435);
      world.localToWorld(tmp.set(JAR_X + 0.12, 4.6, 0.04));
      const wLen = tmp.y - (BLOCK_H + level);
      waterStream.userData.place(ww.on, tmp.x, tmp.z, tmp.y - ww.tail * wLen, tmp.y - ww.head * wLen, time);
      rip.update(ww.on && ww.head === 1 && ww.tail < 1, tmp.x, BLOCK_H + level, tmp.z, time);
      const tw = streamWindow(t, 0.765, 0.905);
      const spoutEnd = world.localToWorld(new Vector3(BOTTLE_X, tapY - 0.14, 0));
      const tLen = spoutEnd.y - 1.82;
      tapStream.userData.place(tw.on, spoutEnd.x, spoutEnd.z, spoutEnd.y - tw.tail * tLen, spoutEnd.y - tw.head * tLen, time);
      // camera: close on the jar, then pull back to show the whole set-up and the filled bottle
      target.set(lerp(JAR_X + 0.05, -0.22, p.pullBack), lerp(BLOCK_H + 0.62, 1.78, p.pullBack), 0);
      st.frame(target, lerp(1.2, 1.95, p.pullBack), lerp(0.28, 0.16, p.pullBack));
      st.rim.position.set(Math.cos(time * 0.3) * 4, 2.5, -4);
      st.draw();
      return waterStream.visible || tapStream.visible;
    },
  };
}
