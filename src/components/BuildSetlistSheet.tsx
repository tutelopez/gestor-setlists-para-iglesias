import { Plus } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import { BusyButton } from './Busy';
import { formatDayName, formatLongDate } from '../lib/dates';
import { groupsLedBy } from '../lib/members';
import { missingForSetlist, songsToClose } from '../lib/rehearsal';
import { agendaServices, isServiceOver } from '../lib/service';
import type { ServicePlan } from '../types';
import { NewServiceSheet } from './NewServiceSheet';
import { Sheet } from './Sheet';

interface BuildSetlistSheetProps {
  onClose: () => void;
  /** Called with the service that received the songs. */
  onDone?: (service: ServicePlan) => void;
}

/** For the leader: moves the songs that are ready from the rehearsal to a service. */
export function BuildSetlistSheet({ onClose, onDone }: BuildSetlistSheetProps) {
  const {
    currentUser,
    groups,
    activeGroupId,
    services,
    songs,
    rehearsalSongs,
    nextRehearsal,
    moveRehearsalToService,
  } = useApp();
  // Kept as they were on opening, so that a change from someone else doesn't move the ticks
  const [rehearsed] = useState(() =>
    songsToClose(
      rehearsalSongs.filter((rs) => !activeGroupId || rs.groupId === activeGroupId),
      nextRehearsal
    )
  );
  // Every service still to come: first this group's, then those of the leader's other groups
  const byGroup = useMemo(() => {
    const led = currentUser ? groupsLedBy(currentUser, groups) : [];
    const own = groups.filter((g) => g.id === activeGroupId);
    return [...own, ...led.filter((g) => g.id !== activeGroupId)].map((group) => ({
      group,
      options: agendaServices(services, group.id).filter((s) => !isServiceOver(s)),
    }));
  }, [currentUser, groups, services, activeGroupId]);
  const options = byGroup.flatMap((g) => g.options);
  const [serviceId, setServiceId] = useState(options[0]?.id || '');
  const [creating, setCreating] = useState(false);
  // A service added from here is chosen as soon as it appears
  const before = useRef<Set<string> | null>(null);
  useEffect(() => {
    const added = before.current && options.find((s) => !before.current?.has(s.id));
    if (!added) return;
    before.current = null;
    setServiceId(added.id);
  });
  const [ready, setReady] = useState<string[]>(() =>
    rehearsed.filter((rs) => !missingForSetlist(rs, songs)).map((rs) => rs.id)
  );
  const [keepRest, setKeepRest] = useState(false);
  const [notify, setNotify] = useState(true);
  const [saving, setSaving] = useState(false);
  const service = options.find((s) => s.id === serviceId);
  const laterCount = rehearsed.length - ready.length;

  return (
    <Sheet title="Armar la setlist" onClose={onClose} isForm>
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!service || saving) return;
          setSaving(true);
          try {
            const later = keepRest
              ? []
              : rehearsed.filter((rs) => !ready.includes(rs.id)).map((rs) => rs.id);
            if (await moveRehearsalToService(service, ready, later, notify)) {
              onClose();
              onDone?.(service);
            }
          } finally {
            setSaving(false);
          }
        }}
      >
        <div className="field">
          <label htmlFor="bs-service">¿Para qué servicio?</label>
          <select id="bs-service" value={serviceId} onChange={(e) => setServiceId(e.target.value)}>
            {byGroup.map(({ group, options: inGroup }) => (
              <optgroup key={group.id} label={group.name}>
                {inGroup.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.type === 'event' ? `${s.title}: ` : ''}
                    {formatLongDate(s.date)}, {s.time || '10:00'}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <button
            type="button"
            className="btn btn-sm btn-tinted"
            style={{ alignSelf: 'flex-start' }}
            onClick={() => {
              before.current = new Set(options.map((s) => s.id));
              setCreating(true);
            }}
          >
            <Plus size={18} /> Agregar otro servicio
          </button>
          {service && service.items.length > 0 && (
            <span className="muted">
              Ya tiene{' '}
              {service.items.length === 1 ? '1 canción' : `${service.items.length} canciones`}. Las
              del ensayo se agregan al final.
            </span>
          )}
        </div>

        <fieldset className="stack-sm" style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
          <legend style={{ fontWeight: 600, padding: 0, marginBottom: 8 }}>
            ¿Cuáles quedaron listas?
          </legend>
          <div className="list-group">
            {rehearsed.map((rs) => {
              const missing = missingForSetlist(rs, songs);
              return (
                <label key={rs.id} className="list-row" style={{ cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={ready.includes(rs.id)}
                    disabled={Boolean(missing)}
                    onChange={(e) =>
                      setReady(
                        e.target.checked ? [...ready, rs.id] : ready.filter((id) => id !== rs.id)
                      )
                    }
                    style={{ width: 24, height: 24, minHeight: 24, flexShrink: 0 }}
                  />
                  <span className="list-row-main">
                    <span className="list-row-title">{rs.title}</span>
                    <span className="list-row-sub" style={{ display: 'block' }}>
                      {missing ||
                        (rs.kind === 'new_song' ? 'Nueva, entra al repertorio' : rs.artist)}
                    </span>
                  </span>
                  <span className="key-badge" aria-label={`Tono ${rs.suggestedKey}`}>
                    {rs.suggestedKey}
                  </span>
                </label>
              );
            })}
          </div>
          {laterCount > 0 && (
            <div className="field">
              <label htmlFor="bs-rest">
                {laterCount === 1 ? 'La que no marcaste' : `Las ${laterCount} que no marcaste`}
              </label>
              <select
                id="bs-rest"
                value={keepRest ? 'keep' : 'later'}
                onChange={(e) => setKeepRest(e.target.value === 'keep')}
              >
                <option value="later">
                  {laterCount === 1 ? 'Queda' : 'Quedan'} para el próximo ensayo
                </option>
                <option value="keep">
                  {laterCount === 1 ? 'La paso' : 'Las paso'} después a otro servicio
                </option>
              </select>
            </div>
          )}
        </fieldset>

        <label className="row-wrap" style={{ cursor: 'pointer', flexWrap: 'nowrap' }}>
          <input
            type="checkbox"
            checked={notify}
            onChange={(e) => setNotify(e.target.checked)}
            style={{ width: 20, height: 20, minHeight: 20, flexShrink: 0 }}
          />
          <span>Avisar al equipo que la setlist está lista</span>
        </label>

        <BusyButton
          type="submit"
          className="btn btn-primary btn-block"
          disabled={!service || ready.length === 0}
          busy={saving}
          busyLabel="Guardando..."
        >
          {`Pasar ${ready.length === 1 ? '1 canción' : `${ready.length} canciones`}${
            service ? ` al ${formatDayName(service.date).toLowerCase()}` : ''
          }`}
        </BusyButton>
      </form>
      {creating && <NewServiceSheet onClose={() => setCreating(false)} />}
    </Sheet>
  );
}
