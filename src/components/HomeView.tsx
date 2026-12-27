import { BookOpen, Check, ChevronRight, Edit3, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { BusyButton } from './Busy';
import { formatDayName, toISODate } from '../lib/dates';
import { formatPastDate, pastServices, playedSongs } from '../lib/history';
import {
  agendaServices,
  assignedRoles,
  countdownLabel,
  describeRoles,
  isServiceOver,
  myAnswer,
  rolesOf,
} from '../lib/service';
import { leadsToReplace } from '../lib/vocals';
import { DateTile } from './DateTile';
import { PlayedSongRows } from './HistoryView';
import { LeadReplacementRows } from './LeadReplacements';
import { RehearsalCard } from './RehearsalCard';
import { ServiceAnswer } from './ServiceAnswer';
import { ClosingButtons } from './ServiceClosing';
import { openFromSetlist, SetlistCard, type OpenSong } from './SongRow';
import { isForNextRehearsal, isLeftFromLastRehearsal } from '../lib/rehearsal';
import { openStudySong } from '../lib/studySong';

interface HomeViewProps {
  onOpenSong: OpenSong;
  onOpenService: (serviceId: string, edit?: boolean) => void;
  onOpenHistory: () => void;
  onOpenRehearsal: () => void;
  onOpenNewSongs: () => void;
  onOpenTeam: () => void;
}

/** What comes next, first: the upcoming service, the rehearsal, and what needs an answer. */
export function HomeView({
  onOpenSong,
  onOpenService,
  onOpenHistory,
  onOpenRehearsal,
  onOpenNewSongs,
  onOpenTeam,
}: HomeViewProps) {
  const {
    currentUser,
    users,
    activeGroupId,
    services,
    songs,
    songProposals,
    nextRehearsal,
    rehearsalSongs,
    songEdits,
    liveSessions,
    toggleRehearsalSongStudied,
    approveUser,
    seedInitialChurchData,
  } = useApp();

  // Keeps the countdown, and the switch to service day, up to date while the app stays open
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const isSuperadmin = currentUser?.role === 'superadmin';
  const isAdmin = isSuperadmin || currentUser?.role === 'admin';

  const upcoming = agendaServices(services, activeGroupId, now).filter(
    (s) => !isServiceOver(s, now, liveSessions)
  );
  const service = upcoming[0];
  const isToday = service.date <= toISODate(now);
  const hasSongs = service.items.length > 0;
  // On the day of a service, only that service matters
  const last = isToday
    ? undefined
    : pastServices(services, activeGroupId, now, liveSessions)
        .map((s) => ({ service: s, played: playedSongs(s, songs) }))
        .find((s) => s.played.length > 0);
  const events = upcoming.filter((s) => s.type === 'event' && s.id !== service.id).slice(0, 3);

  const myRoles = rolesOf(service, currentUser, users);
  const crewRoles = assignedRoles(service);
  const answered = (status: string) =>
    crewRoles.filter((r) => service.crewConfirmations?.[r] === status).length;
  const confirmed = answered('confirmed');
  const unanswered = crewRoles.length - confirmed - answered('declined');

  const inGroup = (item: { groupId: string }) => !activeGroupId || item.groupId === activeGroupId;
  const pendingProposals = songProposals.filter(
    (p) => inGroup(p) && p.status === 'proposed'
  ).length;
  const rehearsed = rehearsalSongs.filter(
    (rs) => inGroup(rs) && isLeftFromLastRehearsal(rs, nextRehearsal, now)
  ).length;
  const pendingEdits = songEdits.filter((e) => inGroup(e) && e.status === 'pending').length;
  const pendingUsers = isAdmin ? users.filter((u) => u.status === 'pending') : [];
  const studySongs = rehearsalSongs.filter(
    (rs) => inGroup(rs) && isForNextRehearsal(rs, nextRehearsal) && rs.kind === 'new_song'
  );

  const askLeader = isAdmin && myRoles.length > 0 && myAnswer(service, myRoles) === 'pending';
  const hasTasks =
    isAdmin &&
    (askLeader ||
      pendingUsers.length > 0 ||
      pendingProposals > 0 ||
      rehearsed > 0 ||
      pendingEdits > 0 ||
      unanswered > 0 ||
      leadsToReplace(service, songs).length > 0);

  const openAtril = () => openFromSetlist(service, 0, songs, onOpenSong);
  const firstName = (currentUser?.displayName || '').trim().split(/\s+/)[0];

  const hero = (
    <section className="hero">
      <div>
        <div className="hero-when">{countdownLabel(service, now)}</div>
        <h2 className="hero-title">
          {isToday ? `Servicio ${service.time || '10:00'}` : formatDayName(service.date)}
        </h2>
        <p className="hero-text">
          {service.type === 'event' ? `${service.title}. ` : ''}
          {isToday ? '' : `${service.time || '10:00'} hs. `}
          {isAdmin
            ? crewRoles.length > 0
              ? `Confirmaron ${confirmed} de ${crewRoles.length}.`
              : 'Falta armar el equipo.'
            : myRoles.length > 0
              ? `${describeRoles(myRoles)}.`
              : ''}
          {!hasSongs && ' Las canciones todavía no están definidas.'}
        </p>
      </div>

      {isToday && hasSongs ? (
        <button
          type="button"
          className="btn btn-hero"
          style={{ minHeight: 60, fontSize: '1.1875rem' }}
          onClick={openAtril}
        >
          <BookOpen size={24} /> Abrir el atril
        </button>
      ) : isAdmin ? (
        <div className="answers">
          <button
            type="button"
            className="btn btn-hero"
            style={{ flexGrow: 2 }}
            onClick={() => onOpenService(service.id, true)}
          >
            <Edit3 size={18} /> Preparar servicio
          </button>
          {hasSongs && (
            <button type="button" className="btn btn-hero-soft" onClick={openAtril}>
              <BookOpen size={18} /> Atril
            </button>
          )}
        </div>
      ) : (
        <ServiceAnswer key={service.id} service={service} roles={myRoles} onHero />
      )}
      {isToday && (
        <ClosingButtons
          service={service}
          onOpenSong={onOpenSong}
          className="btn btn-hero-soft"
        />
      )}
    </section>
  );

  return (
    <div className="stack">
      <h1>Hola{firstName ? `, ${firstName}` : ''}</h1>

      {isAdmin && songs.length === 0 && (
        <section className="surface-panel stack-sm">
          <h2>Tu repertorio está vacío</h2>
          <p className="muted" style={{ margin: 0 }}>
            Puedes cargar canciones de ejemplo y el próximo domingo ya armado.
          </p>
          <BusyButton
            className="btn btn-ink"
            icon={<Sparkles size={18} />}
            busyLabel="Cargando..."
            onClick={seedInitialChurchData}
          >
            Cargar ejemplos
          </BusyButton>
        </section>
      )}

      <div className="columns">
        <div className="stack">
          {hero}

          {hasTasks && (
            <section className="list-group">
              <div className="list-head">
                <h2>Por resolver</h2>
              </div>
              {askLeader && (
                <div className="list-row">
                  <div className="list-row-main">
                    <div className="list-row-sub" style={{ marginBottom: 8 }}>
                      {describeRoles(myRoles)}
                    </div>
                    <ServiceAnswer service={service} roles={myRoles} />
                  </div>
                </div>
              )}
              <LeadReplacementRows service={service} />
              {pendingUsers.slice(0, 3).map((u) => (
                <div key={u.uid} className="list-row">
                  <div className="list-row-main">
                    <div className="list-row-title">{u.displayName} pide entrar</div>
                    <div className="list-row-sub">
                      {u.role === 'admin' ? 'Como líder' : u.instrument || 'Músico'}
                    </div>
                  </div>
                  {isSuperadmin || u.role === 'musician' ? (
                    <BusyButton
                      className="btn btn-sm btn-ink"
                      aria-label={`Aprobar a ${u.displayName}`}
                      onClick={() => approveUser(u.uid)}
                    >
                      Aprobar
                    </BusyButton>
                  ) : (
                    <span className="muted">Lo aprueba el superadmin</span>
                  )}
                </div>
              ))}
              {pendingUsers.length > 3 && (
                <TaskRow
                  title={`${pendingUsers.length - 3} solicitudes más`}
                  detail="Ver todas en Equipo"
                  onClick={onOpenTeam}
                />
              )}
              {rehearsed > 0 && (
                <TaskRow
                  title="Falta armar la setlist"
                  detail={
                    rehearsed === 1
                      ? '1 canción del último ensayo'
                      : `${rehearsed} canciones del último ensayo`
                  }
                  onClick={onOpenRehearsal}
                />
              )}
              {pendingProposals > 0 && (
                <TaskRow
                  title={
                    pendingProposals === 1
                      ? '1 canción propuesta'
                      : `${pendingProposals} canciones propuestas`
                  }
                  detail="El equipo espera tu respuesta"
                  onClick={onOpenNewSongs}
                />
              )}
              {pendingEdits > 0 && (
                <TaskRow
                  title={
                    pendingEdits === 1
                      ? '1 arreglo propuesto'
                      : `${pendingEdits} arreglos propuestos`
                  }
                  detail="Cambios de tono, letra o acordes"
                  onClick={onOpenNewSongs}
                />
              )}
              {unanswered > 0 && (
                <TaskRow
                  title={
                    unanswered === 1
                      ? '1 lugar sin confirmar'
                      : `${unanswered} lugares sin confirmar`
                  }
                  detail={formatDayName(service.date)}
                  onClick={() => onOpenService(service.id)}
                />
              )}
            </section>
          )}

          {!isToday && <RehearsalCard onOpen={onOpenRehearsal} />}

          {studySongs.length > 0 && (
            <section className="list-group">
              <div className="list-head">
                <h2>Para estudiar</h2>
              </div>
              {studySongs.map((rs) => {
                const studied = Boolean(rs.studiedByUids?.includes(currentUser?.uid || ''));
                return (
                  <div key={rs.id} className="list-row" style={{ gap: 8 }}>
                    <button
                      type="button"
                      className="list-row"
                      style={{ padding: 0, minHeight: 44, border: 0, background: 'none' }}
                      onClick={() => openStudySong(rs, songs, onOpenSong)}
                    >
                      <span className="list-row-main">
                        <span className="list-row-title">{rs.title}</span>
                        <span className="list-row-sub" style={{ display: 'block' }}>
                          {rs.artist}, en {rs.suggestedKey}
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${studied ? 'btn-ok' : 'btn-tinted'}`}
                      style={{ flexShrink: 0 }}
                      aria-pressed={studied}
                      onClick={() => void toggleRehearsalSongStudied(rs.id)}
                    >
                      {studied && <Check size={16} />} {studied ? 'Estudiada' : 'Ya la estudié'}
                    </button>
                  </div>
                );
              })}
            </section>
          )}
        </div>

        <div className="stack">
          {hasSongs && (
            <SetlistCard
              service={service}
              title={isToday ? 'Canciones de hoy' : 'Canciones'}
              onOpenSong={onOpenSong}
            />
          )}
          {hasSongs && !isToday && !isAdmin && (
            <button type="button" className="btn btn-ink" onClick={openAtril}>
              <BookOpen size={20} /> Abrir el atril
            </button>
          )}

          {last && (
            <section className="list-group">
              <div className="list-head">
                <div>
                  <h2>Lo último que tocamos</h2>
                  <div className="list-row-sub">
                    {formatPastDate(last.service.date, now)}
                    {last.service.type === 'event' && `, ${last.service.title}`}
                  </div>
                </div>
              </div>
              <PlayedSongRows
                service={last.service}
                played={last.played}
                onOpenSong={onOpenSong}
              />
              <button type="button" className="list-row" onClick={onOpenHistory}>
                <span className="list-row-main">
                  <span className="list-row-title">Ver servicios anteriores</span>
                </span>
                <ChevronRight size={20} className="muted" />
              </button>
            </section>
          )}

          {events.length > 0 && (
            <section className="list-group">
              <div className="list-head">
                <h2>Eventos especiales</h2>
              </div>
              {events.map((ev) => (
                <button
                  key={ev.id}
                  type="button"
                  className="list-row"
                  onClick={() => onOpenService(ev.id)}
                >
                  <DateTile date={ev.date} />
                  <span className="list-row-main">
                    <span className="list-row-title">{ev.title}</span>
                    <span className="list-row-sub" style={{ display: 'block' }}>
                      {ev.time || '19:30'} hs. {countdownLabel(ev, now)}
                    </span>
                  </span>
                  <ChevronRight size={20} className="muted" />
                </button>
              ))}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

function TaskRow({
  title,
  detail,
  onClick,
}: {
  title: string;
  detail: string;
  onClick: () => void;
}) {
  return (
    <button type="button" className="list-row" onClick={onClick}>
      <span className="list-row-main">
        <span className="list-row-title">{title}</span>
        <span className="list-row-sub" style={{ display: 'block' }}>
          {detail}
        </span>
      </span>
      <ChevronRight size={20} className="muted" />
    </button>
  );
}
