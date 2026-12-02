import { computed, ref, shallowRef } from 'vue'
import {
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  writeBatch,
  type CollectionReference,
  type DocumentData,
  type Query,
} from 'firebase/firestore'
import { db } from '@/firebase'
import { useAuthStore } from '@/stores/auth'
import { loadLastSeen, saveLastSeen } from '@/lib/lastSeen'
import { t } from '@/i18n'

interface CreatedByFields {
  createdBy?: string
}

/**
 * A live Firestore collection scoped to the active child, with a
 * per-device "last seen" watermark so the bell/banner can tell what the
 * *other* parent added — including while this device was closed, not just
 * activity that arrives while a listener happens to already be live.
 * Shared by feverLog/feedingLog/growthLog/symptomLog/sleepLog/medications,
 * which otherwise duplicated this exact listener + watermark +
 * own-write-filtering logic.
 */
export function useWatermarkedFeed<T extends CreatedByFields & { id: string }>(options: {
  storageKeyPrefix: string
  buildQuery: (familyId: string, childId: string) => Query<DocumentData>
  mapDoc: (id: string, data: DocumentData) => T
  sortKey: (item: T) => number
  // Optional: the plain (unordered) collection backing buildQuery's query,
  // needed to target/enumerate individual docs by id. Only stores that pass
  // this get the generated removeEntry/recentEntries/clearAllEntries below —
  // medications.ts manages its own doc paths since it addresses a specific
  // child rather than always the active one.
  collection?: (familyId: string, childId: string) => CollectionReference<DocumentData>
}) {
  // shallowRef: items are always replaced wholesale from a fresh snapshot,
  // never mutated in place, and a generic T confuses Vue's deep-unwrap
  // typing (UnwrapRefSimple<T> vs T) — shallow sidesteps both issues.
  const items = shallowRef<T[]>([])
  const activeChildId = ref<string | null>(null)
  const lastSeenAt = ref(0)
  // Fires once per remotely-added item, for triggering a system notification.
  const lastRemote = shallowRef<T | null>(null)
  let unsubscribe: (() => void) | null = null

  // "Someone else did this" (never the current device's own writes),
  // optionally narrowed further — shared by `incoming` (only what's newer
  // than the last-seen watermark) and `allRemote` (everything, for the bell
  // menu's notification history in App.vue).
  function remoteItems(extraFilter: (item: T) => boolean = () => true) {
    const myUid = useAuthStore().user?.uid
    return items.value
      .filter((item: T) => item.createdBy && item.createdBy !== myUid && extraFilter(item))
      .slice()
      .sort((a: T, b: T) => options.sortKey(a) - options.sortKey(b))
  }

  const incoming = computed(() =>
    remoteItems((item) => options.sortKey(item) > lastSeenAt.value),
  )
  const allRemote = computed(() => remoteItems())

  function watchChild(childId: string | null) {
    activeChildId.value = childId
    if (unsubscribe) {
      unsubscribe()
      unsubscribe = null
    }
    items.value = []
    lastRemote.value = null
    lastSeenAt.value = childId ? loadLastSeen(`${options.storageKeyPrefix}:${childId}`) : 0

    const authStore = useAuthStore()
    if (!childId || !authStore.familyId) return

    // The listener's first callback is the initial read of existing docs,
    // not new activity — only look for "added" items from later callbacks,
    // to avoid popping a system notification for old, already-synced data.
    let isInitialSnapshot = true
    unsubscribe = onSnapshot(options.buildQuery(authStore.familyId, childId), (snapshot) => {
      items.value = snapshot.docs.map((d) => options.mapDoc(d.id, d.data()))

      if (!isInitialSnapshot) {
        const myUid = authStore.user?.uid
        for (const change of snapshot.docChanges()) {
          // hasPendingWrites is true for our own optimistic writes and never
          // flips to false in a later callback (the doc content doesn't
          // change once synced), so this naturally excludes our own writes.
          if (change.type !== 'added' || change.doc.metadata.hasPendingWrites) continue
          const data = change.doc.data()
          if (data.createdBy && data.createdBy === myUid) continue
          lastRemote.value = options.mapDoc(change.doc.id, data)
        }
      }
      isInitialSnapshot = false
    })
  }

  function acknowledgeIncoming() {
    if (!activeChildId.value) return
    const now = Date.now()
    lastSeenAt.value = now
    saveLastSeen(`${options.storageKeyPrefix}:${activeChildId.value}`, now)
  }

  function requireContext() {
    const authStore = useAuthStore()
    if (!authStore.familyId || !activeChildId.value) {
      throw new Error(t('errors.noActiveChild'))
    }
    return { familyId: authStore.familyId, childId: activeChildId.value }
  }

  // Every store using this composable filters its own list to "the last N
  // hours" for its default view — implemented once here against `sortKey`
  // (which is always the same field the store calls `takenAt`) instead of
  // five near-identical copies.
  function recentEntries(hours: number): T[] {
    const cutoff = Date.now() - hours * 60 * 60 * 1000
    return items.value.filter((item) => options.sortKey(item) >= cutoff)
  }

  async function removeEntry(id: string) {
    if (!options.collection) throw new Error('removeEntry requires options.collection')
    const { familyId, childId } = requireContext()
    await deleteDoc(doc(options.collection(familyId, childId), id))
  }

  async function clearAllEntries() {
    if (!options.collection) throw new Error('clearAllEntries requires options.collection')
    const { familyId, childId } = requireContext()
    const col = options.collection(familyId, childId)
    const refs = navigator.onLine
      ? (await getDocs(col)).docs.map((d) => d.ref)
      : items.value.map((item) => doc(col, item.id))
    // Firestore enforces a 500-operation cap per writeBatch.
    for (let i = 0; i < refs.length; i += 500) {
      const batch = writeBatch(db)
      refs.slice(i, i + 500).forEach((ref) => batch.delete(ref))
      await batch.commit()
    }
  }

  function creatorFields(): CreatedByFields & { createdByEmail?: string } {
    const authStore = useAuthStore()
    const uid = authStore.user?.uid
    const email = authStore.profile?.email ?? authStore.user?.email ?? undefined
    return {
      ...(uid ? { createdBy: uid } : {}),
      ...(email ? { createdByEmail: email } : {}),
    }
  }

  return {
    items,
    activeChildId,
    incoming,
    allRemote,
    lastRemote,
    watchChild,
    acknowledgeIncoming,
    requireContext,
    creatorFields,
    recentEntries,
    removeEntry,
    clearAllEntries,
  }
}
