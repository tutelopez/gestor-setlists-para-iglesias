import React, { useRef } from 'react';
import {
  Bell,
  BellRing,
  Calendar,
  Check,
  ChevronDown,
  Home,
  Lightbulb,
  MoreHorizontal,
  Music,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { isIOSDevice, isStandalonePWA } from '../lib/push';

export type AppTab = 'home' | 'songs' | 'schedule' | 'proposals' | 'more';

interface HeaderProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
}

export function Header({ activeTab, onSelectTab }: HeaderProps) {
  const {
    currentUser,
    groups,
    activeGroup,
    activeGroupId,
    setActiveGroupId,
    proposals,
    rehearsalSongs,
    songEdits,
    users,
    churchSettings,
    notifications,
    unreadNotificationsCount,
    pushPermission,
    enableMobilePush,
    markNotificationsRead,
  } = useApp();

  const groupSheetRef = useRef<HTMLDialogElement>(null);
  const notifSheetRef = useRef<HTMLDialogElement>(null);

  const isAdmin = currentUser?.role === 'admin' || currentUser?.role === 'superadmin';

  const pendingProposalsCount =
    proposals.filter(
      (p) => p.status === 'pending' && (!activeGroupId || p.groupId === activeGroupId)
    ).length +
    rehearsalSongs.filter(
      (s) => s.status === 'studying' && (!activeGroupId || s.groupId === activeGroupId)
    ).length +
    songEdits.filter(
      (e) => e.status === 'pending' && (!activeGroupId || e.groupId === activeGroupId)
    ).length;
  const pendingUsersCount = isAdmin ? users.filter((u) => u.status === 'pending').length : 0;

  const visibleGroups =
    currentUser?.role === 'superadmin'
      ? groups
      : currentUser?.role === 'admin'
        ? groups.filter((g) => g.adminId === currentUser.uid || currentUser.groupIds.includes(g.id))
        : groups.filter((g) => currentUser?.groupIds.includes(g.id) || groups.length > 0);

  const visibleNotifications = notifications.filter(
    (n) => n.groupId === 'all' || !activeGroupId || n.groupId === activeGroupId
  );

  return (
    <>
      {/* Compact 56px Top App Bar */}
      <header className="topbar no-print">
        <div className="topbar-left">
          <img
            src={churchSettings.logoUrl || '/ipc-logo.jpg'}
            alt={churchSettings.churchName}
            className="topbar-logo"
          />
          {visibleGroups.length > 0 ? (
            <button
              type="button"
              className="group-chip-btn"
              onClick={() => groupSheetRef.current?.showModal()}
              aria-label="Cambiar grupo de alabanza"
            >
              <span>{activeGroup?.name || visibleGroups[0]?.name}</span>
              <ChevronDown size={15} className="muted" />
            </button>
          ) : (
            <strong style={{ fontSize: '0.95rem' }}>{churchSettings.churchName}</strong>
          )}
        </div>

        <div className="topbar-right">
          {currentUser && (
            <span className="pill pill-accent">
              {currentUser.role === 'superadmin'
                ? 'Superadmin'
                : currentUser.role === 'admin'
                  ? 'Líder'
                  : 'Músico'}
            </span>
          )}

          <button
            type="button"
            className="icon-circle-btn"
            aria-label="Avisos del equipo"
            onClick={() => {
              markNotificationsRead();
              notifSheetRef.current?.showModal();
            }}
          >
            {unreadNotificationsCount > 0 ? (
              <BellRing size={18} strokeWidth={1.8} color="var(--accent)" />
            ) : (
              <Bell size={18} strokeWidth={1.8} />
            )}
            {unreadNotificationsCount > 0 && (
              <span className="notif-dot">{unreadNotificationsCount}</span>
            )}
          </button>
        </div>
      </header>

      {/* Persistent 5-Tab Bottom Navigation Bar */}
      <nav className="bottom-tabbar no-print" aria-label="Navegación principal">
        <div className="bottom-tabbar-inner">
          <button
            type="button"
            className={`tabbar-item ${activeTab === 'home' ? 'active' : ''}`}
            onClick={() => onSelectTab('home')}
          >
            <Home size={20} strokeWidth={1.8} />
            <span>Hoy</span>
          </button>

          <button
            type="button"
            className={`tabbar-item ${activeTab === 'songs' ? 'active' : ''}`}
            onClick={() => onSelectTab('songs')}
          >
            <Music size={20} strokeWidth={1.8} />
            <span>Canciones</span>
          </button>

          <button
            type="button"
            className={`tabbar-item ${activeTab === 'schedule' ? 'active' : ''}`}
            onClick={() => onSelectTab('schedule')}
          >
            <Calendar size={20} strokeWidth={1.8} />
            <span>Agenda</span>
          </button>

          <button
            type="button"
            className={`tabbar-item ${activeTab === 'proposals' ? 'active' : ''}`}
            onClick={() => onSelectTab('proposals')}
          >
            <Lightbulb size={20} strokeWidth={1.8} />
            <span>Propuestas</span>
            {pendingProposalsCount > 0 && (
              <span className="tabbar-badge">{pendingProposalsCount}</span>
            )}
          </button>

          <button
            type="button"
            className={`tabbar-item ${activeTab === 'more' ? 'active' : ''}`}
            onClick={() => onSelectTab('more')}
          >
            <MoreHorizontal size={20} strokeWidth={1.8} />
            <span>{isAdmin ? 'Líder' : 'Más'}</span>
            {pendingUsersCount > 0 && <span className="tabbar-badge">{pendingUsersCount}</span>}
          </button>
        </div>
      </nav>

      {/* Group Switcher Bottom Sheet */}
      <dialog ref={groupSheetRef} aria-labelledby="grp-sheet-title">
        <div className="sheet-handle" />
        <div className="stack">
          <div className="row-between">
            <h2 id="grp-sheet-title">Cambiar grupo</h2>
            <button
              type="button"
              className="btn btn-sm btn-icon btn-tinted"
              aria-label="Cerrar"
              onClick={() => groupSheetRef.current?.close()}
            >
              <X size={16} />
            </button>
          </div>
          <div className="list-group">
            {visibleGroups.map((g) => {
              const active = g.id === activeGroupId;
              return (
                <button
                  key={g.id}
                  type="button"
                  className="list-row"
                  onClick={() => {
                    setActiveGroupId(g.id);
                    groupSheetRef.current?.close();
                  }}
                >
                  <div className="list-row-main">
                    <div className="list-row-title">{g.name}</div>
                    <div className="list-row-sub">
                      {g.description || `${g.memberIds.length} integrante(s)`}
                    </div>
                  </div>
                  {active && <Check size={18} color="var(--accent)" />}
                </button>
              );
            })}
          </div>
        </div>
      </dialog>

      {/* Notifications & Push Opt-in Bottom Sheet */}
      <dialog ref={notifSheetRef} aria-labelledby="notif-sheet-title">
        <div className="sheet-handle" />
        <div className="stack">
          <div className="row-between">
            <h2 id="notif-sheet-title">Avisos del equipo</h2>
            <button
              type="button"
              className="btn btn-sm btn-icon btn-tinted"
              aria-label="Cerrar"
              onClick={() => notifSheetRef.current?.close()}
            >
              <X size={16} />
            </button>
          </div>

          <div className="surface-tinted row-between">
            <div style={{ flex: 1, minWidth: 180 }}>
              <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>Push en este dispositivo</div>
              <div className="muted" style={{ fontSize: '0.78rem', marginTop: 2 }}>
                {pushPermission === 'granted'
                  ? 'Activo para avisos del líder y recordatorios 1h antes.'
                  : isIOSDevice() && !isStandalonePWA()
                    ? 'En iPhone: usa Compartir → Agregar a inicio primero.'
                    : 'Actívalo para recibir avisos en tu celular.'}
              </div>
            </div>
            <button
              type="button"
              className={`btn btn-sm ${pushPermission === 'granted' ? 'btn-ok' : 'btn-primary'}`}
              onClick={enableMobilePush}
            >
              <BellRing size={14} />
              {pushPermission === 'granted' ? 'Activo' : 'Activar'}
            </button>
          </div>

          {visibleNotifications.length === 0 ? (
            <p className="muted" style={{ margin: 0, textAlign: 'center', padding: '18px 0' }}>
              Sin avisos recientes.
            </p>
          ) : (
            <div className="list-group">
              {visibleNotifications.map((n) => (
                <div key={n.id} className="list-row" style={{ alignItems: 'flex-start' }}>
                  <div className="list-row-main">
                    <div className="row-between">
                      <span className="list-row-title">{n.title}</span>
                      <span className="muted" style={{ fontSize: '0.75rem' }}>
                        {new Date(n.createdAt).toLocaleString('es-ES', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <p style={{ margin: '4px 0', fontSize: '0.88rem' }}>{n.body}</p>
                    <div className="list-row-sub">Por {n.senderName}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </dialog>
    </>
  );
}
