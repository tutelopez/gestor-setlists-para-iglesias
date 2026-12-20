import React, { useState } from 'react';
import {
  Check,
  Crown,
  FolderPlus,
  Lightbulb,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { CREW_ROLES, MAX_GROUPS_PER_ADMIN, type UserRole } from '../types';

export function AdminDashboard() {
  const {
    currentUser,
    users,
    groups,
    songs,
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
  } = useApp();

  const [groupName, setGroupName] = useState('');
  const [groupDesc, setGroupDesc] = useState('');

  const [newEmail, setNewEmail] = useState('');
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState<'admin' | 'musician'>('musician');
  const [newInstrument, setNewInstrument] = useState<string>(CREW_ROLES[0]);
  const [newGroupId, setNewGroupId] = useState<string>(activeGroupId || groups[0]?.id || '');

  const isSuperadmin = currentUser?.role === 'superadmin';
  const ownedGroups = groups.filter((g) => g.adminId === currentUser?.uid);
  const canCreateMoreGroups = isSuperadmin || ownedGroups.length < MAX_GROUPS_PER_ADMIN;

  const pendingUsers = users.filter((u) => u.status === 'pending');
  const approvedUsers = users.filter((u) => u.status === 'approved');
  const pendingProposals = proposals.filter((p) => p.status === 'pending');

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
          <div className="stat-label">Canciones en Repertorio</div>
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

      {/* Grupos de Alabanza (Límite 3 por admin) */}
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
              <span className="pill" style={{ alignSelf: 'flex-start' }}>
                {g.memberIds.length} integrante(s)
              </span>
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

      {/* Propuestas rápidas pendientes */}
      {pendingProposals.length > 0 && (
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

      {/* Crear / Pre-autorizar integrante */}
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
    </div>
  );
}
