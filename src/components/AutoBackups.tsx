import { ChevronRight, Download, History, RotateCcw, TriangleAlert } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useApp } from '../context/AppContext';
import {
  compareWithToday,
  formatBackupMoment,
  isBackupStale,
  songsToBringBack,
  type BackupCopy,
} from '../lib/backups';
import { formatDayName, formatMonthTitle } from '../lib/dates';
import type { ServicePlan, Song } from '../types';
import { BusyButton, LoadingPanel } from './Busy';
import { Sheet } from './Sheet';

const PAGE = 6;

/** The copies that are made on their own, and the way back for something deleted by mistake. */
export function AutoBackups() {
  const { listAutoBackups, offline } = useApp();
  const [ids, setIds] = useState<string[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const [openId, setOpenId] = useState<string | null>(null);

  const load = async () => {
    setFailed(false);
    try {
      setIds(await listAutoBackups());
    } catch {
      setFailed(true);
    }
  };
  useEffect(() => {
    if (!offline) void load();
  }, [offline]);

  return (
    <section className="list-group">
      <div className="list-head">
        <h2>Copias automáticas</h2>
      </div>
      <p className="muted" style={{ margin: 0, padding: '12px 16px', fontSize: '0.9rem' }}>
        Se guarda una cada 6 horas. Abre una anterior al error para recuperar una canción o una
        setlist.
      </p>
      {ids?.[0] && isBackupStale(ids[0]) && (
        <p className="notice-warn" style={{ margin: '0 16px 12px' }}>
          <TriangleAlert size={18} /> La última copia tiene más de un día. Avísale a quien mantiene
          la app.
        </p>
      )}
      {!ids && (offline || failed) && (
        <div className="stack-sm" style={{ padding: '0 16px 16px' }}>
          <p className="muted" style={{ margin: 0 }}>
            {offline
              ? 'Para ver las copias necesitas conexión a internet.'
              : 'No se pudieron cargar las copias.'}
          </p>
          {!offline && (
            <BusyButton className="btn btn-tinted" busyLabel="Cargando..." onClick={load}>
              Intentar de nuevo
            </BusyButton>
          )}
        </div>
      )}
      {!ids && !offline && !failed && <LoadingPanel>Cargando las copias...</LoadingPanel>}
      {ids?.length === 0 && (
        <p className="muted" style={{ margin: 0, padding: '0 16px 16px' }}>
          Todavía no hay copias. La primera se hace en las próximas 6 horas.
        </p>
      )}
      {ids?.slice(0, limit).map((id) => (
        <button key={id} type="button" className="list-row" onClick={() => setOpenId(id)}>
          <span className="row-icon">
            <History size={20} />
          </span>
          <span className="list-row-main">
            <span className="list-row-title">{formatBackupMoment(id)}</span>
          </span>
          <ChevronRight size={20} className="muted" />
        </button>
      ))}
      {ids && ids.length > limit && (
        <div style={{ padding: 12 }}>
          <button
            type="button"
            className="btn btn-tinted btn-block"
            onClick={() => setLimit(limit + PAGE * 2)}
          >
            Ver copias más antiguas
          </button>
        </div>
      )}
      {openId && <BackupSheet id={openId} onClose={() => setOpenId(null)} />}
    </section>
  );
}

function BackupSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const { songs, services, groups, readAutoBackup, recoverFromBackup, showToast } = useApp();
  const [copy, setCopy] = useState<BackupCopy | null>(null);
  const [failed, setFailed] = useState(false);

  const load = async () => {
    setFailed(false);
    try {
      setCopy(await readAutoBackup(id));
    } catch {
      setFailed(true);
    }
  };
  useEffect(() => {
    void load();
  }, [id]);

  const found = useMemo(
    () => copy && compareWithToday(copy, songs, services),
    [copy, songs, services]
  );

  const recover = async (what: { songs?: Song[]; services?: ServicePlan[] }, done: string) => {
    try {
      await recoverFromBackup(what);
      showToast(done);
    } catch (err) {
      console.warn('Recover from backup:', err);
      showToast('No se pudo recuperar. Intenta de nuevo.', 'err');
    }
  };
  const recoverSong = (song: Song) =>
    recover({ songs: [song] }, `"${song.title}" volvió a como estaba`);
  const recoverService = (service: ServicePlan) => {
    const gone = songsToBringBack(service, copy!, songs);
    return recover(
      { songs: gone, services: [service] },
      gone.length === 0
        ? 'La setlist volvió a como estaba'
        : `La setlist volvió, con ${gone.length === 1 ? 'una canción que faltaba' : `${gone.length} canciones que faltaban`}`
    );
  };
  const replaces = (action: () => Promise<void>) => () => {
    if (window.confirm('¿Reemplazar lo que hay hoy por lo de esta copia?')) return action();
  };

  const download = () => {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(copy, null, 2)], { type: 'application/json' })
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = `respaldo-ipc-${id.slice(0, 16).replace(':', '')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const serviceDetail = (s: ServicePlan) =>
    [
      `${formatDayName(s.date)} de ${formatMonthTitle(s.date).toLowerCase()}`,
      groups.length > 1 && groups.find((g) => g.id === s.groupId)?.name,
      `${s.items.length} ${s.items.length === 1 ? 'canción' : 'canciones'}`,
    ]
      .filter(Boolean)
      .join(' · ');

  return (
    <Sheet title={`Copia: ${formatBackupMoment(id)}`} onClose={onClose}>
      {failed && (
        <>
          <p className="muted">No se pudo abrir la copia. Revisa tu conexión.</p>
          <BusyButton className="btn btn-tinted" busyLabel="Abriendo..." onClick={load}>
            Intentar de nuevo
          </BusyButton>
        </>
      )}
      {!copy && !failed && <LoadingPanel>Abriendo la copia...</LoadingPanel>}
      {copy && found && (
        <>
          <p className="muted" style={{ margin: 0 }}>
            Tiene {copy.songs.length} canciones y {copy.services.length} setlists. Aquí ves solo lo
            que es distinto a hoy.
          </p>
          {Object.values(found).every((list) => list.length === 0) && (
            <p style={{ margin: 0 }}>No falta nada: todo lo de esta copia está igual hoy.</p>
          )}
          <Section title="Canciones eliminadas" show={found.missingSongs.length > 0}>
            {found.missingSongs.map((s) => (
              <Row key={s.id} title={s.title} detail={s.artist} onRecover={() => recoverSong(s)} />
            ))}
          </Section>
          <Section title="Setlists eliminadas" show={found.missingServices.length > 0}>
            {found.missingServices.map((s) => (
              <Row
                key={s.id}
                title={s.title}
                detail={serviceDetail(s)}
                onRecover={() => recoverService(s)}
              />
            ))}
          </Section>
          <Section title="Canciones que cambiaron" show={found.changedSongs.length > 0}>
            {found.changedSongs.map(({ saved, parts }) => (
              <Row
                key={saved.id}
                title={saved.title}
                detail={`Cambió: ${parts.join(', ')}`}
                onRecover={replaces(() => recoverSong(saved))}
              />
            ))}
          </Section>
          <Section title="Setlists que cambiaron" show={found.changedServices.length > 0}>
            {found.changedServices.map(({ saved, parts }) => (
              <Row
                key={saved.id}
                title={saved.title}
                detail={`${serviceDetail(saved)}. Cambió: ${parts.join(', ')}`}
                onRecover={replaces(() => recoverService(saved))}
              />
            ))}
          </Section>
          <button type="button" className="btn btn-tinted" onClick={download}>
            <Download size={16} /> Descargar esta copia
          </button>
        </>
      )}
    </Sheet>
  );
}

function Section({ title, show, children }: { title: string; show: boolean; children: ReactNode }) {
  if (!show) return null;
  return (
    <section>
      <h3 style={{ marginBottom: 4 }}>{title}</h3>
      {children}
    </section>
  );
}

function Row({
  title,
  detail,
  onRecover,
}: {
  title: string;
  detail: string;
  onRecover: () => unknown;
}) {
  return (
    <div className="list-row" style={{ paddingInline: 0 }}>
      <span className="list-row-main">
        <span className="list-row-title">{title}</span>
        <span className="list-row-sub" style={{ display: 'block', whiteSpace: 'normal' }}>
          {detail}
        </span>
      </span>
      <BusyButton
        className="btn btn-sm btn-tinted"
        icon={<RotateCcw size={16} />}
        busyLabel="Recuperando..."
        aria-label={`Recuperar ${title}`}
        onClick={onRecover}
      >
        Recuperar
      </BusyButton>
    </div>
  );
}
