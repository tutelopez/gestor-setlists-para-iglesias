import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  BellOff,
  BellRing,
  Check,
  ChevronRight,
  Crown,
  Database,
  Download,
  FileUp,
  FolderPlus,
  Link2,
  LogOut,
  Moon,
  MoreVertical,
  Music,
  Palette,
  PlusSquare,
  Send,
  Share,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { analyzeSong } from '../lib/chords';
import { isIOSDevice, isStandalonePWA } from '../lib/push';
import { usePwaInstall } from '../lib/pwa';
import { copyTextToClipboard } from '../lib/whatsapp';
import { CREW_ROLES, MAX_GROUPS_PER_ADMIN, type SongTempo, type UserRole } from '../types';

type SubView = 'menu' | 'push' | 'prefs' | 'team' | 'groups' | 'backup' | 'branding';

type PrefToggleKey =
  | 'leaderDeclineAlerts'
  | 'leaderAccessRequests'
  | 'leaderNewProposals'
  | 'leaderPreSummary'
  | 'musicianAssignment'
  | 'musicianProposalFeedback'
  | 'musicianPendingNudge'
  | 'musicianVocalWarmup'
  | 'allSetlistPublished'
  | 'allRehearsalOverride'
  | 'allNewStudySong'
  | 'allLiveStage'
  | 'allWeeklySongUpdated';

const PREF_SECTIONS: Array<{
  title: string;
  items: Array<{ key: PrefToggleKey; label: string; sub: string }>;
}> = [
  {
    title: 'Para el líder',
    items: [
      { key: 'leaderDeclineAlerts', label: 'Bajas inmediatas', sub: 'Cuando alguien marca “No puedo” en un servicio o ensayo' },
      { key: 'leaderAccessRequests', label: 'Solicitudes de ingreso', sub: 'Cuando un músico nuevo se registra' },
      { key: 'leaderNewProposals', label: 'Propuestas y arreglos', sub: 'Canciones para domingo, ensayo o cambios de tono y letra' },
      { key: 'leaderPreSummary', label: 'Resumen 24h antes', sub: 'Confirmados y pendientes del servicio y del ensayo' },
    ],
  },
  {
    title: 'Para cada músico',
    items: [
      { key: 'musicianAssignment', label: 'Te toca servir', sub: 'Al ser asignado en un instrumento o voz, y qué canciones le toca cantar' },
      { key: 'musicianProposalFeedback', label: 'Respuesta a tu propuesta', sub: 'Cuando el líder aprueba tu canción o arreglo' },
      { key: 'musicianPendingNudge', label: 'Confirmación pendiente (48h)', sub: 'Solo a quienes no respondieron todavía' },
      { key: 'musicianVocalWarmup', label: 'Calentar la voz (1h antes)', sub: 'Solo a quienes cantan en ese servicio' },
    ],
  },
  {
    title: 'Para todos',
    items: [
      { key: 'allSetlistPublished', label: 'Setlist publicada o modificada', sub: 'Al guardar la setlist con el aviso activado' },
      { key: 'allRehearsalOverride', label: 'Cambio de día de ensayo', sub: 'Cuando el ensayo se mueve por única vez' },
      { key: 'allNewStudySong', label: 'Canción nueva para estudiar', sub: 'Apenas se suma al próximo ensayo' },
      { key: 'allLiveStage', label: 'Atril en vivo iniciado', sub: 'Cuando el líder empieza a dirigir' },
      { key: 'allWeeklySongUpdated', label: 'Cambio en canción de la semana', sub: 'Tono o letra actualizados en la setlist próxima' },
    ],
  },
];

