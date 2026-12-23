import { Mic2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { BusyButton } from './Busy';
import { leadsToReplace } from '../lib/vocals';
import type { ServicePlan } from '../types';

/** For the leader: songs whose singer can't make it, with a one-tap replacement. */
export function LeadReplacementRows({ service }: { service: ServicePlan }) {
  const { currentUser, songs, replaceLeadVocal } = useApp();
  const isAdmin = currentUser?.role === 'admin' || currentUser?.role === 'superadmin';
  const pending = isAdmin ? leadsToReplace(service, songs) : [];

  return pending.map(({ index, song, leadVocal, options }) => (
    <div key={`${song.id}-${index}`} className="list-row" style={{ flexWrap: 'wrap' }}>
      <div className="list-row-main" style={{ flexBasis: 160 }}>
        <div className="list-row-title">Falta voz en {song.title}</div>
        <div className="list-row-sub">
          {leadVocal} no puede ese día.
          {options.length === 0 &&
            ' Nadie más la tiene cargada: elige otra voz al preparar el servicio.'}
        </div>
      </div>
      {options.map((v) => (
        <BusyButton
          key={v.name}
          className="btn btn-sm btn-ink"
          aria-label={`${v.name} canta ${song.title} en ${v.key}`}
          icon={<Mic2 size={15} />}
          onClick={() => replaceLeadVocal(service.id, index, v.name)}
        >
          {v.name} en {v.key}
        </BusyButton>
      ))}
    </div>
  ));
}
