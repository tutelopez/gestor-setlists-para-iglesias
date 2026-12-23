import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { BusyButton, useBusy } from './Busy';
import { WEEKDAY_NAMES } from '../types';
import { Sheet } from './Sheet';

/** For the leader: weekly rehearsal day, with a one-time change of date or time. */
export function RehearsalConfigSheet({ onClose }: { onClose: () => void }) {
  const { nextRehearsal, rehearsalConfig, saveRehearsalConfig } = useApp();
  const [saving, run] = useBusy();
  const [cfgWeekday, setCfgWeekday] = useState<number>(rehearsalConfig.weekday);
  const [cfgTime, setCfgTime] = useState<string>(rehearsalConfig.time || '18:30');
  const [cfgNotes, setCfgNotes] = useState<string>(rehearsalConfig.notes || '');
  const [cfgAutoNotify, setCfgAutoNotify] = useState<boolean>(
    rehearsalConfig.autoNotifyEnabled !== false
  );
  const [useOverride, setUseOverride] = useState<boolean>(
    Boolean(rehearsalConfig.overrideNewDate && nextRehearsal.isOverridden)
  );
  const [ovDate, setOvDate] = useState<string>(
    rehearsalConfig.overrideNewDate || nextRehearsal.regularDate
  );
  const [ovTime, setOvTime] = useState<string>(
    rehearsalConfig.overrideNewTime || rehearsalConfig.time || '18:30'
  );
  const [ovReason, setOvReason] = useState<string>(rehearsalConfig.overrideReason || '');

  return (
    <Sheet title="Día de ensayo" onClose={onClose} isForm>
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          await run(() => saveRehearsalConfig({
            weekday: cfgWeekday,
            time: cfgTime,
            notes: cfgNotes,
            autoNotifyEnabled: cfgAutoNotify,
            // Editing a change already made keeps the day it replaces
            overrideOriginalDate: useOverride
              ? (nextRehearsal.isOverridden && rehearsalConfig.overrideOriginalDate) ||
                nextRehearsal.regularDate
              : undefined,
            overrideNewDate: useOverride ? ovDate : undefined,
            overrideNewTime: useOverride ? ovTime : undefined,
            overrideReason: useOverride ? ovReason : undefined,
          }));
          onClose();
        }}
      >
        <div className="grid-2">
          <div className="field">
            <label htmlFor="cfg-day">Día fijo</label>
            <select
              id="cfg-day"
              value={cfgWeekday}
              onChange={(e) => setCfgWeekday(Number(e.target.value))}
            >
              {WEEKDAY_NAMES.map((name, idx) => (
                <option key={name} value={idx}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="cfg-time">Hora</label>
            <input
              id="cfg-time"
              type="time"
              required
              value={cfgTime}
              onChange={(e) => setCfgTime(e.target.value)}
            />
          </div>
        </div>

        <div className="field">
          <label htmlFor="cfg-notes">Indicaciones generales del ensayo (opcional)</label>
          <input
            id="cfg-notes"
            type="text"
            placeholder="Ej. Templo principal · Traer auriculares"
            value={cfgNotes}
            onChange={(e) => setCfgNotes(e.target.value)}
          />
        </div>

        <label className="row-wrap" style={{ cursor: 'pointer', fontSize: '0.9rem' }}>
          <input
            type="checkbox"
            checked={cfgAutoNotify}
            onChange={(e) => setCfgAutoNotify(e.target.checked)}
            style={{ width: 20, height: 20, minHeight: 20 }}
          />
          <span>
            <strong>Avisar 2 horas antes</strong> a todo el equipo, con las canciones para estudiar
          </span>
        </label>

        {/* One-time exception / override */}
        <div className="surface-tinted stack-sm">
          <div className="row-between">
            <label
              className="row-wrap"
              style={{ cursor: 'pointer', fontWeight: 600, fontSize: '0.9rem' }}
            >
              <input
                type="checkbox"
                checked={useOverride}
                onChange={(e) => setUseOverride(e.target.checked)}
                style={{ width: 18, height: 18, minHeight: 18 }}
              />
              <span>Cambiar fecha/hora por única vez</span>
            </label>
            {useOverride && (
              <button
                type="button"
                className="btn btn-sm btn-tinted"
                onClick={() => setUseOverride(false)}
              >
                <RotateCcw size={13} /> Volver al fijo
              </button>
            )}
          </div>

          {useOverride && (
            <div className="stack-sm">
              <div className="grid-2">
                <div className="field">
                  <label htmlFor="ov-date">Fecha de esta vez</label>
                  <input
                    id="ov-date"
                    type="date"
                    required
                    value={ovDate}
                    onChange={(e) => setOvDate(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="ov-time">Horario de ese día</label>
                  <input
                    id="ov-time"
                    type="time"
                    required
                    value={ovTime}
                    onChange={(e) => setOvTime(e.target.value)}
                  />
                </div>
              </div>
              <div className="field">
                <label htmlFor="ov-reason">Motivo (opcional)</label>
                <input
                  id="ov-reason"
                  type="text"
                  placeholder="Ej. Pasado al viernes por evento especial"
                  value={ovReason}
                  onChange={(e) => setOvReason(e.target.value)}
                />
              </div>
              <p className="muted" style={{ margin: 0, fontSize: '0.9rem' }}>
                Una vez pasada esta fecha, la agenda vuelve sola al día semanal fijo.
              </p>
            </div>
          )}
        </div>

        <BusyButton
          type="submit"
          className="btn btn-primary btn-block"
          busy={saving}
          busyLabel="Guardando..."
        >
          Guardar
        </BusyButton>
      </form>
    </Sheet>
  );
}
