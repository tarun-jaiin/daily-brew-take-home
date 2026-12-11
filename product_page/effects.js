// Motion layer: lazy-loads the WebGL scenes (gl.js) and drives them (hero turntable, scroll stories), plus the intro
// curtain, hero parallax, scroll parallax on sections, card tilt, reveal-on-scroll, pausing off-screen loops and the
// sticky buy bar. The intro itself is pure CSS (keyframes on first paint).
// Rules that keep it fast and kind:
// - Outside the canvases only CSS custom properties and transforms are written per frame (GPU-friendly, no layout).
// - A 3D world renders only while it is on screen and something changes; it is created only when it comes near.
// - Everything is skipped when the visitor prefers reduced motion: the page is still complete.
// - The page works without this file; it only adds motion.
import { brewScene, pourScene } from "./logic.js";

export const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const finePointer = window.matchMedia("(pointer: fine)").matches;

/** Run `fn` at most once per animation frame. */
function onFrame(fn) {
  let queued = false;
  return (...args) => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; fn(...args); });
  };
}

/** Hero: pointer position (-1..1) tilts the scene; each layer moves by its own depth. Scrolling (--sy, px)
 *  moves far layers slowly and near layers fast, so the scene keeps its depth as it leaves the screen. */
function initHero(hero) {
  const setScroll = onFrame(() => hero.style.setProperty("--sy", Math.min(window.scrollY, 1200).toFixed(0)));
  window.addEventListener("scroll", setScroll, { passive: true });
  setScroll();
  if (finePointer) {
    // Eased in JS (one rAF loop that stops when settled) instead of a CSS transition, which would restart on every
    // pointer event and stutter.
    const aim = { x: 0, y: 0 }, cur = { x: 0, y: 0 };
    let running = false;
    const tick = () => {
      cur.x += (aim.x - cur.x) * 0.12; cur.y += (aim.y - cur.y) * 0.12;
      hero.style.setProperty("--mx", cur.x.toFixed(3));
      hero.style.setProperty("--my", cur.y.toFixed(3));
      if (Math.abs(aim.x - cur.x) + Math.abs(aim.y - cur.y) > 0.002) requestAnimationFrame(tick); else running = false;
    };
    const kick = () => { if (!running) { running = true; requestAnimationFrame(tick); } };
    hero.addEventListener("pointermove", (e) => {
      const r = hero.getBoundingClientRect();
      aim.x = ((e.clientX - r.left) / r.width) * 2 - 1;
      aim.y = ((e.clientY - r.top) / r.height) * 2 - 1;
      kick();
    });
    hero.addEventListener("pointerleave", () => { aim.x = 0; aim.y = 0; kick(); });
  }
}

/** Glass cards tilt toward the pointer and a soft light follows it (fine pointers only). */
function initTilt(cards) {
  if (!finePointer) return;
  for (const card of cards) {
    const move = onFrame((e) => {
      const r = card.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      card.style.setProperty("--rx", `${((0.5 - y) * 10).toFixed(2)}deg`);
      card.style.setProperty("--ry", `${((x - 0.5) * 12).toFixed(2)}deg`);
      card.style.setProperty("--gx", `${(x * 100).toFixed(1)}%`);
      card.style.setProperty("--gy", `${(y * 100).toFixed(1)}%`);
    });
    card.addEventListener("pointermove", move);
    card.addEventListener("pointerleave", () => { card.style.setProperty("--rx", "0deg"); card.style.setProperty("--ry", "0deg"); });
  }
}

/** Fade/slide elements in the first time they enter the viewport. */
function initReveal(elements) {
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
  }, { rootMargin: "0px 0px -8% 0px", threshold: 0.12 });
  elements.forEach((el) => io.observe(el));
}

/** Scroll parallax for the sections below the hero: each one gets --p, its centre's position on screen
 *  (-1 entering at the bottom, 0 centred, 1 leaving at the top). CSS moves its layers by different amounts.
 *  Only sections that are on screen are measured, at most once per frame. */
