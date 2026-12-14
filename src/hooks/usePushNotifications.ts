import { useCallback, useEffect, useState } from 'react';
import { mn } from '@/src/i18n/mn';
import { useData } from '@/src/context/DataContext';
import { getSupabaseClient } from '@/src/lib/supabaseClient';
import { translateAuthError } from '@/src/utils/authErrors';

export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const output = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i++) {
    output[i] = rawData.charCodeAt(i);
  }
  return output;
}

function arrayBufferToBase64Url(buf: ArrayBuffer | null): string {
  if (!buf) return '';
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function readVapidPublicKey(): string {
  const env = (
    import.meta as unknown as { env?: Record<string, string | undefined> }
  ).env;
  return (env?.VITE_VAPID_PUBLIC_KEY ?? '').trim();
}

export function usePushNotifications() {
  const { adapterMode } = useData();
  const isSupported =
    typeof window !== 'undefined' &&
    'Notification' in window &&
    'serviceWorker' in navigator;

  const [permission, setPermission] = useState<NotificationPermission>(() =>
    isSupported ? Notification.permission : 'denied',
  );
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isSupported) return;
    let mounted = true;

    const checkExisting = async () => {
      try {
        const reg = await navigator.serviceWorker.getRegistration();
        if (!reg || !('pushManager' in reg)) {
          if (mounted) {
            setIsSubscribed(Notification.permission === 'granted' && adapterMode === 'demo');
          }
          return;
        }
        const sub = await reg.pushManager.getSubscription();
        if (mounted) {
          setIsSubscribed(
            Boolean(sub) ||
              (Notification.permission === 'granted' && adapterMode === 'demo'),
          );
        }
      } catch {
        // Ignore service worker check errors in restricted contexts
      }
    };

    void checkExisting();
    return () => {
      mounted = false;
    };
  }, [isSupported, adapterMode]);

  const enablePush = useCallback(async (): Promise<boolean> => {
    if (!isSupported) {
      setErrorMsg(mn.pwa.pushUnsupportedNote);
      return false;
    }

    setIsBusy(true);
    setErrorMsg(null);
    setFeedback(null);

    try {
      const nextPermission = await Notification.requestPermission();
      setPermission(nextPermission);

      if (nextPermission !== 'granted') {
        setErrorMsg(mn.pwa.pushPermissionDenied);
        return false;
      }

      const vapidKey = readVapidPublicKey();
      const reg = await navigator.serviceWorker.ready.catch(() => null);

      if (reg && 'pushManager' in reg && vapidKey) {
        let sub = await reg.pushManager.getSubscription();
        if (!sub) {
          const keyBytes = urlBase64ToUint8Array(vapidKey);
          sub = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: keyBytes.buffer as ArrayBuffer,
          });
        }

        const p256dh = arrayBufferToBase64Url(sub.getKey('p256dh'));
        const authSecret = arrayBufferToBase64Url(sub.getKey('auth'));

        if (adapterMode === 'supabase') {
          const client = getSupabaseClient();
          if (client && p256dh && authSecret) {
            const { error } = await client.rpc('save_push_subscription', {
              p_endpoint: sub.endpoint,
              p_p256dh: p256dh,
              p_auth_secret: authSecret,
              p_user_agent: navigator.userAgent.slice(0, 256),
            });
            if (error) {
              throw new Error(translateAuthError(error));
            }
          }
        }
      }

      setIsSubscribed(true);
      setFeedback(mn.pwa.pushEnabledSuccess);
      return true;
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? translateAuthError(err) : mn.common.unknownError,
      );
      return false;
    } finally {
      setIsBusy(false);
    }
  }, [isSupported, adapterMode]);

  const disablePush = useCallback(async (): Promise<void> => {
    setIsBusy(true);
    setErrorMsg(null);
    setFeedback(null);

    try {
      if (isSupported) {
        const reg = await navigator.serviceWorker.getRegistration();
        const sub = reg && 'pushManager' in reg
          ? await reg.pushManager.getSubscription()
          : null;

        if (sub) {
          if (adapterMode === 'supabase') {
            const client = getSupabaseClient();
            if (client) {
              await client.rpc('delete_push_subscription', {
                p_endpoint: sub.endpoint,
              });
            }
          }
          await sub.unsubscribe();
        }
      }

      setIsSubscribed(false);
      setFeedback(mn.pwa.pushDisabledSuccess);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? translateAuthError(err) : mn.common.unknownError,
      );
    } finally {
      setIsBusy(false);
    }
  }, [isSupported, adapterMode]);

  const sendLocalTestNotification = useCallback(async (): Promise<void> => {
    if (!isSupported || Notification.permission !== 'granted') {
      setErrorMsg(mn.pwa.pushPermissionDenied);
      return;
    }
    setErrorMsg(null);
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(mn.pwa.pushTestTitle, {
          body: mn.pwa.pushTestBody,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          lang: 'mn',
        });
      } else {
        new Notification(mn.pwa.pushTestTitle, {
          body: mn.pwa.pushTestBody,
          icon: '/pwa-192x192.png',
        });
      }
      setFeedback(mn.pwa.pushTestSentNote);
    } catch {
      setErrorMsg(mn.common.unknownError);
    }
  }, [isSupported]);

  return {
    isSupported,
    permission,
    isSubscribed,
    isBusy,
    feedback,
    errorMsg,
    enablePush,
    disablePush,
    sendLocalTestNotification,
  };
}
