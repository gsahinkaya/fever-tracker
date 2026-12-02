import { beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive, ref } from 'vue'
import { mount } from '@vue/test-utils'
import { createVuetify } from 'vuetify'
import * as components from 'vuetify/components'
import * as directives from 'vuetify/directives'
import { i18n } from '@/i18n'
import type {
  DiaperEntry,
  FeedingEntry,
  LogEntry,
  MedicalNoteEntry,
  Medication,
  SleepEntry,
  SymptomEntry,
} from '@/types/health'

// ResizeObserver is used by some Vuetify layout/dialog internals in jsdom.
if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
}
if (typeof globalThis.visualViewport === 'undefined') {
  Object.defineProperty(globalThis, 'visualViewport', {
    value: {
      width: 390,
      height: 844,
      scale: 1,
      offsetLeft: 0,
      offsetTop: 0,
      pageLeft: 0,
      pageTop: 0,
      addEventListener() {},
      removeEventListener() {},
    },
    configurable: true,
  })
}

const mockUpdateMedication = vi.fn<(...args: unknown[]) => Promise<void>>().mockResolvedValue(undefined)
const mockRemoveAlerts = vi.fn<(...args: unknown[]) => Promise<void>>().mockResolvedValue(undefined)
const mockRemoveSleepEntry = vi.fn<(id: string) => Promise<void>>().mockImplementation(async (id: string) => {
  state.sleep = state.sleep.filter((e) => e.id !== id)
})
const noop = vi.fn<() => void>()
const noopAsync = vi.fn<() => Promise<void>>().mockResolvedValue(undefined)

const nowTs = Date.now()

const state = reactive({
  familyId: 'FAM123',
  activeChildId: 'child-1',
  medications: [] as Medication[],
  fever: [] as LogEntry[],
  feeding: [] as FeedingEntry[],
  symptom: [] as SymptomEntry[],
  sleep: [] as SleepEntry[],
  diaper: [] as DiaperEntry[],
  notes: [] as MedicalNoteEntry[],
})

vi.mock('vue-router', () => ({
  useRoute: () => ({ path: '/', query: {} }),
  useRouter: () => ({ back: noop, push: noop, replace: noop }),
  RouterLink: { template: '<a><slot /></a>' },
}))

vi.mock('firebase/firestore', () => ({
  deleteField: () => ({ __deleteField: true }),
}))

vi.mock('@/stores/auth', () => ({
  useAuthStore: () => ({
    familyId: state.familyId,
    user: { uid: 'user-1', email: 'parent@example.com' },
    profile: { email: 'parent@example.com', familyId: state.familyId, name: 'Parent' },
    login: noopAsync,
    resetPassword: noopAsync,
  }),
}))

vi.mock('@/stores/children', () => ({
  useChildrenStore: () => ({
    children: [{ id: 'child-1', name: 'Deniz', birthDate: '2024-01-01', gender: 'male' }],
  }),
}))

vi.mock('@/stores/familyMembers', () => ({
  useFamilyMembersStore: () => ({
    members: [{ uid: 'user-1', name: 'Parent', email: 'parent@example.com', isSelf: true }],
  }),
}))

vi.mock('@/stores/medications', () => ({
  useMedicationsStore: () => ({
    get medications() {
      return state.medications
    },
    updateMedication: mockUpdateMedication,
    addMedication: noopAsync,
    removeMedication: noopAsync,
  }),
}))

vi.mock('@/stores/medicationAlerts', () => ({
  useMedicationAlertsStore: () => ({
    removeAlertsForMedication: mockRemoveAlerts,
  }),
}))

vi.mock('@/stores/feverLog', () => ({
  useFeverLogStore: () => ({
    get entries() {
      return state.fever
    },
    get activeChildId() {
      return state.activeChildId
    },
    recentEntries: (hours: number) =>
      state.fever.filter((e) => e.takenAt >= Date.now() - hours * 3_600_000),
    lastDose: (medId: string) =>
      state.fever.find((e) => e.type === 'dose' && e.medicationId === medId),
    nextSafeDoseAt: (medId: string, minHours: number) => {
      const last = state.fever.find((e) => e.type === 'dose' && e.medicationId === medId)
      return last ? last.takenAt + minHours * 3_600_000 : null
    },
    removeEntry: noopAsync,
    clearAllEntries: vi.fn<() => Promise<void>>(async () => {
      state.fever = []
    }),
  }),
}))

