// A real 3D bottle made of CSS faces (no WebGL, no library, no image download).
// Each part is a cylinder of N flat faces arranged around the Y axis; the label is one SVG
// stripe split across the body faces, so it wraps around the bottle as it turns.
// Colours come from the product's JSON "theme"; liquid colour follows the CSS var --brew (0..1).
import { xmlEscape } from "./logic.js";

const N = 24;                                 // faces per cylinder: smooth enough, cheap to render
const STEP = 360 / N;
const faceWidth = (r) => 2 * r * Math.tan(Math.PI / N) + 1.2;   // +1.2px overlap hides hairline seams

// Geometry (px, before scaling). y = distance from the top of the bottle.
const CAP = { r: 25, h: 26, y: 0 };
const NECK = { r: 21, h: 32, y: 26 };
const SHOULDER = { rTop: 21, rBottom: 54, h: 34, y: 58 };
const BODY = { r: 54, h: 186, y: 92 };
export const BOTTLE_HEIGHT = BODY.y + BODY.h;  // 278

function face(cls, i, r, w, h, y, extra = "") {
  const f = document.createElement("div");
  f.className = `face ${cls}`;
  f.style.cssText = `width:${w}px;height:${h}px;top:${y}px;margin-left:${-w / 2}px;`
    + `transform:rotateY(${i * STEP}deg) translateZ(${r}px)${extra};`;
  return f;
}

function cylinder(parent, cls, { r, h, y }) {
  const w = faceWidth(r);
  for (let i = 0; i < N; i++) parent.append(face(cls, i, r, w, h, y));
}

/** Tilted trapezoid faces form the cone between the narrow neck and the wide body. */
function shoulder(parent) {
  const { rTop, rBottom, h, y } = SHOULDER;
  const wb = faceWidth(rBottom), wt = faceWidth(rTop);
  const slant = Math.hypot(h, rBottom - rTop);
  const tilt = (Math.atan2(rBottom - rTop, h) * 180) / Math.PI;
  const inset = ((1 - wt / wb) / 2) * 100;
  for (let i = 0; i < N; i++) {
    const f = face("shoulder", i, (rTop + rBottom) / 2, wb, slant, y + h / 2 - slant / 2, ` rotateX(${tilt}deg)`);
    f.style.clipPath = `polygon(${inset}% 0, ${100 - inset}% 0, 100% 100%, 0 100%)`;
    parent.append(f);
  }
}

/** One label stripe for the full circumference (two label panels), as an SVG data URL.
 *  Bold sans-serif type, big and high-contrast, so it reads from across the room (and in motion). */
function labelSVG(theme, text, width, height) {
  const t = xmlEscape(text);
  const size = Math.min(24, Math.floor(190 / Math.max(6, text.length)));   // long names get smaller type
  const panel = (x) => `
    <text x="${x}" y="${height * 0.22}" font-family="Helvetica Neue,Arial,sans-serif" font-size="7.5" font-weight="700" letter-spacing="2.6" fill="${theme.label_ink}" text-anchor="middle" opacity=".75">DAILY BREW</text>
    <text x="${x}" y="${height * 0.56}" font-family="Helvetica Neue,Arial,sans-serif" font-size="${size}" font-weight="800" letter-spacing="-.5" fill="${theme.label_ink}" text-anchor="middle">${t}</text>
    <text x="${x}" y="${height * 0.76}" font-family="Helvetica Neue,Arial,sans-serif" font-size="6.5" font-weight="600" letter-spacing="2.2" fill="${theme.accent}" text-anchor="middle">COLD BREW COFFEE</text>
    <rect x="${x - 9}" y="${height * 0.86}" width="18" height="1.6" fill="${theme.accent}"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <rect width="100%" height="100%" fill="${theme.label}"/>
    ${panel(width * 0.25)}${panel(width * 0.75)}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

/**
 * Build the bottle element. `theme` = product.theme from JSON.
 * The returned element carries CSS vars; set --brew (0..1) on it or an ancestor to change the liquid.
 */
export function buildBottle(theme, labelText) {
  const root = document.createElement("div");
  root.className = "bottle3d";
  root.setAttribute("aria-hidden", "true");            // decorative: product image alt text covers it
  root.style.setProperty("--liquid", theme.liquid);
  root.style.setProperty("--accent", theme.accent);

  const tilt = document.createElement("div");
  tilt.className = "bottle-tilt";
  const spin = document.createElement("div");
  spin.className = "bottle-spin";

  cylinder(spin, "cap", CAP);
  const top = document.createElement("div");           // flat disc on top of the cap
  top.className = "cap-top";
  top.style.cssText = `width:${CAP.r * 2}px;height:${CAP.r * 2}px;top:${-CAP.r}px;margin-left:${-CAP.r}px;`;
  spin.append(top);
  cylinder(spin, "neck", NECK);
  shoulder(spin);

  const w = faceWidth(BODY.r);
  const bandH = 96;                                   // tall label, like a modern cold brew bottle
  const label = labelSVG(theme, labelText, Math.round(w * N), bandH);
  for (let i = 0; i < N; i++) {
    const f = face("body", i, BODY.r, w, BODY.h, BODY.y);
    const band = document.createElement("div");
    band.className = "band";
    band.style.cssText = `height:${bandH}px;background-image:${label};`
      + `background-size:${w * N}px ${bandH}px;background-position:${-i * w}px 0;`;
    f.append(band);
    spin.append(f);
  }

  // Fixed (non-spinning) gloss in front of the body: fakes light on a curved glass surface.
  const gloss = document.createElement("div");
  gloss.className = "gloss";
  gloss.style.cssText = `width:${BODY.r * 2}px;height:${BODY.h}px;top:${BODY.y}px;margin-left:${-BODY.r}px;`;

  const anchor = document.createElement("div");       // the bottle's vertical axis
  anchor.className = "bottle-anchor";
  anchor.append(spin, gloss);
  tilt.append(anchor);
  const shadow = document.createElement("div");
  shadow.className = "bottle-shadow";
  root.append(tilt, shadow);
  return root;
}
