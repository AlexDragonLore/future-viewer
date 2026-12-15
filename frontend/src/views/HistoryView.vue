<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ArrowRight, BookOpen, Search, Trash2, X } from 'lucide-vue-next'
import { readingApi } from '@/api/readingApi'
import { extractApiError } from '@/api/httpClient'
import type { ReadingHistorySummary } from '@/types/history'
import { useReadingStore } from '@/stores/useReadingStore'
import { clearUnlockedGuestReading, getUnlockedGuestReading } from '@/utils/guestReading'
import { useAuthStore } from '@/stores/useAuthStore'

const readings = ref<ReadingHistorySummary[]>([])
const pageSize = 20
const page = ref(1)
const total = ref(0)
const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize)))
const loading = ref(true)
const error = ref('')
const query = ref('')
const search = ref<HTMLInputElement>()
const title = ref<HTMLElement>()
const deleting = ref(false)
const deletionError = ref('')
const pendingDeletion = ref<ReadingHistorySummary | null>(null)
let initiatingDeleteButton: HTMLButtonElement | null = null

const dateFormat = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
})

function excerpt(text?: string | null) {
  return (text ?? '').slice(0, 480)
    .replace(/<[^>]*>/gu, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/gu, '$1')
    .replace(/^#{1,6}[^\n]*\n+/u, '')
    .replace(/^#{1,6}\s+|[*_`>]/gmu, '')
    .replace(/\s+/gu, ' ').trim()
}

function clearSearch() {
  query.value = ''
  search.value?.focus()
}

async function confirmDeletion(reading: ReadingHistorySummary, event: MouseEvent) {
  if (deleting.value) return
  if (pendingDeletion.value?.id === reading.id) return cancelDeletion()
  initiatingDeleteButton = event.currentTarget as HTMLButtonElement
  pendingDeletion.value = reading
  deletionError.value = ''
  await nextTick()
  initiatingDeleteButton?.closest('li')?.querySelector<HTMLButtonElement>('button[type="submit"]')?.focus()
}

async function cancelDeletion() {
  if (deleting.value || !pendingDeletion.value) return
  const button = initiatingDeleteButton
  initiatingDeleteButton = null
  pendingDeletion.value = null
  await nextTick()
  button?.focus()
}

let loadId = 0
let searchTimer: ReturnType<typeof setTimeout> | undefined

async function loadPage(requestedPage = page.value, scroll = false) {
  const id = ++loadId
  const term = query.value.trim()
  const request = (number: number) => term
    ? readingApi.searchHistory(term, number, pageSize)
    : readingApi.historySummary(number, pageSize)
  loading.value = true
  error.value = ''
  try {
    let result = await request(requestedPage)
    if (id !== loadId) return
    const lastPage = Math.max(1, Math.ceil(result.total / pageSize))
    if (result.items.length === 0 && requestedPage > lastPage) {
      result = await request(lastPage)
      if (id !== loadId) return
    }
    readings.value = result.items
    total.value = result.total
    page.value = result.page
    if (scroll) {
      await nextTick()
      title.value?.focus({ preventScroll: true })
      title.value?.scrollIntoView?.({ block: 'start', behavior: 'auto' })
    }
  } catch (e) {
    if (id === loadId) error.value = extractApiError(e, 'Не удалось загрузить историю')
  } finally {
    if (id === loadId) loading.value = false
  }
}

watch(() => query.value.trim(), term => {
  ++loadId
  clearTimeout(searchTimer)
  pendingDeletion.value = null
  readings.value = []
  page.value = 1
  total.value = 0
  error.value = ''
  loading.value = true
  if (term) searchTimer = setTimeout(() => loadPage(1), 250)
  else void loadPage(1)
})

onMounted(() => loadPage())
onBeforeUnmount(() => {
  ++loadId
  clearTimeout(searchTimer)
})

async function deleteReading() {
  const reading = pendingDeletion.value
  if (!reading || deleting.value) return
  deleting.value = true
  deletionError.value = ''
  try {
    await readingApi.delete(reading.id)
    const activeReading = useReadingStore()
    if (activeReading.current?.id === reading.id) activeReading.reset()
    if (getUnlockedGuestReading(useAuthStore().userId)?.readingId === reading.id) clearUnlockedGuestReading()
    readings.value = readings.value.filter(item => item.id !== reading.id)
    pendingDeletion.value = null
    initiatingDeleteButton = null
    total.value = Math.max(0, total.value - 1)
    page.value = Math.min(page.value, totalPages.value)
    await loadPage(page.value, true)
  } catch (e) {
    deletionError.value = extractApiError(e, 'Не удалось удалить расклад')
  } finally {
    deleting.value = false
  }
}
</script>

<template>
  <main class="history-page" @keydown.esc="cancelDeletion">
    <header>
      <p class="eyebrow"><BookOpen :size="17" aria-hidden="true" /> Личный архив</p>
      <h1 class="history-heading" ref="title" tabindex="-1">История раскладов</h1>
    </header>
    <div v-if="query || total" class="search-area">
      <div class="search">
        <Search :size="20" aria-hidden="true" />
        <input ref="search" v-model="query" type="search" aria-label="Поиск по вопросу, раскладу или карте"
          autocomplete="off" maxlength="200" placeholder="Вопрос, расклад или карта" :disabled="deleting" />
        <button v-if="query" type="button" aria-label="Очистить поиск" :disabled="deleting" @click="clearSearch">
          <X :size="19" aria-hidden="true" />
        </button>
      </div>
    </div>
    <p v-if="loading" class="center my-4" role="status">загружаю…</p>
    <div v-else-if="error" class="center my-4">
      <p role="alert">{{ error }}</p>
      <button type="button" class="glow-button mt-4" @click="loadPage()">Повторить</button>
    </div>
    <template v-else-if="!total">
      <div v-if="query.trim()" class="center mt-6">
        <p>Совпадений нет. Попробуй другое слово.</p>
        <button class="glow-button mt-4" type="button" @click="clearSearch">Показать все расклады</button>
      </div>
      <p v-else class="center">Пока что пусто. Сделай первый расклад.</p>
    </template>
    <template v-if="readings.length">
      <p class="count" role="status">
        {{ query.trim() ? 'Найдено ' + total : 'Всего раскладов ' + total }}
      </p>
      <ul class="entries">
        <li v-for="r in readings" :key="r.id" class="history-item mystic-card">
          <div class="summary">
            <RouterLink :to="{ name: 'reading-detail', params: { id: r.id } }" class="history-link"
              :aria-label="'Читать расклад «' + r.question + '» · ' + dateFormat.format(new Date(r.createdAt))">
              <div class="copy">
                <div class="meta"><span>{{ r.spreadName }}</span><time :datetime="r.createdAt">{{ dateFormat.format(new Date(r.createdAt)) }}</time></div>
                <h2 class="line-clamp-2">{{ r.question }}</h2>
                <p v-if="r.interpretationPreview" class="line-clamp-2 excerpt">{{ excerpt(r.interpretationPreview) }}</p>
                <div class="open">Читать расклад <ArrowRight :size="15" aria-hidden="true" /></div>
              </div>
            </RouterLink>
            <button type="button" class="remove" :disabled="deleting || loading" :aria-expanded="pendingDeletion?.id === r.id"
              aria-label="Удалить расклад из истории" data-testid="delete-reading" @click="confirmDeletion(r, $event)">
              <Trash2 :size="16" aria-hidden="true" /><span>Удалить из истории</span>
            </button>
          </div>
          <form v-if="pendingDeletion?.id === r.id" class="confirmation" data-testid="delete-reading-form" @submit.prevent="deleteReading">
            <h2>Удалить расклад из истории?</h2>
            <p>Этот расклад больше не будет отображаться в истории.</p>
            <p v-if="deletionError" role="alert">{{ deletionError }}</p>
            <div>
              <button type="submit" class="glow-button" :disabled="deleting" data-testid="confirm-delete-reading">
                {{ deleting ? 'Удаляю…' : 'Подтвердить удаление' }}
              </button>
              <button type="button" :disabled="deleting" data-testid="cancel-delete-reading" @click="cancelDeletion">Отмена</button>
            </div>
          </form>
        </li>
      </ul>
    </template>
    <nav v-if="totalPages > 1" class="history-pagination mt-6" aria-label="Страницы истории">
      <button type="button" class="history-page-button" data-testid="history-previous"
        :disabled="loading || page <= 1 || pendingDeletion !== null || deleting"
        @click="loadPage(page - 1, true)">Назад</button>
      <span aria-live="polite">Страница {{ page }} из {{ totalPages }}</span>
      <button type="button" class="history-page-button" data-testid="history-next"
        :disabled="loading || page >= totalPages || pendingDeletion !== null || deleting"
        @click="loadPage(page + 1, true)">Далее</button>
    </nav>
    <RouterLink to="/" class="glow-button block mx-auto w-fit mt-8">Новый расклад</RouterLink>
  </main>
</template>

<style scoped>
.history-page { width: min(100% - 2rem, 45rem); margin: auto; padding: clamp(2rem, 5vw, 3.5rem) 0; }
header { text-align: center; margin-bottom: 1.65rem; }
.eyebrow { justify-content: center; }
h1 { scroll-margin-top: 6rem; margin-top: .5rem; font-size: clamp(2rem, 6vw, 3rem); line-height: 1.15; outline: 0; }
.center { text-align: center; color: var(--subtle); }
.search { display: flex; gap: .75rem; align-items: center; padding: 0 1rem; color: var(--subtle); background: #100d1c9c; border: 1px solid #bba8da61; border-radius: .85rem; }
.search:focus-within { border-color: var(--gold); }
.search svg { flex: none; }
.search input { flex: 1; min-width: 0; background: transparent; padding: .8rem 0; font-size: 1rem; outline: 0; color: var(--ink); }
.search input::-webkit-search-cancel-button { display: none; }
.search button { padding: .7rem; margin-right: -.75rem; }
.count { font-size: .82rem; margin: .85rem 0; color: var(--subtle); }
.entries { display: grid; gap: 1rem; }
.history-item { position: relative; overflow-wrap: anywhere; --pad: clamp(.9rem, 4vw, 1.35rem); }
.history-item:hover { border-color: #e6bd8480; }
.history-link { display: flex; gap: var(--pad); padding: var(--pad); border-radius: inherit; }
.copy { flex: 1; min-width: 0; }
.history-pagination { display: flex; align-items: center; justify-content: space-between; gap: .4rem; font-size: .85rem; }
.history-page-button { min-height: 44px; padding: .6rem .9rem; border: 1px solid var(--rule); border-radius: .6rem; color: var(--gold); }
.history-page-button:disabled { opacity: .46; }
.meta, .open, .remove, .confirmation > div { display: flex; flex-wrap: wrap; align-items: center; gap: .3rem .6rem; }
.meta { justify-content: space-between; font-size: .78rem; color: var(--subtle); }
.meta span, .open { color: var(--gold); }
h2 { font-size: clamp(1.17rem, 4vw, 1.4rem); margin: .5rem 0; line-height: 1.25; }
.excerpt, .confirmation p { color: var(--subtle); font-size: .9rem; line-height: 1.55; }
.open { margin-top: .85rem; font-size: .87rem; }
.remove { position: absolute; right: var(--pad); bottom: calc(var(--pad) - .65rem); min-height: 44px; font-size: .78rem; color: var(--subtle); }
.summary { position: relative; }
.remove:hover, .confirmation button[type=submit], [role=alert] { color: #ffbab5; }
.confirmation { margin: 0 var(--pad); padding: .6rem 0 var(--pad); border-top: 1px solid var(--rule); }
.confirmation > div { margin-top: .9rem; gap: .6rem 1rem; }
.confirmation button { min-height: 44px; font-size: .9rem; }
@media (max-width: 520px) {
  .history-page { width: calc(100% - 1.5rem); }
  .meta { flex-direction: column; align-items: flex-start; }
  .remove { min-width: 44px; justify-content: center; right: .4rem; }
  .remove span { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
}
</style>