vi.mock('@/stores/feedingLog', () => ({
  useFeedingLogStore: () => ({
    get entries() {
      return state.feeding
    },
    recentEntries: (hours: number) =>
      state.feeding.filter((e) => e.takenAt >= Date.now() - hours * 3_600_000),
    removeEntry: noopAsync,
    clearAllEntries: vi.fn<() => Promise<void>>(async () => {
      state.feeding = []
    }),
  }),
}))

vi.mock('@/stores/symptomLog', () => ({
  useSymptomLogStore: () => ({
    get entries() {
      return state.symptom
    },
    recentEntries: (hours: number) =>
      state.symptom.filter((e) => e.takenAt >= Date.now() - hours * 3_600_000),
    removeEntry: noopAsync,
    clearAllEntries: vi.fn<() => Promise<void>>(async () => {
      state.symptom = []
    }),
  }),
}))

vi.mock('@/stores/sleepLog', () => ({
  useSleepLogStore: () => ({
    get entries() {
      return state.sleep
    },
    get activeSleep() {
      return state.sleep.find((e) => e.endedAt == null) ?? null
    },
    recentEntries: (hours: number) =>
      state.sleep.filter((e) => e.takenAt >= Date.now() - hours * 3_600_000),
    removeEntry: mockRemoveSleepEntry,
    clearAllEntries: vi.fn<() => Promise<void>>(async () => {
      state.sleep = []
    }),
  }),
}))

vi.mock('@/stores/diaperLog', () => ({
  useDiaperLogStore: () => ({
    get entries() {
      return state.diaper
    },
    recentEntries: (hours: number) =>
      state.diaper.filter((e) => e.takenAt >= Date.now() - hours * 3_600_000),
    removeEntry: noopAsync,
    clearAllEntries: vi.fn<() => Promise<void>>(async () => {
      state.diaper = []
    }),
  }),
}))

vi.mock('@/stores/medicalNotes', () => ({
  useMedicalNotesStore: () => ({
    get entries() {
      return state.notes
    },
    recentEntries: (hours: number) =>
      state.notes.filter((e) => e.takenAt >= Date.now() - hours * 3_600_000),
    removeEntry: noopAsync,
    clearAllEntries: vi.fn<() => Promise<void>>(async () => {
      state.notes = []
    }),
  }),
}))

vi.mock('@/stores/growthLog', () => ({
  useGrowthLogStore: () => ({
    entries: [{ id: 'g-1', takenAt: nowTs - 86_400_000, heightCm: 80, weightKg: 11 }],
  }),
}))

vi.mock('@/composables/useNow', () => ({
  useNow: () => ref(nowTs),
}))

import MedicationsView from '@/views/MedicationsView.vue'
import ManageReminderDialog from '@/components/ManageReminderDialog.vue'
import NextDoseCard from '@/components/NextDoseCard.vue'
import HistoryView from '@/views/HistoryView.vue'
import DoctorReportView from '@/views/DoctorReportView.vue'
import LoginView from '@/views/LoginView.vue'
import AddReadingDialog from '@/components/AddReadingDialog.vue'

const vuetify = createVuetify({ components, directives })

function mountWithPlugins(component: Parameters<typeof mount>[0], options: Record<string, unknown> = {}) {
  return mount(component, {
    global: {
      plugins: [vuetify, i18n],
      stubs: {
        RouterLink: { template: '<a><slot /></a>' },
      },
    },
    ...options,
  })
}

