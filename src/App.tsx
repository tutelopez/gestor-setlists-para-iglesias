import React, { useEffect, useState } from 'react';
import { Clock, LogOut, Radio } from 'lucide-react';
import { LoadingPanel } from './components/Busy';
import { Splash } from './components/Splash';
import { logoSrc } from './lib/brand';
import { groupIdFromInvite } from './lib/members';
import { useBackLayer } from './lib/useBackLayer';
import { currentQueue, type StageQueueContext } from './lib/stageQueue';
import { serviceIdFromUrl } from './lib/whatsapp';
import { AppProvider, useApp } from './context/AppContext';
import { AuthGate } from './components/AuthGate';
import { VerifyEmail } from './components/VerifyEmail';
import { Header, type AppTab } from './components/Header';
import { UpdateBar } from './components/UpdateBar';
import { OfflineBar } from './components/OfflineBar';
import { HomeBackground } from './components/HomeBackground';
import { HomeView } from './components/HomeView';
import { AdminDashboard } from './components/AdminDashboard';
import { SongsView, type SongsSection } from './components/SongsView';
import { SongDetail } from './components/SongDetail';
import { ScheduleView, type AgendaTarget } from './components/ScheduleView';
import { InviteSheet } from './components/InviteSheet';
import type { Song } from './types';

const OPENING_LIMIT_MS = 8000;
/** The groups saved on the device come first; one just created takes a moment more. */
const INVITE_LIMIT_MS = 6000;

