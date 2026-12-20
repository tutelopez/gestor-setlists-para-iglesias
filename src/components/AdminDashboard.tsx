import React, { useState } from 'react';
import {
  Bell,
  Check,
  Crown,
  Database,
  Download,
  FileUp,
  FolderPlus,
  Lightbulb,
  Link2,
  Palette,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { copyTextToClipboard } from '../lib/whatsapp';
import { CREW_ROLES, MAX_GROUPS_PER_ADMIN, type UserRole } from '../types';

export function AdminDashboard() {
  const {
    currentUser,
    users,
    groups,
    songs,
    services,
    proposals,
    activeGroupId,
    createGroup,
    deleteGroup,
    approveUser,
    rejectUser,
    updateUserRole,
    preAuthorizeUser,
    approveProposal,
    rejectProposal,
    exportBackupJSON,
    importBackupJSON,
    seedInitialChurchData,
    churchSettings,
    updateChurchSettings,
    notifications,
    registeredTokensCount,
    sendLeaderNotification,
    deleteNotification,
    showToast,
  } = useApp();

  const [brandName, setBrandName] = useState(churchSettings.churchName);
  const [brandSubtitle, setBrandSubtitle] = useState(churchSettings.subtitle);
  const [brandLogo, setBrandLogo] = useState(churchSettings.logoUrl || '/ipc-logo.jpg');
  const [brandAccent, setBrandAccent] = useState(churchSettings.accentColor || '');
  const [section, setSection] = useState<'all' | 'push' | 'groups' | 'team' | 'backup'>('all');

  // Custom Leader Push Composer
  const [pushTitle, setPushTitle] = useState('');
  const [pushBody, setPushBody] = useState('');
  const [pushTargetGroup, setPushTargetGroup] = useState<string>('all');
  const [sendingPush, setSendingPush] = useState(false);

  const [groupName, setGroupName] = useState('');
  const [groupDesc, setGroupDesc] = useState('');

  const [newEmail, setNewEmail] = useState('');
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState<'admin' | 'musician'>('musician');
  const [newInstrument, setNewInstrument] = useState<string>(CREW_ROLES[0]);
  const [newGroupId, setNewGroupId] = useState<string>(activeGroupId || groups[0]?.id || '');
  const [seeding, setSeeding] = useState(false);

  const isSuperadmin = currentUser?.role === 'superadmin';
  const ownedGroups = groups.filter((g) => g.adminId === currentUser?.uid);
  const canCreateMoreGroups = isSuperadmin || ownedGroups.length < MAX_GROUPS_PER_ADMIN;

  const pendingUsers = users.filter((u) => u.status === 'pending');
  const approvedUsers = users.filter((u) => u.status === 'approved');
  const pendingProposals = proposals.filter((p) => p.status === 'pending');
  const fastCount = songs.filter((s) => s.tempo === 'rapida').length;
  const slowCount = songs.filter((s) => s.tempo === 'lenta').length;

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupName.trim()) return;
    const ok = await createGroup(groupName, groupDesc);
    if (ok) {
      setGroupName('');
      setGroupDesc('');
    }
  };

  const handlePreAuthorize = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEmail.trim() || !newName.trim()) return;
    await preAuthorizeUser(newEmail, newName, newRole, newInstrument, newGroupId || activeGroupId);
    setNewEmail('');
    setNewName('');
  };

  const handleDownloadFullBackup = () => {
    const json = exportBackupJSON();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `respaldo-total-ipc-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Respaldo total del repertorio descargado');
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

  const handleSeedInitial = async () => {
    setSeeding(true);
    try {
      await seedInitialChurchData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo cargar el repertorio inicial.', 'err');
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="stack">
      <div className="row-between">
        <h2>
          {isSuperadmin ? 'Panel Superadmin · Control Total' : 'Dashboard de Administrador'}
        </h2>
        <span className="pill pill-accent">
          {isSuperadmin ? <Crown size={14} /> : <ShieldCheck size={14} />}
          {isSuperadmin ? 'Superadmin' : `Grupos creados: ${ownedGroups.length} / ${MAX_GROUPS_PER_ADMIN}`}
        </span>
      </div>

      {/* KPIs */}
      <div className="grid-4">
        <div className="stat-card">
          <div className="stat-value">
            {isSuperadmin ? groups.length : `${ownedGroups.length}/${MAX_GROUPS_PER_ADMIN}`}
          </div>
          <div className="stat-label">Grupos de Alabanza</div>
        </div>
        <div className="stat-card">
          <div className="stat-value">{songs.length}</div>
          <div className="stat-label">
            Canciones ({fastCount} rápidas · {slowCount} lentas)
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-value">{pendingProposals.length}</div>
          <div className="stat-label">Propuestas Pendientes</div>
        </div>
        <div className="stat-card">
          <div className="stat-value">{pendingUsers.length}</div>
          <div className="stat-label">Solicitudes de Acceso</div>
        </div>
      </div>

      {/* Quick Section Filter (ideal for Mobile & Tablet) */}
      <div className="sub-tabs" role="tablist" aria-label="Secciones del panel administrador">
        <button
          type="button"
          className={`btn btn-sm ${section === 'all' ? 'btn-primary' : ''}`}
          onClick={() => setSection('all')}
        >
          Todo
        </button>
        <button
          type="button"
          className={`btn btn-sm ${section === 'push' ? 'btn-primary' : ''}`}
          onClick={() => setSection('push')}
        >
          <Bell size={14} /> Notificaciones Push
        </button>
        <button
          type="button"
          className={`btn btn-sm ${section === 'groups' ? 'btn-primary' : ''}`}
          onClick={() => setSection('groups')}
        >
          Grupos y Propuestas ({pendingProposals.length})
        </button>
        <button
          type="button"
          className={`btn btn-sm ${section === 'team' ? 'btn-primary' : ''}`}
          onClick={() => setSection('team')}
        >
          Equipo y Accesos ({pendingUsers.length})
        </button>
        <button
          type="button"
          className={`btn btn-sm ${section === 'backup' ? 'btn-primary' : ''}`}
          onClick={() => setSection('backup')}
        >
          Respaldo y Marca
        </button>
      </div>

      {/* Quick Initial Repertoire Seed when DB is empty */}
      {songs.length === 0 && (
        <section className="card-hero row-between">
          <div>
            <h3>
              <Sparkles size={18} style={{ verticalAlign: 'middle', marginRight: 6 }} />
              Tu repertorio en Firebase está listo para comenzar
            </h3>
            <p className="muted" style={{ margin: '4px 0 0', fontSize: '0.9rem' }}>
              Puedes cargar en 1 clic el grupo base <strong>Alabanza Domingos</strong> + 5 canciones cristianas con acordes (rápidas y lentas) y el setlist del próximo domingo.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            disabled={seeding}
            onClick={handleSeedInitial}
          >
            <Sparkles size={16} /> {seeding ? 'Cargando...' : 'Cargar repertorio inicial'}
          </button>
        </section>
      )}

      {/* Custom Leader Push Notification Composer */}
      {(section === 'all' || section === 'push') && (
        <section className="card card-accent stack">
          <div className="row-between">
            <div>
              <h3>
                <Bell size={18} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                Notificación Push Personalizada del Líder
              </h3>
              <p className="muted" style={{ margin: '4px 0 0', fontSize: '0.86rem' }}>
                Envía un aviso inmediato a los celulares del equipo y a la campana de la app.
                {registeredTokensCount > 0 ? ` · ${registeredTokensCount} dispositivo(s) FCM vinculados.` : ''}
              </p>
            </div>
          </div>

          <div className="row-wrap">
            <span className="muted" style={{ fontSize: '0.8rem' }}>Plantillas rápidas:</span>
            <button
              type="button"
              className="btn btn-sm btn-soft"
              onClick={() => {
                setPushTitle('🎵 Setlist del domingo lista');
                setPushBody('Ya están publicadas las canciones y tonalidades para este domingo. ¡A ensayar!');
              }}
            >
              Setlist lista
            </button>
            <button
              type="button"
              className="btn btn-sm btn-soft"
              onClick={() => {
                setPushTitle('⏰ Recordatorio de ensayo');
                setPushBody('Hoy nos vemos en el ensayo de alabanza. Recuerda revisar los tonos antes de llegar.');
              }}
            >
              Recordatorio ensayo
            </button>
            <button
              type="button"
              className="btn btn-sm btn-soft"
              onClick={() => {
                setPushTitle('🔄 Cambio en el repertorio');
                setPushBody('Actualizamos una canción/tonalidad del próximo domingo. Entra a la app para verlo.');
              }}
            >
              Cambio de tono
            </button>
          </div>

          <form
            className="stack"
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
            <div className="grid-2">
              <div className="field">
                <label htmlFor="push-title">Título de la notificación *</label>
                <input
                  id="push-title"
                  type="text"
                  required
                  maxLength={120}
                  placeholder="Ej. 🎵 Ensayo hoy 19:00 hs"
                  value={pushTitle}
                  onChange={(e) => setPushTitle(e.target.value)}
                />
              </div>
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
            </div>

            <div className="field">
              <label htmlFor="push-body">Mensaje personalizado *</label>
              <textarea
                id="push-body"
                required
                rows={3}
                maxLength={600}
                style={{ minHeight: 88 }}
                placeholder="Escribe aquí el mensaje que verán los músicos en su celular..."
                value={pushBody}
                onChange={(e) => setPushBody(e.target.value)}
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              disabled={sendingPush}
              style={{ alignSelf: 'flex-start' }}
            >
              <Send size={16} /> {sendingPush ? 'Enviando...' : 'Enviar notificación push'}
            </button>
          </form>

          {notifications.length > 0 && (
            <>
              <hr className="divider" />
              <h4>Últimas notificaciones enviadas ({notifications.length})</h4>
              <div className="stack" style={{ gap: 8 }}>
                {notifications.slice(0, 5).map((n) => (
                  <div key={n.id} className="song-row" style={{ cursor: 'default' }}>
                    <div className="song-row-main">
                      <div className="song-row-title">{n.title}</div>
                      <div className="song-row-meta">
                        {n.body} · <strong>{n.senderName}</strong>
                      </div>
                    </div>
                    <div className="song-row-right">
                      <button
                        type="button"
                        className="btn btn-sm btn-danger btn-icon"
                        title="Eliminar notificación"
                        onClick={() => deleteNotification(n.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      )}

      {/* Respaldo Total del Repertorio (Superadmin & Admin) */}
      {(section === 'all' || section === 'backup') && (
      <section className="card card-accent stack">
        <div className="row-between">
          <div>
            <h3>
              <Database size={18} style={{ verticalAlign: 'middle', marginRight: 6 }} />
              Respaldo Total del Repertorio
            </h3>
            <p className="muted" style={{ margin: '4px 0 0', fontSize: '0.88rem' }}>
              Descarga o restaura una copia completa en JSON con todas las canciones ({songs.length}), grupos ({groups.length}), cronogramas ({services.length}) y propuestas ({proposals.length}).
            </p>
          </div>
          <div className="row-wrap">
            <button type="button" className="btn btn-primary" onClick={handleDownloadFullBackup}>
              <Download size={16} /> Descargar Respaldo Total (.json)
            </button>
            <label className="btn" style={{ cursor: 'pointer' }}>
              <FileUp size={16} /> Restaurar Respaldo
              <input
                type="file"
                accept="application/json"
                onChange={handleRestoreBackup}
                style={{ display: 'none' }}
              />
            </label>
          </div>
        </div>
      </section>
      )}

      {/* Grupos de Alabanza (Límite 3 por admin) */}
      {(section === 'all' || section === 'groups') && (
      <section className="card stack">
        <div className="row-between">
          <h3>Grupos de Alabanza</h3>
          <span className="muted" style={{ fontSize: '0.85rem' }}>
            Límite por administrador: <strong>{MAX_GROUPS_PER_ADMIN} grupos</strong>
          </span>
        </div>

        <div className="grid-3">
          {groups.map((g) => (
            <div key={g.id} className="card card-accent stack" style={{ gap: 8, padding: 14 }}>
              <div className="row-between">
                <strong>{g.name}</strong>
                {(isSuperadmin || g.adminId === currentUser?.uid) && groups.length > 1 && (
                  <button
                    type="button"
                    className="btn btn-sm btn-danger btn-icon"
                    title="Eliminar grupo"
                    onClick={() => deleteGroup(g.id)}
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
              <p className="muted" style={{ margin: 0, fontSize: '0.85rem' }}>
                {g.description || 'Sin descripción'}
              </p>
              <div className="row-between">
                <span className="pill">{g.memberIds.length} integrante(s)</span>
                <button
                  type="button"
                  className="btn btn-sm btn-soft"
                  title="Copiar link de invitación para este grupo"
                  onClick={async () => {
                    const url = `${window.location.origin}/?invite=${encodeURIComponent(g.id)}`;
                    const ok = await copyTextToClipboard(url);
                    showToast(
                      ok ? `Link de invitación copiado para "${g.name}"` : 'No se pudo copiar el link',
                      ok ? 'ok' : 'err'
                    );
                  }}
                >
                  <Link2 size={14} /> Invitar
                </button>
              </div>
            </div>
          ))}
        </div>

        <hr className="divider" />

        <form onSubmit={handleCreateGroup} className="grid-3" style={{ alignItems: 'end' }}>
          <div className="field">
            <label htmlFor="grp-name">Nuevo grupo de alabanza</label>
            <input
              id="grp-name"
              type="text"
              required
              disabled={!canCreateMoreGroups}
              placeholder="Ej. Alabanza Miércoles"
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="grp-desc">Descripción breve</label>
            <input
              id="grp-desc"
              type="text"
              disabled={!canCreateMoreGroups}
              placeholder="Ej. Cultos de oración y estudio"
              value={groupDesc}
              onChange={(e) => setGroupDesc(e.target.value)}
            />
          </div>
          <button type="submit" className="btn btn-primary" disabled={!canCreateMoreGroups}>
            <FolderPlus size={16} />
            {canCreateMoreGroups ? 'Crear grupo' : `Límite (${MAX_GROUPS_PER_ADMIN}/${MAX_GROUPS_PER_ADMIN}) alcanzado`}
          </button>
        </form>
      </section>
      )}

      {/* Configuración editable de la Iglesia (Superadmin / Base SaaS) */}
      {isSuperadmin && (section === 'all' || section === 'backup') && (
        <section className="card card-accent stack">
          <div>
            <h3>
              <Palette size={18} style={{ verticalAlign: 'middle', marginRight: 6 }} />
              Personalización de la Iglesia (Marca / SaaS)
            </h3>
            <p className="muted" style={{ margin: '4px 0 0', fontSize: '0.86rem' }}>
              Edita el nombre, subtítulo, logo y color principal de la app en vivo.
            </p>
          </div>
          <form
            className="stack"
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
            <div className="grid-2">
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
                <label htmlFor="brand-sub">Subtítulo / Versículo</label>
                <input
                  id="brand-sub"
                  type="text"
                  value={brandSubtitle}
                  onChange={(e) => setBrandSubtitle(e.target.value)}
                />
              </div>
            </div>
            <div className="grid-2">
              <div className="field">
                <label htmlFor="brand-logo">URL del Logo</label>
                <input
                  id="brand-logo"
                  type="text"
                  value={brandLogo}
                  onChange={(e) => setBrandLogo(e.target.value)}
                  placeholder="/ipc-logo.jpg o https://..."
                />
              </div>
              <div className="field">
                <label>Color principal</label>
                <div className="row-wrap">
                  {[
                    { label: 'IPC Ámbar', hex: '' },
                    { label: 'Azul', hex: '#2563eb' },
                    { label: 'Esmeralda', hex: '#0f766e' },
                    { label: 'Púrpura', hex: '#7c3aed' },
                    { label: 'Carmesí', hex: '#dc2626' },
                  ].map((c) => (
                    <button
                      key={c.label}
                      type="button"
                      className={`btn btn-sm ${brandAccent === c.hex ? 'btn-primary' : ''}`}
                      onClick={() => setBrandAccent(c.hex)}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <button type="submit" className="btn btn-primary" style={{ alignSelf: 'flex-start' }}>
              Guardar identidad visual
            </button>
          </form>
        </section>
      )}

      {/* Propuestas rápidas pendientes */}
      {(section === 'all' || section === 'groups') && pendingProposals.length > 0 && (
        <section className="card stack">
          <div className="row-between">
            <h3>
              <Lightbulb size={18} style={{ verticalAlign: 'middle', marginRight: 6 }} />
              Propuestas esperando aprobación ({pendingProposals.length})
            </h3>
            <span className="muted" style={{ fontSize: '0.84rem' }}>
              Al aceptar, se suman automáticamente al setlist del próximo domingo.
            </span>
          </div>
          <div className="stack" style={{ gap: 8 }}>
            {pendingProposals.map((p) => (
              <div key={p.id} className="song-row" style={{ cursor: 'default' }}>
                <div className="song-row-main">
                  <div className="song-row-title">
                    {p.title} <span className="muted">· {p.artist}</span>
                  </div>
                  <div className="song-row-meta">
                    Propuesta por <strong>{p.proposedByName}</strong> · Tono sugerido {p.suggestedKey}
                    {p.note ? ` · "${p.note}"` : ''}
                  </div>
                </div>
                <div className="song-row-right">
                  <button type="button" className="btn btn-sm btn-ok" onClick={() => approveProposal(p.id)}>
                    <Check size={15} /> Aceptar al domingo
                  </button>
                  <button type="button" className="btn btn-sm btn-danger" onClick={() => rejectProposal(p.id)}>
                    <X size={15} /> Rechazar
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Solicitudes de acceso pendientes */}
      {(section === 'all' || section === 'team') && (
      <section className="card stack">
        <h3>
          <UserCheck size={18} style={{ verticalAlign: 'middle', marginRight: 6 }} />
          Solicitudes de acceso ({pendingUsers.length})
        </h3>

        {pendingUsers.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            No hay solicitudes pendientes en este momento.
          </p>
        ) : (
          <div className="stack" style={{ gap: 8 }}>
            {pendingUsers.map((u) => (
              <div key={u.uid} className="song-row" style={{ cursor: 'default' }}>
                <div className="song-row-main">
                  <div className="song-row-title">
                    {u.displayName}{' '}
                    <span className="pill pill-warn" style={{ marginLeft: 6 }}>
                      {u.role === 'admin' ? 'Solicita ser Admin' : 'Músico'}
                    </span>
                  </div>
                  <div className="song-row-meta">
                    {u.email}
                    {u.instrument ? ` · ${u.instrument}` : ''}
                  </div>
                </div>
                <div className="song-row-right">
                  {(isSuperadmin || u.role === 'musician') && (
                    <>
                      <button
                        type="button"
                        className="btn btn-sm btn-ok"
                        onClick={() => approveUser(u.uid, u.requestedGroupId || activeGroupId)}
                      >
                        <Check size={15} /> Aprobar
                      </button>
                      <button type="button" className="btn btn-sm btn-danger" onClick={() => rejectUser(u.uid)}>
                        <X size={15} /> Rechazar
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
      )}

      {/* Crear / Pre-autorizar integrante */}
      {(section === 'all' || section === 'team') && (
      <section className="card stack">
        <h3>
          <UserPlus size={18} style={{ verticalAlign: 'middle', marginRight: 6 }} />
          Agregar usuario / integrante manualmente
        </h3>
        <form onSubmit={handlePreAuthorize} className="grid-2">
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
            <label htmlFor="add-email">Correo (Google o email)</label>
            <input
              id="add-email"
              type="email"
              required
              placeholder="ana@gmail.com"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="add-inst">Instrumento</label>
            <select id="add-inst" value={newInstrument} onChange={(e) => setNewInstrument(e.target.value)}>
              {CREW_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="add-grp">Grupo asignado</label>
            <select id="add-grp" value={newGroupId} onChange={(e) => setNewGroupId(e.target.value)}>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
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
                <option value="admin">Administrador / Líder</option>
              </select>
            </div>
          )}
          <div style={{ display: 'flex', alignItems: 'end' }}>
            <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>
              <UserPlus size={16} /> Crear y autorizar acceso
            </button>
          </div>
        </form>

        <hr className="divider" />

        <h4>Equipo autorizado ({approvedUsers.length})</h4>
        <div className="stack" style={{ gap: 8 }}>
          {approvedUsers.map((u) => (
            <div key={u.uid} className="song-row" style={{ cursor: 'default' }}>
              <div className="song-row-main">
                <div className="song-row-title">{u.displayName}</div>
                <div className="song-row-meta">
                  {u.email}
                  {u.instrument ? ` · ${u.instrument}` : ''}
                </div>
              </div>
              <div className="song-row-right">
                {isSuperadmin && u.uid !== currentUser?.uid ? (
                  <select
                    aria-label={`Cambiar rol de ${u.displayName}`}
                    value={u.role}
                    onChange={(e) => updateUserRole(u.uid, e.target.value as UserRole)}
                    style={{ width: 'auto', minHeight: 36, padding: '4px 10px' }}
                  >
                    <option value="musician">Músico</option>
                    <option value="admin">Admin</option>
                    <option value="superadmin">Superadmin</option>
                  </select>
                ) : (
                  <span className="pill pill-accent">{u.role}</span>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
      )}
    </div>
  );
}
