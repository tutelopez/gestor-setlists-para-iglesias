import { ChevronLeft, ChevronRight, History, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { formatMonthTitle } from '../lib/dates';
import { pastServices } from '../lib/history';
import { agendaServices, assignedRoles, isServiceOver, myAnswer, rolesOf } from '../lib/service';
import { unavailableFor, unavailableRoles } from '../lib/unavailability';
import type { ServicePlan } from '../types';
import { DateTile } from './DateTile';
import { HistoryView } from './HistoryView';
import { NewServiceSheet } from './NewServiceSheet';
import { RehearsalDetail } from './RehearsalDetail';
import { ServiceDetail } from './ServiceDetail';
import { ServicePlanner } from './ServicePlanner';
import type { OpenSong } from './SongRow';
import { UnavailableDatesRow } from './UnavailableDates';

type HistoryTarget = { kind: 'history'; query: string };

export type AgendaTarget =
  | { kind: 'service'; id: string; edit?: boolean; from?: HistoryTarget }
  | { kind: 'rehearsal' }
  | HistoryTarget;

interface ScheduleViewProps {
  target: AgendaTarget | null;
  onNavigate: (target: AgendaTarget | null) => void;
  onOpenSong: OpenSong;
}

/**
 * Agenda: one row per date. A row opens its own screen on phones and upright tablets,
 * and shows beside the list on a tablet held sideways.
 */
export function ScheduleView({ target, onNavigate, onOpenSong }: ScheduleViewProps) {
  const { currentUser, users, activeGroupId, services, unavailability, nextRehearsal, liveSessions } =
    useApp();
  const isAdmin = currentUser?.role === 'admin' || currentUser?.role === 'superadmin';
  const [creating, setCreating] = useState(false);

  const all = useMemo(() => agendaServices(services, activeGroupId), [services, activeGroupId]);
  const upcoming = all.filter((s) => !isServiceOver(s, new Date(), liveSessions));
  const past = pastServices(services, activeGroupId, new Date(), liveSessions);

  const asked = target?.kind === 'service' ? all.find((s) => s.id === target.id) : undefined;
  const isDetail = target?.kind === 'rehearsal' || target?.kind === 'history' || Boolean(asked);
  // The history a past service was opened from, to go back to it with the same search
  const cameFrom = target?.kind === 'service' ? target.from : undefined;
  // Sideways tablets always have room for a detail: the next service until one is chosen
  const shown = target && target.kind !== 'service' ? undefined : asked || upcoming[0];
  const [planning, setPlanning] = useState<ServicePlan | null>(
    () => (target?.kind === 'service' && target.edit && asked) || null
  );

  const months = new Map<string, (ServicePlan | 'rehearsal')[]>();
  const addTo = (iso: string, entry: ServicePlan | 'rehearsal') => {
    const month = formatMonthTitle(iso);
    months.set(month, [...(months.get(month) || []), entry]);
  };
  const before = upcoming.filter((s) => s.date < nextRehearsal.date);
  before.forEach((s) => addTo(s.date, s));
  addTo(nextRehearsal.date, 'rehearsal');
  upcoming.slice(before.length).forEach((s) => addTo(s.date, s));

  const summary = (service: ServicePlan) => {
    const roles = assignedRoles(service);
    if (service.items.length === 0 && roles.length === 0) return 'Sin preparar';
    const confirmed = roles.filter((r) => service.crewConfirmations?.[r] === 'confirmed').length;
    const count = service.items.length;
    return [
      count === 0 ? 'sin canciones' : count === 1 ? '1 canción' : `${count} canciones`,
      roles.length > 0 && `confirmaron ${confirmed} de ${roles.length}`,
    ]
      .filter(Boolean)
      .join(', ');
  };

  const serviceRow = (service: ServicePlan) => {
    const mustAnswer =
      Boolean(service.updatedAt) &&
      rolesOf(service, currentUser, users).length > 0 &&
      myAnswer(service, rolesOf(service, currentUser, users)) === 'pending';
    const absent = isAdmin ? unavailableFor(service, unavailability, users) : [];
    const mustReplace = unavailableRoles(service, absent, users).length > 0;
    return (
      <button
        key={service.id}
        type="button"
        className={`list-row ${shown?.id === service.id ? 'selected' : ''}`}
        onClick={() => onNavigate({ kind: 'service', id: service.id })}
      >
        <DateTile date={service.date} next={service.id === upcoming[0]?.id} />
        <span className="list-row-main">
          <span className="list-row-title">{service.title || 'Culto Dominical'}</span>
          <span className="list-row-sub" style={{ display: 'block' }}>
            {service.time || '10:00'} hs, {summary(service).toLowerCase()}
          </span>
          {mustAnswer && (
            <span className="pill pill-warn" style={{ marginTop: 6 }}>
              Falta tu respuesta
            </span>
          )}
          {absent.length > 0 && (
            <span className={`pill ${mustReplace ? 'pill-warn' : ''}`} style={{ marginTop: 6 }}>
              {absent.length === 1 ? `${absent[0].name} no puede` : `${absent.length} no pueden`}
              {mustReplace && ', falta reemplazo'}
            </span>
          )}
        </span>
        <ChevronRight size={20} className="muted" />
      </button>
    );
  };

  return (
    <div className={`split ${isDetail ? 'has-detail' : ''}`}>
      <div className="split-list stack">
        <div className="row-between">
          <h1>Agenda</h1>
          {isAdmin && (
            <button type="button" className="fab no-print" onClick={() => setCreating(true)}>
              <Plus size={22} /> Agregar
            </button>
          )}
        </div>

        <UnavailableDatesRow />

        {Array.from(months, ([month, entries]) => (
          <section key={month} className="stack-sm">
            <h2>{month}</h2>
            <div className="list-group">
              {entries.map((entry) =>
                entry === 'rehearsal' ? (
                  <button
                    key="rehearsal"
                    type="button"
                    className={`list-row ${target?.kind === 'rehearsal' ? 'selected' : ''}`}
                    onClick={() => onNavigate({ kind: 'rehearsal' })}
                  >
                    <DateTile date={nextRehearsal.date} />
                    <span className="list-row-main">
                      <span className="list-row-title">Ensayo</span>
                      <span className="list-row-sub" style={{ display: 'block' }}>
                        {nextRehearsal.time} hs
                        {nextRehearsal.isOverridden ? ', cambio por única vez' : ''}
                      </span>
                    </span>
                    <ChevronRight size={20} className="muted" />
                  </button>
                ) : (
                  serviceRow(entry)
                )
              )}
            </div>
          </section>
        ))}

        {past.length > 0 && (
          <div className="list-group">
            <button
              type="button"
              className={`list-row ${target?.kind === 'history' || cameFrom ? 'selected' : ''}`}
              onClick={() => onNavigate({ kind: 'history', query: '' })}
            >
              <span className="row-icon">
                <History size={20} />
              </span>
              <span className="list-row-main">
                <span className="list-row-title">Historial</span>
                <span className="list-row-sub" style={{ display: 'block' }}>
                  Lo que tocamos en{' '}
                  {past.length === 1 ? '1 servicio anterior' : `${past.length} servicios anteriores`}
                </span>
              </span>
              <ChevronRight size={20} className="muted" />
            </button>
          </div>
        )}
      </div>

      <div className="split-detail stack">
        <button
          type="button"
          className={`back-btn no-print ${cameFrom ? 'always' : ''}`}
          onClick={() => onNavigate(cameFrom || null)}
        >
          <ChevronLeft size={22} /> {cameFrom ? 'Historial' : 'Agenda'}
        </button>
        {target?.kind === 'rehearsal' ? (
          <RehearsalDetail
            onOpenSong={onOpenSong}
            onOpenService={(id) => onNavigate({ kind: 'service', id })}
          />
        ) : target?.kind === 'history' ? (
          <HistoryView
            query={target.query}
            onSearch={(query) => onNavigate({ kind: 'history', query })}
            onOpenService={(id) => onNavigate({ kind: 'service', id, from: target })}
            onOpenSong={onOpenSong}
          />
        ) : (
          shown && (
            <ServiceDetail
              key={shown.id}
              service={shown}
              onOpenSong={onOpenSong}
              onEdit={() => setPlanning(shown)}
              onDeleted={() => onNavigate(cameFrom || null)}
            />
          )
        )}
      </div>

      {creating && <NewServiceSheet onClose={() => setCreating(false)} />}
      {planning && <ServicePlanner plan={planning} onClose={() => setPlanning(null)} />}
    </div>
  );
}