function initScrollParallax(sections) {
  const visible = new Set();
  const update = onFrame(() => {
    const vh = window.innerHeight;
    // All reads first, then all writes: reading a position after a style write would force a layout per section.
    const ps = [...visible].map((s) => { const r = s.getBoundingClientRect(); return [s, (vh / 2 - (r.top + r.height / 2)) / (vh / 2 + r.height / 2)]; });
    for (const [s, p] of ps) s.style.setProperty("--p", Math.max(-1, Math.min(1, p)).toFixed(3));
  });
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) e.isIntersecting ? visible.add(e.target) : visible.delete(e.target);
    update();
  });
  sections.forEach((s) => io.observe(s));
  window.addEventListener("scroll", update, { passive: true });
  window.addEventListener("resize", update, { passive: true });
}

/** A pinned scroll story (pour, brew): scroll position through the section -> progress 0..1 -> world.render().
 *  The scene follows the scroll with a little inertia (exponential smoothing, frame-rate independent), so it glides
 *  instead of stepping with each wheel notch, without taking over the page's native scrolling. The frame loop only
 *  runs while the section is near the screen, and stops once it has caught up and nothing moves on its own. */
function initStory(section, world, timeline) {
  const steps = [...section.querySelectorAll(".story-step")];
  const bar = section.querySelector(".story-progress span");
  const word = section.querySelector(".story-word");
  const clock = section.querySelector(".story-clock span");
  const hours = Number(section.dataset.hours ?? 0);
  let target = 0, current = 0, running = false, near = false, lastStep = -1, lastTime = 0;
  const measure = () => {
    const r = section.getBoundingClientRect();
    const travel = r.height - window.innerHeight;
    target = travel > 0 ? Math.min(1, Math.max(0, -r.top / travel)) : 1;
  };
  const draw = (t, now) => {
    const busy = world.render(t, now / 1000);
    const p = timeline(t);
    if (p.step !== lastStep) {
      steps.forEach((li, i) => li.classList.toggle("on", i === p.step));
      section.dataset.step = p.step;
      lastStep = p.step;
    }
    bar.style.transform = `scaleX(${t.toFixed(4)})`;
    word.style.transform = `translate3d(${((0.5 - t) * 34).toFixed(2)}vw,0,0)`;   // far layer drifts across
    if (clock) clock.textContent = String(Math.round((p.steep ?? 0) * hours)).padStart(2, "0");
    return busy;
  };
  const tick = (now) => {
    const dt = Math.min(64, now - (lastTime || now));
    lastTime = now;
    current += (target - current) * (1 - Math.pow(0.86, dt / 16.7));
    if (Math.abs(target - current) < 0.0004) current = target;
    const busy = draw(current, now);
    if (near && (current !== target || busy)) requestAnimationFrame(tick);
    else { running = false; lastTime = 0; }
  };
  const wake = () => {
    if (!near) return;
    measure();
    if (!running) { running = true; requestAnimationFrame(tick); }
  };
  new IntersectionObserver((e) => { near = e[0].isIntersecting; wake(); }, { rootMargin: "25% 0px" }).observe(section);
  window.addEventListener("scroll", wake, { passive: true });
  window.addEventListener("resize", wake, { passive: true });
  measure();
  current = target;
  draw(current, performance.now());
}

/** Hero: the 3D set turns gently while on screen; a fine pointer steers it a little (smoothed). */
function runHero(hero, world) {
  const pointer = { x: 0, y: 0 }, aim = { x: 0, y: 0 };
  if (finePointer) {
    hero.addEventListener("pointermove", (e) => {
      const r = hero.getBoundingClientRect();
      aim.x = ((e.clientX - r.left) / r.width) * 2 - 1;
      aim.y = ((e.clientY - r.top) / r.height) * 2 - 1;
    });
    hero.addEventListener("pointerleave", () => { aim.x = 0; aim.y = 0; });
  }
  let visible = true, running = false;
  const tick = (now) => {
    pointer.x += (aim.x - pointer.x) * 0.06;
    pointer.y += (aim.y - pointer.y) * 0.06;
    world.render(0, now / 1000, pointer);
    if (visible) requestAnimationFrame(tick); else running = false;
  };
  // Stop the turntable once the hero is mostly scrolled away: the GPU is then free for the page being read.
  new IntersectionObserver((e) => {
    visible = e[0].isIntersecting && e[0].intersectionRatio > 0.2;
    if (visible && !running) { running = true; requestAnimationFrame(tick); }
  }, { threshold: [0, 0.2, 0.4] }).observe(hero);
}

