// Small touches of movement for the guest pages. Nothing here runs when the phone asks for less motion.
import { useEffect, useState } from 'react';

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Counts up from 0 to n once, easing out. */
export function useCountUp(n: number, ms = 1200) {
  const [v, setV] = useState(() => (calm() ? n : 0));
  useEffect(() => {
    if (calm()) return setV(n);
    let raf = 0;
    const start = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / ms);
      setV(Math.round(n * (1 - (1 - p) ** 3)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [n, ms]);
  return v;
}

/** A short shower of gold and cream petals over the page, about 2.5 seconds. */
export function confetti() {
  if (calm()) return;
  const c = document.createElement('canvas');
  const dpr = Math.min(2, devicePixelRatio || 1);
  const w = innerWidth;
  const h = innerHeight;
  c.width = w * dpr;
  c.height = h * dpr;
  c.className = 'confetti';
  document.body.appendChild(c);
  const g = c.getContext('2d')!;
  g.scale(dpr, dpr);
  const colors = ['#f2dc8a', '#e8c547', '#d4af37', '#fbf7ef', '#9a7b1a', '#7a1a2c'];
  const bits = Array.from({ length: 110 }, (_, i) => ({
    x: w / 2 + (Math.random() - 0.5) * 60,
    y: h * 0.32,
    vx: (Math.random() - 0.5) * 9,
    vy: -Math.random() * 11 - 4,
    r: Math.random() * Math.PI,
    vr: (Math.random() - 0.5) * 0.3,
    s: 5 + Math.random() * 6,
    c: colors[i % colors.length],
    round: i % 3 === 0,
  }));
  const start = performance.now();
  const frame = (t: number) => {
    const age = t - start;
    g.clearRect(0, 0, w, h);
    g.globalAlpha = Math.max(0, 1 - Math.max(0, age - 1700) / 800);
    for (const b of bits) {
      b.vy += 0.28;
      b.vx *= 0.985;
      b.x += b.vx;
      b.y += b.vy;
      b.r += b.vr;
      g.save();
      g.translate(b.x, b.y);
      g.rotate(b.r);
      g.fillStyle = b.c;
      if (b.round) {
        g.beginPath();
        g.ellipse(0, 0, b.s / 2, b.s / 3.2, 0, 0, Math.PI * 2);
        g.fill();
      } else g.fillRect(-b.s / 2, -b.s / 4, b.s, b.s / 2);
      g.restore();
    }
    if (age < 2500) requestAnimationFrame(frame);
    else c.remove();
  };
  requestAnimationFrame(frame);
}

/** Guest pages only: a light tap feel on buttons (Android; iPhone browsers do not allow it). */
export function buzzOnTap() {
  document.addEventListener('click', (e) => {
    if ((e.target as Element).closest?.('.btn, .choice') && !calm()) navigator.vibrate?.(8);
  });
}
