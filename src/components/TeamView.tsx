import { ArrowLeft, Check, ChevronRight, UserPlus, X } from 'lucide-react';
import { useState } from 'react';
import { useApp } from '../context/AppContext';
import { groupNames, isOldInvite } from '../lib/members';
import { CREW_ROLES, type UserProfile } from '../types';
import { MemberSheet } from './MemberSheet';

const ROLE_LABELS = { superadmin: 'Superadmin', admin: 'Líder', musician: 'Músico' } as const;

/** Everyone in the app: who asks to join, who was added by email, who is in and who is out. */
export function TeamView({ onBack }: { onBack: () => void }) {
  const {
    currentUser,
    users,
    groups,
    invites,
    activeGroupId,
    approveUser,
    rejectUser,
    inviteMember,
    deleteInvite,
    deleteOldInvite,
  } = useApp();
  const isSuperadmin = currentUser?.role === 'superadmin';

  const pending = users.filter((u) => u.status === 'pending');
  const byName = (a: UserProfile, b: UserProfile) => a.displayName.localeCompare(b.displayName);
  const active = users.filter((u) => u.status === 'approved' && !isOldInvite(u)).sort(byName);
  const withoutAccess = users.filter((u) => u.status === 'rejected').sort(byName);
  const oldInvites = users.filter(isOldInvite);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'admin' | 'musician'>('musician');
  const [instrument, setInstrument] = useState<string>(CREW_ROLES[0]);
  const [groupId, setGroupId] = useState(activeGroupId || groups[0]?.id || '');
  const [saving, setSaving] = useState(false);
  const [openUid, setOpenUid] = useState<string | null>(null);

  /** A leader manages the musicians; the superadmin, everyone else too. */
  const canManage = (u: UserProfile) =>
    u.uid !== currentUser?.uid && (isSuperadmin || u.role === 'musician');
  const openMember = active.find((u) => u.uid === openUid && canManage(u));

  const describe = (parts: (string | undefined)[]) => parts.filter(Boolean).join(' · ');

  return (
    <div className="stack narrow">
      <div className="row-wrap">
        <button type="button" className="btn btn-sm btn-tinted" onClick={onBack}>
          <ArrowLeft size={16} /> Volver
        </button>
        <h2>Equipo y solicitudes</h2>
      </div>

      <section className="stack-sm">
        <h3>Solicitudes pendientes ({pending.length})</h3>
        {pending.length === 0 ? (
          <div className="surface-tinted muted" style={{ fontSize: '0.9rem' }}>
            No hay solicitudes pendientes en este momento.
          </div>
        ) : (
          <div className="list-group">
            {pending.map((u) => (
              <div key={u.uid} className="list-row">
                <div className="list-row-main">
                  <div className="list-row-title">
                    {u.displayName}{' '}
                    <span className="pill pill-warn">
                      {u.role === 'admin' ? 'Pide ser Líder' : 'Músico'}
                    </span>
                  </div>
                  <div className="list-row-sub">
                    {describe([u.instrument, groupNames([u.requestedGroupId || ''], groups)])}
                  </div>
                  <div className="list-row-sub" style={{ overflowWrap: 'anywhere' }}>
                    {u.email}
                  </div>
                </div>
                {canManage(u) && (
                  <div className="list-row-end">
                    <button
                      type="button"
                      className="btn btn-sm btn-ok"
                      onClick={() => void approveUser(u.uid)}
                    >
                      <Check size={14} /> Aprobar
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-icon btn-danger"
                      aria-label={`Rechazar a ${u.displayName}`}
                      onClick={() => void rejectUser(u.uid)}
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

      <section className="stack-sm">
        <h3>Equipo activo ({active.length})</h3>
        <div className="list-group">
          {active.map((u) => {
            const content = (
              <>
                <span className="list-row-main">
                  <span className="list-row-title" style={{ display: 'block' }}>
                    {u.displayName}
                  </span>
                  <span className="list-row-sub" style={{ display: 'block' }}>
                    {describe([u.instrument, groupNames(u.groupIds, groups) || 'Sin grupo'])}
                  </span>
                </span>
                <span className="list-row-end">
                  {u.role !== 'musician' && (
                    <span className="pill pill-accent">{ROLE_LABELS[u.role]}</span>
                  )}
                  {canManage(u) && <ChevronRight size={20} className="muted" />}
                </span>
              </>
            );
            return canManage(u) ? (
              <button
                key={u.uid}
                type="button"
                className="list-row"
                onClick={() => setOpenUid(u.uid)}
              >
                {content}
              </button>
            ) : (
              <div key={u.uid} className="list-row">
                {content}
              </div>
            );
          })}
        </div>
      </section>

      {openMember && (
        <MemberSheet key={openMember.uid} member={openMember} onClose={() => setOpenUid(null)} />
      )}

      <section className="surface-panel stack-sm">
        <h3>Dar de alta integrante</h3>
        <p className="muted" style={{ margin: 0, fontSize: '0.9rem' }}>
          Si entra con Google y este correo, no tiene que esperar tu aprobación. Si crea una
          contraseña, te llegará su solicitud.
        </p>
        <form
          className="stack-sm"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!email.trim() || !name.trim() || !groupId) return;
            setSaving(true);
            const saved = await inviteMember({ email, displayName: name, role, instrument, groupId });
            setSaving(false);
            if (!saved) return;
            setEmail('');
            setName('');
          }}
        >
          <div className="grid-2">
            <div className="field">
              <label htmlFor="add-name">Nombre</label>
              <input
                id="add-name"
                type="text"
                required
                maxLength={100}
                placeholder="Ej. Ana López"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="add-email">Correo de Google</label>
              <input
                id="add-email"
                type="email"
                required
                placeholder="ana@gmail.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
          </div>

          <div className="grid-2">
            <div className="field">
              <label htmlFor="add-inst">Instrumento</label>
              <select
                id="add-inst"
                value={instrument}
                onChange={(e) => setInstrument(e.target.value)}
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
              <select id="add-grp" value={groupId} onChange={(e) => setGroupId(e.target.value)}>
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
                value={role}
                onChange={(e) => setRole(e.target.value as 'admin' | 'musician')}
              >
                <option value="musician">Integrante (Músico)</option>
                <option value="admin">Líder / Administrador</option>
              </select>
            </div>
          )}

          <button type="submit" className="btn btn-primary btn-block" disabled={saving}>
            <UserPlus size={16} /> {saving ? 'Guardando...' : 'Dar de alta'}
          </button>
        </form>
      </section>

      {invites.length + oldInvites.length > 0 && (
        <section className="stack-sm">
          <h3>Todavía no entraron ({invites.length + oldInvites.length})</h3>
          <div className="list-group">
            {invites.map((i) => (
              <div key={i.email} className="list-row">
                <div className="list-row-main">
                  <div className="list-row-title">{i.displayName}</div>
                  <div className="list-row-sub">
                    {describe([
                      i.role === 'admin' ? 'Líder' : undefined,
                      i.instrument,
                      groupNames([i.groupId], groups),
                    ])}
                  </div>
                  <div className="list-row-sub" style={{ overflowWrap: 'anywhere' }}>
                    {i.email}
                  </div>
                </div>
                {(isSuperadmin || i.role === 'musician') && (
                  <button
                    type="button"
                    className="btn btn-sm btn-icon btn-danger"
                    aria-label={`Quitar el alta de ${i.displayName}`}
                    onClick={() => void deleteInvite(i.email)}
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            ))}
            {oldInvites.map((u) => (
              <div key={u.uid} className="list-row">
                <div className="list-row-main">
                  <div className="list-row-title">{u.displayName}</div>
                  <div className="list-row-sub">
                    Esta alta es anterior y no funciona. Quítala y vuelve a darla.
                  </div>
                  <div className="list-row-sub" style={{ overflowWrap: 'anywhere' }}>
                    {u.email}
                  </div>
                </div>
                {isSuperadmin && (
                  <button
                    type="button"
                    className="btn btn-sm btn-icon btn-danger"
                    aria-label={`Quitar el alta de ${u.displayName}`}
                    onClick={() => void deleteOldInvite(u.uid)}
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {withoutAccess.length > 0 && (
        <section className="stack-sm">
          <h3>Sin acceso ({withoutAccess.length})</h3>
          <div className="list-group">
            {withoutAccess.map((u) => (
              <div key={u.uid} className="list-row">
                <div className="list-row-main">
                  <div className="list-row-title">{u.displayName}</div>
                  <div className="list-row-sub" style={{ overflowWrap: 'anywhere' }}>
                    {u.email}
                  </div>
                </div>
                {canManage(u) && (
                  <button
                    type="button"
                    className="btn btn-sm btn-tinted"
                    aria-label={`Dar acceso a ${u.displayName}`}
                    onClick={() => void approveUser(u.uid)}
                  >
                    Dar acceso
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
