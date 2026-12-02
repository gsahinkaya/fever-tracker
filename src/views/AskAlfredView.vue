<script setup lang="ts">
import { ref, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import { auth } from '@/firebase'
import { apiUrl } from '@/lib/api'

interface Exchange {
  question: string
  answer: string | null
  error: string | null
  loading: boolean
}

const { t, locale } = useI18n()
const question = ref('')
const exchanges = ref<Exchange[]>([])
const listEl = ref<HTMLElement | null>(null)
const isAsking = ref(false)

async function scrollToBottom() {
  await nextTick()
  listEl.value?.scrollTo({ top: listEl.value.scrollHeight, behavior: 'smooth' })
}

async function ask() {
  const q = question.value.trim()
  if (!q || isAsking.value) return
  question.value = ''
  isAsking.value = true

  // Index into the reactive array for every later mutation — holding onto
  // the plain object literal instead and mutating that directly bypasses
  // Vue's reactivity proxy, so the loading/answer/error updates below would
  // silently never re-render (the spinner would spin forever).
  const idx = exchanges.value.push({ question: q, answer: null, error: null, loading: true }) - 1
  await scrollToBottom()

  try {
    const idToken = await auth.currentUser?.getIdToken()
    const response = await fetch(apiUrl('/api/ask-alfred'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
      body: JSON.stringify({ question: q, language: locale.value }),
    })
    const data = await response.json()
    if (!response.ok) throw new Error(data.error || t('askAlfred.genericError'))
    exchanges.value[idx]!.answer = data.answer
  } catch (err) {
    exchanges.value[idx]!.error = err instanceof Error ? err.message : t('askAlfred.genericError')
  } finally {
    exchanges.value[idx]!.loading = false
    isAsking.value = false
    await scrollToBottom()
  }
}
</script>

<template>
  <v-container
    class="py-4 d-flex flex-column"
    style="max-width: 640px; height: calc(100dvh - 120px); min-height: 360px"
  >
    <div class="d-flex align-center mb-4">
      <v-btn
        icon="mdi-arrow-left"
        variant="tonal"
        color="primary"
        :aria-label="t('common.back')"
        @click="$router.back()"
      />
      <span class="text-h6 ml-2">{{ t('askAlfred.title') }}</span>
    </div>

    <div v-if="!exchanges.length" class="text-center text-medium-emphasis py-8">
      <v-icon icon="mdi-chat-question-outline" size="40" color="success" class="mb-2" />
      <p class="text-body-2">
        {{ t('askAlfred.emptyBody') }}
      </p>
    </div>

    <div ref="listEl" class="flex-grow-1 overflow-y-auto mb-4">
      <div v-for="(exchange, i) in exchanges" :key="i" class="mb-4">
        <div class="d-flex justify-end mb-2">
          <v-card color="primary" variant="flat" class="pa-3" max-width="80%">
            <span class="text-body-2">{{ exchange.question }}</span>
          </v-card>
        </div>
        <div class="d-flex justify-start">
          <v-card variant="outlined" class="pa-3" max-width="80%">
            <v-progress-circular v-if="exchange.loading" indeterminate size="20" color="success" />
            <span v-else-if="exchange.error" class="text-body-2 text-error">{{
              exchange.error
            }}</span>
            <span v-else class="text-body-2" style="white-space: pre-wrap">{{
              exchange.answer
            }}</span>
          </v-card>
        </div>
      </div>
    </div>

    <v-form class="d-flex ga-2" @submit.prevent="ask">
      <v-text-field
        v-model="question"
        :label="t('askAlfred.inputLabel')"
        variant="outlined"
        density="comfortable"
        hide-details
        autofocus
      />
      <v-btn
        icon="mdi-send"
        color="success"
        type="submit"
        :disabled="!question.trim() || isAsking"
        :loading="isAsking"
      />
    </v-form>

    <p class="text-caption text-medium-emphasis text-center mt-2">
      {{ t('askAlfred.disclaimer') }}
    </p>
  </v-container>
</template>
