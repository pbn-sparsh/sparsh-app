import { useEffect, useRef, useState } from 'react';
import { T } from './i18n';

const VIEW = 260; // on-screen size of the square crop area (px)
const OUT = 800;
const HQ = 1600; // for the committee's download; never enlarged beyond what the camera gave

function render(img: HTMLImageElement, x: number, y: number, scale: number, size: number, quality: number) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const k = size / VIEW;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, size, size);
  g.drawImage(img, x * k, y * k, img.naturalWidth * scale * k, img.naturalHeight * scale * k);
  return c.toDataURL('image/jpeg', quality);
}

/** Drag to position, slider to zoom; returns a square photo, its thumbnail and a high-quality copy. */
export default function PhotoCropper(props: { file: File; onDone: (photo: string, thumb: string, hd: string) => void; onCancel: () => void; onError: () => void }) {
  const { file, onDone, onCancel, onError } = props;
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [url, setUrl] = useState('');
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const drag = useRef<{ px: number; py: number } | null>(null);

  const base = img ? VIEW / Math.min(img.naturalWidth, img.naturalHeight) : 1;
  const scale = base * zoom;
  // the picture always covers the whole crop area
  const clamp = (x: number, y: number, s: number) => ({
    x: Math.min(0, Math.max(VIEW - (img?.naturalWidth ?? 0) * s, x)),
    y: Math.min(0, Math.max(VIEW - (img?.naturalHeight ?? 0) * s, y)),
  });

  useEffect(() => {
    const u = URL.createObjectURL(file);
    const i = new Image();
    i.onload = () => {
      const s = VIEW / Math.min(i.naturalWidth, i.naturalHeight);
      setImg(i);
      setUrl(u);
      setZoom(1);
      setPos({ x: (VIEW - i.naturalWidth * s) / 2, y: (VIEW - i.naturalHeight * s) / 2 });
    };
    i.onerror = onError;
    i.src = u;
    return () => {
      // detach first: revoking the URL must not be reported as a bad picture
      i.onload = i.onerror = null;
      URL.revokeObjectURL(u);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file]);

  function changeZoom(z: number) {
    // zoom around the centre of the crop area
    const k = z / zoom;
    setPos((p) => clamp(VIEW / 2 - (VIEW / 2 - p.x) * k, VIEW / 2 - (VIEW / 2 - p.y) * k, base * z));
    setZoom(z);
  }

  return (
    <div className="crop-back" role="dialog" aria-modal="true" aria-label={T.cropTitle}>
      <div className="card crop-card">
        <h3>{T.cropTitle}</h3>
        <p className="muted small">{T.cropHint}</p>
        <div
          className="crop-area"
          style={{ width: VIEW, height: VIEW }}
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { px: e.clientX, py: e.clientY }; }}
          onPointerMove={(e) => {
            if (!drag.current) return;
            const dx = e.clientX - drag.current.px;
            const dy = e.clientY - drag.current.py;
            drag.current = { px: e.clientX, py: e.clientY };
            setPos((p) => clamp(p.x + dx, p.y + dy, scale));
          }}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
        >
          {img && <img src={url} alt="" draggable={false} style={{ left: pos.x, top: pos.y, width: img.naturalWidth * scale, height: img.naturalHeight * scale }} />}
        </div>
        <input className="crop-zoom" type="range" min={1} max={4} step={0.01} value={zoom} aria-label="Zoom" onChange={(e) => changeZoom(Number(e.target.value))} />
        <div className="row">
          <button type="button" className="btn ghost" onClick={onCancel}>{T.cancel}</button>
          <button type="button" className="btn gold" disabled={!img} onClick={() => onDone(render(img!, pos.x, pos.y, scale, OUT, 0.8), render(img!, pos.x, pos.y, scale, 160, 0.7), render(img!, pos.x, pos.y, scale, Math.min(HQ, Math.max(OUT, Math.round(VIEW / scale))), 0.9))}>{T.cropUse}</button>
        </div>
      </div>
    </div>
  );
}
