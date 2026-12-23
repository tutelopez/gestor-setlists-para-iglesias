import { Check, UserX } from 'lucide-react';
import { useState } from 'react';
import { useApp } from '../context/AppContext';
import { CREW_ROLES, type UserProfile, type UserRole } from '../types';
import { Sheet } from './Sheet';

const INSTRUMENTS: string[] = [...CREW_ROLES, 'Dirección / Líder'];

/** Sheet to change someone's instrument, groups and role, or to take away their access. */
export function MemberSheet({ member, onClose }: { member: UserProfile; onClose: () => void }) {
  const { currentUser, groups, updateMember, removeMemberAccess } = useApp();
  const [instrument, setInstrument] = useState(member.instrument || '');
  const [groupIds, setGroupIds] = useState(() =>
    member.groupIds.filter((id) => groups.some((g) => g.id === id))
  );
  const [role, setRole] = useState<UserRole>(member.role);
  const [saving, setSaving] = useState(false);

  const instruments =
    member.instrument && !INSTRUMENTS.includes(member.instrument)
      ? [member.instrument, ...INSTRUMENTS]
      : INSTRUMENTS;

  const run = async (action: () => Promise<boolean>) => {
    setSaving(true);
    const done = await action();
    setSaving(false);
    if (done) onClose();
  };

  return (
    <Sheet title={member.displayName} onClose={onClose} isForm>
      <p className="muted" style={{ margin: 0, fontSize: '0.9rem', overflowWrap: 'anywhere' }}>
        {member.email}
      </p>
      <form
        className="stack-sm"
        onSubmit={(e) => {
          e.preventDefault();
          void run(() =>
            updateMember(member.uid, {
              groupIds,
              ...(instrument !== (member.instrument || '') && { instrument }),
              ...(role !== member.role && { role }),
            })
          );
        }}
      >
        <div className="field">
          <label htmlFor="member-inst">Instrumento o voz</label>
          <select
            id="member-inst"
            value={instrument}
            onChange={(e) => setInstrument(e.target.value)}
          >
            {!member.instrument && <option value="">Sin elegir</option>}
            {instruments.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>

        <div className="field" role="group" aria-labelledby="member-groups-label">
          <span id="member-groups-label" style={{ fontWeight: 600 }}>
            Grupos
          </span>
          <div className="row-wrap" style={{ gap: 8 }}>
            {groups.map((g) => {
              const inGroup = groupIds.includes(g.id);
              return (
                <button
                  key={g.id}
                  type="button"
                  className={`chip tinted ${inGroup ? 'active' : ''}`}
                  aria-pressed={inGroup}
                  onClick={() =>
                    setGroupIds(
                      inGroup ? groupIds.filter((id) => id !== g.id) : [...groupIds, g.id]
                    )
                  }
                >
                  {inGroup && <Check size={16} />} {g.name}
                </button>
              );
            })}
          </div>
          {groupIds.length === 0 && (
            <span className="muted" style={{ fontSize: '0.9rem' }}>
              Elige al menos un grupo. Para que no use más la app, quítale el acceso.
            </span>
          )}
        </div>

        {currentUser?.role === 'superadmin' && (
          <div className="field">
            <label htmlFor="member-role">Rol</label>
            <select
              id="member-role"
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
            >
              <option value="musician">Músico</option>
              <option value="admin">Líder</option>
              <option value="superadmin">Superadmin</option>
            </select>
          </div>
        )}

        <button
          type="submit"
          className="btn btn-primary btn-block"
          disabled={saving || groupIds.length === 0}
        >
          {saving ? 'Guardando...' : 'Guardar'}
        </button>
      </form>
      <button
        type="button"
        className="btn btn-danger btn-block"
        disabled={saving}
        onClick={() => {
          if (
            window.confirm(
              `¿Quitar el acceso a ${member.displayName}? Podrás devolvérselo. Si está en un servicio, cámbialo en Agenda.`
            )
          ) {
            void run(() => removeMemberAccess(member.uid));
          }
        }}
      >
        <UserX size={16} /> Quitar el acceso
      </button>
    </Sheet>
  );
}
