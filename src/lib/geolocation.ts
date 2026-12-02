import { Capacitor } from '@capacitor/core'
import { Geolocation } from '@capacitor/geolocation'

export interface Coordinates {
  latitude: number
  longitude: number
}

export interface SimplePosition {
  coords: Coordinates
}

export function isLocationPermissionError(err: unknown): boolean {
  if (typeof GeolocationPositionError !== 'undefined' && err instanceof GeolocationPositionError) {
    return err.code === err.PERMISSION_DENIED
  }
  return err instanceof Error && err.message === 'permission-denied'
}

// Shared by useDutyPharmacies, useNearbyActivities, useNearbyHospitals, and
// useEmergencyAlert — uses Capacitor Geolocation on native shells and browser
// geolocation on Web/PWA.
export async function getCurrentPosition(): Promise<SimplePosition> {
  if (Capacitor.isNativePlatform()) {
    const perm = await Geolocation.checkPermissions()
    if (perm.location === 'denied' && perm.coarseLocation === 'denied') {
      throw new Error('permission-denied')
    }
    if (perm.location !== 'granted' && perm.coarseLocation !== 'granted') {
      const requested = await Geolocation.requestPermissions()
      if (requested.location !== 'granted' && requested.coarseLocation !== 'granted') {
        throw new Error('permission-denied')
      }
    }
    const pos = await Geolocation.getCurrentPosition({
      enableHighAccuracy: false,
      timeout: 10_000,
      maximumAge: 5 * 60_000,
    })
    return {
      coords: {
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
      },
    }
  }

  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error('unsupported'))
      return
    }
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: false,
      timeout: 10_000,
      maximumAge: 5 * 60_000,
    })
  })
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLon = ((lon2 - lon1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}
