import { Check, ChevronDown, ChevronUp } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { isInCrew, membersForRole, toggleInCrew } from '../lib/crew';
import type { UnavailablePerson } from '../lib/unavailability';
import type { UserProfile } from '../types';

/** Who takes a role in a service: members of the group to tap, or any name typed. */
export function CrewField({
  role,
  value,
  onChange,
  team,
  absent,
  cannot,
}: {
  role: string;
  value: string;
  onChange: (value: string) => void;
  team: UserProfile[];
  /** Members who marked that they can't make it that day. */
  absent: UnavailablePerson[];
  /** Those of them who are written in this field. */
  cannot: UnavailablePerson[];
}) {
  const id = useId();
  const [showAll, setShowAll] = useState(false);
  const { players, others } = useMemo(() => membersForRole(role, team), [role, team]);
  // Someone chosen from the rest of the group stays in view when it is closed
  const shown = [...players, ...others.filter((m) => showAll || isInCrew(value, m, team))];

  return (
    <div className="field" role="group" aria-labelledby={`${id}-label`}>
      <label id={`${id}-label`} htmlFor={id}>
        {role}
      </label>
      {team.length > 0 && (
        <div className="row-wrap" style={{ gap: 8 }}>
          {shown.map((member) => {
            const active = isInCrew(value, member, team);
            return (
              <button
                key={member.uid}
                type="button"
                className={`chip tinted crew-chip ${active ? 'active' : ''}`}
                aria-pressed={active}
                onClick={() => onChange(toggleInCrew(value, member, team))}
              >
                {active && <Check size={16} />} {member.displayName}
                {absent.some((p) => p.uid === member.uid) && ' (no puede)'}
              </button>
            );
          })}
          {others.length > 0 && (
            <button
              type="button"
              className="chip crew-more"
              aria-expanded={showAll}
              onClick={() => setShowAll(!showAll)}
            >
              {showAll ? 'Ver menos' : players.length > 0 ? 'Otros' : 'Elegir del grupo'}{' '}
              {showAll ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>
          )}
        </div>
      )}
      <input
        id={id}
        type="text"
        value={value}
        placeholder={team.length > 0 ? 'O escribe un nombre' : 'Nombre'}
        onChange={(e) => onChange(e.target.value)}
      />
      {cannot.length > 0 && (
        <span className="field-warn" role="status">
          {cannot.map((p) => p.name).join(' y ')} no {cannot.length > 1 ? 'pueden' : 'puede'} ese
          día
        </span>
      )}
    </div>
  );
}
