import { Check } from 'lucide-react';
import { useState } from 'react';
import { useApp } from '../context/AppContext';
import { myAnswer } from '../lib/service';
import type { ServicePlan } from '../types';

interface ServiceAnswerProps {
  service: ServicePlan;
  roles: string[];
  onHero?: boolean;
}

/** "¿Puedes estar?" for the person's own roles in a service. */
export function ServiceAnswer({ service, roles, onHero = false }: ServiceAnswerProps) {
  const { toggleCrewConfirmation } = useApp();
  const [changing, setChanging] = useState(false);
  const answer = myAnswer(service, roles);
  const soft = onHero ? 'btn-hero-soft' : 'btn-tinted';

  if (roles.length === 0) return null;

  if (answer !== 'pending' && !changing) {
    return (
      <div className="row-between" style={{ flexWrap: 'nowrap' }}>
        <strong>{answer === 'confirmed' ? 'Confirmaste que vas' : 'Avisaste que no puedes'}</strong>
        <button type="button" className={`btn btn-sm ${soft}`} onClick={() => setChanging(true)}>
          Cambiar
        </button>
      </div>
    );
  }

  const reply = (status: 'confirmed' | 'declined') => {
    setChanging(false);
    if (status !== answer) void toggleCrewConfirmation(service.id, roles, status);
  };

  return (
    <div className="stack-sm">
      <strong>¿Puedes estar?</strong>
      <div className="answers">
        <button
          type="button"
          className={`btn ${onHero ? 'btn-hero' : 'btn-ink'}`}
          onClick={() => reply('confirmed')}
        >
          <Check size={20} /> Sí, voy
        </button>
        <button type="button" className={`btn ${soft}`} onClick={() => reply('declined')}>
          No puedo
        </button>
      </div>
    </div>
  );
}
