// Slow drifting points of light behind the guest pages. Fixed set, so it looks the same on every visit.
const DOTS = Array.from({ length: 18 }, (_, i) => ({
  left: (i * 37 + 11) % 100,
  top: (i * 53 + 7) % 100,
  size: 2 + (i % 4),
  delay: (i * 0.7) % 6,
  dur: 6 + (i % 5) * 1.4,
}));

export default function Sparkles() {
  return (
    <div className="sparkles" aria-hidden>
      {DOTS.map((d, i) => (
        <i key={i} style={{ left: `${d.left}%`, top: `${d.top}%`, width: d.size, height: d.size, animationDelay: `${d.delay}s`, animationDuration: `${d.dur}s` }} />
      ))}
    </div>
  );
}
