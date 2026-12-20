import React, { useEffect, useState } from 'react';
import { Clock, LogOut, Radio } from 'lucide-react';
import { AppProvider, useApp } from './context/AppContext';
import { AuthGate } from './components/AuthGate';
import { Header, type AppTab } from './components/Header';
import { MusicianHome } from './components/MusicianHome';
import { AdminDashboard } from './components/AdminDashboard';
import { SongsView } from './components/SongsView';
import { SongDetail, type StageQueueContext } from './components/SongDetail';
import { ScheduleView } from './components/ScheduleView';
import { ProposalsView } from './components/ProposalsView';
import { ToolsView } from './components/ToolsView';
import type { Song } from './types';

function MainShell() {
  const { loading, currentUser, songs, services, liveSession, logout, toast } = useApp();
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [openSongState, setOpenSongState] = useState<{
    songId: string;
    key?: string;
    queue?: StageQueueContext | null;
    stageMode?: boolean;
  } | null>(null);
  const [editingSong, setEditingSong] = useState<Song | null>(null);
  const [followingLeader, setFollowingLeader] = useState<boolean>(false);

  // Automatic real-time Follow-the-Leader sync!
  useEffect(() => {
    if (!followingLeader || !liveSession?.active) return;
    if (liveSession.leaderUid === currentUser?.uid) return;

    const svc = liveSession.serviceId
      ? services.find((s) => s.id === liveSession.serviceId)
      : undefined;
    const queue: StageQueueContext | null = svc
      ? { serviceId: svc.id, items: svc.items, index: liveSession.songIndex }
      : null;

    setOpenSongState({
      songId: liveSession.songId,
      key: liveSession.songKey,
      queue,
      stageMode: true,
    });
  }, [followingLeader, liveSession, services, currentUser?.uid]);

  if (loading) {
    return (
      <div className="auth-page">
        <div className="card" style={{ textAlign: 'center', padding: 32 }}>
          <p style={{ margin: 0 }}>Cargando Iglesia Puerta del Cielo...</p>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return <AuthGate />;
  }

  // Pending / Rejected waiting screen
  if (currentUser.status !== 'approved') {
    return (
      <div className="auth-page">
        <div className="auth-card stack" style={{ textAlign: 'center', alignItems: 'center' }}>
          <img src="/ipc-logo.jpg" alt="Logo IPC" className="brand-logo" />
          <Clock size={36} color="var(--accent)" />
          <h2>
            {currentUser.status === 'pending'
              ? 'Solicitud pendiente de aprobación'
              : 'Acceso no autorizado'}
          </h2>
          <p className="muted" style={{ margin: 0 }}>
            {currentUser.status === 'pending'
              ? `Hola ${currentUser.displayName}, tu solicitud como ${
                  currentUser.role === 'admin' ? 'Administrador' : 'Integrante'
                } fue enviada. Un líder de Iglesia Puerta del Cielo aprobará tu cuenta pronto.`
              : 'Tu solicitud fue rechazada por el administrador. Comunícate con el líder de alabanza.'}
          </p>
          <button type="button" className="btn" onClick={logout}>
            <LogOut size={16} /> Cerrar sesión
          </button>
        </div>
      </div>
    );
  }

  const openSong = openSongState ? songs.find((s) => s.id === openSongState.songId) || null : null;

  const handleOpenSong = (
    song: Song,
    overrideKey?: string,
    queue?: StageQueueContext | null,
    stageMode = false
  ) => {
    setOpenSongState({ songId: song.id, key: overrideKey, queue: queue || null, stageMode });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavigateQueue = (nextIndex: number) => {
    if (!openSongState?.queue) return;
    const item = openSongState.queue.items[nextIndex];
    if (!item) return;
    setOpenSongState({
      ...openSongState,
      songId: item.songId,
      key: item.key,
      queue: { ...openSongState.queue, index: nextIndex },
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectTab = (tab: AppTab) => {
    setOpenSongState(null);
    setActiveTab(tab);
  };

  const liveSong = liveSession?.active ? songs.find((s) => s.id === liveSession.songId) : null;
  const showLiveBanner = Boolean(
    liveSession?.active &&
      liveSong &&
      liveSession.leaderUid !== currentUser.uid &&
      !openSong
  );

  return (
    <div className="app-shell">
      <Header activeTab={activeTab} onSelectTab={handleSelectTab} />

      {showLiveBanner && liveSession && liveSong && (
        <div className="live-banner no-print">
          <div className="row-wrap">
            <span className="live-dot" />
            <span>
              <strong>EN VIVO:</strong> {liveSession.leaderName} está dirigiendo{' '}
              <strong>{liveSong.title}</strong> (Tono {liveSession.songKey})
            </span>
          </div>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => {
              setFollowingLeader(true);
              const svc = liveSession.serviceId
                ? services.find((s) => s.id === liveSession.serviceId)
                : undefined;
              handleOpenSong(
                liveSong,
                liveSession.songKey,
                svc ? { serviceId: svc.id, items: svc.items, index: liveSession.songIndex } : null,
                true
              );
            }}
          >
            <Radio size={15} /> Seguir al líder en Escenario
          </button>
        </div>
      )}

      <main>
        {openSong && openSongState ? (
          <SongDetail
            song={openSong}
            initialKey={openSongState.key}
            queue={openSongState.queue}
            initialStageMode={openSongState.stageMode}
            followingLeader={followingLeader}
            onToggleFollowLeader={setFollowingLeader}
            onNavigateQueue={handleNavigateQueue}
            onBack={() => {
              setFollowingLeader(false);
              setOpenSongState(null);
            }}
            onEdit={(s) => {
              setOpenSongState(null);
              setActiveTab('songs');
              setEditingSong(s);
            }}
          />
        ) : activeTab === 'home' ? (
          <MusicianHome
            onOpenSong={handleOpenSong}
            onGoProposals={() => setActiveTab('proposals')}
            onGoSchedule={() => setActiveTab('schedule')}
          />
        ) : activeTab === 'admin' ? (
          <AdminDashboard />
        ) : activeTab === 'songs' ? (
          <SongsView
            onOpenSong={(s) => handleOpenSong(s)}
            editingSongExternal={editingSong}
            onClearEditingExternal={() => setEditingSong(null)}
          />
        ) : activeTab === 'schedule' ? (
          <ScheduleView onOpenSong={handleOpenSong} />
        ) : activeTab === 'proposals' ? (
          <ProposalsView />
        ) : (
          <ToolsView />
        )}
      </main>

      {toast && (
        <div role="status" aria-live="polite" className={`toast ${toast.type}`}>
          {toast.message}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <MainShell />
    </AppProvider>
  );
}