describe('User Flows', () => {
  beforeEach(() => {
    i18n.global.locale.value = 'tr'
    mockUpdateMedication.mockClear()
    mockRemoveAlerts.mockClear()
    mockRemoveSleepEntry.mockClear()
    state.medications = []
    state.fever = []
    state.feeding = []
    state.symptom = []
    state.sleep = []
    state.diaper = []
    state.notes = []
  })

  it('shows Set Reminder button on all medications even when note and course dates exist', () => {
    state.medications = [
      {
        id: 'med-1',
        name: 'Augmentin',
        minIntervalHours: 12,
        note: 'Sabah aksam tok karnina verilecek uzun bir not metni',
        courseStartAt: nowTs - 86_400_000,
        courseEndAt: nowTs + 5 * 86_400_000,
      },
      {
        id: 'med-2',
        name: 'Calpol',
        minIntervalHours: 4,
        reminderAt: nowTs + 3_600_000,
      },
    ]

    const wrapper = mountWithPlugins(MedicationsView)
    expect(wrapper.text()).toContain('Augmentin')
    expect(wrapper.text()).toContain('Hatırlatıcı Ekle')
    expect(wrapper.text()).toContain('Calpol')
    expect(wrapper.text()).toContain('Tekrar Hatırlat')
  })

  it('renders ManageReminderDialog without quick presets and saves/removes reminders', async () => {
    const med: Medication = {
      id: 'med-1',
      name: 'Calpol',
      minIntervalHours: 4,
      reminderAt: nowTs + 3_600_000,
    }

    const wrapper = mountWithPlugins(ManageReminderDialog, {
      props: {
        modelValue: true,
        medication: med,
      },
      attachTo: document.body,
    })

    expect(document.body.textContent).not.toContain('Hızlı Seçenekler')

    const saveBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Hatırlatıcıyı Kaydet'),
    )
    expect(saveBtn).toBeTruthy()
    saveBtn!.click()
    await new Promise((r) => setTimeout(r, 10))

    expect(mockUpdateMedication).toHaveBeenCalledWith(
      'FAM123',
      'child-1',
      'med-1',
      expect.objectContaining({ reminderNotified: false }),
    )
    wrapper.unmount()
  })

  it('shows ready status in green and waiting status in red on NextDoseCard', () => {
    const readyMed: Medication = { id: 'm1', name: 'Calpol', minIntervalHours: 4 }
    const waitMed: Medication = { id: 'm2', name: 'Dolven', minIntervalHours: 6 }
    state.fever = [
      { id: 'd1', type: 'dose', medicationId: 'm1', medicationName: 'Calpol', takenAt: nowTs - 5 * 3_600_000 },
      { id: 'd2', type: 'dose', medicationId: 'm2', medicationName: 'Dolven', takenAt: nowTs - 2 * 3_600_000 },
    ]

    const readyWrapper = mountWithPlugins(NextDoseCard, { props: { medication: readyMed } })
    expect(readyWrapper.text()).toContain('Şimdi verilebilir')
    expect(readyWrapper.html()).toContain('text-success')

    const waitWrapper = mountWithPlugins(NextDoseCard, { props: { medication: waitMed } })
    expect(waitWrapper.text()).toContain('sonra güvenli')
    expect(waitWrapper.html()).toContain('text-error')
  })

  it('clears all completed illness history from HistoryView and syncs DoctorReportView while preserving active sleep and medications', async () => {
    state.medications = [{ id: 'med-1', name: 'Calpol', minIntervalHours: 4 }]
    state.fever = [
      { id: 'f1', type: 'reading', temperature: 38.6, takenAt: nowTs - 1_800_000 },
      { id: 'd1', type: 'dose', medicationId: 'med-1', medicationName: 'Calpol', takenAt: nowTs - 1_700_000 },
    ]
    state.feeding = [{ id: 'feed1', type: 'bottle', amountMl: 120, milkType: 'formula', takenAt: nowTs - 3_600_000 }]
    state.symptom = [{ id: 'sym1', type: 'cough', takenAt: nowTs - 7_200_000 }]
    state.diaper = [{ id: 'dia1', type: 'pee', takenAt: nowTs - 5_000_000 }]
    state.notes = [{ id: 'note1', category: 'hospital', content: 'Muayene edildi', takenAt: nowTs - 4_000_000 }]
    state.sleep = [
      { id: 'sleep-done', takenAt: nowTs - 10_000_000, endedAt: nowTs - 6_000_000 },
      { id: 'sleep-active', takenAt: nowTs - 1_000_000 },
    ]

    const historyWrapper = mountWithPlugins(HistoryView, { attachTo: document.body })
    expect(historyWrapper.text()).toContain('Geçmişi Temizle')
    expect(historyWrapper.text()).toContain('38.6 °C')

    const clearBtn = historyWrapper
      .findAll('button')
      .find((b) => b.text().includes('Geçmişi Temizle'))
    expect(clearBtn).toBeTruthy()
    await clearBtn!.trigger('click')

    const confirmBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Tümünü Sil'),
    )
    expect(confirmBtn).toBeTruthy()
    confirmBtn!.click()
    await new Promise((r) => setTimeout(r, 10))

    // Completed illness entries cleared across all 6 history stores
    expect(state.fever).toHaveLength(0)
    expect(state.feeding).toHaveLength(0)
    expect(state.symptom).toHaveLength(0)
    expect(state.diaper).toHaveLength(0)
    expect(state.notes).toHaveLength(0)
    // Ongoing sleep session preserved while completed sleep removed
    expect(mockRemoveSleepEntry).toHaveBeenCalledWith('sleep-done')
    expect(state.sleep).toEqual([expect.objectContaining({ id: 'sleep-active' })])

    // Long-term medication definitions remain preserved
    expect(state.medications).toHaveLength(1)
    expect(historyWrapper.text()).toContain('Henüz kayıt yok.')

    // DoctorReportView no longer displays any cleared illness records
    const reportWrapper = mountWithPlugins(DoctorReportView)
    expect(reportWrapper.text()).not.toContain('38.6 °C')
    expect(reportWrapper.text()).not.toContain('Muayene edildi')
    expect(reportWrapper.text()).toContain('Son 7 günde kayıt yok')

    historyWrapper.unmount()
  })

  it('toggles password visibility on LoginView', async () => {
    const wrapper = mountWithPlugins(LoginView)
    const passwordInput = () => wrapper.find('input[autocomplete="current-password"]')
    expect(passwordInput().attributes('type')).toBe('password')

    const toggleIcon = wrapper.find('.mdi-eye-outline')
    expect(toggleIcon.exists()).toBe(true)
    await toggleIcon.trigger('click')

    expect(passwordInput().attributes('type')).toBe('text')
  })

  it('uses localized duration format in AddReadingDialog instead of hardcoded Turkish units', async () => {
    i18n.global.locale.value = 'en'
    state.medications = [{ id: 'm1', name: 'Calpol', minIntervalHours: 4 }]
    state.fever = [
      { id: 'd1', type: 'dose', medicationId: 'm1', medicationName: 'Calpol', takenAt: nowTs - 2 * 3_600_000 },
    ]

    const wrapper = mount(AddReadingDialog, {
      props: { modelValue: false },
      global: {
        plugins: [vuetify, i18n],
        stubs: {
          RouterLink: { template: '<a><slot /></a>' },
        },
      },
      attachTo: document.body,
    })
    await wrapper.setProps({ modelValue: true })
    await new Promise((r) => setTimeout(r, 10))

    const checkbox = document.body.querySelector('input[type="checkbox"]') as HTMLInputElement
    expect(checkbox).toBeTruthy()
    checkbox.click()
    await new Promise((r) => setTimeout(r, 10))

    expect(document.body.textContent).toContain('2h 0m')
    expect(document.body.textContent).not.toContain('2 sa 0 dk')
    wrapper.unmount()
  })

  it('clears course start and end dates in MedicationsView using explicit clear buttons and deletes fields on save', async () => {
    state.medications = [
      {
        id: 'med-course',
        name: 'Augmentin',
        minIntervalHours: 12,
        courseStartAt: nowTs - 86_400_000,
        courseEndAt: nowTs + 5 * 86_400_000,
      },
    ]

    const wrapper = mountWithPlugins(MedicationsView, { attachTo: document.body })
    const item = wrapper.find('.v-list-item')
    await item.trigger('click')
    await new Promise((r) => setTimeout(r, 10))

    const clearButtons = Array.from(document.body.querySelectorAll('button')).filter((b) =>
      b.textContent?.includes('Temizle'),
    )
    expect(clearButtons.length).toBeGreaterThanOrEqual(2)
    clearButtons.forEach((btn) => btn.click())
    await new Promise((r) => setTimeout(r, 10))

    const saveBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Kaydet'),
    )
    expect(saveBtn).toBeTruthy()
    saveBtn!.click()
    await new Promise((r) => setTimeout(r, 10))

    expect(mockUpdateMedication).toHaveBeenCalledWith(
      'FAM123',
      'child-1',
      'med-course',
      expect.objectContaining({
        courseStartAt: { __deleteField: true },
        courseStartNotified: { __deleteField: true },
        courseEndAt: { __deleteField: true },
        courseEndNotified: { __deleteField: true },
      }),
    )
    wrapper.unmount()
  })
})
