import React, { useRef, useState } from 'react';
import { ChevronRight, Crown, Eye, EyeOff, Music, ShieldCheck, Users } from 'lucide-react';
import { OfflineBar } from './OfflineBar';
import { useApp } from '../context/AppContext';
import { CREW_ROLES } from '../types';
import { APP_NAME, logoSrc } from '../lib/brand';
import { FASTEST_SIGNUP } from '../lib/signInGuard';

export function AuthGate() {
  const {
    mode,
    groups,
    churchSettings,
    loginWithGoogle,
    loginWithEmail,
    registerWithEmail,
    resetPassword,
    loginDemoAs,
  } = useApp();

  const inviteGroupId =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('invite') || ''
      : '';

  const [selectedRole, setSelectedRole] = useState<'admin' | 'musician' | null>(
    inviteGroupId ? 'musician' : null
  );
  const [authTab, setAuthTab] = useState<'login' | 'register'>('register');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [instrument, setInstrument] = useState<string>(CREW_ROLES[0]);
  const [requestedGroupId, setRequestedGroupId] = useState<string>(
    inviteGroupId || groups[0]?.id || ''
  );
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  // Anti-spam: a field people don't see, and the time since the form was opened
  const [website, setWebsite] = useState('');
  const openedAt = useRef(Date.now());

  const handleGoogle = async () => {
    setError('');
    setBusy(true);
    try {
      await loginWithGoogle(selectedRole || 'musician', requestedGroupId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo iniciar sesión con Google.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (authTab === 'register' && (website || Date.now() - openedAt.current < FASTEST_SIGNUP)) {
      setError('No pudimos crear la cuenta. Espera unos segundos e intenta de nuevo.');
      return;
    }
    setBusy(true);
    try {
      if (authTab === 'login') {
        await loginWithEmail(email, password);
      } else {
        await registerWithEmail({
          email,
          password,
          displayName,
          role: selectedRole || 'musician',
          instrument,
          requestedGroupId,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ocurrió un error al autenticar.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card stack">
        <div className="stack-sm" style={{ alignItems: 'center', textAlign: 'center' }}>
          <img
            src={logoSrc(churchSettings.logoUrl)}
            alt={`Logo ${churchSettings.churchName}`}
            style={{
              width: 128,
              height: 128,
              borderRadius: 18,
              objectFit: 'cover',
            }}
          />
          <div>
            <h1>{APP_NAME}</h1>
            <p style={{ margin: '4px 0 0', fontWeight: 600 }}>{churchSettings.churchName}</p>
            <p className="muted" style={{ margin: '4px 0 0', fontSize: '0.92rem' }}>
              {churchSettings.subtitle || 'Repertorio, Atril en Vivo y Setlists'}
            </p>
          </div>
          {inviteGroupId && (
            <span className="pill pill-ok">Invitación activa para unirte al equipo</span>
          )}
        </div>

        <OfflineBar>Para iniciar sesión necesitas internet.</OfflineBar>

        {!selectedRole ? (
          <div className="stack">
            <div className="list-group">
              <button
                type="button"
                className="list-row"
                onClick={() => {
                  setSelectedRole('musician');
                  setAuthTab('register');
                }}
              >
                <div className="row-wrap" style={{ flex: 1, flexWrap: 'nowrap', gap: 12 }}>
                  <span className="num-badge" style={{ background: 'var(--accent-soft)', color: 'var(--accent-text)' }}>
                    <Music size={18} strokeWidth={1.8} />
                  </span>
                  <div className="list-row-main">
                    <div className="list-row-title">Soy Integrante del Grupo</div>
                    <div className="list-row-sub">
                      Ver setlist del domingo, abrir el atril de acordes y proponer canciones
                    </div>
                  </div>
                </div>
                <ChevronRight size={18} className="muted" />
              </button>

              <button
                type="button"
                className="list-row"
                onClick={() => {
                  setSelectedRole('admin');
                  setAuthTab('register');
                }}
              >
                <div className="row-wrap" style={{ flex: 1, flexWrap: 'nowrap', gap: 12 }}>
                  <span className="num-badge" style={{ background: 'var(--surface-2)' }}>
                    <ShieldCheck size={18} strokeWidth={1.8} />
                  </span>
                  <div className="list-row-main">
                    <div className="list-row-title">Soy Líder / Administrador</div>
                    <div className="list-row-sub">
                      Dirigir en vivo, armar domingos y eventos, gestionar hasta 3 grupos y avisos push
                    </div>
                  </div>
                </div>
                <ChevronRight size={18} className="muted" />
              </button>
            </div>

            {mode === 'demo' && (
              <div className="surface-tinted stack-sm">
                <div className="muted" style={{ fontSize: '0.9rem', fontWeight: 600 }}>
                  Vista rápida de demostración
                </div>
                <div className="row-wrap">
                  <button type="button" className="btn btn-sm btn-primary" onClick={() => loginDemoAs('superadmin')}>
                    <Crown size={14} /> Superadmin
                  </button>
                  <button type="button" className="btn btn-sm btn-soft" onClick={() => loginDemoAs('admin')}>
                    <ShieldCheck size={14} /> Líder
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => loginDemoAs('musician')}>
                    <Users size={14} /> Músico
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="surface-panel stack">
            <div className="row-between">
              <span className="pill pill-accent">
                {selectedRole === 'admin' ? 'Líder / Administrador' : 'Integrante del grupo'}
              </span>
              <button
                type="button"
                className="btn btn-sm btn-tinted"
                onClick={() => {
                  setSelectedRole(null);
                  setError('');
                }}
              >
                Cambiar perfil
              </button>
            </div>

            <div className="segmented">
              <button
                type="button"
                className={`segmented-btn ${authTab === 'register' ? 'active' : ''}`}
                onClick={() => setAuthTab('register')}
              >
                Crear cuenta
              </button>
              <button
                type="button"
                className={`segmented-btn ${authTab === 'login' ? 'active' : ''}`}
                onClick={() => setAuthTab('login')}
              >
                Ya tengo cuenta
              </button>
            </div>

            <button
              type="button"
              className="btn btn-block"
              onClick={handleGoogle}
              disabled={busy}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#EA4335"
                  d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.8-5.4 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.8 9.1-9.2 0-.6-.1-1.1-.2-1.6H12z"
                />
              </svg>
              Continuar con Google
            </button>

            <form onSubmit={handleSubmit} className="stack-sm">
              {authTab === 'register' && (
                <>
                  <div className="offscreen" aria-hidden="true">
                    <label htmlFor="reg-website">No completes este campo</label>
                    <input
                      id="reg-website"
                      name="website"
                      type="text"
                      tabIndex={-1}
                      autoComplete="off"
                      value={website}
                      onChange={(e) => setWebsite(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="reg-name">Nombre</label>
                    <input
                      id="reg-name"
                      name="displayName"
                      type="text"
                      required
                      maxLength={80}
                      autoComplete="name"
                      placeholder="Ej. David Morales"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                    />
                  </div>

                  <div className="grid-2">
                    <div className="field">
                      <label htmlFor="reg-instrument">Instrumento o voz</label>
                      <select
                        id="reg-instrument"
                        name="instrument"
                        value={instrument}
                        onChange={(e) => setInstrument(e.target.value)}
                      >
                        {CREW_ROLES.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                        <option value="Dirección / Líder">Dirección / Líder</option>
                      </select>
                    </div>

                    {selectedRole === 'musician' && groups.length > 0 && (
                      <div className="field">
                        <label htmlFor="reg-group">Grupo</label>
                        <select
                          id="reg-group"
                          name="requestedGroupId"
                          value={requestedGroupId}
                          onChange={(e) => setRequestedGroupId(e.target.value)}
                        >
                          {groups.map((g) => (
                            <option key={g.id} value={g.id}>
                              {g.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                </>
              )}

              <div className="field">
                <label htmlFor="auth-email">Correo electrónico</label>
                <input
                  id="auth-email"
                  name="email"
                  type="email"
                  required
                  autoComplete="username"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="tu.correo@gmail.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="auth-password">Contraseña</label>
                <div style={{ position: 'relative' }}>
                  <input
                    id="auth-password"
                    name="password"
                    type={showPass ? 'text' : 'password'}
                    required
                    minLength={authTab === 'register' ? 8 : undefined}
                    autoComplete={authTab === 'register' ? 'new-password' : 'current-password'}
                    placeholder={authTab === 'register' ? 'Mínimo 8 caracteres' : undefined}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    style={{ paddingRight: 46 }}
                  />
                  <button
                    type="button"
                    aria-pressed={showPass}
                    aria-label={showPass ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    onClick={() => setShowPass((v) => !v)}
                    style={{
                      position: 'absolute',
                      right: 6,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'transparent',
                      border: 'none',
                      cursor: 'pointer',
                      color: 'var(--muted)',
                      padding: 8,
                    }}
                  >
                    {showPass ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              {error && (
                <div role="alert" className="pill pill-danger" style={{ padding: '10px 12px', borderRadius: 12 }}>
                  {error}
                </div>
              )}

              {notice && !error && (
                <div role="status" className="surface-tinted" style={{ fontSize: '0.92rem' }}>
                  {notice}
                </div>
              )}

              <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
                {busy
                  ? 'Procesando...'
                  : authTab === 'register'
                    ? selectedRole === 'admin'
                      ? 'Crear cuenta de Líder'
                      : 'Solicitar acceso al grupo'
                    : 'Entrar'}
              </button>

              {authTab === 'login' && (
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ border: 'none', background: 'transparent', color: 'var(--accent-text)' }}
                  onClick={async () => {
                    setError('');
                    setNotice('');
                    try {
                      await resetPassword(email);
                      setNotice(
                        'Si ese correo tiene cuenta, te llegará un enlace para cambiar la contraseña. Revisa también el correo no deseado.'
                      );
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'Error enviando enlace.');
                    }
                  }}
                >
                  ¿Olvidaste tu contraseña?
                </button>
              )}
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
