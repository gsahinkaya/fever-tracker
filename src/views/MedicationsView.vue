<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { deleteField } from 'firebase/firestore'
import { useAuthStore } from '@/stores/auth'
import { useChildrenStore } from '@/stores/children'
import { useFeverLogStore } from '@/stores/feverLog'
import { useMedicationsStore } from '@/stores/medications'
import { useMedicationAlertsStore } from '@/stores/medicationAlerts'
import type { Medication } from '@/types/health'
import {
  plainDate,
  mediumDateTime as dateTimeLabel,
  toDateInputString,
  toDatetimeLocalString,
} from '@/lib/dateFormat'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import ManageReminderDialog from '@/components/ManageReminderDialog.vue'
import { useNow } from '@/composables/useNow'
import type { MedicationUpdate } from '@/stores/medications'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const childrenStore = useChildrenStore()
const feverLogStore = useFeverLogStore()
const medicationsStore = useMedicationsStore()
const medicationAlertsStore = useMedicationAlertsStore()

const activeChild = computed(
  () => childrenStore.children.find((c) => c.id === feverLogStore.activeChildId) ?? null,
)

const now = useNow()
const showDialog = ref(false)
const showManageReminder = ref(false)
const selectedMedForReminder = ref<Medication | null>(null)

function openManageReminder(med: Medication) {
  selectedMedForReminder.value = med
  showManageReminder.value = true
}

const editingMedication = ref<Medication | null>(null)
const name = ref('')
const minIntervalHours = ref<number | null>(null)
const note = ref('')
const openedAt = ref<string | null>('')
const expiryDate = ref<string | null>('')
const shelfLifeDaysAfterOpening = ref<number | null>(null)
const courseStartAt = ref<string | null>('')
const courseEndAt = ref<string | null>('')
const reminderAt = ref<string | null>('')
const confirmDeleteTarget = ref<Medication | null>(null)

const DEFAULT_SHELF_LIFE_DAYS = 90

function parseTimestamp(val: string | null | undefined): number | null {
  if (!val) return null
  const ts = new Date(val).getTime()
  return Number.isNaN(ts) ? null : ts
}

const optionalDateRefs = {
  reminderAt,
  openedAt,
  expiryDate,
  courseStartAt,
  courseEndAt,
}

function clearOptionalDate(field: keyof typeof optionalDateRefs) {
  optionalDateRefs[field].value = ''
  if (document.activeElement instanceof HTMLElement) {
    document.activeElement.blur()
  }
}

function openAdd() {
  editingMedication.value = null
  name.value = ''
  minIntervalHours.value = null
  note.value = ''
  openedAt.value = ''
  expiryDate.value = ''
  shelfLifeDaysAfterOpening.value = null
  courseStartAt.value = ''
  courseEndAt.value = ''
  reminderAt.value = ''
  showDialog.value = true
}

// Lets another screen (AddDoseDialog's "İlaç Ekle" button) land here with
// the add dialog already open instead of making the parent navigate here
// and then find/tap the button themselves. The query param is stripped
// right after so a later manual reload of /medications doesn't reopen it.
onMounted(() => {
  if (route.query.add) {
    openAdd()
    router.replace({ path: route.path })
  }
})

function openEdit(medication: Medication) {
  editingMedication.value = medication
  name.value = medication.name
  minIntervalHours.value = medication.minIntervalHours
  note.value = medication.note ?? ''
  openedAt.value = medication.openedAt ? toDateInputString(medication.openedAt) : ''
  expiryDate.value = medication.expiryDate ?? ''
  shelfLifeDaysAfterOpening.value = medication.shelfLifeDaysAfterOpening ?? null
  courseStartAt.value = medication.courseStartAt
    ? toDatetimeLocalString(medication.courseStartAt)
    : ''
  courseEndAt.value = medication.courseEndAt ? toDatetimeLocalString(medication.courseEndAt) : ''
  reminderAt.value = medication.reminderAt ? toDatetimeLocalString(medication.reminderAt) : ''
  showDialog.value = true
}

type CourseFieldKey = 'courseStartAt' | 'courseEndAt' | 'reminderAt'
type NotifiedFieldKey = 'courseStartNotified' | 'courseEndNotified' | 'reminderNotified'

