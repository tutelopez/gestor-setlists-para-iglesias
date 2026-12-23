import { useState, type FormEvent } from 'react';
import { useApp } from '../context/AppContext';
import { BusyButton, useBusy } from './Busy';
import { getNextSundayISO } from '../lib/dates';
import type { ServiceType } from '../types';
import { Sheet } from './Sheet';

/** For the leader: adds a special event, or a Sunday, to the agenda. */
export function NewServiceSheet({ onClose }: { onClose: () => void }) {
  const { createEventPlans } = useApp();
  const [saving, run] = useBusy();
  const [newType, setNewType] = useState<ServiceType>('event');
  const [newTitle, setNewTitle] = useState('');
  const [newStartDate, setNewStartDate] = useState(() => getNextSundayISO());
  const [newEndDate, setNewEndDate] = useState('');
  const [newTime, setNewTime] = useState('19:30');
  const [newNotes, setNewNotes] = useState('');
  const [splitMultiDay, setSplitMultiDay] = useState(true);
  const [autoNotify, setAutoNotify] = useState(true);

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newStartDate) return;
    await run(() => createEventPlans({
      type: newType,
      title: newTitle,
      eventName: newType === 'event' ? newTitle : undefined,
      startDate: newStartDate,
      endDate: newEndDate || undefined,
      time: newTime || '10:00',
      notes: newNotes,
      autoNotifyEnabled: autoNotify,
      splitMultiDay,
    }));
    onClose();
  };

  return (
    <Sheet title="Agregar a la agenda" onClose={onClose} isForm>
      <form onSubmit={handleCreateSubmit} className="stack">
        <div className="segmented">
          <button
            type="button"
            className={`segmented-btn ${newType === 'event' ? 'active' : ''}`}
            onClick={() => {
              setNewType('event');
              if (newTitle === 'Culto Dominical') setNewTitle('');
              setNewTime('19:30');
            }}
          >
            Evento especial
          </button>
          <button
            type="button"
            className={`segmented-btn ${newType === 'sunday' ? 'active' : ''}`}
            onClick={() => {
              setNewType('sunday');
              if (!newTitle) setNewTitle('Culto Dominical');
              setNewTime('10:00');
            }}
          >
            Domingo
          </button>
        </div>

        {newType === 'event' && (
          <div className="row-wrap" style={{ gap: 6 }}>
            {['Jóvenes', 'Día de Pentecostés', 'Semana Santa', 'Congreso', 'Vigilia'].map((preset) => (
              <button
                key={preset}
                type="button"
                className="btn btn-sm btn-soft"
                onClick={() => setNewTitle(preset)}
              >
                {preset}
              </button>
            ))}
          </div>
        )}

        <div className="field">
          <label htmlFor="ev-title">Nombre</label>
          <input
            id="ev-title"
            type="text"
            required
            placeholder="Ej. Semana Santa · Noches de Adoración"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
          />
        </div>

        <div className="grid-3">
          <div className="field">
            <label htmlFor="ev-start">Inicio</label>
            <input
              id="ev-start"
              type="date"
              required
              value={newStartDate}
              onChange={(e) => setNewStartDate(e.target.value)}
            />
          </div>

          {newType === 'event' && (
            <div className="field">
              <label htmlFor="ev-end">Fin (varios días)</label>
              <input
                id="ev-end"
                type="date"
                min={newStartDate}
                value={newEndDate}
                onChange={(e) => setNewEndDate(e.target.value)}
              />
            </div>
          )}

          <div className="field">
            <label htmlFor="ev-time">Horario</label>
            <input
              id="ev-time"
              type="time"
              required
              value={newTime}
              onChange={(e) => setNewTime(e.target.value)}
            />
          </div>
        </div>

        {newType === 'event' && newEndDate && newEndDate > newStartDate && (
          <label className="row-wrap" style={{ cursor: 'pointer', fontSize: '0.9rem' }}>
            <input
              type="checkbox"
              checked={splitMultiDay}
              onChange={(e) => setSplitMultiDay(e.target.checked)}
              style={{ width: 20, height: 20, minHeight: 20 }}
            />
            <span>Crear una lista de canciones para cada día</span>
          </label>
        )}

        <label className="row-wrap" style={{ cursor: 'pointer', fontSize: '0.9rem' }}>
          <input
            type="checkbox"
            checked={autoNotify}
            onChange={(e) => setAutoNotify(e.target.checked)}
            style={{ width: 20, height: 20, minHeight: 20 }}
          />
          <span>Avisar al equipo 1 hora antes</span>
        </label>

        <div className="field">
          <label htmlFor="ev-notes">Notas (opcional)</label>
          <input
            id="ev-notes"
            type="text"
            placeholder="Ej. Prueba de sonido 1h antes"
            value={newNotes}
            onChange={(e) => setNewNotes(e.target.value)}
          />
        </div>

        <BusyButton
          type="submit"
          className="btn btn-primary btn-block"
          busy={saving}
          busyLabel="Guardando..."
        >
          Guardar en la agenda
        </BusyButton>
      </form>
    </Sheet>
  );
}
