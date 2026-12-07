import { AGE_BANDS, childCount, childList, companionLabel, COMPANIONS, MAX_CHILDREN, type Details } from './family';
import { T } from './i18n';

interface Props {
  details: Details;
  onChange: (d: Details) => void;
  foodError?: string;
  /** What the member is called in the summary line (the admin form says "Member"). */
  you?: string;
}

/** Food choice, the one adult who may come along, and children by age. */
export default function FamilyStep({ details, onChange, foodError, you = T.you }: Props) {
  const kids = childCount(details.children);
  const adults = 1 + (details.companion ? 1 : 0);
  const setChild = (i: number, n: number) => onChange({ ...details, children: details.children.map((v, j) => (j === i ? n : v)) });

  return (
    <>
      <fieldset className="group">
        <legend>{T.food} *</legend>
        <div className="picks two">
          {([['regular', T.regular], ['nog', T.noOnion]] as const).map(([id, label]) => (
            <button key={id} type="button" className="pick" aria-pressed={details.food === id} onClick={() => onChange({ ...details, food: id })}>{label}</button>
          ))}
        </div>
        <p className="hint">{T.foodHint}</p>
        {foodError && <p className="error">{foodError}</p>}
      </fieldset>

      <fieldset className="group">
        <legend>{T.companion}</legend>
        <p className="hint">{T.companionHint}</p>
        <div className="picks three">
          {COMPANIONS.map((c) => (
            // tapping the chosen one again clears it
            <button key={c.id} type="button" className="pick" aria-pressed={details.companion === c.id} onClick={() => onChange({ ...details, companion: details.companion === c.id ? '' : c.id })}>{c.label}</button>
          ))}
        </div>
      </fieldset>

      <fieldset className="group">
        <legend>{T.children}</legend>
        <p className="hint">{T.childrenHint}</p>
        <div className="kids-grid">
          <span>{T.age}</span>
          <span>Son</span>
          <span>Daughter</span>
          {AGE_BANDS.map((band, b) => (
            <div className="kids-row" key={band}>
              <b>{band}</b>
              {[b * 2, b * 2 + 1].map((i) => (
                <div className="tiny-stepper" key={i}>
                  <button type="button" aria-label={`Remove, age ${band} ${i % 2 ? 'daughter' : 'son'}`} disabled={!details.children[i]} onClick={() => setChild(i, details.children[i] - 1)}>−</button>
                  <output key={details.children[i]} className="pop">{details.children[i]}</output>
                  <button type="button" aria-label={`Add, age ${band} ${i % 2 ? 'daughter' : 'son'}`} disabled={kids >= MAX_CHILDREN} onClick={() => setChild(i, details.children[i] + 1)}>+</button>
                </div>
              ))}
            </div>
          ))}
        </div>
      </fieldset>

      <div className="total-box" aria-live="polite">
        <span>{T.total}</span>
        <b>{adults + kids}</b>
        <small>{[you, companionLabel(details.companion), ...childList(details.children)].filter(Boolean).join(', ')}</small>
      </div>
    </>
  );
}
