import { Check, UserX } from 'lucide-react';
import { useState } from 'react';
import { useApp } from '../context/AppContext';
import { BusyButton } from './Busy';
import type { UserProfile, UserRole } from '../types';
import { RolePicker } from './RolePicker';
import { Sheet } from './Sheet';

const ROLES: { value: UserRole; label: string; detail: string }[] = [
  {
    value: 'musician',
    label: 'Músico',
    detail: 'Ve los servicios y las canciones, responde si puede ir y propone.',
  },
  {
    value: 'admin',
    label: 'Líder',
    detail: 'Prepara los servicios, edita las canciones y maneja al equipo.',
  },
  {
    value: 'superadmin',
    label: 'Superadmin',
    detail: 'Puede todo, también cambiar el rol de los demás, incluido el tuyo.',
  },
];

/** Sheet to change someone's instruments and voices, groups and role, or to take away their access. */
export function MemberSheet({ member, onClose }: { member: UserProfile; onClose: () => void }) {
  const { currentUser, groups, updateMember, removeMemberAccess } = useApp();
  const [instrument, setInstrument] = useState(member.instrument || '');
  const [groupIds, setGroupIds] = useState(() =>
    member.groupIds.filter((id) => groups.some((g) => g.id === id))
  );
  const [role, setRole] = useState<UserRole>(member.role);
  const [saving, setSaving] = useState(false);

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
        {currentUser?.role === 'superadmin' && (
          <div className="field" role="group" aria-labelledby="member-role-label">
            <span id="member-role-label" style={{ fontWeight: 600 }}>
              Rol en la app
            </span>
            <div className="row-wrap" style={{ gap: 8 }}>
              {ROLES.map(({ value, label }) => (
                <button
                  key={value}
                  type="button"
                  className={`chip tinted ${role === value ? 'active' : ''}`}
                  aria-pressed={role === value}
                  onClick={() => setRole(value)}
                >
                  {role === value && <Check size={16} />} {label}
                </button>
              ))}
            </div>
            <span className="muted" style={{ fontSize: '0.9rem' }}>
              {ROLES.find(({ value }) => value === role)?.detail}
            </span>
          </div>
        )}

        <RolePicker value={instrument} onChange={setInstrument} />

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

        <BusyButton
          type="submit"
          className="btn btn-primary btn-block"
          disabled={groupIds.length === 0 || Boolean(member.instrument && !instrument)}
          busy={saving}
          busyLabel="Guardando..."
        >
          Guardar
        </BusyButton>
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
