import { Mic2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { leadsToReplace } from '../lib/vocals';
import type { ServicePlan } from '../types';

/** For the leader: songs whose singer can't make it, with a one-tap replacement. */
export function LeadReplacements({ service }: { service: ServicePlan }) {
  const { currentUser, songs, replaceLeadVocal } = useApp();
  const isAdmin = currentUser?.role === 'admin' || currentUser?.role === 'superadmin';
  const pending = isAdmin ? leadsToReplace(service, songs) : [];
  if (pending.length === 0) return null;

  return (
    <section className="surface-tinted stack-sm no-print" aria-label="Canciones sin voz principal">
      <strong style={{ fontSize: '0.9rem' }}>
        {pending.length === 1 ? 'Falta voz para 1 canción' : `Falta voz para ${pending.length} canciones`}
      </strong>
      {pending.map(({ index, song, leadVocal, options }) => (
        <div key={`${song.id}-${index}`} className="stack-sm" style={{ gap: 6 }}>
          <div style={{ fontSize: '0.88rem' }}>
            <strong>{song.title}</strong> <span className="muted">· {leadVocal} no puede</span>
          </div>
          {options.length > 0 ? (
            <div className="row-wrap" style={{ gap: 6 }}>
              {options.map((v) => (
                <button
                  key={v.name}
                  type="button"
                  className="btn btn-sm btn-primary"
                  aria-label={`${v.name} canta ${song.title} en ${v.key}`}
                  onClick={() => void replaceLeadVocal(service.id, index, v.name)}
                >
                  <Mic2 size={13} /> {v.name} en {v.key}
                </button>
              ))}
            </div>
          ) : (
            <span className="muted" style={{ fontSize: '0.82rem' }}>
              Nadie más la tiene cargada. Elige otra voz en Planificar.
            </span>
          )}
        </div>
      ))}
    </section>
  );
}
