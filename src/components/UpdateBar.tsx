import { useNewVersion } from '../lib/appVersion';

/** Offers the new version; it never reloads on its own, so nobody loses what they are doing. */
export function UpdateBar() {
  if (!useNewVersion()) return null;
  return (
    <div className="update-bar no-print" role="status">
      <span>Hay una versión nueva de la app.</span>
      <button
        type="button"
        className="btn btn-sm btn-primary"
        onClick={() => window.location.reload()}
      >
        Actualizar
      </button>
    </div>
  );
}
