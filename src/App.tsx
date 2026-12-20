import React, { useState } from 'react';
import { Clock, LogOut } from 'lucide-react';
import { AppProvider, useApp } from './context/AppContext';
import { AuthGate } from './components/AuthGate';
import { Header, type AppTab } from './components/Header';
import { MusicianHome } from './components/MusicianHome';
import { AdminDashboard } from './components/AdminDashboard';
import { SongsView } from './components/SongsView';
import { SongDetail } from './components/SongDetail';
import { ScheduleView } from './components/ScheduleView';
import { ProposalsView } from './components/ProposalsView';
import { ToolsView } from './components/ToolsView';
import type { Song } from './types';

function MainShell() {
  const { loading, currentUser, logout, toast } = useApp();
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [openSongState, setOpenSongState] = useState<{ song: Song; key?: string } | null>(null);
  const [editingSong, setEditingSong] = useState<Song | null>(null);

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

  const handleOpenSong = (song: Song, overrideKey?: string) => {
    setOpenSongState({ song, key: overrideKey });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectTab = (tab: AppTab) => {
    setOpenSongState(null);
    setActiveTab(tab);
  };

  return (
    <div className="app-shell">
      <Header activeTab={activeTab} onSelectTab={handleSelectTab} />

      <main>
        {openSongState ? (
          <SongDetail
            song={openSongState.song}
            initialKey={openSongState.key}
            onBack={() => setOpenSongState(null)}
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
