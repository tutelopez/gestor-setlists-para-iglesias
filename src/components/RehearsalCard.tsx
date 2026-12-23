import { ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { useApp } from '../context/AppContext';
import { daysUntilDate } from '../lib/dates';
import type { RehearsalAttendanceStatus } from '../types';
import { DateTile } from './DateTile';

const ANSWERS: { status: RehearsalAttendanceStatus; label: string; done: string }[] = [
  { status: 'going', label: 'Voy', done: 'Confirmaste que vas' },
  { status: 'late', label: 'Llego tarde', done: 'Avisaste que llegas tarde' },
  { status: 'cant', label: 'No puedo', done: 'Avisaste que no puedes' },
];

/** Next rehearsal with the person's own answer. `onOpen` links to its full screen. */
export function RehearsalCard({ onOpen }: { onOpen?: () => void }) {
  const { currentUser, nextRehearsal, rehearsalConfig, setRehearsalAttendance } = useApp();
  const [changing, setChanging] = useState(false);

  const attendance =
    rehearsalConfig.attendanceDate === nextRehearsal.date ? rehearsalConfig.attendance || {} : {};
  const mine = ANSWERS.find((a) => a.status === attendance[currentUser?.uid || '']?.status);
  const days = daysUntilDate(nextRehearsal.date);
  const when = days <= 0 ? 'hoy' : days === 1 ? 'mañana' : `en ${days} días`;

  const heading = (
    <>
      <DateTile date={nextRehearsal.date} />
      <span className="list-row-main">
        <span className="list-row-title" style={{ fontSize: '1.1875rem' }}>
          Ensayo
        </span>
        <span className="list-row-sub" style={{ display: 'block' }}>
          {nextRehearsal.time} hs, {when}
          {nextRehearsal.isOverridden ? ' (cambio por única vez)' : ''}
        </span>
      </span>
    </>
  );

  return (
    <section className="surface-panel stack-sm no-print">
      {onOpen ? (
        <button
          type="button"
          className="list-row"
          style={{ padding: 0, minHeight: 56, background: 'none' }}
          onClick={onOpen}
        >
          {heading}
          <ChevronRight size={20} className="muted" />
        </button>
      ) : (
        <div className="list-row" style={{ padding: 0, minHeight: 56 }}>
          {heading}
        </div>
      )}

      {mine && !changing ? (
        <div className="row-between" style={{ flexWrap: 'nowrap' }}>
          <strong>{mine.done}</strong>
          <button type="button" className="btn btn-sm btn-tinted" onClick={() => setChanging(true)}>
            Cambiar
          </button>
        </div>
      ) : (
        <div className="answers" role="group" aria-label="Tu asistencia al ensayo">
          {ANSWERS.map((a) => (
            <button
              key={a.status}
              type="button"
              className="btn btn-sm btn-tinted"
              style={{ flexGrow: a.status === 'late' ? 1.3 : 1 }}
              onClick={() => {
                setChanging(false);
                void setRehearsalAttendance(a.status);
              }}
            >
              {a.label}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