/** Load the 3D lazily (the page text is already on screen) and start each world.
 *  Anything that fails (no WebGL, old browser) leaves that section in its text-only form (.no-gl). */
async function initGL(root, { theme, volume }) {
  const canvases = [...root.querySelectorAll("canvas[data-world]")];
  const host = (c) => c.closest(".hero, .story");
  let gl;
  try { gl = await import("./gl.js"); }
  catch (e) { console.warn("3D unavailable:", e.message); canvases.forEach((c) => host(c).classList.add("no-gl")); return; }
  const make = { hero: gl.createHeroWorld, pour: gl.createPourWorld, brew: gl.createBrewWorld };
  const timeline = { pour: pourScene, brew: brewScene };
  const start = (canvas) => {
    const section = host(canvas), kind = canvas.dataset.world;
    let world;
    try { world = make[kind](canvas, theme, volume); }
    catch (e) { console.warn(`3D ${kind} unavailable:`, e.message); section.classList.add("no-gl"); return; }
    section.classList.add("gl-ready");
    if (reduceMotion) { world.render(kind === "hero" ? 0 : 1, 0, { x: 0, y: 0 }); return; }   // one still frame
    if (kind === "hero") runHero(section, world);
    else initStory(section, world, timeline[kind]);
  };
  // The hero starts at once; the scroll scenes are built (and their shaders compiled) in idle time right after
  // load, one at a time, so that work never lands in the middle of someone's scroll.
  const idle = window.requestIdleCallback ?? ((fn) => setTimeout(fn, 200));
  const [first, ...rest] = canvases;
  if (first) start(first);
  const next = () => { const c = rest.shift(); if (c) { start(c); idle(next, { timeout: 1500 }); } };
  idle(next, { timeout: 1500 });
}

/** Pause the sideways loops while they are off screen (saves battery). */
function initPauseOffscreen(elements) {
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) e.target.classList.toggle("paused", !e.isIntersecting);
  });
  elements.forEach((el) => io.observe(el));
}

/** Sticky buy bar appears once the hero's own buy button has scrolled above the screen. Not motion: always on.
 *  A plain scroll check (one per frame) rather than IntersectionObserver: it is simpler, and it also
 *  catches instant jumps (anchor links, restored scroll position). */
export function initBuyBar(heroButton, bar) {
  const update = onFrame(() => {
    const show = heroButton.getBoundingClientRect().bottom < 0;
    bar.classList.toggle("show", show);
    bar.inert = !show;                       // hidden bar can't be tabbed into
  });
  window.addEventListener("scroll", update, { passive: true });
  update();
}

/** Brand curtain that lifts to open the page (once per visit; CSS runs the animation). */
function initCurtain() {
  if (sessionStorage.getItem("db-intro")) return;
  sessionStorage.setItem("db-intro", "1");
  document.documentElement.classList.add("curtain-on");          // hero intro waits for the curtain
  const c = document.createElement("div");
  c.className = "curtain";
  c.setAttribute("aria-hidden", "true");
  const logo = document.createElement("span");
  logo.className = "curtain-logo";
  logo.textContent = "Daily Brew";
  c.append(logo);
  c.addEventListener("animationend", (e) => { if (e.target === c) c.remove(); });
  document.body.append(c);
}

/** Wire up the 3D and all motion. Safe to call once after the page is rendered. */
export function initEffects(root, look) {
  initGL(root, look);
  if (reduceMotion) {
    document.documentElement.classList.add("reduce-motion");
    root.querySelectorAll(".story-step").forEach((li) => li.classList.add("on"));
    root.querySelectorAll(".reveal").forEach((el) => el.classList.add("in"));
    return;
  }
  const hero = root.querySelector(".hero");
  if (hero) initHero(hero);
  initCurtain();
  initTilt(root.querySelectorAll(".tilt"));
  initReveal(root.querySelectorAll(".reveal"));
  initScrollParallax(root.querySelectorAll("main > section:not(.hero):not(.story), .marquee, .cta"));
  initPauseOffscreen(root.querySelectorAll(".marquee, .review-strip"));
}
