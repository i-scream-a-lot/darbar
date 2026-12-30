/**
 * DARBAR (दरबार) — Smooth GPU Parallax for the 5-Layer Coronation Hall
 * Gently shifts throne stage, sunbeams, teal pillars, garlands, and foreground
 * elephants with pointer movement while respecting prefers-reduced-motion.
 */

export function initPalaceParallax() {
  if (typeof window === "undefined") return;
  const scene = document.getElementById("palace-scene");
  if (!scene) return;
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  if (reduced) return;

  let targetX = 0;
  let targetY = 0;
  let currentX = 0;
  let currentY = 0;
  let rafId = 0;

  const tick = () => {
    currentX += (targetX - currentX) * 0.08;
    currentY += (targetY - currentY) * 0.08;
    scene.style.setProperty("--px", currentX.toFixed(4));
    scene.style.setProperty("--py", currentY.toFixed(4));
    if (Math.abs(targetX - currentX) > 0.001 || Math.abs(targetY - currentY) > 0.001) {
      rafId = requestAnimationFrame(tick);
    } else {
      rafId = 0;
    }
  };

  const schedule = () => {
    if (!rafId) rafId = requestAnimationFrame(tick);
  };

  window.addEventListener("pointermove", (e) => {
    const w = window.innerWidth || 1;
    const h = window.innerHeight || 1;
    targetX = Math.max(-1, Math.min(1, (e.clientX / w - 0.5) * 2));
    targetY = Math.max(-1, Math.min(1, (e.clientY / h - 0.5) * 2));
    schedule();
  }, { passive: true });

  window.addEventListener("pointerleave", () => {
    targetX = 0;
    targetY = 0;
    schedule();
  }, { passive: true });
}
