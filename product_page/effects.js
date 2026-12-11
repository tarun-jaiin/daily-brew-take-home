// Motion layer: intro curtain, layered hero parallax (pointer + scroll), scroll parallax on sections, card tilt, reveal-on-scroll,
// pausing off-screen loops, sticky buy bar. The intro itself is pure CSS (keyframes on first paint).
// Rules that keep it fast and kind:
// - Only CSS custom properties are written per frame; CSS turns them into transform/opacity
//   (GPU-friendly, no layout). One requestAnimationFrame per frame at most.
// - Everything is skipped when the visitor prefers reduced motion: the page is still complete.
// - The page works without this file; it only adds motion.
import { pourScene } from "./logic.js";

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
    const move = onFrame((e) => {
      const r = hero.getBoundingClientRect();
      hero.style.setProperty("--mx", (((e.clientX - r.left) / r.width) * 2 - 1).toFixed(3));
      hero.style.setProperty("--my", (((e.clientY - r.top) / r.height) * 2 - 1).toFixed(3));
    });
    hero.addEventListener("pointermove", move);
    hero.addEventListener("pointerleave", () => { hero.style.setProperty("--mx", 0); hero.style.setProperty("--my", 0); });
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
    for (const s of visible) {
      const r = s.getBoundingClientRect();
      const p = (vh / 2 - (r.top + r.height / 2)) / (vh / 2 + r.height / 2);
      s.style.setProperty("--p", Math.max(-1, Math.min(1, p)).toFixed(3));
    }
  });
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) e.isIntersecting ? visible.add(e.target) : visible.delete(e.target);
    update();
  });
  sections.forEach((s) => io.observe(s));
  window.addEventListener("scroll", update, { passive: true });
  window.addEventListener("resize", update, { passive: true });
}

/** "The perfect pour": scroll position through the pinned section -> progress 0..1 -> scene.render().
 *  The scene follows the scroll with a little inertia (exponential smoothing, frame-rate independent), so it
 *  glides instead of stepping with each wheel notch, without taking over the page's own native scrolling.
 *  The loop only runs while the section is near the screen and stops as soon as it has caught up. */
function initPour(section) {
  const render = section.pourRender;
  const steps = [...section.querySelectorAll(".pour-step")];
  const bar = section.querySelector(".pour-progress span");
  const word = section.querySelector(".pour-word");
  let target = 0, current = 0, running = false, near = false, lastStep = -1, lastTime = 0;
  const measure = () => {
    const r = section.getBoundingClientRect();
    const travel = r.height - window.innerHeight;
    target = travel > 0 ? Math.min(1, Math.max(0, -r.top / travel)) : 1;
  };
  const draw = (t) => {
    render(t);
    const step = pourScene(t).step;
    if (step !== lastStep) { steps.forEach((li, i) => li.classList.toggle("on", i === step)); lastStep = step; }
    bar.style.transform = `scaleX(${t.toFixed(4)})`;
    word.style.transform = `translate3d(${((0.5 - t) * 34).toFixed(2)}vw,0,0)`;   // far layer drifts across
  };
  const tick = (now) => {
    const dt = Math.min(64, now - (lastTime || now));
    lastTime = now;
    current += (target - current) * (1 - Math.pow(0.86, dt / 16.7));
    if (Math.abs(target - current) < 0.0004) current = target;
    draw(current);
    if (current !== target) requestAnimationFrame(tick);
    else { running = false; lastTime = 0; }
  };
  const wake = () => {
    if (!near) return;
    measure();
    if (!running && current !== target) { running = true; requestAnimationFrame(tick); }
  };
  new IntersectionObserver((e) => { near = e[0].isIntersecting; wake(); }, { rootMargin: "50% 0px" }).observe(section);
  window.addEventListener("scroll", wake, { passive: true });
  window.addEventListener("resize", wake, { passive: true });
  measure();
  current = target;
  draw(current);
}

/** Pause the bottle's spin and the sideways loops while they are off screen (saves battery). */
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

/** Wire up all motion. Safe to call once after the page is rendered. */
export function initEffects(root) {
  const pour = root.querySelector(".pour");
  if (reduceMotion) {
    document.documentElement.classList.add("reduce-motion");
    if (pour) { pour.pourRender(1); pour.querySelectorAll(".pour-step").forEach((li) => li.classList.add("on")); }
    root.querySelectorAll(".reveal").forEach((el) => el.classList.add("in"));
    return;
  }
  const hero = root.querySelector(".hero");
  if (hero) initHero(hero);
  initCurtain();
  initTilt(root.querySelectorAll(".tilt"));
  initReveal(root.querySelectorAll(".reveal"));
  if (pour) initPour(pour);
  initScrollParallax(root.querySelectorAll("main > section:not(.hero):not(.pour), .marquee, .cta"));
  initPauseOffscreen(root.querySelectorAll(".bottle3d, .film, .marquee, .review-strip"));
}
