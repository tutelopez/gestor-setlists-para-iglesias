// The app's own name. It is also written in index.html and public/manifest.webmanifest
export const APP_NAME = 'IPC Alabanza';

export const DEFAULT_LOGO = '/logo.webp';
// Older saved settings point to the first logo file, which still had its square background
const OLD_LOGO = '/ipc-logo.jpg';

export function logoSrc(logoUrl?: string) {
  return !logoUrl || logoUrl === OLD_LOGO ? DEFAULT_LOGO : logoUrl;
}
