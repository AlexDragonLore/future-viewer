<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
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
import { useInterpretationFlow } from '@/composables/useInterpretationFlow'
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

const streamTail = ref<HTMLElement | null>(null)
let disposed = false
let scrollRafId: number | null = null
let manualScrollY: number | null = null
let lastFrame = 0

const { prose, text: targetText, live: streaming, playing, canSkip, showImmediately } =
  useInterpretationFlow(prefersReducedMotion, scheduleAutoScroll)

function onScroll() {
  if (manualScrollY === null || !streamTail.value) return
  manualScrollY = Math.min(manualScrollY, window.scrollY)
  // Resume only when the reader comes back down to the newest line.
  if (window.scrollY - manualScrollY > 12 && streamTail.value.getBoundingClientRect().bottom <= window.innerHeight) {
    manualScrollY = null
  }
}

function markUserScrollIntent() {
  // A scrollTo here would also cancel a wheel event handled by the browser's
  // compositor. Stop scheduling our own movement and let the gesture through.
  manualScrollY ??= window.scrollY
  cancelAutoScroll()
}

function onKeydown(e: KeyboardEvent) {
  if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(e.key)) {
    markUserScrollIntent()
  }
}

function scheduleAutoScroll() {
  if (disposed || scrollRafId !== null || manualScrollY !== null || !canSkip.value) return
  if (typeof requestAnimationFrame === 'undefined') return
  scrollRafId = requestAnimationFrame(followTail)
}

function followTail(now: number) {
  scrollRafId = null
  const tail = streamTail.value
  if (disposed || !tail || manualScrollY !== null || !canSkip.value || document.querySelector('dialog[open]')) return

  const padding = Math.min(88, window.innerHeight * 0.11)
  let remaining = tail.getBoundingClientRect().bottom + padding - window.innerHeight
  // A complete response can fill several screens before someone reads a line.
  // Keep the first paragraph in view as we reveal the rest of that response.
  if (!streaming.value && prose.value) {
    remaining = Math.min(remaining, prose.value.getBoundingClientRect().top - 135)
  }
  if (remaining <= 1) return

  // Native smooth scroll can keep moving after a wheel/touch gesture. Ease
  // toward the latest line one cancellable frame at a time instead.
  const elapsed = lastFrame ? Math.min(32, now - lastFrame) : 16
  lastFrame = now
  const step = Math.ceil(remaining * (1 - Math.exp(-elapsed / 80)))
  const before = window.scrollY
  window.scrollBy({ top: step, behavior: 'instant' })
  if (step < remaining && window.scrollY > before) scheduleAutoScroll()
}

function cancelAutoScroll() {
  if (scrollRafId !== null && typeof cancelAnimationFrame !== 'undefined') {
    cancelAnimationFrame(scrollRafId)
  }
  scrollRafId = null
  lastFrame = 0
}

const ready = computed(() => auth.isAuthenticated && auth.subscription !== null
  && !auth.subscriptionLoading && !streaming.value && !playing.value && !store.loading && !restoring.value)
const fullAnswer = computed(() => auth.isAuthenticated && !streaming.value && !playing.value && !restoring.value
  && !locked.value && !store.error && Boolean(targetText.value.trim()))
const showPaidOffer = computed(() => ready.value && !auth.isSubscribed
  && publicConfig.paymentsEnabled && publicConfig.paidProducts.length > 0
  && (locked.value ? store.guestUnlockBlocked && Boolean(targetText.value.trim()) : fullAnswer.value))

onMounted(async () => {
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
      <div class="interpretation-header" :class="{ following: canSkip }">
        <div class="eyebrow">{{ locked ? 'Начало толкования' : 'Толкование' }}</div>
        <button v-if="canSkip" type="button" class="show-now" data-testid="show-immediately" @click="showImmediately">
          Показать сразу
        </button>
      </div>
      <div ref="prose" class="prose-mystic" :aria-busy="streaming || playing" />
      <p v-if="streaming || playing" class="progress" role="status">
        <span class="caret" aria-hidden="true">✦</span>
        <span :class="{ 'sr-only': targetText }">{{ targetText ? 'Толкование появляется' : 'Готовлю толкование…' }}</span>
      </p>
      <span ref="streamTail" class="stream-tail" aria-hidden="true"></span>
      <div v-if="!locked && !streaming && (store.error || !targetText.trim())" class="retry" role="alert">
        Ответ получен не полностью. Проверь сохранённый расклад в истории.
        <RouterLink to="/history" class="reading-nav">К истории</RouterLink>
      </div>
      <div v-if="locked && !streaming && !playing" class="guest-unlock" data-testid="guest-unlock">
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
    <button v-if="!streaming && !playing && !fullAnswer" type="button" :class="locked ? 'reading-nav' : 'glow-button mt-5'" @click="again">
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
.interpretation-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  min-height: 44px;
  margin: -.72rem 0 .3rem;
  gap: 0 .45rem;
}
.interpretation-header.following {
  position: sticky;
  top: 4.25rem;
  z-index: 1;
  background: linear-gradient(180deg, #281e3b 80%, transparent);
}
.interpretation-header .eyebrow { margin-bottom: 0; }
.stream-tail { display: block; }
.show-now {
  min-height: 44px;
  color: var(--gold);
  font-size: .83rem;
  text-decoration: underline;
  text-underline-offset: .22em;
}
@media (max-width: 620px) {
  .interpretation-header.following { top: 3.75rem; }
}
@media (max-width: 360px) {
  .interpretation-header .eyebrow { font-size: .65rem; letter-spacing: .12em; }
  .show-now { font-size: .8rem; }
}
.progress, .retry { font-size: .88rem; margin-top: .75rem; }
.prose-mystic :deep(.arriving-word) { animation: arrive .18s ease-out; }
@keyframes arrive {
  from { opacity: .25; }
  to { opacity: 1; }
}
.retry { color: #fac5c5; }
</style>