// A course/reminder date only re-arms its own background-push "already
// sent" flag (check-medication-courses.ts) when the parent actually
// changes it to a new value — otherwise editing an unrelated field (say
// the note) while an old, already-fired date is still set would wrongly
// reset a flag that hasn't changed, and the cron would re-notify for
// nothing new. When editing and the field is cleared, both the date and
// its notification flag are deleted from Firestore via deleteField().
function dateFieldWithNotifiedReset(
  inputValue: string | null | undefined,
  fieldKey: CourseFieldKey,
  notifiedKey: NotifiedFieldKey,
  oldValue: number | undefined,
): Record<string, number | boolean | ReturnType<typeof deleteField>> {
  const at = parseTimestamp(inputValue)
  if (at === null) {
    return { [fieldKey]: deleteField(), [notifiedKey]: deleteField() }
  }
  return { [fieldKey]: at, ...(at !== oldValue ? { [notifiedKey]: false } : {}) }
}

async function save() {
  if (!name.value.trim() || !minIntervalHours.value || minIntervalHours.value <= 0) return
  if (!authStore.familyId || !feverLogStore.activeChildId) return

  const openedTs = parseTimestamp(openedAt.value)
  const shelfLife =
    shelfLifeDaysAfterOpening.value && shelfLifeDaysAfterOpening.value > 0
      ? shelfLifeDaysAfterOpening.value
      : null

  if (editingMedication.value) {
    const reminderTs = parseTimestamp(reminderAt.value)
    const wasReminderCleared = !!editingMedication.value.reminderAt && reminderTs === null
    const medName = editingMedication.value.name

    const updateData: MedicationUpdate = {
      name: name.value.trim(),
      minIntervalHours: minIntervalHours.value,
      note: note.value.trim() || deleteField(),
      openedAt: openedTs ?? deleteField(),
      expiryDate: expiryDate.value?.trim() || deleteField(),
      shelfLifeDaysAfterOpening: shelfLife ?? deleteField(),
      ...dateFieldWithNotifiedReset(
        courseStartAt.value,
        'courseStartAt',
        'courseStartNotified',
        editingMedication.value.courseStartAt,
      ),
      ...dateFieldWithNotifiedReset(
        courseEndAt.value,
        'courseEndAt',
        'courseEndNotified',
        editingMedication.value.courseEndAt,
      ),
      ...dateFieldWithNotifiedReset(
        reminderAt.value,
        'reminderAt',
        'reminderNotified',
        editingMedication.value.reminderAt,
      ),
    }

    await medicationsStore.updateMedication(
      authStore.familyId,
      feverLogStore.activeChildId,
      editingMedication.value.id,
      updateData,
    )

    if (wasReminderCleared) {
      await medicationAlertsStore.removeAlertsForMedication(medName, 'reminder')
    }
  } else {
    const courseStartTs = parseTimestamp(courseStartAt.value)
    const courseEndTs = parseTimestamp(courseEndAt.value)
    const reminderTs = parseTimestamp(reminderAt.value)

    const addData: Omit<Medication, 'id'> = {
      name: name.value.trim(),
      minIntervalHours: minIntervalHours.value,
      ...(note.value.trim() ? { note: note.value.trim() } : {}),
      ...(openedTs !== null ? { openedAt: openedTs } : {}),
      ...(expiryDate.value?.trim() ? { expiryDate: expiryDate.value.trim() } : {}),
      ...(shelfLife !== null ? { shelfLifeDaysAfterOpening: shelfLife } : {}),
      ...(courseStartTs !== null ? { courseStartAt: courseStartTs } : {}),
      ...(courseEndTs !== null ? { courseEndAt: courseEndTs } : {}),
      ...(reminderTs !== null ? { reminderAt: reminderTs } : {}),
    }

    await medicationsStore.addMedication(authStore.familyId, feverLogStore.activeChildId, addData)
  }
  showDialog.value = false
}

const WARN_AHEAD_DAYS = 7

interface InventoryWarning {
  text: string
  severity: 'warning' | 'error'
}

