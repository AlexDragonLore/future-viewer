<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowRight, Check, History, LockKeyhole, Sparkles } from 'lucide-vue-next'
import { useReadingStore } from '@/stores/useReadingStore'
import { useAuthStore } from '@/stores/useAuthStore'
import { usePublicConfigStore } from '@/stores/usePublicConfigStore'
import { clearUnlockedGuestReading, getGuestContinuation, getUnlockedGuestReading } from '@/utils/guestReading'
import ReadingCards from '@/components/cards/ReadingCards.vue'
import AiDisclaimer from '@/components/AiDisclaimer.vue'
import SubscriptionBanner from '@/components/SubscriptionBanner.vue'
import NextDailyCard from '@/components/NextDailyCard.vue'
import { useMotionPreferences } from '@/composables/useMotionPreferences'
import { useReadingDay } from '@/composables/useReadingDay'
import { safeMarkdown } from '@/utils/safeMarkdown'
import { trackGoalOnce } from '@/analytics/metrika'
import '@/assets/styles/reading.css'

const router = useRouter()
const store = useReadingStore()
const auth = useAuthStore()
const publicConfig = usePublicConfigStore()
const { nextReset } = useReadingDay()
const { prefersReducedMotion } = useMotionPreferences()
const restoring = ref(false)
const reading = computed(() => store.current)
const locked = computed(() => reading.value?.isPreview === true)
const guestOpened = computed(() => !locked.value && !restoring.value && auth.isAuthenticated
  && reading.value?.id === getUnlockedGuestReading(auth.userId)?.readingId)
const guestExpiry = computed(() => {
  if (!locked.value) return null
  const expiresAt = getGuestContinuation()?.expiresAt
  return expiresAt && new Date(expiresAt).toLocaleString('ru-RU', {
    day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit',
  })
})
watch(reading, (value) => {
  if (value?.isPreview) trackGoalOnce('guest_preview_viewed', value.id)
}, { immediate: true, flush: 'post' })

const displayed = ref('')
const renderedHtml = ref('')
const streamTail = ref<HTMLElement | null>(null)
let markdownTimer: ReturnType<typeof setTimeout> | null = null
let disposed = false
let scrollRafId: number | null = null
let shouldFollowStream = true
let userScrollIntent = false
let userScrollIntentTimer: ReturnType<typeof setTimeout> | null = null

const hasActiveStream = computed(() => store.streamingText.length > 0 || store.loading || store.cardsReady)
const targetText = computed(() => store.streamingText || reading.value?.interpretation || '')
const streaming = computed(() => !locked.value && hasActiveStream.value && !store.streamingDone)

function distanceFromBottom() {
  const scroller = document.scrollingElement ?? document.documentElement
  return scroller.scrollHeight - (window.scrollY + window.innerHeight)
}

function onScroll() {
  if (!userScrollIntent) return
  shouldFollowStream = distanceFromBottom() <= 360
}

function refreshFollowAfterUserScroll() {
  shouldFollowStream = distanceFromBottom() <= 360
}

function markUserScrollIntent() {
  userScrollIntent = true
  if (userScrollIntentTimer) clearTimeout(userScrollIntentTimer)
  userScrollIntentTimer = setTimeout(() => {
    userScrollIntent = false
  }, 900)
  refreshFollowAfterUserScroll()
  if (typeof requestAnimationFrame !== 'undefined') {
    requestAnimationFrame(refreshFollowAfterUserScroll)
  }
}

function onKeydown(e: KeyboardEvent) {
  if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(e.key)) {
    markUserScrollIntent()
  }
}

function renderMarkdown(followStream = false) {
  markdownTimer = null
  if (disposed) return
  const text = targetText.value
  if (displayed.value === text) return
  displayed.value = text
  renderedHtml.value = safeMarkdown(text)
  if (followStream) void nextTick(() => scheduleAutoScroll())
}

function scheduleMarkdownRender() {
  if (markdownTimer !== null) return
  // Render received SSE snapshots, without a second per-character playback loop.
  // Long responses use a slower cadence so full Markdown parsing stays bounded.
  markdownTimer = setTimeout(() => renderMarkdown(true), targetText.value.length > 10_000 ? 240 : 120)
}

function cancelMarkdownRender() {
  if (markdownTimer !== null) clearTimeout(markdownTimer)
  markdownTimer = null
}

