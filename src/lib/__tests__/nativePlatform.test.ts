import { describe, expect, it, vi, beforeEach } from 'vitest'
import { Capacitor } from '@capacitor/core'
import { apiUrl } from '@/lib/api'
import { isLocationPermissionError } from '@/lib/geolocation'

describe('apiUrl platform resolution', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('keeps relative /api paths unchanged on Web/PWA', () => {
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(false)
    expect(apiUrl('/api/ask-alfred')).toBe('/api/ask-alfred')
    expect(apiUrl('/api/duty-pharmacy?il=Istanbul&ilce=Kadikoy')).toBe(
      '/api/duty-pharmacy?il=Istanbul&ilce=Kadikoy',
    )
  })

  it('prepends the hosted backend URL inside Capacitor native apps', () => {
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true)
    const resolved = apiUrl('/api/ask-alfred')
    expect(resolved).toMatch(/^https:\/\/.+\/api\/ask-alfred$/)
  })
})

describe('isLocationPermissionError', () => {
  it('recognizes Capacitor permission-denied errors', () => {
    expect(isLocationPermissionError(new Error('permission-denied'))).toBe(true)
    expect(isLocationPermissionError(new Error('location-timeout'))).toBe(false)
  })
})