// Two independent expiry signals: the box's own printed expiry date, and a
// syrup's much shorter shelf life once opened (typically far sooner than
// the printed date — a pharmacist rule of thumb, defaulted to 90 days when
// the parent hasn't entered the box's specific value). Each fires an
// earlier heads-up (WARN_AHEAD_DAYS out) before escalating once the date
// actually passes, rather than staying silent right up to the deadline.
function inventoryWarning(med: Medication): InventoryWarning | null {
  const now = Date.now()
  if (med.expiryDate) {
    const expiresAt = new Date(med.expiryDate).getTime()
    const daysLeft = Math.ceil((expiresAt - now) / 86_400_000)
    if (daysLeft < 0) {
      return {
        severity: 'error',
        text: t('medications.warnings.expired', {
          date: plainDate(med.expiryDate),
        }),
      }
    }
    if (daysLeft <= WARN_AHEAD_DAYS) {
      return {
        severity: 'warning',
        text: t('medications.warnings.expiringSoon', { days: daysLeft }),
      }
    }
  }
  if (med.openedAt) {
    const shelfLifeDays = med.shelfLifeDaysAfterOpening ?? DEFAULT_SHELF_LIFE_DAYS
    const openSinceDays = Math.floor((now - med.openedAt) / 86_400_000)
    const daysLeft = shelfLifeDays - openSinceDays
    if (daysLeft < 0) {
      return {
        severity: 'error',
        text: t('medications.warnings.openedTooLong', { months: Math.floor(openSinceDays / 30) }),
      }
    }
    if (daysLeft <= WARN_AHEAD_DAYS) {
      return {
        severity: 'warning',
        text: t('medications.warnings.openedExpiringSoon', { days: daysLeft }),
      }
    }
  }
  return null
}

// A course medication (antibiotics being the classic case) only has one of
// three states worth surfacing: hasn't started, actively running (this is
// the state the dose-interval reminder above needs to still be firing in),
// or done — each phrased so the parent knows whether to keep going.
function courseLabel(med: Medication): string | null {
  if (!med.courseStartAt && !med.courseEndAt) return null
  const now = Date.now()
  if (med.courseStartAt && now < med.courseStartAt) {
    return t('medications.course.upcoming', { date: dateTimeLabel(med.courseStartAt) })
  }
  if (med.courseEndAt && now > med.courseEndAt) {
    return t('medications.course.finished', { date: dateTimeLabel(med.courseEndAt) })
  }
  if (med.courseStartAt && med.courseEndAt) {
    return t('medications.course.active', {
      start: dateTimeLabel(med.courseStartAt),
      end: dateTimeLabel(med.courseEndAt),
    })
  }
  if (med.courseEndAt)
    return t('medications.course.activeUntil', { date: dateTimeLabel(med.courseEndAt) })
  return t('medications.course.activeSince', { date: dateTimeLabel(med.courseStartAt!) })
}

async function quickRemoveReminder(med: Medication) {
  if (!authStore.familyId || !feverLogStore.activeChildId) return
  await medicationsStore.updateMedication(authStore.familyId, feverLogStore.activeChildId, med.id, {
    reminderAt: deleteField(),
    reminderNotified: deleteField(),
  })
  await medicationAlertsStore.removeAlertsForMedication(med.name, 'reminder')
}

const deleteBody = computed(() =>
  confirmDeleteTarget.value
    ? t('medications.deleteConfirm.body', { name: confirmDeleteTarget.value.name })
    : '',
)

async function confirmDelete() {
  if (confirmDeleteTarget.value && authStore.familyId && feverLogStore.activeChildId) {
    const targetName = confirmDeleteTarget.value.name
    await medicationsStore.removeMedication(
      authStore.familyId,
      feverLogStore.activeChildId,
      confirmDeleteTarget.value.id,
    )
    await medicationAlertsStore.removeAlertsForMedication(targetName)
  }
  confirmDeleteTarget.value = null
}
</script>

