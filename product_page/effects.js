// Motion layer: parallax, pointer tilt, scroll-driven brew timeline, reveal-on-scroll, sticky buy bar.
// Rules that keep it fast and kind:
// - Only CSS custom properties are written per frame; CSS turns them into transform/opacity
//   (GPU-friendly, no layout). One requestAnimationFrame per frame at most.
// - Everything is skipped when the visitor prefers reduced motion: the page is still complete.
// - The page works without this file; it only adds motion.
import { storyStepAt } from "./logic.js";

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

/** Hero: pointer position (-1..1) drives bottle tilt and prop parallax; scroll drifts props upward. */
function initHero(hero) {
  const setScroll = onFrame(() => hero.style.setProperty("--sy", Math.min(window.scrollY, 900).toFixed(0)));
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

/** Brew story: scrolling through the tall section runs the clock 0h -> last hour and darkens the liquid. */
function initStory(section, story) {
  const clock = section.querySelector("[data-clock]");
  const steps = [...section.querySelectorAll("[data-step]")];
  const maxHour = story[story.length - 1].hour;
  const update = onFrame(() => {
    const r = section.getBoundingClientRect();
    const travel = r.height - window.innerHeight;
    const p = Math.min(1, Math.max(0, -r.top / (travel || 1)));
    const hour = Math.round(p * maxHour);
    section.style.setProperty("--brew", p.toFixed(3));
    clock.textContent = String(hour).padStart(2, "0");
    const active = storyStepAt(story, hour);
    steps.forEach((s, i) => s.classList.toggle("active", i === active));
  });
  window.addEventListener("scroll", update, { passive: true });
  window.addEventListener("resize", update);
  update();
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

/** Pause the bottle's spin while it is off screen (saves battery). */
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

/** Wire up all motion. Safe to call once after the page is rendered. */
export function initEffects(root, product) {
  if (reduceMotion) {
    document.documentElement.classList.add("reduce-motion");
    root.querySelectorAll(".reveal").forEach((el) => el.classList.add("in"));
    return;
  }
  const hero = root.querySelector(".hero");
  if (hero) initHero(hero);
  const story = root.querySelector(".story");
  if (story && product.brew_story) initStory(story, product.brew_story);
  initTilt(root.querySelectorAll(".tilt"));
  initReveal(root.querySelectorAll(".reveal"));
  initPauseOffscreen(root.querySelectorAll(".bottle3d"));
}
