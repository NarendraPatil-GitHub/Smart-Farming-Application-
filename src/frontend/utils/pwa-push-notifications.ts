import type { PwaPermissionState } from '../../backend/core-domain/dto/notifications-reminders.dto';

export interface PwaPushSupportStatus {
  readonly supported: boolean;
  readonly permissionState: PwaPermissionState;
  readonly hasActiveServiceWorker: boolean;
}

export interface BrowserPushSubscriptionSnapshot {
  readonly endpointUrl: string;
  readonly p256dhKey?: string;
  readonly authSecret?: string;
  readonly deviceLabel: string;
}

function arrayBufferToBase64Url(buffer: ArrayBuffer | null): string | undefined {
  if (!buffer) return undefined;
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function detectPwaPushSupport(): PwaPushSupportStatus {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      supported: false,
      permissionState: 'UNSUPPORTED',
      hasActiveServiceWorker: false,
    };
  }

  const hasNotificationApi = typeof Notification !== 'undefined';
  const hasServiceWorker = 'serviceWorker' in navigator;
  const hasPushManager = 'PushManager' in window;

  if (!hasNotificationApi) {
    return {
      supported: false,
      permissionState: 'UNSUPPORTED',
      hasActiveServiceWorker: false,
    };
  }

  let permissionState: PwaPermissionState = 'DEFAULT';
  if (Notification.permission === 'granted') {
    permissionState = 'GRANTED';
  } else if (Notification.permission === 'denied') {
    permissionState = 'DENIED';
  }

  return {
    supported: hasNotificationApi && hasServiceWorker && hasPushManager,
    permissionState,
    hasActiveServiceWorker: hasServiceWorker,
  };
}

/**
 * Requests browser notification permission ONLY when triggered by an explicit user tap.
 * Never throws when push is unsupported or denied; returns a clean state for graceful fallback.
 */
export async function requestPwaNotificationPermission(): Promise<{
  readonly permissionState: PwaPermissionState;
  readonly subscription: BrowserPushSubscriptionSnapshot | null;
}> {
  const support = detectPwaPushSupport();
  if (typeof Notification === 'undefined') {
    return { permissionState: 'UNSUPPORTED', subscription: null };
  }

  let rawPermission: NotificationPermission = Notification.permission;
  if (rawPermission === 'default') {
    try {
      rawPermission = await Notification.requestPermission();
    } catch {
      return { permissionState: 'DENIED', subscription: null };
    }
  }

  if (rawPermission === 'denied') {
    return { permissionState: 'DENIED', subscription: null };
  }
  if (rawPermission !== 'granted') {
    return { permissionState: 'DEFAULT', subscription: null };
  }

  if (!support.supported) {
    return { permissionState: 'GRANTED', subscription: null };
  }

  try {
    const registration = await navigator.serviceWorker.ready;
    const existingSub = await registration.pushManager.getSubscription();
    if (existingSub && existingSub.endpoint) {
      return {
        permissionState: 'GRANTED',
        subscription: serializePushSubscription(existingSub),
      };
    }

    // Only invoke pushManager.subscribe if a VAPID public key is explicitly configured
    const vapidKey =
      typeof import.meta !== 'undefined' &&
      (import.meta as { env?: Record<string, string | undefined> }).env
        ?.VITE_PWA_VAPID_PUBLIC_KEY;

    if (vapidKey && vapidKey.trim()) {
      const applicationServerKey = decodeBase64UrlToUint8Array(vapidKey.trim());
      const createdSub = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: applicationServerKey.buffer as ArrayBuffer,
      });
      return {
        permissionState: 'GRANTED',
        subscription: serializePushSubscription(createdSub),
      };
    }

    // Browser notification permission granted without a paid/external push relay configured
    return { permissionState: 'GRANTED', subscription: null };
  } catch {
    return { permissionState: 'GRANTED', subscription: null };
  }
}

function serializePushSubscription(
  subscription: PushSubscription
): BrowserPushSubscriptionSnapshot {
  const p256dh = arrayBufferToBase64Url(subscription.getKey('p256dh'));
  const auth = arrayBufferToBase64Url(subscription.getKey('auth'));
  const platformLabel =
    typeof navigator !== 'undefined' && navigator.userAgent
      ? /Android/i.test(navigator.userAgent)
        ? 'Android Browser PWA'
        : /iPhone|iPad/i.test(navigator.userAgent)
          ? 'iOS Browser PWA'
          : 'Desktop Browser PWA'
      : 'KrishiSetu PWA Device';
  return {
    endpointUrl: subscription.endpoint,
    p256dhKey: p256dh,
    authSecret: auth,
    deviceLabel: platformLabel,
  };
}

function decodeBase64UrlToUint8Array(base64Url: string): Uint8Array {
  const padding = '='.repeat((4 - (base64Url.length % 4)) % 4);
  const base64 = (base64Url + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function showLocalBrowserNotificationIfPermitted(input: {
  readonly title: string;
  readonly body: string;
  readonly tag?: string;
}): Promise<boolean> {
  if (
    typeof window === 'undefined' ||
    typeof Notification === 'undefined' ||
    Notification.permission !== 'granted'
  ) {
    return false;
  }

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(input.title.slice(0, 120), {
          body: input.body.slice(0, 200),
          icon: '/pwa-192x192.png',
          badge: '/favicon-32x32.png',
          tag: input.tag ?? 'krishisetu-local-alert',
          data: { actionUrl: '/#notifications' },
        });
        return true;
      }
    }
    new Notification(input.title.slice(0, 120), {
      body: input.body.slice(0, 200),
      icon: '/pwa-192x192.png',
      tag: input.tag ?? 'krishisetu-local-alert',
    });
    return true;
  } catch {
    return false;
  }
}