function MainShell() {
  const {
    loading,
    sessionStep,
    dataReady,
    offline,
    currentUser,
    unverifiedEmail,
    songs,
    services,
    liveSession,
    stopLiveStage,
    churchSettings,
    logout,
    toast,
    activeGroupId,
    setActiveGroupId,
    groups,
    joinGroup,
    requestGroup,
    showToast,
  } = useApp();
  const [activeTab, setActiveTab] = useState<AppTab>(() =>
    serviceIdFromUrl(window.location.search) ? 'schedule' : 'home'
  );
  // Kept here so that closing the atril returns to the same screen
  const [agendaTarget, setAgendaTarget] = useState<AgendaTarget | null>(() => {
    const id = serviceIdFromUrl(window.location.search);
    return id ? { kind: 'service', id } : null;
  });
  const [songsSection, setSongsSection] = useState<SongsSection>('repertoire');
  const [openSongState, setOpenSongState] = useState<{
    songId: string;
    adHocSong?: Song;
    key?: string;
    queue?: StageQueueContext | null;
    stageMode?: boolean;
  } | null>(null);
  const [editingSong, setEditingSong] = useState<Song | null>(null);
  const [followingLeader, setFollowingLeader] = useState<boolean>(false);

  // Automatic real-time Follow-the-Leader sync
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

  // A shared link opens one service, in its own group; it is used once, after signing in
  const isApproved = currentUser?.status === 'approved';
  useEffect(() => {
    const id = serviceIdFromUrl(window.location.search);
    const linked = id && isApproved ? services.find((s) => s.id === id) : undefined;
    if (!linked) return;
    if (linked.groupId !== activeGroupId) setActiveGroupId(linked.groupId);
    window.history.replaceState(window.history.state, '', window.location.pathname);
  }, [isApproved, services, activeGroupId, setActiveGroupId]);

  // An invitation link, for someone who already has an account
  const [inviteGroupId, setInviteGroupId] = useState(() =>
    groupIdFromInvite(window.location.search)
  );
  const invitedTo = groups.find((g) => g.id === inviteGroupId);
  const inInvitedGroup = Boolean(currentUser?.groupIds.includes(inviteGroupId));
  const closeInvite = () => {
    setInviteGroupId('');
    window.history.replaceState(window.history.state, '', window.location.pathname);
  };
  useEffect(() => {
    if (!inviteGroupId || !isApproved || !dataReady) return;
    if (invitedTo && inInvitedGroup) {
      setActiveGroupId(invitedTo.id);
      showToast(`Ya estás en ${invitedTo.name}`, 'info');
      closeInvite();
    }
    if (invitedTo || offline) return;
    const id = window.setTimeout(() => {
      showToast('El grupo de esta invitación ya no existe', 'err');
      closeInvite();
    }, INVITE_LIMIT_MS);
    return () => window.clearTimeout(id);
  }, [inviteGroupId, isApproved, dataReady, offline, invitedTo?.id, inInvitedGroup]);

  const isPending = currentUser?.status === 'pending';
  const asksForInvite = currentUser?.requestedGroupId === inviteGroupId;
  useEffect(() => {
    if (inviteGroupId && isPending && !asksForInvite) void requestGroup(inviteGroupId);
  }, [inviteGroupId, isPending, asksForInvite]);

  // One screen from signing in to the first full one. With a bad connection it steps aside, and
  // each section waits on its own
  const opening = isApproved && !dataReady;
  const [openingSlowly, setOpeningSlowly] = useState(false);
  useEffect(() => {
    if (!opening) return;
    const id = window.setTimeout(() => setOpeningSlowly(true), OPENING_LIMIT_MS);
    return () => {
      window.clearTimeout(id);
      setOpeningSlowly(false);
    };
  }, [opening]);

  const openSong = openSongState
    ? songs.find((s) => s.id === openSongState.songId) || openSongState.adHocSong || null
    : null;

  const openQueue = openSongState
    ? currentQueue(openSongState.queue, openSongState.songId, services)
    : null;

  const closeSong = () => {
    setFollowingLeader(false);
    setOpenSongState(null);
  };

  // The Back button of the device goes through these, from the last one to the first
  const inAgendaDetail = activeTab === 'schedule' && agendaTarget !== null;
  useBackLayer(isApproved && activeTab !== 'home', () => setActiveTab('home'));
  const cameFrom = agendaTarget?.kind === 'service' ? agendaTarget.from : undefined;
  useBackLayer(isApproved && inAgendaDetail, () => setAgendaTarget(null));
  useBackLayer(isApproved && inAgendaDetail && cameFrom !== undefined, () =>
    setAgendaTarget(cameFrom || null)
  );
  useBackLayer(isApproved && openSong !== null, closeSong);

  if (loading) {
    return <Splash />;
  }

  if (sessionStep && (currentUser || unverifiedEmail !== null)) {
    return <Splash message={sessionStep} />;
  }

  if (opening && !openingSlowly) {
    return <Splash message="Cargando canciones y servicios..." />;
  }

  if (unverifiedEmail !== null) {
    return <VerifyEmail />;
  }

  if (!currentUser) {
    // The form stays underneath, to come back to it if signing in fails
    return (
      <>
        <AuthGate />
        {sessionStep && <Splash message={sessionStep} />}
      </>
    );
  }

  if (currentUser.status !== 'approved') {
    return (
      <div className="auth-page">
        <div
          className="auth-card surface-panel stack"
          style={{ textAlign: 'center', alignItems: 'center' }}
        >
          <img
            src={logoSrc(churchSettings.logoUrl)}
            alt={churchSettings.churchName}
            style={{ width: 88, height: 88, borderRadius: 16, objectFit: 'cover' }}
          />
          <Clock size={30} color="var(--accent-text)" />
          <h2>{currentUser.status === 'pending' ? 'Solicitud enviada' : 'Acceso no autorizado'}</h2>
          <p className="muted" style={{ margin: 0, fontSize: '0.92rem' }}>
            {currentUser.status === 'pending'
              ? `Hola ${currentUser.displayName}, un líder de ${churchSettings.churchName} aprobará tu ingreso pronto.`
              : 'Tu cuenta no tiene acceso a la app. Comunícate con el líder de alabanza.'}
          </p>
          <button type="button" className="btn btn-tinted" onClick={logout}>
            <LogOut size={16} /> Cerrar sesión
          </button>
        </div>
      </div>
    );
  }

  const handleOpenSong = (
    song: Song,
    overrideKey?: string,
    queue?: StageQueueContext | null,
    stageMode = true
  ) => {
    const existsInRepo = songs.some((s) => s.id === song.id);
    setOpenSongState({
      songId: song.id,
      adHocSong: existsInRepo ? undefined : song,
      key: overrideKey,
      queue: queue || null,
      stageMode,
    });
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleNavigateQueue = (nextIndex: number) => {
    if (!openSongState || !openQueue) return;
    const item = openQueue.items[nextIndex];
    if (!item) return;
    // Moving on their own stops the sync; the atril then offers to follow the leader again
    setFollowingLeader(false);
    setOpenSongState({
      ...openSongState,
      songId: item.songId,
      key: item.key,
      queue: { ...openQueue, index: nextIndex },
    });
  };

  const handleSelectTab = (tab: AppTab) => {
    setOpenSongState(null);
    setAgendaTarget(null);
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const openAgenda = (target: AgendaTarget | null) => {
    setAgendaTarget(target);
    setActiveTab('schedule');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const liveSong = liveSession?.active ? songs.find((s) => s.id === liveSession.songId) : null;
  const showLiveBanner = Boolean(liveSession?.active && liveSong && !openSong && !offline);
  const isLeadingLive = Boolean(liveSession?.active && liveSession.leaderUid === currentUser.uid);

  if (openSong && openSongState) {
    return (
      <>
        <SongDetail
          song={openSong}
          initialKey={openSongState.key}
          queue={openQueue}
          followingLeader={followingLeader}
          onToggleFollowLeader={setFollowingLeader}
          onNavigateQueue={handleNavigateQueue}
          onBack={closeSong}
          onEdit={(s) => {
            setOpenSongState(null);
            setActiveTab('songs');
            setSongsSection('repertoire');
            setEditingSong(s);
          }}
        />
        {toast && (
          <div role="status" aria-live="polite" className={`toast ${toast.type}`}>
            {toast.message}
          </div>
        )}
      </>
    );
  }

  return (
    <div className={`app-shell${activeTab === 'home' ? ' on-home' : ''}`}>
      {activeTab === 'home' && <HomeBackground />}
      <Header activeTab={activeTab} onSelectTab={handleSelectTab} />

      <main className="app-main stack">
        <UpdateBar />
        <OfflineBar>
          Ves lo último guardado en este dispositivo. Tus cambios se envían cuando vuelva.
        </OfflineBar>
        {showLiveBanner && liveSession && liveSong && (
          <div className="live-bar no-print">
            <div className="row-wrap" style={{ flex: 1, minWidth: 0, flexWrap: 'nowrap' }}>
              <span className="live-dot" />
              <span
                style={{
                  fontSize: '0.9rem',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: isLeadingLive ? 'normal' : 'nowrap',
                }}
              >
                <strong>En vivo:</strong>{' '}
                {isLeadingLive ? 'sigues dirigiendo' : `${liveSession.leaderName} dirige`}{' '}
                <strong>{liveSong.title}</strong>
              </span>
            </div>
            {isLeadingLive && (
              <button
                type="button"
                className="btn btn-sm btn-danger"
                onClick={() => void stopLiveStage()}
              >
                Detener
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => {
                setFollowingLeader(!isLeadingLive);
                const svc = liveSession.serviceId
                  ? services.find((s) => s.id === liveSession.serviceId)
                  : undefined;
                handleOpenSong(
                  liveSong,
                  liveSession.songKey,
                  svc
                    ? { serviceId: svc.id, items: svc.items, index: liveSession.songIndex }
                    : null,
                  true
                );
              }}
            >
              <Radio size={14} /> {isLeadingLive ? 'Volver' : 'Seguir'}
            </button>
          </div>
        )}

        {!dataReady ? (
          <LoadingPanel>Cargando canciones y servicios...</LoadingPanel>
        ) : activeTab === 'home' ? (
          <HomeView
            onOpenSong={handleOpenSong}
            onOpenService={(id, edit) => openAgenda({ kind: 'service', id, edit })}
            onOpenHistory={() => openAgenda({ kind: 'history', query: '' })}
            onOpenRehearsal={() => openAgenda({ kind: 'rehearsal' })}
            onOpenNewSongs={() => {
              setSongsSection('new');
              handleSelectTab('songs');
            }}
            onOpenTeam={() => handleSelectTab('more')}
          />
        ) : activeTab === 'songs' ? (
          <SongsView
            section={songsSection}
            onChangeSection={setSongsSection}
            onOpenSong={handleOpenSong}
            editingSongExternal={editingSong}
            onClearEditingExternal={() => setEditingSong(null)}
          />
        ) : activeTab === 'schedule' ? (
          <ScheduleView target={agendaTarget} onNavigate={openAgenda} onOpenSong={handleOpenSong} />
        ) : (
          <AdminDashboard />
        )}
      </main>

      {invitedTo && !inInvitedGroup && (
        <InviteSheet
          group={invitedTo}
          onJoin={() => joinGroup(invitedTo.id)}
          onClose={closeInvite}
        />
      )}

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
