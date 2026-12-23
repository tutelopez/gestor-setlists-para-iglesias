import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  BellRing,
  Calendar,
  Check,
  ChevronDown,
  Home,
  Music,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { isIOSDevice, isStandalonePWA } from '../lib/push';
import { logoSrc } from '../lib/brand';

export type AppTab = 'home' | 'schedule' | 'songs' | 'more';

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
    songEdits,
    users,
    churchSettings,
    notifications,
    unreadNotificationsCount,
    pushPermission,
    enableMobilePush,
    markNotificationsRead,
  } = useApp();

  // On Inicio the bar lets the background through until content scrolls under it
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 4);
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, []);

  const groupSheetRef = useRef<HTMLDialogElement>(null);
  const notifSheetRef = useRef<HTMLDialogElement>(null);

  const isAdmin = currentUser?.role === 'admin' || currentUser?.role === 'superadmin';

  const pendingProposalsCount =
    proposals.filter(
      (p) => p.status === 'pending' && (!activeGroupId || p.groupId === activeGroupId)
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

  const tabs = [
    { id: 'home' as const, label: 'Inicio', icon: Home, count: 0 },
    { id: 'schedule' as const, label: 'Agenda', icon: Calendar, count: 0 },
    {
      id: 'songs' as const,
      label: 'Canciones',
      icon: Music,
      count: isAdmin ? pendingProposalsCount : 0,
    },
    {
      id: 'more' as const,
      label: isAdmin ? 'Equipo' : 'Perfil',
      icon: isAdmin ? Users : UserRound,
      count: pendingUsersCount,
    },
  ];

  return (
    <>
      {/* Group switcher and notices */}
      <header className={`topbar no-print${scrolled ? ' scrolled' : ''}`}>
        <div className="topbar-left">
          <img
            src={logoSrc(churchSettings.logoUrl)}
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
          <button
            type="button"
            className="icon-circle-btn"
            aria-label="Avisos del equipo"
            onClick={() => {
              markNotificationsRead();
              notifSheetRef.current?.showModal();
            }}
          >
            {unreadNotificationsCount > 0 ? <BellRing size={23} /> : <Bell size={23} />}
            {unreadNotificationsCount > 0 && (
              <span className="notif-dot">{unreadNotificationsCount}</span>
            )}
          </button>
        </div>
      </header>

      <nav className="bottom-tabbar no-print" aria-label="Navegación principal">
        <div className="bottom-tabbar-inner">
          {tabs.map(({ id, label, icon: Icon, count }) => (
            <button
              key={id}
              type="button"
              className={`tabbar-item ${activeTab === id ? 'active' : ''}`}
              aria-current={activeTab === id ? 'page' : undefined}
              onClick={() => onSelectTab(id)}
            >
              <span className="tabbar-icon">
                <Icon size={23} />
                {count > 0 && (
                  <span className="tabbar-badge" aria-label={`${count} por resolver`}>
                    {count}
                  </span>
                )}
              </span>
              {label}
            </button>
          ))}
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
                      {g.description || 'Equipo de alabanza'}
                    </div>
                  </div>
                  {active && <Check size={18} color="var(--accent-text)" />}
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
              <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>
                Avisos en este celular o tablet
              </div>
              <div className="muted" style={{ fontSize: '0.9rem', marginTop: 2 }}>
                {pushPermission === 'granted'
                  ? 'Activos: avisos del líder y recordatorios antes de cada servicio.'
                  : isIOSDevice() && !isStandalonePWA()
                    ? 'En iPhone: usa Compartir y Agregar a inicio primero.'
                    : 'Actívalos para enterarte aunque la app esté cerrada.'}
              </div>
            </div>
            <button
              type="button"
              className={`btn btn-sm ${pushPermission === 'granted' ? 'btn-ok' : 'btn-primary'}`}
              onClick={enableMobilePush}
            >
              <BellRing size={14} />
              {pushPermission === 'granted' ? 'Activos' : 'Activar'}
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
                      <span className="muted" style={{ fontSize: '0.9rem' }}>
                        {new Date(n.createdAt).toLocaleString('es-ES', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <p style={{ margin: '4px 0', fontSize: '0.9rem' }}>{n.body}</p>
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