function scheduleAutoScroll() {
  if (disposed || prefersReducedMotion.value || scrollRafId !== null || !shouldFollowStream) return
  if (typeof requestAnimationFrame === 'undefined') return
  scrollRafId = requestAnimationFrame(() => {
    scrollRafId = null
    if (disposed || prefersReducedMotion.value || !shouldFollowStream) return
    const tail = streamTail.value
    if (tail && typeof tail.scrollIntoView === 'function') {
      tail.scrollIntoView({ block: 'end', inline: 'nearest', behavior: 'auto' })
      return
    }
    const scroller = document.scrollingElement ?? document.documentElement
    window.scrollTo({ top: scroller.scrollHeight, behavior: 'auto' })
  })
}

function cancelAutoScroll() {
  if (scrollRafId !== null && typeof cancelAnimationFrame !== 'undefined') {
    cancelAnimationFrame(scrollRafId)
  }
  scrollRafId = null
}

watch(
  [targetText, streaming, () => reading.value?.id],
  ([text, isStreaming, id], previous) => {
    const sameReading = previous?.[2] === id
    if (!sameReading || !text.startsWith(displayed.value)) {
      cancelMarkdownRender()
      cancelAutoScroll()
      displayed.value = ''
      renderedHtml.value = ''
    }
    if (!isStreaming) {
      // Restored/completed responses and the final SSE flush are visible immediately.
      cancelMarkdownRender()
      renderMarkdown(Boolean(previous?.[1]) && sameReading)
      return
    }
    if (text !== displayed.value) scheduleMarkdownRender()
  },
  { immediate: true },
)

const ready = computed(() => auth.isAuthenticated && auth.subscription !== null
  && !auth.subscriptionLoading && !streaming.value && !store.loading && !restoring.value)
const fullAnswer = computed(() => auth.isAuthenticated && !streaming.value && !restoring.value
  && !locked.value && !store.error && Boolean(targetText.value.trim()))
const showPaidOffer = computed(() => ready.value && !auth.isSubscribed
  && publicConfig.paymentsEnabled && publicConfig.paidProducts.length > 0
  && (locked.value ? store.guestUnlockBlocked && Boolean(targetText.value.trim()) : fullAnswer.value))

onMounted(async () => {
  shouldFollowStream = true
  window.addEventListener('scroll', onScroll, { passive: true })
  window.addEventListener('wheel', markUserScrollIntent, { passive: true })
  window.addEventListener('touchmove', markUserScrollIntent, { passive: true })
  window.addEventListener('keydown', onKeydown)
  if ((!reading.value || (locked.value && auth.isAuthenticated))
    && (getGuestContinuation() || getUnlockedGuestReading(auth.userId))) {
    await resumeGuest()
  } else if (!reading.value && !auth.isAuthenticated) {
    router.replace({ name: 'home' })
  }
})

async function resumeGuest() {
  if (restoring.value) return
  restoring.value = true
  try {
    await store.restoreGuest()
  } finally {
    restoring.value = false
  }
}

onBeforeUnmount(() => {
  disposed = true
  window.removeEventListener('scroll', onScroll)
  window.removeEventListener('wheel', markUserScrollIntent)
  window.removeEventListener('touchmove', markUserScrollIntent)
  window.removeEventListener('keydown', onKeydown)
  if (userScrollIntentTimer) clearTimeout(userScrollIntentTimer)
  cancelMarkdownRender()
  cancelAutoScroll()
})

function again() {
  clearUnlockedGuestReading()
  store.reset()
  router.push({ name: 'home' })
}
</script>

