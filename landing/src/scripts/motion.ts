/**
 * Scroll & entrance motion (GSAP + ScrollTrigger).
 * No scroll hijacking: every effect is either a one-shot reveal or a light scrubbed parallax.
 * Fully skipped under prefers-reduced-motion (content is visible by default without JS).
 */
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

if (!reduced) {
  gsap.registerPlugin(ScrollTrigger);
  (window as Window & { __motionReady?: boolean }).__motionReady = true;
  const ease = 'expo.out';

  // Hero intro: words rise from their masks, figure fades up.
  const intro = gsap.timeline({ defaults: { ease } });
  intro
    .from('[data-hero-figure]', { autoAlpha: 0, y: 60, scale: 0.97, duration: 1.8 }, 0)
    .from('[data-hero-back] [data-hero-line]', { yPercent: 150, duration: 1.4 }, 0.15)
    .from('[data-hero-front] [data-hero-line]', { yPercent: 150, duration: 1.4 }, 0.35);

  // Hero parallax: each layer moves at its own speed.
  const heroST = { trigger: '#top', start: 'top top', end: 'bottom top', scrub: 0.6 };
  gsap.to('[data-hero-back]', { yPercent: 35, ease: 'none', scrollTrigger: heroST });
  gsap.to('[data-hero-figure]', { yPercent: 12, ease: 'none', scrollTrigger: heroST });
  gsap.to('[data-hero-front]', { yPercent: -30, ease: 'none', scrollTrigger: heroST });

  // Editorial headings: line-by-line reveal.
  gsap.utils.toArray<HTMLElement>('[data-split]').forEach((h) => {
    gsap.from(h.querySelectorAll('[data-line]'), {
      yPercent: 150,
      duration: 1.2,
      ease,
      stagger: 0.1,
      scrollTrigger: { trigger: h, start: 'top 85%', once: true },
    });
  });

  // Generic fades and mask reveals.
  gsap.utils.toArray<HTMLElement>('[data-reveal]').forEach((el) => {
    const mask = el.dataset.reveal === 'mask';
    gsap.fromTo(
      el,
      mask ? { autoAlpha: 1, clipPath: 'inset(0 0 100% 0)' } : { autoAlpha: 0, y: 28 },
      {
        autoAlpha: 1,
        y: 0,
        // Only mask reveals clip: on plain fades it would cut accents that rise above a tight line box.
        ...(mask ? { clipPath: 'inset(0 0 0% 0)' } : {}),
        duration: mask ? 1.6 : 1,
        ease: mask ? 'expo.inOut' : ease,
        scrollTrigger: { trigger: el, start: 'top 88%', once: true },
        onComplete: () => { if (mask) el.style.clipPath = ''; },
      },
    );
  });

  // Counters.
  gsap.utils.toArray<HTMLElement>('[data-count]').forEach((el) => {
    const target = Number(el.dataset.count);
    const obj = { v: 0 };
    el.textContent = '0';
    gsap.to(obj, {
      v: target,
      duration: 1.8,
      ease: 'power3.out',
      scrollTrigger: { trigger: el, start: 'top 85%', once: true },
      onUpdate: () => { el.textContent = String(Math.round(obj.v)); },
    });
  });

  // Finale parallax.
  gsap.fromTo('[data-finale-img]', { yPercent: -6 }, {
    yPercent: 6,
    ease: 'none',
    scrollTrigger: { trigger: '[data-finale]', start: 'top bottom', end: 'bottom top', scrub: 0.6 },
  });
}
