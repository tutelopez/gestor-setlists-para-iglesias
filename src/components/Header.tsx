import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  BellRing,
  Calendar,
  Crown,
  Database,
  Home,
  LayoutDashboard,
  Lightbulb,
  LogOut,
  Moon,
  Music,
  ShieldCheck,
  Sun,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { isIOSDevice, isStandalonePWA } from '../lib/push';

export type AppTab = 'home' | 'admin' | 'songs' | 'schedule' | 'proposals' | 'tools';

interface HeaderProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
}

export function Header({ activeTab, onSelectTab }: HeaderProps) {
  const {
    currentUser,
    groups,
    activeGroupId,
    setActiveGroupId,
    proposals,
    users,
    churchSettings,
    notifications,
    unreadNotificationsCount,
    pushPermission,
    enableMobilePush,
    markNotificationsRead,
    logout,
    mode,
  } = useApp();
  const notifDialogRef = useRef<HTMLDialogElement>(null);
  const isAdmin = currentUser?.role === 'admin' || currentUser?.role === 'superadmin';
  const [scheme, setScheme] = useState<'light dark' | 'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem('ipc-color-scheme');
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {
      // ignore
    }
    return 'light dark';
  });

  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
    if (meta) meta.content = scheme;
  }, [scheme]);

  const toggleTheme = () => {
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const renderedDark = scheme === 'dark' || (scheme === 'light dark' && prefersDark);
    const target: 'light' | 'dark' = renderedDark ? 'light' : 'dark';
    const matchesSystem = (target === 'dark') === prefersDark;
    const next = matchesSystem ? 'light dark' : target;
    setScheme(next);
    try {
      if (next === 'light dark') localStorage.removeItem('ipc-color-scheme');
      else localStorage.setItem('ipc-color-scheme', next);
    } catch {
      // ignore
    }
  };

  const pendingProposalsCount = proposals.filter(
    (p) => p.status === 'pending' && (!activeGroupId || p.groupId === activeGroupId)
  ).length;
  const pendingUsersCount = users.filter((u) => u.status === 'pending').length;

  const visibleGroups =
    currentUser?.role === 'superadmin'
      ? groups
      : currentUser?.role === 'admin'
        ? groups.filter((g) => g.adminId === currentUser.uid || currentUser.groupIds.includes(g.id))
        : groups.filter((g) => currentUser?.groupIds.includes(g.id) || groups.length > 0);

  return (
    <header className="site-header no-print">
      <div className="header-top">
        <div className="brand">
          <img
            src={churchSettings.logoUrl || '/ipc-logo.jpg'}
            alt={`Logo ${churchSettings.churchName}`}
            className="brand-logo"
          />
          <div className="brand-title">
            <h1>{churchSettings.churchName}</h1>
            <small>
              {churchSettings.subtitle || 'Alabanza y Adoración · Gestor de Setlists'}
              {mode === 'demo' ? ' · Modo Demo' : ' · Firebase en vivo'}
            </small>
          </div>
        </div>

        <div className="header-actions">
          {visibleGroups.length > 0 && (
            <div className="group-switcher">
              <span className="muted" style={{ fontSize: '0.78rem' }}>Grupo:</span>
              <select
                aria-label="Seleccionar grupo de alabanza"
                value={activeGroupId}
                onChange={(e) => setActiveGroupId(e.target.value)}
              >
                {visibleGroups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <button
            type="button"
            className="btn btn-icon btn-sm"
            style={{ position: 'relative' }}
            onClick={() => {
              markNotificationsRead();
              notifDialogRef.current?.showModal();
            }}
            aria-label="Abrir notificaciones"
            title="Notificaciones del líder"
          >
            {unreadNotificationsCount > 0 ? <BellRing size={16} color="var(--accent)" /> : <Bell size={16} />}
            {unreadNotificationsCount > 0 && (
              <span
                className="nav-badge"
                style={{ position: 'absolute', top: -6, right: -6 }}
              >
                {unreadNotificationsCount}
              </span>
            )}
          </button>

          <button
            type="button"
            className="btn btn-icon btn-sm"
            onClick={toggleTheme}
            aria-label="Cambiar tema claro u oscuro"
            title="Cambiar tema claro/oscuro"
          >
            {scheme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
          </button>

          {currentUser && (
            <div className="row-wrap" style={{ gap: 6 }}>
              <span className="pill pill-accent">
                {currentUser.role === 'superadmin' ? (
                  <Crown size={13} />
                ) : currentUser.role === 'admin' ? (
                  <ShieldCheck size={13} />
                ) : (
                  <Music size={13} />
                )}
                {currentUser.displayName}
              </span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={logout}
                title="Cerrar sesión"
              >
                <LogOut size={15} /> Salir
              </button>
            </div>
          )}
        </div>
      </div>

      <nav className="nav-tabs" aria-label="Navegación principal">
        <button
          type="button"
          className={`nav-tab ${activeTab === 'home' ? 'active' : ''}`}
          onClick={() => onSelectTab('home')}
        >
          <Home size={16} /> Próximo Domingo
        </button>

        {isAdmin && (
          <button
            type="button"
            className={`nav-tab ${activeTab === 'admin' ? 'active' : ''}`}
            onClick={() => onSelectTab('admin')}
          >
            <LayoutDashboard size={16} /> Dashboard Admin
            {pendingUsersCount > 0 && <span className="nav-badge">{pendingUsersCount}</span>}
          </button>
        )}

        <button
          type="button"
          className={`nav-tab ${activeTab === 'songs' ? 'active' : ''}`}
          onClick={() => onSelectTab('songs')}
        >
          <Music size={16} /> Canciones
        </button>

        <button
          type="button"
          className={`nav-tab ${activeTab === 'schedule' ? 'active' : ''}`}
          onClick={() => onSelectTab('schedule')}
        >
          <Calendar size={16} /> Cronograma
        </button>

        <button
          type="button"
          className={`nav-tab ${activeTab === 'proposals' ? 'active' : ''}`}
          onClick={() => onSelectTab('proposals')}
        >
          <Lightbulb size={16} /> Propuestas
          {pendingProposalsCount > 0 && <span className="nav-badge">{pendingProposalsCount}</span>}
        </button>

        {isAdmin && (
          <button
            type="button"
            className={`nav-tab ${activeTab === 'tools' ? 'active' : ''}`}
            onClick={() => onSelectTab('tools')}
          >
            <Database size={16} /> Importar / Respaldo
          </button>
        )}
      </nav>

      {/* Native-style Bottom Tab Bar for Mobile */}
      <nav className="mobile-bottom-nav no-print" aria-label="Navegación móvil">
        <button
          type="button"
          className={`mobile-nav-btn ${activeTab === 'home' ? 'active' : ''}`}
          onClick={() => onSelectTab('home')}
        >
          <Home size={20} />
          <span>Domingo</span>
        </button>

        <button
          type="button"
          className={`mobile-nav-btn ${activeTab === 'songs' ? 'active' : ''}`}
          onClick={() => onSelectTab('songs')}
        >
          <Music size={20} />
          <span>Canciones</span>
        </button>

        <button
          type="button"
          className={`mobile-nav-btn ${activeTab === 'schedule' ? 'active' : ''}`}
          onClick={() => onSelectTab('schedule')}
        >
          <Calendar size={20} />
          <span>Agenda</span>
        </button>

        <button
          type="button"
          className={`mobile-nav-btn ${activeTab === 'proposals' ? 'active' : ''}`}
          onClick={() => onSelectTab('proposals')}
        >
          <Lightbulb size={20} />
          <span>Propuestas</span>
          {pendingProposalsCount > 0 && <span className="mobile-nav-dot">{pendingProposalsCount}</span>}
        </button>

        {isAdmin && (
          <button
            type="button"
            className={`mobile-nav-btn ${activeTab === 'admin' || activeTab === 'tools' ? 'active' : ''}`}
            onClick={() => onSelectTab('admin')}
          >
            <LayoutDashboard size={20} />
            <span>Admin</span>
            {pendingUsersCount > 0 && <span className="mobile-nav-dot">{pendingUsersCount}</span>}
          </button>
        )}
      </nav>
      {/* Native <dialog> Notification Center & Mobile Push Opt-In */}
      <dialog ref={notifDialogRef} aria-labelledby="notif-modal-title">
        <div className="stack">
          <div className="row-between">
            <h1 id="notif-modal-title" style={{ fontSize: '1.3rem' }}>
              <Bell size={18} style={{ verticalAlign: 'middle', marginRight: 6 }} />
              Notificaciones del equipo
            </h1>
            <button
              type="button"
              className="btn btn-sm btn-icon"
              aria-label="Cerrar"
              onClick={() => notifDialogRef.current?.close()}
            >
              <X size={16} />
            </button>
          </div>

          <div className="card" style={{ background: 'var(--surface-2)', padding: 12 }}>
            <div className="row-between">
              <div>
                <strong style={{ fontSize: '0.92rem' }}>Notificaciones en este dispositivo</strong>
                <div className="muted" style={{ fontSize: '0.8rem' }}>
                  {pushPermission === 'granted'
                    ? 'Activadas · Recibirás avisos y recordatorios del líder.'
                    : isIOSDevice() && !isStandalonePWA()
                      ? 'En iPhone: primero toca Compartir → "Agregar a pantalla de inicio" y abre la app desde ahí.'
                      : 'Actívalas para recibir avisos del líder directo en tu celular.'}
                </div>
              </div>
              <button
                type="button"
                className={`btn btn-sm ${pushPermission === 'granted' ? 'btn-ok' : 'btn-primary'}`}
                onClick={enableMobilePush}
              >
                <BellRing size={14} />
                {pushPermission === 'granted' ? 'Probar / Re-vincular' : 'Activar Push'}
              </button>
            </div>
          </div>

          <div className="stack" style={{ gap: 8 }}>
            {notifications.filter(
              (n) => n.groupId === 'all' || !activeGroupId || n.groupId === activeGroupId
            ).length === 0 ? (
              <p className="muted" style={{ margin: 0, textAlign: 'center', padding: 16 }}>
                No hay notificaciones todavía.
              </p>
            ) : (
              notifications
                .filter((n) => n.groupId === 'all' || !activeGroupId || n.groupId === activeGroupId)
                .map((n) => (
                  <div key={n.id} className="card card-accent" style={{ padding: 12 }}>
                    <div className="row-between">
                      <strong>{n.title}</strong>
                      <span className="muted" style={{ fontSize: '0.76rem' }}>
                        {new Date(n.createdAt).toLocaleString('es-ES', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <p style={{ margin: '6px 0 4px', fontSize: '0.92rem' }}>{n.body}</p>
                    <span className="muted" style={{ fontSize: '0.78rem' }}>
                      Enviado por {n.senderName}
                    </span>
                  </div>
                ))
            )}
          </div>
        </div>
      </dialog>
    </header>
  );
}
