import { APP_NAME, DEFAULT_LOGO } from '../lib/brand';

/** Same markup as the opening screen in index.html, so nothing moves when React takes over */
export function Splash() {
  return (
    <div className="splash" role="status" aria-label={`Abriendo ${APP_NAME}`}>
      <img src={DEFAULT_LOGO} alt="" width={200} height={200} />
      <p>{APP_NAME}</p>
    </div>
  );
}