<template>
  <v-container style="max-width: 560px">
    <div class="d-flex align-center mb-2">
      <v-btn
        icon="mdi-arrow-left"
        variant="tonal"
        color="primary"
        :aria-label="t('common.back')"
        @click="$router.back()"
      />
      <span class="text-h6 ml-2">{{ t('medications.title') }}</span>
    </div>
    <p v-if="activeChild" class="text-body-2 text-medium-emphasis mb-4">
      {{ t('medications.description', { name: activeChild.name }) }}
    </p>

    <v-list v-if="medicationsStore.medications.length" class="mb-4">
      <v-list-item
        v-for="med in medicationsStore.medications"
        :key="med.id"
        class="py-3"
        @click="openEdit(med)"
      >
        <template #prepend>
          <v-avatar color="primary" variant="tonal">
            <v-icon icon="mdi-pill" />
          </v-avatar>
        </template>
        <v-list-item-title>{{ med.name }}</v-list-item-title>
        <v-list-item-subtitle style="display: block; -webkit-line-clamp: unset">
          {{ t('medications.perSafe', { hours: med.minIntervalHours })
          }}<span v-if="med.note"> · {{ med.note }}</span>
        </v-list-item-subtitle>
        <div v-if="courseLabel(med)" class="text-body-2 text-medium-emphasis mt-1">
          {{ courseLabel(med) }}
        </div>
        <div v-if="med.reminderAt" class="d-flex align-center flex-wrap text-body-2 mt-1">
          <span
            class="d-flex align-center font-weight-medium"
            :class="med.reminderAt > now ? 'text-primary' : 'text-warning'"
          >
            <v-icon
              :icon="med.reminderAt > now ? 'mdi-bell-ring-outline' : 'mdi-bell-alert-outline'"
              size="16"
              class="mr-1"
            />
            {{
              med.reminderAt > now
                ? t('reminders.activeBadge', { time: dateTimeLabel(med.reminderAt) })
                : t('reminders.pastBadge', { time: dateTimeLabel(med.reminderAt) })
            }}
          </span>
          <v-btn
            variant="text"
            size="x-small"
            color="primary"
            class="ml-2 px-1 font-weight-medium"
            @click.stop="openManageReminder(med)"
          >
            {{ t('reminders.rescheduleReminder') }}
          </v-btn>
          <v-btn
            icon="mdi-bell-off-outline"
            variant="text"
            size="x-small"
            color="error"
            :aria-label="t('nextDoseCard.removeReminderAria')"
            @click.stop="quickRemoveReminder(med)"
          />
        </div>
        <div v-else class="mt-1">
          <v-btn
            variant="text"
            size="x-small"
            color="primary"
            prepend-icon="mdi-bell-plus-outline"
            class="px-0 font-weight-medium"
            @click.stop="openManageReminder(med)"
          >
            {{ t('nextDoseCard.setReminder') }}
          </v-btn>
        </div>
        <div
          v-if="inventoryWarning(med)"
          class="text-body-2 font-weight-medium mt-1"
          :class="inventoryWarning(med)!.severity === 'error' ? 'text-error' : 'text-warning'"
        >
          {{ inventoryWarning(med)!.text }}
        </div>
        <template #append>
          <v-btn
            icon="mdi-delete-outline"
            variant="text"
            size="small"
            :aria-label="t('medications.deleteAria')"
            @click.stop="confirmDeleteTarget = med"
          />
        </template>
      </v-list-item>
    </v-list>
    <div v-else class="text-center text-medium-emphasis py-8">{{ t('medications.empty') }}</div>

    <v-btn
      block
      size="large"
      color="primary"
      variant="tonal"
      prepend-icon="mdi-plus"
      @click="openAdd"
    >
      {{ t('medications.addButton') }}
    </v-btn>

    <v-dialog v-model="showDialog" max-width="420">
      <v-card>
        <v-card-title class="text-h6">{{
          editingMedication ? t('medications.dialog.editTitle') : t('medications.dialog.addTitle')
        }}</v-card-title>
        <v-card-text>
          <v-text-field
            v-model="name"
            :label="t('medications.dialog.nameLabel')"
            :placeholder="t('medications.dialog.namePlaceholder')"
            variant="outlined"
            density="comfortable"
            autofocus
          />
          <v-text-field
            v-model.number="minIntervalHours"
            type="number"
            :label="t('medications.dialog.intervalLabel')"
            :placeholder="t('medications.dialog.intervalPlaceholder')"
            variant="outlined"
            density="comfortable"
          />
          <v-text-field
            v-model="note"
            :label="t('medications.dialog.noteLabel')"
            :placeholder="t('medications.dialog.notePlaceholder')"
            variant="outlined"
            density="comfortable"
          />
          <v-divider class="mb-4" />
          <p class="text-caption text-medium-emphasis mb-2">
            {{ t('medications.dialog.reminderSectionHint') }}
          </p>
          <v-text-field
            v-model="reminderAt"
            type="datetime-local"
            :label="t('medications.dialog.reminderLabel')"
            variant="outlined"
            density="comfortable"
          >
            <template v-if="reminderAt" #append>
              <v-btn
                variant="tonal"
                size="small"
                color="error"
                @click.stop.prevent="clearOptionalDate('reminderAt')"
              >
                {{ t('common.clear') }}
              </v-btn>
            </template>
          </v-text-field>
          <v-divider class="mb-4" />
          <p class="text-caption text-medium-emphasis mb-2">
            {{ t('medications.dialog.inventorySectionHint') }}
          </p>
          <v-text-field
            v-model="openedAt"
            type="date"
            :label="t('medications.dialog.openedAtLabel')"
            variant="outlined"
            density="comfortable"
          >
            <template v-if="openedAt" #append>
              <v-btn
                variant="tonal"
                size="small"
                color="error"
                @click.stop.prevent="clearOptionalDate('openedAt')"
              >
                {{ t('common.clear') }}
              </v-btn>
            </template>
          </v-text-field>
          <v-text-field
            v-model="expiryDate"
            type="date"
            :label="t('medications.dialog.expiryDateLabel')"
            variant="outlined"
            density="comfortable"
          >
            <template v-if="expiryDate" #append>
              <v-btn
                variant="tonal"
                size="small"
                color="error"
                @click.stop.prevent="clearOptionalDate('expiryDate')"
              >
                {{ t('common.clear') }}
              </v-btn>
            </template>
          </v-text-field>
          <v-text-field
            v-model.number="shelfLifeDaysAfterOpening"
            type="number"
            :label="t('medications.dialog.shelfLifeLabel')"
            :placeholder="String(DEFAULT_SHELF_LIFE_DAYS)"
            variant="outlined"
            density="comfortable"
            clearable
            @click:clear="shelfLifeDaysAfterOpening = null"
          />
          <v-divider class="mb-4" />
          <p class="text-caption text-medium-emphasis mb-2">
            {{ t('medications.dialog.courseSectionHint') }}
          </p>
          <v-text-field
            v-model="courseStartAt"
            type="datetime-local"
            :label="t('medications.dialog.courseStartLabel')"
            variant="outlined"
            density="comfortable"
          >
            <template v-if="courseStartAt" #append>
              <v-btn
                variant="tonal"
                size="small"
                color="error"
                @click.stop.prevent="clearOptionalDate('courseStartAt')"
              >
                {{ t('common.clear') }}
              </v-btn>
            </template>
          </v-text-field>
          <v-text-field
            v-model="courseEndAt"
            type="datetime-local"
            :label="t('medications.dialog.courseEndLabel')"
            variant="outlined"
            density="comfortable"
          >
            <template v-if="courseEndAt" #append>
              <v-btn
                variant="tonal"
                size="small"
                color="error"
                @click.stop.prevent="clearOptionalDate('courseEndAt')"
              >
                {{ t('common.clear') }}
              </v-btn>
            </template>
          </v-text-field>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="showDialog = false">{{ t('common.cancel') }}</v-btn>
          <v-btn
            color="primary"
            variant="flat"
            :disabled="!name.trim() || !minIntervalHours"
            @click="save"
          >
            {{ t('common.save') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <ConfirmDialog
      :model-value="!!confirmDeleteTarget"
      @update:model-value="(v: boolean) => !v && (confirmDeleteTarget = null)"
      :title="t('medications.deleteConfirm.title')"
      :body="deleteBody"
      @confirm="confirmDelete"
    />

    <ManageReminderDialog v-model="showManageReminder" :medication="selectedMedForReminder" />
  </v-container>
</template>
