<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowLeft, CalendarDays, PencilLine } from 'lucide-vue-next'
import { readingApi } from '@/api/readingApi'
import { extractApiError } from '@/api/httpClient'
import ReadingCards from '@/components/cards/ReadingCards.vue'
import AiDisclaimer from '@/components/AiDisclaimer.vue'
import { useReadingStore } from '@/stores/useReadingStore'
import { safeMarkdown } from '@/utils/safeMarkdown'
import type { Reading } from '@/types'
import '@/assets/styles/reading.css'

const route = useRoute()
const router = useRouter()
const store = useReadingStore()
const reading = ref<Reading | null>(null)
const loading = ref(true)
const error = ref<string | null>(null)
const retry = ref(0)
const interpretationHtml = computed(() => safeMarkdown(reading.value?.interpretation))

watch([() => route.params.id, retry], async ([id], _, onCleanup) => {
  let active = true
  onCleanup(() => { active = false })
  reading.value = null
  error.value = null
  loading.value = true
  try {
    if (typeof id !== 'string' || !id) return
    const result = await readingApi.get(id)
    if (active) reading.value = result
  } catch (e) {
    if (active) error.value = extractApiError(e, 'Не удалось загрузить расклад')
  } finally {
    if (active) loading.value = false
  }
}, { immediate: true })

function revisit() {
  if (!reading.value) return
  store.setPending({
    question: reading.value.question, spreadType: reading.value.spreadType,
    questionWarningAcknowledged: false, validated: false,
  })
  router.push('/')
}
</script>

<template>
  <main class="reading-detail-page reading-page">
    <RouterLink to="/history" class="reading-nav self-start mb-3"><ArrowLeft :size="17" aria-hidden="true" /> К истории</RouterLink>
    <p v-if="loading" role="status">загружаю…</p>
    <div v-else-if="error" class="text-center">
      <p role="alert">{{ error }}</p>
      <button type="button" class="glow-button mt-4" @click="retry++">Попробовать ещё раз</button>
    </div>
    <p v-else-if="!reading">Расклад не найден.</p>
    <template v-else>
      <header>
        <p class="eyebrow">{{ reading.spreadName.toUpperCase() }}</p>
        <h1>Архивный расклад</h1>
        <p class="reading-question">«{{ reading.question }}»</p>
        <time :datetime="reading.createdAt">
          <CalendarDays :size="15" aria-hidden="true" />
          {{ new Date(reading.createdAt).toLocaleString('ru-RU', { dateStyle: 'long', timeStyle: 'short' }) }}
        </time>
      </header>
      <ReadingCards :cards="reading.cards" />
      <section v-if="interpretationHtml" class="mystic-card interpretation">
        <div class="eyebrow">Толкование</div>
        <div class="prose-mystic" v-html="interpretationHtml" />
      </section>
      <p v-else role="status">Текст толкования недоступен. Карты можно рассмотреть и прочитать их значения.</p>
      <nav class="reading-actions" aria-label="Действия с раскладом">
        <button type="button" class="glow-button inline-flex items-center gap-2" @click="revisit">
          <PencilLine :size="17" aria-hidden="true" /> Вернуться к вопросу
        </button>
      </nav>
      <p class="hint">Можно изменить вопрос и формат перед новым раскладом.</p>
      <AiDisclaimer />
    </template>
  </main>
</template>

<style scoped>
.reading-detail-page { padding-top: 1rem; }
time, .hint { margin-top: .8rem; font-size: .82rem; text-align: center; color: var(--subtle); }
time { display: inline-flex; gap: .5rem; align-items: center; }
</style>
