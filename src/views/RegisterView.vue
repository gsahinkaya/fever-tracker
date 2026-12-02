<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import AlfredLogo from '@/components/AlfredLogo.vue'
import type { FamilyRelation } from '@/types/family'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()

const RELATIONS: FamilyRelation[] = [
  'mother',
  'father',
  'grandmother',
  'grandfather',
  'maternalAunt',
  'paternalAunt',
  'maternalUncle',
  'paternalUncle',
  'caregiver',
  'other',
]

const name = ref('')
const email = ref('')
const phone = ref('')
const password = ref('')
const confirmPassword = ref('')
const showPassword = ref(false)
const showConfirmPassword = ref(false)
const birthDate = ref('')
const relation = ref<FamilyRelation | null>(null)
const inviteCode = ref('')
const loading = ref(false)
const errorMessage = ref('')

onMounted(() => {
  const code = route.query.code
  if (typeof code === 'string') inviteCode.value = code.toUpperCase()
})

function friendlyError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? ''
  if (code === 'auth/email-already-in-use') return t('auth.register.errors.emailInUse')
  if (code === 'auth/weak-password') return t('auth.register.errors.weakPassword')
  if (code === 'auth/invalid-email') return t('auth.register.errors.invalidEmail')
  const message = (err as Error)?.message
  return message && !message.startsWith('Firebase:') ? message : t('auth.register.errors.generic')
}

async function submit() {
  errorMessage.value = ''
  if (password.value !== confirmPassword.value) {
    errorMessage.value = t('auth.register.errors.passwordMismatch')
    return
  }
  loading.value = true
  try {
    await authStore.register({
      email: email.value,
      password: password.value,
      name: name.value || undefined,
      phone: phone.value || undefined,
      birthDate: birthDate.value || undefined,
      relation: relation.value || undefined,
      inviteCode: inviteCode.value || undefined,
    })
    router.push('/children')
  } catch (err) {
    errorMessage.value = friendlyError(err)
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <v-container class="py-8" style="max-width: 420px">
    <div class="text-center mb-8">
      <h1><AlfredLogo :height="64" /></h1>
      <p class="text-subtitle-1 mt-3 mb-0">{{ t('auth.register.heading') }}</p>
    </div>

    <v-form @submit.prevent="submit">
      <v-text-field
        v-model="name"
        :label="t('auth.register.nameLabel')"
        autocomplete="name"
        variant="outlined"
        density="comfortable"
        autofocus
        required
      />
      <v-select
        v-model="relation"
        :items="RELATIONS.map((r) => ({ value: r, title: t(`auth.register.relations.${r}`) }))"
        :label="t('auth.register.relationLabel')"
        variant="outlined"
        density="comfortable"
      />
      <v-text-field
        v-model="email"
        :label="t('auth.register.emailLabel')"
        type="email"
        autocomplete="email"
        variant="outlined"
        density="comfortable"
        required
      />
      <v-text-field
        v-model="phone"
        :label="t('auth.register.phoneLabel')"
        type="tel"
        autocomplete="tel"
        variant="outlined"
        density="comfortable"
      />
      <v-text-field
        v-model="password"
        :label="t('auth.register.passwordLabel')"
        :type="showPassword ? 'text' : 'password'"
        autocomplete="new-password"
        :append-inner-icon="showPassword ? 'mdi-eye-off-outline' : 'mdi-eye-outline'"
        variant="outlined"
        density="comfortable"
        required
        @click:append-inner="showPassword = !showPassword"
      />
      <v-text-field
        v-model="confirmPassword"
        :label="t('auth.register.confirmPasswordLabel')"
        :type="showConfirmPassword ? 'text' : 'password'"
        autocomplete="new-password"
        :append-inner-icon="showConfirmPassword ? 'mdi-eye-off-outline' : 'mdi-eye-outline'"
        variant="outlined"
        density="comfortable"
        required
        @click:append-inner="showConfirmPassword = !showConfirmPassword"
      />
      <v-text-field
        v-model="birthDate"
        type="date"
        :label="t('auth.register.birthDateLabel')"
        variant="outlined"
        density="comfortable"
      />
      <v-text-field
        v-model="inviteCode"
        :label="t('auth.register.inviteCodeLabel')"
        :hint="t('auth.register.inviteCodeHint')"
        persistent-hint
        variant="outlined"
        density="comfortable"
        class="mb-4"
      />

      <v-alert v-if="errorMessage" type="error" variant="tonal" density="comfortable" class="mb-4">
        {{ errorMessage }}
      </v-alert>

      <v-btn type="submit" block size="large" color="primary" :loading="loading" class="mt-2">{{
        t('auth.register.submit')
      }}</v-btn>

      <p class="text-caption text-medium-emphasis text-center mt-3 mb-0">
        {{ t('auth.register.privacyConsent') }}
        <router-link to="/privacy" class="text-primary font-weight-bold" style="text-decoration: none">
          {{ t('settings.privacyPolicy') }}
        </router-link>
      </p>
    </v-form>

    <div class="text-center mt-6">
      <span class="text-medium-emphasis">{{ t('auth.register.haveAccount') }}</span>
      <v-btn variant="text" color="primary" to="/login">{{ t('auth.register.loginLink') }}</v-btn>
    </div>
  </v-container>
</template>
