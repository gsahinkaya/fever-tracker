import { beforeEach, describe, expect, it } from 'vitest'
import { i18n } from '@/i18n'
import { formatRemainingHoursMinutes } from '@/lib/time'
import { assessFeverTriage } from '@/lib/feverTriage'
import { ageInMonths, ageLabel } from '@/lib/age'

describe('formatRemainingHoursMinutes', () => {
  beforeEach(() => {
    i18n.global.locale.value = 'tr'
  })

  it('returns empty string when target is in the past or equal', () => {
    const now = 1_700_000_000_000
    expect(formatRemainingHoursMinutes(now, now)).toBe('')
    expect(formatRemainingHoursMinutes(now - 60_000, now)).toBe('')
  })

  it('formats remaining duration in Turkish with optional padding', () => {
    const now = 1_700_000_000_000
    const target = now + (2 * 60 + 5) * 60_000
    expect(formatRemainingHoursMinutes(target, now)).toBe('2 sa 5 dk')
    expect(formatRemainingHoursMinutes(target, now, true)).toBe('2 sa 05 dk')
  })

  it('formats remaining duration in English when locale switches', () => {
    i18n.global.locale.value = 'en'
    const now = 1_700_000_000_000
    const target = now + (1 * 60 + 7) * 60_000
    expect(formatRemainingHoursMinutes(target, now)).toBe('1h 7m')
    expect(formatRemainingHoursMinutes(target, now, true)).toBe('1h 07m')
  })
})

describe('assessFeverTriage', () => {
  it('flags emergency for infants under 3 months with >= 38°C', () => {
    expect(assessFeverTriage(38.0, 2).level).toBe('emergency')
    expect(assessFeverTriage(37.9, 2).level).toBe('monitor')
  })

  it('flags emergency at >= 40°C regardless of age', () => {
    expect(assessFeverTriage(40.0, 36).level).toBe('emergency')
    expect(assessFeverTriage(40.2, null).level).toBe('emergency')
  })

  it('flags doctor consult for 3-5 months at >= 39°C or any child at >= 39.5°C', () => {
    expect(assessFeverTriage(39.0, 4).level).toBe('doctor')
    expect(assessFeverTriage(39.5, 24).level).toBe('doctor')
    expect(assessFeverTriage(38.8, 4).level).toBe('monitor')
  })
})

describe('age helpers', () => {
  it('computes age in months monotonically', () => {
    const t0 = new Date('2025-01-01T00:00:00Z').getTime()
    const t6m = t0 + 183 * 86_400_000
    expect(ageInMonths('2025-01-01', t6m)).toBeCloseTo(6, 0)
  })

  it('returns empty string when birthDate is missing', () => {
    expect(ageLabel(undefined)).toBe('')
  })
})
