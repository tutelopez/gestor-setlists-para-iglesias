import { useEffect, useRef, useState } from 'react';
import { LogOut, MailCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';

/** A new account confirms its email before the leaders get its request. */
export function VerifyEmail() {
  const { unverifiedEmail, resendVerification, checkEmailVerified, logout } = useApp();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (action: () => Promise<string>) => {
    setBusy(true);
    try {
      setMessage(await action());
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Algo falló. Intenta de nuevo.');
    } finally {
      setBusy(false);
    }
  };

  // Coming back from the mail app is enough: no need to press anything
  const check = useRef(checkEmailVerified);
  check.current = checkEmailVerified;
  useEffect(() => {
    const onReturn = () => {
      if (document.visibilityState === 'visible') void check.current().catch(() => {});
    };
    document.addEventListener('visibilitychange', onReturn);
    return () => document.removeEventListener('visibilitychange', onReturn);
  }, []);

  return (
    <div className="auth-page">
      <div
        className="auth-card surface-panel stack"
        style={{ textAlign: 'center', alignItems: 'center' }}
      >
        <MailCheck size={40} color="var(--accent-text)" />
        <h2>Confirma tu correo</h2>
        <p style={{ margin: 0 }}>
          Te enviamos un enlace a <strong>{unverifiedEmail}</strong>. Ábrelo y vuelve aquí para que
          el líder reciba tu solicitud.
        </p>
        <p className="muted" style={{ margin: 0, fontSize: '0.92rem' }}>
          Si no lo ves, revisa la carpeta de correo no deseado.
        </p>
        {message && (
          <p role="alert" style={{ margin: 0, fontWeight: 600 }}>
            {message}
          </p>
        )}
        <button
          type="button"
          className="btn btn-primary btn-block"
          disabled={busy}
          onClick={() =>
            void run(async () =>
              (await checkEmailVerified()) ? '' : 'Todavía no está confirmado. Abre el enlace del correo.'
            )
          }
        >
          Ya lo confirmé
        </button>
        <button
          type="button"
          className="btn btn-block"
          disabled={busy}
          onClick={() => void run(() => resendVerification().then(() => 'Te enviamos otro correo.'))}
        >
          Enviar otro correo
        </button>
        <button type="button" className="btn btn-tinted" onClick={() => void logout()}>
          <LogOut size={16} /> Usar otra cuenta
        </button>
      </div>
    </div>
  );
}
