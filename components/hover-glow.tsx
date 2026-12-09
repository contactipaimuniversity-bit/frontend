"use client";

import { useEffect } from "react";

// Éléments qui reçoivent le halo coloré qui suit la souris (voir studio.css, « Survol »).
export const GLOW_SELECTOR =
  ".kpi-card, .stat-card, .space-card, .worklist-card, .my-work-item, .scholarship-card, .scholarship-type-card, .report-card, .home-hero, .nav-item, .panel, .suggestion-row";

// Un seul écouteur pour toute la page : il donne à l'élément survolé la position
// de la souris (--mx, --my), que le CSS utilise pour placer le halo. Rien sur les
// écrans tactiles ni quand l'utilisateur a demandé moins d'animations.
export function HoverGlow() {
  useEffect(() => {
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    let last: PointerEvent | null = null;
    const apply = () => {
      frame = 0;
      if (!last || !(last.target instanceof Element)) return;
      // Le plus proche d'abord (une carte dans un panneau), puis son panneau.
      let element: Element | null = last.target.closest(GLOW_SELECTOR);
      while (element instanceof HTMLElement) {
        const rect = element.getBoundingClientRect();
        element.style.setProperty("--mx", `${last.clientX - rect.left}px`);
        element.style.setProperty("--my", `${last.clientY - rect.top}px`);
        element = element.parentElement?.closest(GLOW_SELECTOR) ?? null;
      }
    };
    const move = (event: PointerEvent) => {
      last = event;
      if (!frame) frame = window.requestAnimationFrame(apply);
    };
    document.addEventListener("pointermove", move, { passive: true });
    return () => {
      document.removeEventListener("pointermove", move);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);
  return null;
}
