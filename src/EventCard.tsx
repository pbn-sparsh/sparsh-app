import { useEffect, useState } from 'react';
import { backend } from './backend';
import { T } from './i18n';
import { useCountUp } from './motion';

const MAP = 'https://maps.app.goo.gl/isapNE8hXAiTwisd8';
const EVENT_DAY = Date.UTC(2027, 0, 3);

/** Whole days from today (India time) to the event; negative once it is over. */
export function daysToGo(now = Date.now()) {
  const ist = new Date(now + 5.5 * 3600 * 1000);
  return Math.round((EVENT_DAY - Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate())) / 86400000);
}

export default function EventCard() {
  const [stats, setStats] = useState<{ people: number; families: number } | null>(null);
  const days = daysToGo();
  const dayCount = useCountUp(Math.max(0, days));
  const people = useCountUp(stats?.people ?? 0);
  useEffect(() => {
    backend?.eventStats().then(setStats, () => {}); // no numbers is better than an error
  }, []);
  return (
    <section className="event" aria-label="Event details">
      <div className="event-row">
        <div>
          <strong className="event-date">{T.eventDate}</strong>
          <strong className="event-time">{T.eventTime}</strong>
        </div>
        {days >= 0 && (
          <p className="event-num">
            <b>{days === 0 ? T.today : dayCount}</b>
            {days > 0 && <span>{days === 1 ? 'day to go' : 'days to go'}</span>}
          </p>
        )}
      </div>
      <div className="event-row">
        <div>
          <strong>{T.venue}</strong>
          <a className="map" href={MAP} target="_blank" rel="noopener">View Map</a>
        </div>
        {stats && stats.families > 0 && (
          <p className="event-num">
            <b>{people.toLocaleString('en-IN')}</b>
            <span>people registered</span>
            <span>{stats.families.toLocaleString('en-IN')} {stats.families === 1 ? 'family' : 'families'}</span>
          </p>
        )}
      </div>
    </section>
  );
}
