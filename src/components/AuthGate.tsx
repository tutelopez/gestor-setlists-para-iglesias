import React, { useState } from 'react';
import { Crown, Eye, EyeOff, LogIn, Music, ShieldCheck, UserPlus, Users } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { CREW_ROLES } from '../types';

export function AuthGate() {
  const { mode, groups, churchSettings, loginWithGoogle, loginWithEmail, registerWithEmail, resetPassword, loginDemoAs } = useApp();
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
  const [busy, setBusy] = useState(false);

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
        <div className="row-wrap" style={{ justifyContent: 'center', textAlign: 'center', flexDirection: 'column' }}>
          <img
            src={churchSettings.logoUrl || '/ipc-logo.jpg'}
            alt={`Logo ${churchSettings.churchName}`}
            className="brand-logo"
            style={{ width: 84, height: 84 }}
          />
          <div>
            <h1 style={{ fontSize: '1.75rem' }}>{churchSettings.churchName}</h1>
            <p className="muted" style={{ margin: '4px 0 0' }}>
              {churchSettings.subtitle || 'Gestor de Repertorio, Acordes y Setlists Dominicales'}
            </p>
          </div>
          {inviteGroupId && (
            <span className="pill pill-ok">
              Fuiste invitado a unirte al equipo de alabanza
            </span>
          )}
          {mode === 'demo' && (
            <span className="pill pill-accent">
              Modo Demo activo · Listo para conectar Firebase
            </span>
          )}
        </div>

        {!selectedRole ? (
          <div className="stack">
            <div style={{ textAlign: 'center' }}>
              <h2 style={{ border: 'none', padding: 0, fontSize: '1.2rem' }}>
                ¿Cómo deseas ingresar?
              </h2>
              <p className="muted" style={{ margin: '4px 0 0', fontSize: '0.92rem' }}>
                Elige tu perfil para continuar con el registro o inicio de sesión.
              </p>
            </div>

            <div className="role-choice-grid">
              <button
                type="button"
                className="role-choice-btn"
                onClick={() => {
                  setSelectedRole('admin');
                  setAuthTab('register');
                }}
              >
                <ShieldCheck size={28} color="var(--accent)" />
                <strong style={{ fontSize: '1.05rem' }}>Soy Administrador / Líder</strong>
                <span className="muted" style={{ fontSize: '0.84rem' }}>
                  Crea hasta 3 grupos de alabanza, planifica domingos, aprueba propuestas y gestiona integrantes.
                </span>
              </button>

              <button
                type="button"
                className="role-choice-btn"
                onClick={() => {
                  setSelectedRole('musician');
                  setAuthTab('register');
                }}
              >
                <Music size={28} color="var(--accent)" />
                <strong style={{ fontSize: '1.05rem' }}>Soy Integrante del Grupo</strong>
                <span className="muted" style={{ fontSize: '0.84rem' }}>
                  Consulta las canciones del próximo domingo, cambia tonalidades y propón canciones al equipo.
                </span>
              </button>
            </div>

            {mode === 'demo' && (
              <div className="card" style={{ background: 'var(--surface-2)', padding: 14 }}>
                <div className="muted" style={{ fontSize: '0.82rem', fontWeight: 700, marginBottom: 8 }}>
                  ACCESO RÁPIDO DE PRUEBA (MODO DEMO)
                </div>
                <div className="row-wrap">
                  <button type="button" className="btn btn-sm btn-primary" onClick={() => loginDemoAs('superadmin')}>
                    <Crown size={15} /> Superadmin
                  </button>
                  <button type="button" className="btn btn-sm btn-soft" onClick={() => loginDemoAs('admin')}>
                    <ShieldCheck size={15} /> Admin / Líder
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => loginDemoAs('musician')}>
                    <Users size={15} /> Integrante (Músico)
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="stack">
            <div className="row-between">
              <span className="pill pill-accent">
                {selectedRole === 'admin' ? 'Perfil: Administrador / Líder' : 'Perfil: Integrante del grupo'}
              </span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setSelectedRole(null);
                  setError('');
                }}
              >
                Cambiar perfil
              </button>
            </div>

            <div className="row-wrap">
              <button
                type="button"
                className={`btn btn-sm ${authTab === 'register' ? 'btn-primary' : ''}`}
                onClick={() => setAuthTab('register')}
              >
                <UserPlus size={15} /> Registrarse / Solicitar acceso
              </button>
              <button
                type="button"
                className={`btn btn-sm ${authTab === 'login' ? 'btn-primary' : ''}`}
                onClick={() => setAuthTab('login')}
              >
                <LogIn size={15} /> Ya tengo cuenta
              </button>
            </div>

            <button
              type="button"
              className="btn"
              onClick={handleGoogle}
              disabled={busy}
              style={{ width: '100%', fontWeight: 700 }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#EA4335" d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.8-5.4 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.8 9.1-9.2 0-.6-.1-1.1-.2-1.6H12z" />
              </svg>
              Continuar con cuenta de Google
            </button>

            <div style={{ textAlign: 'center', fontSize: '0.82rem' }} className="muted">
              — o completa el formulario con correo —
            </div>

            <form onSubmit={handleSubmit} className="stack" noValidate={false}>
              {authTab === 'register' && (
                <>
                  <div className="field">
                    <label htmlFor="reg-name">Nombre completo *</label>
                    <input
                      id="reg-name"
                      name="displayName"
                      type="text"
                      required
                      autoComplete="name"
                      placeholder="Ej. David Morales"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                    />
                  </div>

                  <div className="grid-2">
                    <div className="field">
                      <label htmlFor="reg-instrument">Instrumento / Rol</label>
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
                        <label htmlFor="reg-group">Grupo al que solicitas acceso</label>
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
                <label htmlFor="auth-email">Correo electrónico *</label>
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
                <label htmlFor="auth-password">Contraseña *</label>
                <div style={{ position: 'relative' }}>
                  <input
                    id="auth-password"
                    name="password"
                    type={showPass ? 'text' : 'password'}
                    required
                    minLength={6}
                    autoComplete={authTab === 'register' ? 'new-password' : 'current-password'}
                    placeholder="Mínimo 6 caracteres"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    style={{ paddingRight: 48 }}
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
                <div role="alert" className="pill pill-danger" style={{ padding: '10px 12px', borderRadius: 8 }}>
                  {error}
                </div>
              )}

              <button type="submit" className="btn btn-primary" disabled={busy} style={{ width: '100%' }}>
                {busy
                  ? 'Procesando...'
                  : authTab === 'register'
                    ? selectedRole === 'admin'
                      ? 'Registrarme como Administrador'
                      : 'Solicitar acceso al grupo'
                    : 'Iniciar sesión'}
              </button>

              {authTab === 'login' && (
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ border: 'none', background: 'transparent', color: 'var(--accent)' }}
                  onClick={async () => {
                    setError('');
                    try {
                      await resetPassword(email);
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'Error enviando correo de recuperación.');
                    }
                  }}
                >
                  ¿Olvidaste tu contraseña? Enviar enlace de recuperación
                </button>
              )}
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
