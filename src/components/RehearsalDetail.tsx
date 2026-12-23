import { CalendarClock, MessageCircle } from 'lucide-react';
import { useState } from 'react';
import { useApp } from '../context/AppContext';
import { openStudySong } from '../lib/studySong';
import { buildWhatsAppRehearsalMessage, openWhatsAppWithMessage } from '../lib/whatsapp';
import { WEEKDAY_NAMES } from '../types';
import { RehearsalCard } from './RehearsalCard';
import { RehearsalConfigSheet } from './RehearsalConfigSheet';
import { SongRow, type OpenSong } from './SongRow';

const STATUS = {
  going: { label: 'Va', className: 'pill-ok' },
  late: { label: 'Llega tarde', className: 'pill-warn' },
  cant: { label: 'No puede', className: 'pill-danger' },
};

/** Next rehearsal: who is coming and which songs to bring ready. */
export function RehearsalDetail({ onOpenSong }: { onOpenSong: OpenSong }) {
  const {
    currentUser,
    activeGroup,
    activeGroupId,
    nextRehearsal,
    rehearsalConfig,
    rehearsalSongs,
    songs,
  } = useApp();
  const [configuring, setConfiguring] = useState(false);
  const isAdmin = currentUser?.role === 'admin' || currentUser?.role === 'superadmin';

  const toRehearse = rehearsalSongs.filter(
    (rs) => (!activeGroupId || rs.groupId === activeGroupId) && rs.status === 'studying'
  );
  const attendance = Object.entries(
    rehearsalConfig.attendanceDate === nextRehearsal.date ? rehearsalConfig.attendance || {} : {}
  );

  return (
    <div className="stack">
      <div className="columns">
        <div className="stack">
          <RehearsalCard />

          <section className="surface-panel stack-sm">
            <h2>
              Ensayo fijo: {WEEKDAY_NAMES[rehearsalConfig.weekday].toLowerCase()} a las{' '}
              {rehearsalConfig.time} hs
            </h2>
            {nextRehearsal.isOverridden && (
              <p style={{ margin: 0 }}>
                Esta vez cambia el día o la hora
                {nextRehearsal.overrideReason ? `: ${nextRehearsal.overrideReason}` : ''}.
              </p>
            )}
            {rehearsalConfig.notes && (
              <p className="muted" style={{ margin: 0 }}>
                {rehearsalConfig.notes}
              </p>
            )}
            <div className="row-wrap">
              <button
                type="button"
                className="btn btn-sm btn-tinted"
                onClick={() =>
                  openWhatsAppWithMessage(
                    buildWhatsAppRehearsalMessage(
                      nextRehearsal.date,
                      nextRehearsal.time,
                      toRehearse,
                      activeGroup?.name,
                      rehearsalConfig.notes
                    )
                  )
                }
              >
                <MessageCircle size={18} /> WhatsApp
              </button>
              {isAdmin && (
                <button
                  type="button"
                  className="btn btn-sm btn-tinted"
                  onClick={() => setConfiguring(true)}
                >
                  <CalendarClock size={18} /> Cambiar día u hora
                </button>
              )}
            </div>
          </section>
        </div>

        <div className="stack">
          {toRehearse.length > 0 && (
            <section className="list-group">
              <div className="list-head">
                <h2>Canciones para ensayar</h2>
              </div>
              {toRehearse.map((rs) => (
                <SongRow
                  key={rs.id}
                  title={rs.title}
                  songKey={rs.suggestedKey}
                  detail={rs.kind === 'new_song' ? `Nueva, de ${rs.artist}` : rs.artist}
                  onOpen={() => openStudySong(rs, songs, onOpenSong)}
                />
              ))}
            </section>
          )}

          <section className="list-group">
            <div className="list-head">
              <h2>Quiénes van</h2>
            </div>
            {attendance.length === 0 ? (
              <p className="muted" style={{ margin: 0, padding: 16 }}>
                Todavía nadie respondió.
              </p>
            ) : (
              attendance.map(([uid, { name, instrument, status }]) => (
                <div key={uid} className="list-row">
                  <div className="list-row-main">
                    <div className="list-row-title">{name}</div>
                    {instrument && <div className="list-row-sub">{instrument}</div>}
                  </div>
                  <span className={`pill ${STATUS[status].className}`}>{STATUS[status].label}</span>
                </div>
              ))
            )}
          </section>
        </div>
      </div>

      {configuring && <RehearsalConfigSheet onClose={() => setConfiguring(false)} />}
    </div>
  );
}