<template>
  <main v-if="reading" class="result-page reading-page">
    <header>
      <p class="eyebrow"><Sparkles :size="16" aria-hidden="true" /> {{ reading.spreadName.toUpperCase() }}</p>
      <h1>Расклад раскрыт</h1>
      <p class="reading-question">«{{ reading.question }}»</p>
      <p v-if="guestOpened" class="opened" data-testid="guest-opened">
        <Check :size="17" aria-hidden="true" /> Полное толкование открыто
      </p>
    </header>

    <ReadingCards :cards="reading.cards" :preview="locked" />

    <section class="mystic-card interpretation">
      <div class="eyebrow">{{ locked ? 'Начало толкования' : 'Толкование' }}</div>
      <div class="prose-mystic" v-html="renderedHtml" />
      <p v-if="streaming" class="progress" role="status"><span class="caret" aria-hidden="true">✦</span> Готовлю толкование…</p>
      <span ref="streamTail" class="stream-tail" aria-hidden="true"></span>
      <div v-if="!locked && !streaming && (store.error || !targetText.trim())" class="retry" role="alert">
        Ответ получен не полностью. Проверь сохранённый расклад в истории.
        <RouterLink to="/history" class="reading-nav">К истории</RouterLink>
      </div>
      <div v-if="locked && !streaming" class="guest-unlock" data-testid="guest-unlock">
        <LockKeyhole :size="21" aria-hidden="true" />
        <h2>Как дочитать расклад?</h2>
        <template v-if="!auth.isAuthenticated">
          <p>Создай аккаунт и подтверди почту, чтобы бесплатно открыть полное толкование этого расклада. Карты останутся теми же.</p>
          <RouterLink :to="{ name: 'auth', query: { mode: 'register', redirect: '/result' } }" class="primary-action guest-register">
            Зарегистрироваться и дочитать <ArrowRight :size="18" aria-hidden="true" />
          </RouterLink>
          <RouterLink :to="{ name: 'auth', query: { redirect: '/result' } }" class="reading-nav">
            Уже есть аккаунт? Войти
          </RouterLink>
          <p class="guest-retention">
            <template v-if="guestExpiry">Расклад доступен в этом браузере до {{ guestExpiry }}.</template>
            После первого расклада — одна бесплатная карта в день.
          </p>
        </template>
        <template v-else>
          <p v-if="store.guestUnlockBlocked">Этот расклад сейчас недоступен бесплатно. Можно открыть его с Pro или перейти к карте дня.</p>
          <p v-if="store.error" role="alert">{{ store.error }}</p>
          <button v-if="!store.guestUnlockBlocked" type="button" class="primary-action"
            :disabled="restoring" @click="resumeGuest">
            {{ restoring ? 'Открываю продолжение…' : 'Открыть полное толкование' }}
          </button>
        </template>
      </div>
    </section>

    <nav v-if="fullAnswer" class="reading-actions" aria-label="Действия с раскладом">
      <RouterLink to="/history" class="reading-nav"><History :size="16" aria-hidden="true" /> История раскладов</RouterLink>
      <button type="button" class="glow-button" @click="again">Новый расклад</button>
    </nav>
    <NextDailyCard v-if="ready && fullAnswer && (!auth.canCreateReading || auth.isSubscribed)"
      :included="auth.isSubscribed" :reset="nextReset" class="w-full mt-5" />
    <SubscriptionBanner v-if="showPaidOffer" class="w-full mt-5" data-testid="result-paid-offer"
      :message="locked ? 'Платный доступ к этому и новым раскладам' : 'Все три формата для следующих раскладов'"
      :button-label="locked ? 'Оплатить доступ' : 'Оплатить следующие расклады'" />
    <AiDisclaimer />
    <button v-if="!streaming && !fullAnswer" type="button" :class="locked ? 'reading-nav' : 'glow-button mt-5'" @click="again">
      {{ store.guestUnlockBlocked ? 'Перейти к карте дня' : locked ? 'На главную' : 'Новый расклад' }}
    </button>
  </main>

  <main v-else class="min-h-screen px-4 py-16 flex flex-col items-center" aria-live="polite">
    <section class="mystic-card max-w-xl w-full p-8 text-center space-y-5">
      <h1 class="font-display text-2xl gold-text">Твой расклад</h1>
      <p v-if="restoring">Открываю сохранённый расклад…</p>
      <template v-else>
        <p v-if="auth.isAuthenticated && !store.error">Открой сохранённый расклад в истории.</p>
        <p v-else role="alert">{{ store.error || 'Срок хранения расклада истёк. Можно открыть новый расклад.' }}</p>
        <RouterLink v-if="auth.isAuthenticated" to="/history" class="primary-action" data-testid="recover-reading-history">Открыть историю раскладов</RouterLink>
        <button v-if="getGuestContinuation() || getUnlockedGuestReading(auth.userId)" class="glow-button" @click="resumeGuest()">Попробовать ещё раз</button>
        <RouterLink to="/" class="reading-nav">Открыть новый расклад</RouterLink>
      </template>
    </section>
  </main>
</template>

<style scoped>
.opened { display: inline-flex; gap: .4rem; align-items: center; margin-top: .75rem; color: var(--gold); font-size: .88rem; }
.guest-unlock {
  display: grid;
  justify-items: center;
  gap: .8rem;
  margin-top: 1.65rem;
  padding-top: 1.5rem;
  border-top: 1px solid var(--rule);
  text-align: center;
  line-height: 1.55;
}
.guest-unlock > svg, .progress { color: var(--gold); }
.guest-unlock h2 { font-size: clamp(1.55rem, 3.5vw, 2rem); line-height: 1.15; }
.guest-unlock p { color: #dacedf; font-size: .96rem; text-wrap: pretty; }
.guest-unlock .guest-retention { color: var(--subtle); font-size: .82rem; max-width: 29rem; }
.guest-register { max-width: 25rem; margin-top: .3rem; }
.progress, .retry { font-size: .88rem; margin-top: .75rem; }
.retry { color: #fac5c5; }
</style>
