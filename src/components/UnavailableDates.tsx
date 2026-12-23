import { CalendarX2, ChevronRight, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useApp } from '../context/AppContext';
import { BusyButton } from './Busy';
import { formatDayName, getUpcomingSundays, toISODate } from '../lib/dates';
import { describeRoles } from '../lib/service';
import { assignedDuring, formatRange } from '../lib/unavailability';
import { Sheet } from './Sheet';

/** A person's own marked dates that haven't passed, in order. */
function useMyDates() {
  const { currentUser, unavailability } = useApp();
  const today = toISODate(new Date());
  return unavailability
    .filter((u) => u.uid === currentUser?.uid && u.endDate >= today)
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
}

/** Agenda row that opens the person's own dates. */
export function UnavailableDatesRow() {
  const mine = useMyDates();
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="list-group no-print">
        <button type="button" className="list-row" onClick={() => setOpen(true)}>
          <span className="row-icon">
            <CalendarX2 size={20} />
          </span>
          <span className="list-row-main">
            <span className="list-row-title">Fechas en que no puedo</span>
            <span className="list-row-sub" style={{ display: 'block' }}>
              {mine.length === 0
                ? 'Márcalas con tiempo'
                : `${formatRange(mine[0])}${mine.length > 1 ? ` y ${mine.length - 1} más` : ''}`}
            </span>
          </span>
          <ChevronRight size={20} className="muted" />
        </button>
      </div>
      {open && <UnavailableDatesSheet onClose={() => setOpen(false)} />}
    </>
  );
}

function UnavailableDatesSheet({ onClose }: { onClose: () => void }) {
  const {
    currentUser,
    users,
    services,
    addUnavailability,
    deleteUnavailability,
    toggleCrewConfirmation,
  } = useApp();
  const mine = useMyDates();
  const today = toISODate(new Date());
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reason, setReason] = useState('');
  const [tellLeader, setTellLeader] = useState(true);
  const [saving, setSaving] = useState(false);

  const range = { startDate, endDate: endDate || startDate };
  const isMarked = (date: string) => mine.some((u) => u.startDate <= date && u.endDate >= date);
  const alreadyMarked =
    Boolean(startDate) &&
    mine.some((u) => u.startDate <= range.startDate && u.endDate >= range.endDate);
  const assigned =
    startDate && currentUser ? assignedDuring(range, services, currentUser, users) : [];

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!startDate || alreadyMarked || saving) return;
    setSaving(true);
    try {
      if (!(await addUnavailability({ ...range, reason }))) return;
      if (tellLeader) {
        for (const { service, roles } of assigned) {
          await toggleCrewConfirmation(service.id, roles, 'declined');
        }
      }
      setStartDate('');
      setEndDate('');
      setReason('');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet title="Fechas en que no puedo" onClose={onClose} isForm>
      <div className="stack">
        <p className="muted" style={{ margin: 0 }}>
          Los líderes las ven antes de armar el equipo.
        </p>

        {mine.length > 0 && (
          <div className="list-group">
            {mine.map((u) => (
              <div key={u.id} className="list-row">
                <div className="list-row-main">
                  <div className="list-row-title">{formatRange(u)}</div>
                  {u.reason && <div className="list-row-sub">{u.reason}</div>}
                </div>
                <button
                  type="button"
                  className="btn btn-icon btn-tinted"
                  aria-label={`Quitar ${formatRange(u)}`}
                  onClick={() => void deleteUnavailability(u.id)}
                >
                  <Trash2 size={18} />
                </button>
              </div>
            ))}
          </div>
        )}

        <form onSubmit={handleSave} className="stack">
          <div className="stack-sm">
            <strong>Próximos domingos</strong>
            <div className="row-wrap" style={{ gap: 8 }}>
              {getUpcomingSundays(6).map((date) => {
                const chosen = startDate === date && (!endDate || endDate === date);
                return (
                  <button
                    key={date}
                    type="button"
                    className={`btn ${chosen ? 'btn-ink' : 'btn-tinted'}`}
                    aria-pressed={chosen}
                    aria-label={formatRange({ startDate: date, endDate: date })}
                    disabled={isMarked(date)}
                    onClick={() => {
                      setStartDate(chosen ? '' : date);
                      setEndDate('');
                    }}
                  >
                    {shortDate(date)}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid-2">
            <div className="field">
              <label htmlFor="un-start">Desde</label>
              <input
                id="un-start"
                type="date"
                min={today}
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  if (endDate && endDate < e.target.value) setEndDate('');
                }}
              />
            </div>
            <div className="field">
              <label htmlFor="un-end">Hasta (si son varios días)</label>
              <input
                id="un-end"
                type="date"
                min={startDate || today}
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="un-reason">Motivo (opcional, solo lo ven los líderes)</label>
            <input
              id="un-reason"
              type="text"
              maxLength={200}
              placeholder="Ej. Viaje"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>

          {assigned.length > 0 && (
            <div className="notice-warn stack-sm">
              <strong>Ya estás en el equipo</strong>
              {assigned.map(({ service, roles }) => (
                <span key={service.id}>
                  {formatDayName(service.date)}: {describeRoles(roles).toLowerCase()}.
                </span>
              ))}
              <label className="row-wrap" style={{ cursor: 'pointer', flexWrap: 'nowrap' }}>
                <input
                  type="checkbox"
                  checked={tellLeader}
                  onChange={(e) => setTellLeader(e.target.checked)}
                  style={{ width: 20, height: 20, minHeight: 20, flexShrink: 0 }}
                />
                <span>Avisar a los líderes que no puedo ir</span>
              </label>
            </div>
          )}

          {alreadyMarked && <p style={{ margin: 0 }}>Ya marcaste esa fecha.</p>}

          <BusyButton
            type="submit"
            className="btn btn-primary btn-block"
            disabled={!startDate || alreadyMarked}
            busy={saving}
            busyLabel="Guardando..."
          >
            Guardar
          </BusyButton>
        </form>
      </div>
    </Sheet>
  );
}

/** "27 dic" */
function shortDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short' }).format(
    new Date(y, m - 1, d)
  );
}
