import { Capacitor } from '@capacitor/core'
import { FirebaseMessaging } from '@capacitor-firebase/messaging'
import { doc, setDoc, serverTimestamp } from 'firebase/firestore'
import { getMessaging, getToken, isSupported } from 'firebase/messaging'
import { firebaseApp, db } from '@/firebase'
import { useAuthStore } from '@/stores/auth'

// Exported so useEntryNotifications can show its foreground notifications
// through this same registration — see the comment on showSystemNotification
// there for why that matters for de-duping against the FCM push path.
export const PUSH_SCOPE = '/firebase-cloud-messaging-push-scope'

let nativeListenersRegistered = false

async function saveDeviceToken(token: string) {
  const authStore = useAuthStore()
  if (!authStore.user || !token) return
  // Doc ID = the token itself, so re-registering the same device is a
  // no-op rather than an ever-growing pile of stale tokens.
  await setDoc(doc(db, 'users', authStore.user.uid, 'deviceTokens', token), {
    createdAt: serverTimestamp(),
  })
}

// register() can resolve while the worker is still installing/waiting —
// getToken()'s PushManager.subscribe() needs it to actually be *active*,
// or it fails with "no active Service Worker".
function waitForActive(
  registration: ServiceWorkerRegistration,
): Promise<ServiceWorkerRegistration> {
  if (registration.active) return Promise.resolve(registration)
  const worker = registration.installing ?? registration.waiting
  if (!worker) return Promise.resolve(registration)
  return new Promise((resolve) => {
    worker.addEventListener('statechange', () => {
      if (worker.state === 'activated') resolve(registration)
    })
  })
}

// Registered at a scope distinct from vite-plugin-pwa's own service worker
// (which handles offline caching) so the two coexist instead of one
// clobbering the other's control of the page.
async function registerPushServiceWorker(): Promise<ServiceWorkerRegistration> {
  const registration = await navigator.serviceWorker.register('/firebase-messaging-sw.js', {
    scope: PUSH_SCOPE,
  })
  return waitForActive(registration)
}

async function registerNativePush(navigate?: (path: string) => void): Promise<void> {
  const authStore = useAuthStore()
  if (!authStore.user) return

  try {
    let perm = await FirebaseMessaging.checkPermissions()
    if (perm.receive === 'prompt' || perm.receive === 'prompt-with-rationale') {
      perm = await FirebaseMessaging.requestPermissions()
    }
    if (perm.receive !== 'granted') return

    if (!nativeListenersRegistered) {
      nativeListenersRegistered = true
      await FirebaseMessaging.addListener('tokenReceived', ({ token }) => {
        void saveDeviceToken(token)
      })
      await FirebaseMessaging.addListener('notificationActionPerformed', ({ notification }) => {
        const data = notification.data as Record<string, string> | undefined
        if (!data) return
        if (data.medId) {
          const params = new URLSearchParams({ medId: data.medId })
          if (data.childId) params.set('childId', data.childId)
          if (data.medName) params.set('medName', data.medName)
          navigate?.(`/quick-dose?${params.toString()}`)
          return
        }
        const link = typeof data.link === 'string' && data.link.startsWith('/') ? data.link : '/'
        navigate?.(link)
      })
    }

    const { token } = await FirebaseMessaging.getToken()
    if (token) await saveDeviceToken(token)
  } catch (err) {
    console.error('Native push registration failed', err)
  }
}

// Called after notification permission is already granted (see
// useDoseReminders' requestPermission, used from HomeView) — turns that
// permission into a device token stored in Firestore for background pushes.
export async function registerDeviceForPush(navigate?: (path: string) => void): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    await registerNativePush(navigate)
    return
  }

  if (!('Notification' in window) || Notification.permission !== 'granted') return
  if (!(await isSupported())) return

  const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY
  if (!vapidKey) return

  const authStore = useAuthStore()
  if (!authStore.user) return

  try {
    const registration = await registerPushServiceWorker()
    const messaging = getMessaging(firebaseApp)
    const token = await getToken(messaging, { vapidKey, serviceWorkerRegistration: registration })
    if (token) await saveDeviceToken(token)
  } catch (err) {
    // Push is a nice-to-have layered on top of the in-app/foreground
    // notification path, which already works without this — swallow
    // failures rather than surfacing an error for a background enhancement.
    console.error('Push registration failed', err)
  }
}
