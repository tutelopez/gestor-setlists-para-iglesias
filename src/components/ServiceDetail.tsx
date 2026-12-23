import { Bell, BookOpen, Check, CheckCircle2, CircleHelp, Edit3, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { useApp } from '../context/AppContext';
import { BusyButton } from './Busy';
import { formatDayName, formatLongDate, toISODate } from '../lib/dates';
import { assignedRoles, countdownLabel, isServiceOver, rolesOf } from '../lib/service';
import { unavailableFor, unavailableNamed } from '../lib/unavailability';
import { leadsToReplace } from '../lib/vocals';
import type { ServicePlan } from '../types';
import { LeadReplacementRows } from './LeadReplacements';
import { ServiceAnswer } from './ServiceAnswer';
import { ActionSheet } from './Sheet';
import { WhatsAppShare } from './WhatsAppShare';
import { openFromSetlist, SetlistCard, type OpenSong } from './SongRow';

const STATUS = {
  confirmed: { label: 'Confirmó', className: 'pill-ok' },
  declined: { label: 'No puede', className: 'pill-danger' },
  pending: { label: 'Sin responder', className: '' },
};

interface ServiceDetailProps {
  service: ServicePlan;
  onOpenSong: OpenSong;
  onEdit: () => void;
  onDeleted: () => void;
}

/** Everything about one service: songs, team, and the leader's actions. */
export function ServiceDetail({ service, onOpenSong, onEdit, onDeleted }: ServiceDetailProps) {
  const {
    currentUser,
    users,
    songs,
    unavailability,
    toggleCrewConfirmation,
    nudgeUnconfirmedCrew,
    recordServicePlayed,
    deleteServicePlan,
  } = useApp();
  const [roleToEdit, setRoleToEdit] = useState<string | null>(null);

  const isAdmin = currentUser?.role === 'admin' || currentUser?.role === 'superadmin';
  const isSaved = Boolean(service.updatedAt);
  const isOver = isServiceOver(service);
  const roles = assignedRoles(service);
  const statusOf = (role: string) => service.crewConfirmations?.[role] || 'pending';
  const confirmed = roles.filter((r) => statusOf(r) === 'confirmed').length;
  const absent = isAdmin && !isOver ? unavailableFor(service, unavailability, users) : [];
  const absentIn = (role: string) =>
    statusOf(role) === 'pending'
      ? unavailableNamed(service.crew[role], absent, users, service.groupId)
      : [];
  const myRoles = rolesOf(service, currentUser, users);
  const day = (iso: string) => formatLongDate(iso).replace(',', '');
  const dateText = service.endDate
    ? `${day(service.date)} al ${day(service.endDate).toLowerCase()}`
    : day(service.date);
  const hasSongs = service.items.length > 0;

  return (
    <div className="stack">
      <header className="row-between" style={{ alignItems: 'flex-start' }}>
        <div style={{ flex: '1 1 240px' }}>
          <h1>{service.type === 'event' ? service.title : dateText}</h1>
          <p className="muted" style={{ margin: '6px 0 0', fontSize: '1.0625rem' }}>
            {service.type === 'event' ? `${dateText}, ` : ''}
            {service.time || '10:00'} hs{isOver ? '' : `. ${countdownLabel(service)}`}
          </p>
          {service.type !== 'event' && service.title && service.title !== 'Culto Dominical' && (
            <p style={{ margin: '8px 0 0' }}>{service.title}</p>
          )}
          {service.notes && <p style={{ margin: '8px 0 0' }}>{service.notes}</p>}
        </div>
        <div className="row-wrap no-print">
          {isSaved && !hasSongs && (
            <WhatsAppShare service={service} className="btn btn-tinted on-bg" />
          )}
          {isAdmin && (
            <button type="button" className="btn btn-tinted on-bg" onClick={onEdit}>
              <Edit3 size={18} /> {hasSongs || roles.length > 0 ? 'Editar' : 'Preparar'}
            </button>
          )}
          {hasSongs && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => openFromSetlist(service, 0, songs, onOpenSong)}
            >
              <BookOpen size={20} /> Abrir el atril
            </button>
          )}
        </div>
      </header>

      {isSaved && !isOver && myRoles.length > 0 && (
        <section className="surface-panel">
          <ServiceAnswer key={service.id} service={service} roles={myRoles} />
        </section>
      )}

      {isAdmin && !isOver && leadsToReplace(service, songs).length > 0 && (
        <section className="list-group">
          <LeadReplacementRows service={service} />
        </section>
      )}

      <div className="columns">
        <div className="stack">
          {hasSongs ? (
            <SetlistCard service={service} title="Canciones" onOpenSong={onOpenSong} />
          ) : (
            <section className="surface-panel stack-sm">
              <h2>Canciones</h2>
              <p className="muted" style={{ margin: 0 }}>
                Todavía no están definidas.
              </p>
            </section>
          )}
        </div>

        <div className="stack">
          {roles.length > 0 ? (
            <section className="list-group">
              <div className="list-head">
                <h2>Equipo</h2>
                <span className="muted" style={{ paddingRight: 8 }}>
                  {confirmed} de {roles.length} confirmaron
                </span>
              </div>
              {roles.map((role) => (
                <button
                  key={role}
                  type="button"
                  className="list-row"
                  disabled={!isSaved}
                  onClick={() => setRoleToEdit(role)}
                >
                  <span className="list-row-main">
                    <span className="list-row-title">{service.crew[role]}</span>
                    <span className="list-row-sub" style={{ display: 'block' }}>
                      {role}
                    </span>
                  </span>
                  {absentIn(role).length > 0 ? (
                    <span className="pill pill-warn">No puede ese día</span>
                  ) : (
                    <span className={`pill ${STATUS[statusOf(role)].className}`}>
                      {STATUS[statusOf(role)].label}
                    </span>
                  )}
                </button>
              ))}
              {isAdmin && isSaved && !isOver && roles.some((r) => statusOf(r) === 'pending') && (
                <div style={{ padding: 12 }}>
                  <BusyButton
                    className="btn btn-sm btn-tinted btn-block"
                    icon={<Bell size={18} />}
                    busyLabel="Enviando..."
                    onClick={() => nudgeUnconfirmedCrew(service.id)}
                  >
                    Recordar a quienes faltan
                  </BusyButton>
                </div>
              )}
            </section>
          ) : (
            <section className="surface-panel stack-sm">
              <h2>Equipo</h2>
              <p className="muted" style={{ margin: 0 }}>
                Todavía no hay nadie asignado.
              </p>
            </section>
          )}

          {absent.length > 0 && (
            <section className="list-group">
              <div className="list-head">
                <h2>No pueden ese día</h2>
              </div>
              {absent.map((p) => (
                <div key={p.uid} className="list-row">
                  <div className="list-row-main">
                    <div className="list-row-title">{p.name}</div>
                    {(p.instrument || p.reason) && (
                      <div className="list-row-sub">
                        {[p.instrument, p.reason].filter(Boolean).join('. ')}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </section>
          )}
        </div>
      </div>

      {isAdmin && isSaved && (
        <div className="row-wrap no-print">
          {hasSongs && service.date <= toISODate(new Date()) && (
            <BusyButton
              className="btn btn-sm btn-tinted on-bg"
              icon={<CheckCircle2 size={18} />}
              onClick={() => recordServicePlayed(service.id)}
            >
              Marcar canciones como tocadas
            </BusyButton>
          )}
          <BusyButton
            className="btn btn-sm btn-danger"
            icon={<Trash2 size={18} />}
            onClick={async () => {
              if (
                !window.confirm(`¿Eliminar "${service.title}" del ${formatDayName(service.date)}?`)
              ) {
                return;
              }
              await deleteServicePlan(service.id);
              onDeleted();
            }}
          >
            Eliminar servicio
          </BusyButton>
        </div>
      )}

      {roleToEdit && (
        <ActionSheet
          title={`${service.crew[roleToEdit]}, ${roleToEdit.toLowerCase()}`}
          onClose={() => setRoleToEdit(null)}
          actions={[
            {
              icon: Check,
              title: 'Confirmó',
              run: () => toggleCrewConfirmation(service.id, roleToEdit, 'confirmed'),
            },
            {
              icon: X,
              title: 'No puede',
              run: () => toggleCrewConfirmation(service.id, roleToEdit, 'declined'),
            },
            {
              icon: CircleHelp,
              title: 'Sin responder',
              run: () => toggleCrewConfirmation(service.id, roleToEdit, 'pending'),
            },
          ]}
        />
      )}
    </div>
  );
}
