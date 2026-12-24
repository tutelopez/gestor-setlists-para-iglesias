import { getMessaging, getToken, isSupported, onMessage } from 'firebase/messaging';
import { app, isFirebaseConfigured } from './firebase';

const VAPID_KEY = (import.meta.env.VITE_FIREBASE_VAPID_KEY as string | undefined)?.trim();

export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

export function isIOSDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent);
}

export function isStandalonePWA(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    Boolean((navigator as unknown as { standalone?: boolean }).standalone)
  );
}

/**
 * Displays a local/device notification via the active Service Worker (works on mobile PWA & desktop).
 */
export async function showDeviceNotification(title: string, body: string, url = '/') {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  try {
    const reg = await navigator.serviceWorker?.ready;
    if (reg && 'showNotification' in reg) {
      await reg.showNotification(title, {
        body,
        icon: '/logo-192.png',
        badge: '/badge-96.png',
        data: { url },
      });
      return;
    }
  } catch {
    // fallback to window Notification
  }

  try {
    new Notification(title, { body, icon: '/logo-192.png' });
  } catch {
    // ignore in restricted environments
  }
}

/**
 * Requests notification permission and, when Firebase Messaging + VAPID key are configured,
 * obtains the FCM push token for true background mobile push notifications.
 */
export async function requestPushSubscription(): Promise<{
  permission: NotificationPermission | 'unsupported';
  fcmToken: string | null;
}> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { permission: 'unsupported', fcmToken: null };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return { permission, fcmToken: null };
  }

  if (!isFirebaseConfigured || !app || !VAPID_KEY) {
    return { permission, fcmToken: null };
  }

  try {
    const supported = await isSupported();
    if (!supported) return { permission, fcmToken: null };

    const messaging = getMessaging(app);
    const swReg = await navigator.serviceWorker?.register('/sw.js');
    const token = await getToken(messaging, {
      vapidKey: VAPID_KEY,
      serviceWorkerRegistration: swReg,
    });
    return { permission, fcmToken: token || null };
  } catch (err) {
    console.warn('FCM token unavailable, using in-app/SW notifications:', err);
    return { permission, fcmToken: null };
  }
}

export async function subscribeForegroundFcm(
  onNotify: (title: string, body: string, url?: string) => void
): Promise<() => void> {
  if (!isFirebaseConfigured || !app) return () => {};
  try {
    const supported = await isSupported();
    if (!supported) return () => {};
    const messaging = getMessaging(app);
    return onMessage(messaging, (payload) => {
      const title = payload.notification?.title || 'Iglesia Puerta del Cielo';
      const body = payload.notification?.body || '';
      onNotify(title, body, payload.data?.url);
    });
  } catch {
    return () => {};
  }
}
