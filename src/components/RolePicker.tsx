import { Check } from 'lucide-react';
import { useId, useState } from 'react';
import { MAX_INSTRUMENT_LENGTH, MEMBER_ROLES, parseRoles, toggleRole } from '../lib/roles';

/** Choice of everything a member does in the team; `value` is their `instrument`. */
export function RolePicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (instrument: string) => void;
}) {
  const id = useId();
  const chosen = parseRoles(value);
  // A role from before that is not in the list can still be kept or removed
  const [older] = useState(() => chosen.filter((role) => !MEMBER_ROLES.includes(role)));

  return (
    <div className="field" role="group" aria-labelledby={id}>
      <span id={id} style={{ fontWeight: 600 }}>
        Instrumentos, voces y multimedia
      </span>
      <span className="muted" style={{ fontSize: '0.9rem' }}>
        Elige todos los que correspondan.
      </span>
      <div className="row-wrap" style={{ gap: 8 }}>
        {[...older, ...MEMBER_ROLES].map((role) => {
          const active = chosen.includes(role);
          const next = toggleRole(value, role);
          return (
            <button
              key={role}
              type="button"
              className={`chip tinted ${active ? 'active' : ''}`}
              aria-pressed={active}
              disabled={!active && next.length > MAX_INSTRUMENT_LENGTH}
              onClick={() => onChange(next)}
            >
              {active && <Check size={16} />} {role}
            </button>
          );
        })}
      </div>
    </div>
  );
}