export function AdminDashboard() {
  const {
    currentUser,
    users,
    groups,
    songs,
    services,
    proposals,
    activeGroup,
    activeGroupId,
    createGroup,
    deleteGroup,
    approveUser,
    rejectUser,
    updateUserRole,
    preAuthorizeUser,
    importSongsBatch,
    exportBackupJSON,
    importBackupJSON,
    seedInitialChurchData,
    churchSettings,
    updateChurchSettings,
    notifications,
    pushPermission,
    registeredTokensCount,
    enableMobilePush,
    sendLeaderNotification,
    deleteNotification,
    notificationPrefs,
    saveNotificationPrefs,
    deviceMuteAutoAlerts,
    setDeviceMuteAutoAlerts,
    logout,
    showToast,
  } = useApp();

  const [prefsDraft, setPrefsDraft] = useState(notificationPrefs);
  const [savingPrefs, setSavingPrefs] = useState(false);
  useEffect(() => {
    setPrefsDraft(notificationPrefs);
  }, [notificationPrefs]);

  const [subView, setSubView] = useState<SubView>('menu');
  const installSheetRef = useRef<HTMLDialogElement>(null);
  const { platform, isInstalled, canPromptNative, triggerNativeInstall } = usePwaInstall();
  const [guideTab, setGuideTab] = useState<'android' | 'ios'>(() =>
    platform === 'ios' ? 'ios' : 'android'
  );

  // Theme control synced with <meta name="color-scheme">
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

  const applyTheme = (next: 'light dark' | 'light' | 'dark') => {
    setScheme(next);
    try {
      if (next === 'light dark') localStorage.removeItem('ipc-color-scheme');
      else localStorage.setItem('ipc-color-scheme', next);
    } catch {
      // ignore
    }
  };

  const isSuperadmin = currentUser?.role === 'superadmin';
  const isAdmin = isSuperadmin || currentUser?.role === 'admin';

  const ownedGroups = groups.filter((g) => g.adminId === currentUser?.uid);
  const canCreateMoreGroups = isSuperadmin || ownedGroups.length < MAX_GROUPS_PER_ADMIN;
  const pendingUsers = users.filter((u) => u.status === 'pending');
  const approvedUsers = users.filter((u) => u.status === 'approved');

  // Forms state
  const [groupName, setGroupName] = useState('');
  const [groupDesc, setGroupDesc] = useState('');

  const [newEmail, setNewEmail] = useState('');
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState<'admin' | 'musician'>('musician');
  const [newInstrument, setNewInstrument] = useState<string>(CREW_ROLES[0]);
  const [newGroupId, setNewGroupId] = useState<string>(activeGroupId || groups[0]?.id || '');

  const [pushTitle, setPushTitle] = useState('');
  const [pushBody, setPushBody] = useState('');
  const [pushTargetGroup, setPushTargetGroup] = useState<string>('all');
  const [sendingPush, setSendingPush] = useState(false);

  const [bulkText, setBulkText] = useState('');
  const [defaultTempo, setDefaultTempo] = useState<SongTempo>('lenta');
  const [seeding, setSeeding] = useState(false);

  const [brandName, setBrandName] = useState(churchSettings.churchName);
  const [brandSubtitle, setBrandSubtitle] = useState(churchSettings.subtitle);
  const [brandLogo, setBrandLogo] = useState(churchSettings.logoUrl || '/ipc-logo.jpg');
  const [brandAccent, setBrandAccent] = useState(churchSettings.accentColor || '');

  const handleDownloadFullBackup = () => {
    const json = exportBackupJSON();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `respaldo-ipc-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Respaldo JSON descargado');
  };

  const handleRestoreBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      await importBackupJSON(text);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al restaurar respaldo', 'err');
    } finally {
      e.target.value = '';
    }
  };

  const handleBulkImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bulkText.trim()) return;
    const blocks = bulkText
      .split(/\n---+\n/)
      .map((b) => b.trim())
      .filter(Boolean);
    const parsed = blocks.map((block) => {
      const lines = block.split('\n');
      const header = lines[0] || 'Sin título';
      const [rawTitle, rawArtist] = header.split(' - ');
      const body = lines.slice(1).join('\n').trim();
      const analysis = analyzeSong(body);
      return {
        title: (rawTitle || 'Sin título').trim(),
        artist: (rawArtist || 'Desconocido').trim(),
        originalKey: analysis.estimatedKey || 'C',
        tempo: defaultTempo,
        lyricsChords: body,
      };
    });
    await importSongsBatch(parsed);
    setBulkText('');
  };

  // --- SUB-VIEW 1: CUSTOM LEADER PUSH ---
  if (subView === 'push' && isAdmin) {
    return (
      <div className="stack">
        <div className="row-wrap">
          <button type="button" className="btn btn-sm btn-tinted" onClick={() => setSubView('menu')}>
            <ArrowLeft size={16} /> Volver
          </button>
          <h2>Notificaciones Push</h2>
        </div>

        <div className="surface-panel stack">
          <div className="row-wrap" style={{ gap: 6 }}>
            <button
              type="button"
              className="btn btn-sm btn-soft"
              onClick={() => {
                setPushTitle('Setlist del domingo lista');
                setPushBody('Ya están publicadas las canciones y tonalidades para este domingo.');
              }}
            >
              Setlist lista
            </button>
            <button
              type="button"
              className="btn btn-sm btn-soft"
              onClick={() => {
                setPushTitle('Recordatorio de ensayo');
                setPushBody('Nos vemos hoy en el ensayo de alabanza. Revisen los tonos en la app.');
              }}
            >
              Ensayo hoy
            </button>
            <button
              type="button"
              className="btn btn-sm btn-soft"
              onClick={() => {
                setPushTitle('Cambio en el repertorio');
                setPushBody('Actualizamos una canción o tonalidad del próximo servicio.');
              }}
            >
              Cambio de tono
            </button>
          </div>

          <form
            className="stack-sm"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!pushTitle.trim() || !pushBody.trim()) return;
              setSendingPush(true);
              try {
                await sendLeaderNotification({
                  title: pushTitle,
                  body: pushBody,
                  groupId: pushTargetGroup,
                });
                setPushTitle('');
                setPushBody('');
              } finally {
                setSendingPush(false);
              }
            }}
          >
            <div className="field">
              <label htmlFor="push-target">Destinatarios</label>
              <select
                id="push-target"
                value={pushTargetGroup}
                onChange={(e) => setPushTargetGroup(e.target.value)}
              >
                <option value="all">Toda la iglesia (todos los grupos)</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    Solo grupo: {g.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="push-title">Título</label>
              <input
                id="push-title"
                type="text"
                required
                maxLength={120}
                placeholder="Ej. Ensayo hoy 19:00 hs"
                value={pushTitle}
                onChange={(e) => setPushTitle(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="push-body">Mensaje</label>
              <textarea
                id="push-body"
                required
                rows={3}
                maxLength={600}
                style={{ minHeight: 92 }}
                placeholder="Escribe el aviso que llegará al celular de los músicos..."
                value={pushBody}
                onChange={(e) => setPushBody(e.target.value)}
              />
            </div>

            <button type="submit" className="btn btn-primary btn-block" disabled={sendingPush}>
              <Send size={16} /> {sendingPush ? 'Enviando...' : 'Enviar notificación al equipo'}
            </button>
          </form>
        </div>

        {notifications.length > 0 && (
          <section className="stack-sm">
            <h3>Historial enviado ({notifications.length})</h3>
            <div className="list-group">
              {notifications.slice(0, 10).map((n) => (
                <div key={n.id} className="list-row">
                  <div className="list-row-main">
                    <div className="list-row-title">{n.title}</div>
                    <div className="list-row-sub">
                      {n.body} · por {n.senderName}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm btn-icon btn-danger"
                    aria-label="Eliminar aviso"
                    onClick={() => deleteNotification(n.id)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    );
  }

  // --- SUB-VIEW 1B: AUTOMATIC NOTIFICATION PREFERENCES & QUIET HOURS ---
  if (subView === 'prefs' && isAdmin) {
    return (
      <div className="stack">
        <div className="row-wrap">
          <button type="button" className="btn btn-sm btn-tinted" onClick={() => setSubView('menu')}>
            <ArrowLeft size={16} /> Volver
          </button>
          <h2>Avisos automáticos</h2>
        </div>
        <p className="muted" style={{ margin: 0, fontSize: '0.86rem' }}>
          Configuración para {activeGroup?.name || 'el grupo activo'}. Los avisos manuales del líder y el Atril en vivo siempre llegan.
        </p>

        <section className="surface-panel stack-sm">
          <label className="row-between" style={{ cursor: 'pointer' }}>
            <span>
              <strong style={{ fontSize: '0.92rem' }}>Horario silencioso</strong>
              <span className="muted" style={{ display: 'block', fontSize: '0.8rem' }}>
                No enviar avisos automáticos en este rango
              </span>
            </span>
            <input
              type="checkbox"
              checked={prefsDraft.quietHoursEnabled}
              onChange={(e) => setPrefsDraft({ ...prefsDraft, quietHoursEnabled: e.target.checked })}
              style={{ width: 22, height: 22, minHeight: 22 }}
            />
          </label>
          {prefsDraft.quietHoursEnabled && (
            <div className="grid-2">
              <div className="field">
                <label htmlFor="quiet-start">Desde</label>
                <input
                  id="quiet-start"
                  type="time"
                  value={prefsDraft.quietStart}
                  onChange={(e) => setPrefsDraft({ ...prefsDraft, quietStart: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="quiet-end">Hasta</label>
                <input
                  id="quiet-end"
                  type="time"
                  value={prefsDraft.quietEnd}
                  onChange={(e) => setPrefsDraft({ ...prefsDraft, quietEnd: e.target.value })}
                />
              </div>
            </div>
          )}
        </section>

        {PREF_SECTIONS.map((section) => (
          <section key={section.title} className="stack-sm">
            <h3 className="muted" style={{ fontSize: '0.84rem' }}>
              {section.title}
            </h3>
            <div className="list-group">
              {section.items.map((item) => (
                <label key={item.key} className="list-row" style={{ cursor: 'pointer' }}>
                  <div className="list-row-main">
                    <div className="list-row-title">{item.label}</div>
                    <div className="list-row-sub">{item.sub}</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={prefsDraft[item.key]}
                    onChange={(e) => setPrefsDraft({ ...prefsDraft, [item.key]: e.target.checked })}
                    style={{ width: 22, height: 22, minHeight: 22, flexShrink: 0 }}
                  />
                </label>
              ))}
            </div>
          </section>
        ))}

        <button
          type="button"
          className="btn btn-primary btn-block"
          disabled={savingPrefs}
          onClick={async () => {
            setSavingPrefs(true);
            try {
              const { groupId: _g, updatedAt: _u, ...rest } = prefsDraft;
              await saveNotificationPrefs(rest);
            } finally {
              setSavingPrefs(false);
            }
          }}
        >
          <Check size={16} /> {savingPrefs ? 'Guardando...' : 'Guardar preferencias'}
        </button>
      </div>
    );
  }

  // --- SUB-VIEW 2: TEAM & ACCESS REQUESTS ---
  if (subView === 'team' && isAdmin) {
    return (
      <div className="stack">
        <div className="row-wrap">
          <button type="button" className="btn btn-sm btn-tinted" onClick={() => setSubView('menu')}>
            <ArrowLeft size={16} /> Volver
          </button>
          <h2>Equipo y Solicitudes</h2>
        </div>

        {/* Pending Requests */}
        <section className="stack-sm">
          <h3>Solicitudes pendientes ({pendingUsers.length})</h3>
          {pendingUsers.length === 0 ? (
            <div className="surface-tinted muted" style={{ fontSize: '0.88rem' }}>
              No hay solicitudes pendientes en este momento.
            </div>
          ) : (
            <div className="list-group">
              {pendingUsers.map((u) => (
                <div key={u.uid} className="list-row">
                  <div className="list-row-main">
                    <div className="list-row-title">
                      {u.displayName}{' '}
                      <span className="pill pill-warn">
                        {u.role === 'admin' ? 'Pide ser Líder' : 'Músico'}
                      </span>
                    </div>
                    <div className="list-row-sub">
                      {u.email}
                      {u.instrument ? ` · ${u.instrument}` : ''}
                    </div>
                  </div>
                  {(isSuperadmin || u.role === 'musician') && (
                    <div className="list-row-end">
                      <button
                        type="button"
                        className="btn btn-sm btn-ok"
                        onClick={() => approveUser(u.uid, u.requestedGroupId || activeGroupId)}
                      >
                        <Check size={14} /> Aprobar
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-icon btn-danger"
                        aria-label="Rechazar"
                        onClick={() => rejectUser(u.uid)}
                      >
                        <X size={14} />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Pre-authorize / Add Member */}
        <section className="surface-panel stack-sm">
          <h3>Dar de alta integrante</h3>
          <form
            className="stack-sm"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newEmail.trim() || !newName.trim()) return;
              await preAuthorizeUser(
                newEmail,
                newName,
                newRole,
                newInstrument,
                newGroupId || activeGroupId
              );
              setNewEmail('');
              setNewName('');
            }}
          >
            <div className="grid-2">
              <div className="field">
                <label htmlFor="add-name">Nombre</label>
                <input
                  id="add-name"
                  type="text"
                  required
                  placeholder="Ej. Ana López"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="add-email">Correo Google / Email</label>
                <input
                  id="add-email"
                  type="email"
                  required
                  placeholder="ana@gmail.com"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                />
              </div>
            </div>

            <div className="grid-2">
              <div className="field">
                <label htmlFor="add-inst">Instrumento</label>
                <select
                  id="add-inst"
                  value={newInstrument}
                  onChange={(e) => setNewInstrument(e.target.value)}
                >
                  {CREW_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="add-grp">Grupo</label>
                <select
                  id="add-grp"
                  value={newGroupId}
                  onChange={(e) => setNewGroupId(e.target.value)}
                >
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {isSuperadmin && (
              <div className="field">
                <label htmlFor="add-role">Rol</label>
                <select
                  id="add-role"
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as 'admin' | 'musician')}
                >
                  <option value="musician">Integrante (Músico)</option>
                  <option value="admin">Líder / Administrador</option>
                </select>
              </div>
            )}

            <button type="submit" className="btn btn-primary btn-block">
              <UserPlus size={16} /> Autorizar integrante
            </button>
          </form>
        </section>

        {/* Approved Team */}
        <section className="stack-sm">
          <h3>Equipo activo ({approvedUsers.length})</h3>
          <div className="list-group">
            {approvedUsers.map((u) => (
              <div key={u.uid} className="list-row">
                <div className="list-row-main">
                  <div className="list-row-title">{u.displayName}</div>
                  <div className="list-row-sub">
                    {u.email}
                    {u.instrument ? ` · ${u.instrument}` : ''}
                  </div>
                </div>
                {isSuperadmin && u.uid !== currentUser?.uid ? (
                  <select
                    aria-label={`Rol de ${u.displayName}`}
                    value={u.role}
                    onChange={(e) => updateUserRole(u.uid, e.target.value as UserRole)}
                    style={{ width: 'auto', minHeight: 36, padding: '4px 10px', fontSize: '0.8rem' }}
                  >
                    <option value="musician">Músico</option>
                    <option value="admin">Líder</option>
                    <option value="superadmin">Superadmin</option>
                  </select>
                ) : (
                  <span className="pill pill-accent">
                    {u.role === 'superadmin' ? 'Superadmin' : u.role === 'admin' ? 'Líder' : 'Músico'}
                  </span>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>
    );
  }

  // --- SUB-VIEW 3: WORSHIP GROUPS (MAX 3 PER LEADER) ---
  if (subView === 'groups' && isAdmin) {
    return (
      <div className="stack">
        <div className="row-between">
          <div className="row-wrap">
            <button type="button" className="btn btn-sm btn-tinted" onClick={() => setSubView('menu')}>
              <ArrowLeft size={16} /> Volver
            </button>
            <h2>Grupos de Alabanza</h2>
          </div>
          {!isSuperadmin && (
            <span className="pill pill-accent">
              {ownedGroups.length} / {MAX_GROUPS_PER_ADMIN}
            </span>
          )}
        </div>

        <div className="list-group">
          {groups.map((g) => (
            <div key={g.id} className="list-row">
              <div className="list-row-main">
                <div className="list-row-title">{g.name}</div>
                <div className="list-row-sub">
                  {g.description || 'Equipo de alabanza'} · {g.memberIds.length} integrantes
                </div>
              </div>
              <div className="list-row-end">
                <button
                  type="button"
                  className="btn btn-sm btn-soft"
                  onClick={async () => {
                    const url = `${window.location.origin}/?invite=${encodeURIComponent(g.id)}`;
                    const ok = await copyTextToClipboard(url);
                    showToast(
                      ok ? `Link de invitación copiado para ${g.name}` : 'Error al copiar',
                      ok ? 'ok' : 'err'
                    );
                  }}
                >
                  <Link2 size={14} /> Invitar
                </button>
                {(isSuperadmin || g.adminId === currentUser?.uid) && groups.length > 1 && (
                  <button
                    type="button"
                    className="btn btn-sm btn-icon btn-danger"
                    aria-label="Eliminar grupo"
                    onClick={() => {
                      if (window.confirm(`¿Eliminar el grupo "${g.name}"?`)) {
                        void deleteGroup(g.id);
                      }
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        <section className="surface-panel stack-sm">
          <h3>Crear nuevo grupo (máx. {MAX_GROUPS_PER_ADMIN} por líder)</h3>
          <form
            className="stack-sm"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!groupName.trim()) return;
              const ok = await createGroup(groupName, groupDesc);
              if (ok) {
                setGroupName('');
                setGroupDesc('');
              }
            }}
          >
            <div className="field">
              <label htmlFor="grp-name">Nombre del grupo</label>
              <input
                id="grp-name"
                type="text"
                required
                disabled={!canCreateMoreGroups}
                placeholder="Ej. Alabanza Jóvenes"
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="grp-desc">Descripción</label>
              <input
                id="grp-desc"
                type="text"
                disabled={!canCreateMoreGroups}
                placeholder="Ej. Reuniones de sábados"
                value={groupDesc}
                onChange={(e) => setGroupDesc(e.target.value)}
              />
            </div>
            <button type="submit" className="btn btn-primary btn-block" disabled={!canCreateMoreGroups}>
              <FolderPlus size={16} />
              {canCreateMoreGroups
                ? 'Crear grupo'
                : `Límite de ${MAX_GROUPS_PER_ADMIN} grupos alcanzado`}
            </button>
          </form>
        </section>
      </div>
    );
  }

  // --- SUB-VIEW 4: FULL BACKUP & BULK IMPORT ---
  if (subView === 'backup' && isAdmin) {
    return (
      <div className="stack">
        <div className="row-wrap">
          <button type="button" className="btn btn-sm btn-tinted" onClick={() => setSubView('menu')}>
            <ArrowLeft size={16} /> Volver
          </button>
          <h2>Respaldo e Importación</h2>
        </div>

        <section className="surface-panel stack-sm">
          <h3>Respaldo Total del Repertorio</h3>
          <p className="muted" style={{ margin: 0, fontSize: '0.86rem' }}>
            Incluye {songs.length} canciones, {groups.length} grupos, {services.length} servicios y{' '}
            {proposals.length} propuestas en un archivo JSON.
          </p>
          <div className="grid-2">
            <button type="button" className="btn btn-primary" onClick={handleDownloadFullBackup}>
              <Download size={16} /> Descargar JSON
            </button>
            <label className="btn btn-tinted" style={{ cursor: 'pointer' }}>
              <FileUp size={16} /> Restaurar JSON
              <input
                type="file"
                accept="application/json"
                onChange={handleRestoreBackup}
                style={{ display: 'none' }}
              />
            </label>
          </div>
          {songs.length === 0 && (
            <button
              type="button"
              className="btn btn-soft btn-block"
              disabled={seeding}
              onClick={async () => {
                setSeeding(true);
                try {
                  await seedInitialChurchData();
                } finally {
                  setSeeding(false);
                }
              }}
            >
              <Sparkles size={16} /> {seeding ? 'Cargando...' : 'Cargar repertorio cristiano de ejemplo'}
            </button>
          )}
        </section>

        <section className="surface-panel stack-sm">
          <h3>Importar canciones en bloque</h3>
          <p className="muted" style={{ margin: 0, fontSize: '0.84rem' }}>
            Separa varias canciones con <code>---</code>. Primera línea: <code>Título - Artista</code>.
          </p>
          <form onSubmit={handleBulkImport} className="stack-sm">
            <div className="field">
              <label htmlFor="imp-tempo">Sección por defecto</label>
              <select
                id="imp-tempo"
                value={defaultTempo}
                onChange={(e) => setDefaultTempo(e.target.value as SongTempo)}
              >
                <option value="lenta">Lenta (Adoración)</option>
                <option value="rapida">Rápida (Alabanza)</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="imp-text">Letras con acordes</label>
              <textarea
                id="imp-text"
                className="mono-input"
                rows={8}
                placeholder={`Tu Fidelidad - Marcos Witt\nD             Bm7\nTu fidelidad es grande...`}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
              />
            </div>
            <button type="submit" className="btn btn-primary btn-block">
              <Upload size={16} /> Importar y analizar
            </button>
          </form>
        </section>
      </div>
    );
  }

  // --- SUB-VIEW 5: CHURCH BRANDING (SUPERADMIN / SAAS) ---
  if (subView === 'branding' && isSuperadmin) {
    return (
      <div className="stack">
        <div className="row-wrap">
          <button type="button" className="btn btn-sm btn-tinted" onClick={() => setSubView('menu')}>
            <ArrowLeft size={16} /> Volver
          </button>
          <h2>Identidad de la Iglesia</h2>
        </div>

        <form
          className="surface-panel stack-sm"
          onSubmit={async (e) => {
            e.preventDefault();
            await updateChurchSettings({
              churchName: brandName,
              subtitle: brandSubtitle,
              logoUrl: brandLogo,
              accentColor: brandAccent,
            });
          }}
        >
          <div className="field">
            <label htmlFor="brand-name">Nombre de la iglesia</label>
            <input
              id="brand-name"
              type="text"
              required
              value={brandName}
              onChange={(e) => setBrandName(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="brand-sub">Subtítulo o versículo</label>
            <input
              id="brand-sub"
              type="text"
              value={brandSubtitle}
              onChange={(e) => setBrandSubtitle(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="brand-logo">URL del logo</label>
            <input
              id="brand-logo"
              type="text"
              value={brandLogo}
              onChange={(e) => setBrandLogo(e.target.value)}
              placeholder="/ipc-logo.jpg o https://..."
            />
          </div>
          <div className="field">
            <label>Color de acento</label>
            <div className="row-wrap">
              {[
                { label: 'Ámbar IPC', hex: '' },
                { label: 'Azul', hex: '#2563eb' },
                { label: 'Esmeralda', hex: '#0f766e' },
                { label: 'Púrpura', hex: '#7c3aed' },
                { label: 'Carmesí', hex: '#dc2626' },
              ].map((c) => (
                <button
                  key={c.label}
                  type="button"
                  className={`btn btn-sm ${brandAccent === c.hex ? 'btn-primary' : 'btn-tinted'}`}
                  onClick={() => setBrandAccent(c.hex)}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>
          <button type="submit" className="btn btn-primary btn-block">
            Guardar identidad visual
          </button>
        </form>
      </div>
    );
  }

  // --- MAIN NATIVE HUB MENU (BOTH FOR LEADER/ADMIN AND FOR MUSICIANS) ---
  return (
    <div className="stack">
      <h1>{isAdmin ? 'Panel del Líder' : 'Mi Perfil y Ajustes'}</h1>

      {/* Profile Header Row */}
      {currentUser && (
        <div className="surface-panel row-between">
          <div className="row-wrap" style={{ gap: 12 }}>
            <span
              className="spine-num"
              style={{
                width: 44,
                height: 44,
                background: 'var(--accent-soft)',
                color: 'var(--accent)',
              }}
            >
              {isSuperadmin ? (
                <Crown size={20} />
              ) : isAdmin ? (
                <ShieldCheck size={20} />
              ) : (
                <Music size={20} />
              )}
            </span>
            <div>
              <div style={{ fontWeight: 700, fontSize: '1rem' }}>{currentUser.displayName}</div>
              <div className="muted" style={{ fontSize: '0.82rem' }}>
                {currentUser.email}
                {currentUser.instrument ? ` · ${currentUser.instrument}` : ''}
              </div>
            </div>
          </div>
          <span className="pill pill-accent">
            {isSuperadmin ? 'Superadmin' : isAdmin ? 'Líder' : 'Músico'}
          </span>
        </div>
      )}

      {/* Leader / Admin Management Group */}
      {isAdmin && (
        <section className="stack-sm">
          <h3 className="muted" style={{ fontSize: '0.84rem' }}>
            Gestión del ministerio
          </h3>
          <div className="list-group">
            <button type="button" className="list-row" onClick={() => setSubView('push')}>
              <div className="row-wrap" style={{ flex: 1, flexWrap: 'nowrap', gap: 12 }}>
                <Bell size={18} color="var(--accent)" />
                <div className="list-row-main">
                  <div className="list-row-title">Enviar Notificación Push</div>
                  <div className="list-row-sub">
                    Aviso personalizado a los celulares
                    {registeredTokensCount > 0 ? ` · ${registeredTokensCount} vinculados` : ''}
                  </div>
                </div>
              </div>
              <ChevronRight size={18} className="muted" />
            </button>

            <button type="button" className="list-row" onClick={() => setSubView('prefs')}>
              <div className="row-wrap" style={{ flex: 1, flexWrap: 'nowrap', gap: 12 }}>
                <BellRing size={18} color="var(--accent)" />
                <div className="list-row-main">
                  <div className="list-row-title">Avisos automáticos</div>
                  <div className="list-row-sub">
                    12 tipos de push · Silencio{' '}
                    {notificationPrefs.quietHoursEnabled
                      ? `${notificationPrefs.quietStart}–${notificationPrefs.quietEnd}`
                      : 'desactivado'}
                  </div>
                </div>
              </div>
              <ChevronRight size={18} className="muted" />
            </button>

            <button type="button" className="list-row" onClick={() => setSubView('team')}>
              <div className="row-wrap" style={{ flex: 1, flexWrap: 'nowrap', gap: 12 }}>
                <Users size={18} color="var(--accent)" />
                <div className="list-row-main">
                  <div className="list-row-title">Equipo y Solicitudes</div>
                  <div className="list-row-sub">
                    {approvedUsers.length} integrantes activos · Altas y aprobaciones
                  </div>
                </div>
              </div>
              <div className="list-row-end">
                {pendingUsers.length > 0 && (
                  <span className="pill pill-danger">{pendingUsers.length} nueva(s)</span>
                )}
                <ChevronRight size={18} className="muted" />
              </div>
            </button>

            <button type="button" className="list-row" onClick={() => setSubView('groups')}>
              <div className="row-wrap" style={{ flex: 1, flexWrap: 'nowrap', gap: 12 }}>
                <FolderPlus size={18} color="var(--accent)" />
                <div className="list-row-main">
                  <div className="list-row-title">Grupos de Alabanza</div>
                  <div className="list-row-sub">
                    Activo: {activeGroup?.name || 'Ninguno'} · Link de invitación
                  </div>
                </div>
              </div>
              <div className="list-row-end">
                <span className="pill">
                  {isSuperadmin ? `${groups.length}` : `${ownedGroups.length}/${MAX_GROUPS_PER_ADMIN}`}
                </span>
                <ChevronRight size={18} className="muted" />
              </div>
            </button>

            <button type="button" className="list-row" onClick={() => setSubView('backup')}>
              <div className="row-wrap" style={{ flex: 1, flexWrap: 'nowrap', gap: 12 }}>
                <Database size={18} color="var(--accent)" />
                <div className="list-row-main">
                  <div className="list-row-title">Respaldo Total e Importación</div>
                  <div className="list-row-sub">
                    Exportar JSON ({songs.length} canciones) o pegar letras en bloque
                  </div>
                </div>
              </div>
              <ChevronRight size={18} className="muted" />
            </button>

            {isSuperadmin && (
              <button type="button" className="list-row" onClick={() => setSubView('branding')}>
                <div className="row-wrap" style={{ flex: 1, flexWrap: 'nowrap', gap: 12 }}>
                  <Palette size={18} color="var(--accent)" />
                  <div className="list-row-main">
                    <div className="list-row-title">Identidad de la Iglesia</div>
                    <div className="list-row-sub">
                      {churchSettings.churchName} · Logo y color de marca
                    </div>
                  </div>
                </div>
                <ChevronRight size={18} className="muted" />
              </button>
            )}
          </div>
        </section>
      )}

      {/* Device Preferences Group (Visible to Musicians AND Leaders) */}
      <section className="stack-sm">
        <h3 className="muted" style={{ fontSize: '0.84rem' }}>
          Este dispositivo
        </h3>
        <div className="list-group">
          <div className="list-row">
            <div className="row-wrap" style={{ flex: 1, flexWrap: 'nowrap', gap: 12 }}>
              <Smartphone size={18} color="var(--accent)" />
              <div className="list-row-main">
                <div className="list-row-title">Instalar App (Android / iOS)</div>
                <div className="list-row-sub">
                  {isInstalled
                    ? 'App instalada en tu pantalla de inicio'
                    : platform === 'ios'
                      ? 'Instálala en tu iPhone o iPad como app nativa'
                      : 'Acceso directo a pantalla completa y uso sin conexión'}
                </div>
              </div>
            </div>
            {isInstalled ? (
              <button
                type="button"
                className="btn btn-sm btn-ok"
                onClick={() => installSheetRef.current?.showModal()}
              >
                <Check size={14} /> Instalada
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={async () => {
                  if (canPromptNative) {
                    const outcome = await triggerNativeInstall();
                    if (outcome === 'accepted') {
                      showToast('Instalando app en tu dispositivo');
                      return;
                    }
                  }
                  setGuideTab(platform === 'ios' ? 'ios' : 'android');
                  installSheetRef.current?.showModal();
                }}
              >
                <Download size={14} /> Instalar
              </button>
            )}
          </div>

          <div className="list-row">
            <div className="row-wrap" style={{ flex: 1, flexWrap: 'nowrap', gap: 12 }}>
              <BellRing size={18} className="muted" />
              <div className="list-row-main">
                <div className="list-row-title">Notificaciones Push</div>
                <div className="list-row-sub">
                  {pushPermission === 'granted'
                    ? 'Activadas para avisos y recordatorios 1h antes'
                    : isIOSDevice() && !isStandalonePWA()
                      ? 'En iPhone: instala primero con Agregar a inicio'
                      : 'Recibe recordatorios del servicio en tu celular'}
                </div>
              </div>
            </div>
            <button
              type="button"
              className={`btn btn-sm ${pushPermission === 'granted' ? 'btn-ok' : 'btn-primary'}`}
              onClick={enableMobilePush}
            >
              {pushPermission === 'granted' ? 'Activas' : 'Activar'}
            </button>
          </div>

          <label className="list-row" style={{ cursor: 'pointer' }}>
            <div className="row-wrap" style={{ flex: 1, flexWrap: 'nowrap', gap: 12 }}>
              <BellOff size={18} className="muted" />
              <div className="list-row-main">
                <div className="list-row-title">Silenciar avisos automáticos aquí</div>
                <div className="list-row-sub">
                  Solo en este dispositivo · Los avisos del líder siguen llegando
                </div>
              </div>
            </div>
            <input
              type="checkbox"
              checked={deviceMuteAutoAlerts}
              onChange={(e) => setDeviceMuteAutoAlerts(e.target.checked)}
              style={{ width: 22, height: 22, minHeight: 22, flexShrink: 0 }}
            />
          </label>

          <div className="list-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
            <div className="row-wrap" style={{ gap: 12 }}>
              {scheme === 'light' ? <Sun size={18} className="muted" /> : <Moon size={18} className="muted" />}
              <span className="list-row-title">Apariencia</span>
            </div>
            <div className="segmented">
              <button
                type="button"
                className={`segmented-btn ${scheme === 'dark' ? 'active' : ''}`}
                onClick={() => applyTheme('dark')}
              >
                Oscuro (Escenario)
              </button>
              <button
                type="button"
                className={`segmented-btn ${scheme === 'light' ? 'active' : ''}`}
                onClick={() => applyTheme('light')}
              >
                Claro (Día)
              </button>
              <button
                type="button"
                className={`segmented-btn ${scheme === 'light dark' ? 'active' : ''}`}
                onClick={() => applyTheme('light dark')}
              >
                Auto
              </button>
            </div>
          </div>

          <button type="button" className="list-row" onClick={logout}>
            <div className="row-wrap" style={{ gap: 12, color: 'var(--danger)' }}>
              <LogOut size={18} />
              <span style={{ fontWeight: 600 }}>Cerrar sesión</span>
            </div>
          </button>
        </div>
      </section>

      {/* Install App Bottom Sheet (Android & iOS Guide) */}
      <dialog ref={installSheetRef} aria-labelledby="install-sheet-title">
        <div className="sheet-handle" />
        <div className="stack">
          <div className="row-between">
            <h2 id="install-sheet-title">Instalar App</h2>
            <button
              type="button"
              className="btn btn-sm btn-icon btn-tinted"
              aria-label="Cerrar"
              onClick={() => installSheetRef.current?.close()}
            >
              <X size={16} />
            </button>
          </div>

          <div className="segmented" role="tablist" aria-label="Elegir sistema del teléfono">
            <button
              type="button"
              className={`segmented-btn ${guideTab === 'android' ? 'active' : ''}`}
              onClick={() => setGuideTab('android')}
            >
              Android
            </button>
            <button
              type="button"
              className={`segmented-btn ${guideTab === 'ios' ? 'active' : ''}`}
              onClick={() => setGuideTab('ios')}
            >
              iPhone / iPad (iOS)
            </button>
          </div>

          {guideTab === 'android' ? (
            <div className="stack-sm">
              {canPromptNative && (
                <button
                  type="button"
                  className="btn btn-primary btn-block"
                  onClick={async () => {
                    const outcome = await triggerNativeInstall();
                    if (outcome === 'accepted') installSheetRef.current?.close();
                  }}
                >
                  <Download size={16} /> Instalar ahora en 1 toque
                </button>
              )}

              <div className="list-group">
                <div className="list-row">
                  <div className="row-wrap" style={{ gap: 12, flexWrap: 'nowrap' }}>
                    <span className="spine-num">1</span>
                    <div className="list-row-main">
                      <div className="list-row-title">Abre el menú de Chrome</div>
                      <div className="list-row-sub">
                        Toca los tres puntos en la esquina superior derecha del navegador
                      </div>
                    </div>
                  </div>
                  <MoreVertical size={18} className="muted" />
                </div>

                <div className="list-row">
                  <div className="row-wrap" style={{ gap: 12, flexWrap: 'nowrap' }}>
                    <span className="spine-num">2</span>
                    <div className="list-row-main">
                      <div className="list-row-title">Toca “Instalar aplicación”</div>
                      <div className="list-row-sub">
                        O “Agregar a la pantalla principal” y confirma en Instalar
                      </div>
                    </div>
                  </div>
                  <Download size={18} color="var(--accent)" />
                </div>
              </div>
            </div>
          ) : (
            <div className="list-group">
              <div className="list-row">
                <div className="row-wrap" style={{ gap: 12, flexWrap: 'nowrap' }}>
                  <span className="spine-num">1</span>
                  <div className="list-row-main">
                    <div className="list-row-title">Toca el botón Compartir</div>
                    <div className="list-row-sub">
                      En la barra inferior de Safari (o superior en Chrome de iOS)
                    </div>
                  </div>
                </div>
                <Share size={18} color="var(--accent)" />
              </div>

              <div className="list-row">
                <div className="row-wrap" style={{ gap: 12, flexWrap: 'nowrap' }}>
                  <span className="spine-num">2</span>
                  <div className="list-row-main">
                    <div className="list-row-title">Elige “Agregar a inicio”</div>
                    <div className="list-row-sub">
                      Desliza la hoja de opciones hacia arriba hasta encontrarlo
                    </div>
                  </div>
                </div>
                <PlusSquare size={18} color="var(--accent)" />
              </div>

              <div className="list-row">
                <div className="row-wrap" style={{ gap: 12, flexWrap: 'nowrap' }}>
                  <span className="spine-num">3</span>
                  <div className="list-row-main">
                    <div className="list-row-title">Confirma en “Agregar”</div>
                    <div className="list-row-sub">
                      Quedará en tu pantalla con el logo de {churchSettings.churchName} y activará las notificaciones push
                    </div>
                  </div>
                </div>
                <Check size={18} color="var(--ok)" />
              </div>
            </div>
          )}
        </div>
      </dialog>
    </div>
  );
}
