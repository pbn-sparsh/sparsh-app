import { useState } from 'react';
import { areasOf } from './areas';
import { T } from './i18n';

const key = (s: string) => s.toLowerCase().replace(/\s+/g, '');

/** Text box with a searchable list under it. Whatever is typed counts, so a missing area never blocks anyone. */
export default function AreaPicker({ label, city, value, error, onChange }: { label: string; city?: string; value: string; error?: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState(false); // on opening, show the whole list even when an area is already chosen
  const q = typed ? key(value) : '';
  // names that start with what was typed come first
  const found = areasOf(city).filter((a) => key(a).includes(q)).sort((a, b) => Number(key(b).startsWith(q)) - Number(key(a).startsWith(q)));
  const pick = (a: string) => {
    onChange(a);
    setTyped(false);
    setOpen(false);
  };

  return (
    <div className="field">
      <label>
        <span className="field-label">{label}</span>
        <input
          className="area-input"
          value={value}
          maxLength={80}
          placeholder={T.areaSearch}
          autoComplete="off"
          role="combobox"
          aria-expanded={open}
          onFocus={() => { setOpen(true); setTyped(false); }}
          onClick={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onChange={(e) => { onChange(e.target.value); setTyped(true); setOpen(true); }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setOpen(false);
            if (e.key !== 'Enter') return;
            e.preventDefault();
            if (open && typed && found[0]) pick(found[0]);
            else setOpen(false);
          }}
        />
      </label>
      {open && (
        // keeps the cursor in the box while the list is tapped or scrolled
        <ul className="area-list" role="listbox" onMouseDown={(e) => e.preventDefault()}>
          {found.map((a) => (
            <li key={a} role="option" aria-selected={a === value} onClick={() => pick(a)}>{a}</li>
          ))}
          {found.length === 0 && <li className="muted small">{T.areaOwn}</li>}
        </ul>
      )}
      {error && <span className="error">{error}</span>}
    </div>
  );
}
