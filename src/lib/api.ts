import { Capacitor } from '@capacitor/core'

const DEFAULT_NATIVE_API_BASE = 'https://fever-tracker-nu.vercel.app'

/**
 * Resolves relative `/api/...` paths so Web keeps same-origin relative URLs
 * while native Capacitor shells (which load local assets from `capacitor://localhost`
 * or `https://localhost`) target the hosted Vercel backend.
 */
export function apiUrl(path: string): string {
  if (!Capacitor.isNativePlatform()) return path
  const base = (import.meta.env.VITE_API_BASE_URL || DEFAULT_NATIVE_API_BASE).replace(/\/+$/, '')
  return `${base}${path}`
}
