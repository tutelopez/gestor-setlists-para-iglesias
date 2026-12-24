import { Check, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useApp } from '../context/AppContext';
import { membersOf } from '../lib/members';
import { isServiceOver } from '../lib/service';
import type { WorshipGroup } from '../types';
import { BusyButton } from './Busy';
import { Sheet } from './Sheet';

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Sheet to delete a group. If it has services, the leader first chooses what happens to them. */
export function DeleteGroupSheet({ group, onClose }: { group: WorshipGroup; onClose: () => void }) {
  const { groups, users, services, rehearsalSongs, offline, deleteGroup } = useApp();
  const others = groups.filter((g) => g.id !== group.id);
  const [choice, setChoice] = useState<'move' | 'delete' | null>(null);
  const [targetId, setTargetId] = useState(others[0]?.id || '');
  const [deleting, setDeleting] = useState(false);

  const own = services.filter((s) => s.groupId === group.id);
  const past = own.filter((s) => isServiceOver(s)).length;
  const next = own.length - past;
  const target = others.find((g) => g.id === targetId);
  const leftOut = membersOf(users, group.id).filter(
    (u) => !others.some((g) => u.groupIds.includes(g.id))
  ).length;
  const inRehearsal = rehearsalSongs.filter(
    (s) => s.groupId === group.id && (s.status === 'proposed' || s.status === 'studying')
  ).length;

  const ready = own.length === 0 || choice === 'delete' || (choice === 'move' && Boolean(target));

  return (
    <Sheet title={`Eliminar ${group.name}`} onClose={onClose} isForm>
      {own.length > 0 && (
        <div className="field" role="group" aria-labelledby="group-services-label">
          <span id="group-services-label" style={{ fontWeight: 600 }}>
            Tiene {count(own.length, 'servicio', 'servicios')} (
            {[
              next > 0 && count(next, 'próximo', 'próximos'),
              past > 0 && count(past, 'pasado', 'pasados'),
            ]
              .filter(Boolean)
              .join(' y ')}
            ). ¿Qué hacemos con {own.length === 1 ? 'él' : 'ellos'}?
          </span>
          <div className="row-wrap" style={{ gap: 8 }}>
            {(
              [
                ['move', 'Pasar a otro grupo'],
                ['delete', 'Eliminar también'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                className={`chip tinted ${choice === value ? 'active' : ''}`}
                aria-pressed={choice === value}
                disabled={deleting}
                onClick={() => setChoice(value)}
              >
                {choice === value && <Check size={16} />} {label}
              </button>
            ))}
          </div>
        </div>
      )}
      {own.length > 0 && choice === 'move' && (
        <div className="field">
          <label htmlFor="group-services-target">Grupo que los recibe</label>
          <select
            id="group-services-target"
            value={targetId}
            disabled={deleting}
            onChange={(e) => setTargetId(e.target.value)}
          >
            {others.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </div>
      )}

      <ul className="muted" style={{ margin: 0, paddingLeft: 20, fontSize: '0.9rem' }}>
        <li>El repertorio no cambia. El horario de ensayo de este grupo se borra.</li>
        {inRehearsal > 0 && (
          <li>
            {count(inRehearsal, 'canción propuesta o en ensayo deja', 'canciones propuestas o en ensayo dejan')}{' '}
            de verse.
          </li>
        )}
        {leftOut > 0 && (
          <li>
            {count(leftOut, 'integrante queda', 'integrantes quedan')} sin grupo. Puedes{' '}
            {leftOut === 1 ? 'sumarlo' : 'sumarlos'} a otro desde Equipo y solicitudes.
          </li>
        )}
        <li>No se puede deshacer.</li>
      </ul>

      {offline && (
        <p role="status" style={{ margin: 0, fontSize: '0.9rem' }}>
          Necesitas conexión para eliminar un grupo.
        </p>
      )}
      <BusyButton
        className="btn btn-danger btn-block"
        icon={<Trash2 size={16} />}
        disabled={!ready || offline}
        busy={deleting}
        busyLabel="Eliminando..."
        onClick={async () => {
          setDeleting(true);
          const done = await deleteGroup(group.id, choice === 'move' ? targetId : undefined);
          setDeleting(false);
          if (done) onClose();
        }}
      >
        {own.length > 0 && choice === 'delete'
          ? `Eliminar el grupo y ${count(own.length, 'servicio', 'servicios')}`
          : own.length > 0 && choice === 'move'
            ? 'Pasar los servicios y eliminar el grupo'
            : 'Eliminar grupo'}
      </BusyButton>
    </Sheet>
  );
}
