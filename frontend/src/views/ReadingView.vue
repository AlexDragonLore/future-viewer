<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { SkipForward, Volume2, VolumeX } from 'lucide-vue-next'
import { useReadingStore } from '@/stores/useReadingStore'
import { useAuthStore } from '@/stores/useAuthStore'
import CardDeck from '@/components/cards/CardDeck.vue'
import ReadingSky from '@/components/cards/ReadingSky.vue'
import CardFlip from '@/components/cards/CardFlip.vue'
import { computeSlots, computeCardWidth } from '@/composables/useSpread'
import { dealCards, shuffleDeck } from '@/composables/useCardAnimation'
import { playShuffle, playCardFlip, playReveal, unlockAudio } from '@/composables/useAudio'
import { useMotionPreferences } from '@/composables/useMotionPreferences'
import type { Reading, SpreadType } from '@/types'
import type { ReadingApiError } from '@/api/readingApi'
import { versionedCardImage } from '@/utils/assets'
import { preloadImages } from '@/utils/preloadImages'

const router = useRouter()
const store = useReadingStore()
const auth = useAuthStore()
const { prefersReducedMotion } = useMotionPreferences()
const stage = ref<'shuffling' | 'dealing' | 'flipping'>('shuffling')
const board = ref<HTMLElement | null>(null)
const deckRef = ref<{ $el: HTMLElement } | null>(null)
const cardRefs: HTMLElement[] = []
const spread = ref<SpreadType>()
const question = ref('')
const cardWidth = ref(140)
const deckWidth = ref(140)
const centerY = ref(0)
const dialSize = ref(0)
const heading = ref<HTMLElement | null>(null)
const controls = ref<HTMLElement | null>(null)
const headingBottom = () => heading.value ? heading.value.offsetTop + heading.value.offsetHeight : 0
const revealed = ref<Reading | null>(null)
const flipped = ref(0)
const skipped = ref(false)
const muted = ref(false)
const slow = ref(false)
const status = computed(() => {
  if (slow.value && !store.cardsReady) return 'Толкование занимает чуть больше времени…'
  if (skipped.value || stage.value === 'dealing' && !store.cardsReady) return 'Готовлю толкование…'
  return stage.value === 'shuffling' ? 'Перемешиваю колоду…'
    : stage.value === 'dealing' ? 'Раскладываю карты…' : 'Открываю карты…'
})

let timeline: ReturnType<typeof shuffleDeck> | undefined
let endMotion: (() => void) | undefined
let active = true
let keepStream = false
const abort = new AbortController()
const timers = new Set<ReturnType<typeof setTimeout>>()

function waitFor(ms: number) {
  return new Promise<void>(resolve => {
    const timer = setTimeout(() => {
      timers.delete(timer)
      resolve()
    }, ms)
    timers.add(timer)
  })
}

function skip() {
  skipped.value = true
  timeline?.kill()
  endMotion?.()
}

watch(prefersReducedMotion, reduce => {
  if (reduce) skip()
})

onBeforeUnmount(() => {
  active = false
  skip()
  timers.forEach(clearTimeout)
  if (!keepStream) abort.abort()
})

function setCardRef(el: Element | null, i: number) {
  if (el instanceof HTMLElement) cardRefs[i] = el
}

async function deal(type: SpreadType) {
  // Let Vue apply the measured deck size before GSAP sets up the fan.
  await nextTick()
  const deck = deckRef.value?.$el
  if (!active || !deck || !board.value || skipped.value) return
  unlockAudio()
  playShuffle()
  await new Promise<void>(resolve => { timeline = shuffleDeck(deck, resolve) })
  if (!active || skipped.value || !board.value) return

  const rect = board.value.getBoundingClientRect()
  const slots = computeSlots(type, rect.width, rect.height)
  const halfWidth = cardWidth.value / 2
  const halfHeight = cardWidth.value * .825
  const from = { x: rect.width / 2 - halfWidth, y: centerY.value - halfHeight }
  const ceiling = headingBottom() + 16
  const originTop = centerY.value - deckWidth.value * .825
  stage.value = 'dealing'
  await nextTick()
  if (skipped.value) return
  const targets = cardRefs.map((el, i) => ({
    el, from, initialScale: deckWidth.value / cardWidth.value,
    headroom: Math.min(originTop, slots[i].y - halfHeight) - ceiling,
    to: { x: slots[i].x - halfWidth, y: slots[i].y - halfHeight },
  }))
  await new Promise<void>(resolve => { timeline = dealCards(targets, resolve) })
}

async function reveal(reading: Reading) {
  revealed.value = reading
  stage.value = 'flipping'
  for (let i = 0; i < reading.cards.length; i++) {
    await waitFor(160)
    if (skipped.value) return
    if (!muted.value) playCardFlip()
    flipped.value = i + 1
  }
  await waitFor(720)
  if (!muted.value && !skipped.value) playReveal()
}

onMounted(async () => {
  const saved = store.takePending()
  if (!saved?.validated || !board.value) {
    router.replace({ name: 'home' })
    return
  }
  spread.value = saved.spreadType
  question.value = saved.question
  skipped.value = prefersReducedMotion.value
  await nextTick()
  if (!active || !board.value) return
  const { clientWidth: width, clientHeight: height } = board.value
  cardWidth.value = computeCardWidth(saved.spreadType, width, height)
  // Fit the whole fan between the question and controls, regardless of the final spread.
  const top = headingBottom()
  const bottom = controls.value?.offsetTop ?? height
  const room = Math.max(0, bottom - top)
  centerY.value = top + room / 2
  deckWidth.value = Math.min(154, width * .272, room * .37)
  dialSize.value = room * .86

  const { cardsPromise, donePromise } = auth.isAuthenticated
    ? store.createStream(saved.spreadType, saved.question, abort.signal, saved.questionWarningAcknowledged)
    : store.createGuest(saved.question, abort.signal)
  // Stream errors after the cards have arrived are shown on the result page.
  donePromise.catch(() => {})
  void waitFor(8000).then(() => { slow.value = true })

  const skipMotion = new Promise<void>(resolve => { endMotion = resolve })
  if (skipped.value) endMotion?.()
  const dealing = deal(saved.spreadType)
  let reading: Reading
  try {
    reading = await cardsPromise
  } catch (e) {
    if (!active || abort.signal.aborted) return
    const err = e as ReadingApiError & { response?: { status?: number, data?: { suggestedQuestion?: string | null } } }
    // Only a transient failure gets a draft, in memory, subject to all
    // question checks on retry. Never restore rejected input or auto-resubmit.
    const status = err.response?.status ?? err.status
    if (status === 429 || (status && status >= 500) || err.code === 'ERR_NETWORK' || e instanceof TypeError) {
      store.setPending({ ...saved, validated: false, questionWarningAcknowledged: false })
    }
    store.setWorkflowIssue({
      message: store.error ?? err.message ?? 'Не удалось создать расклад',
      suggestedQuestion: err.suggestedQuestion ?? err.response?.data?.suggestedQuestion ?? null,
    })
    router.replace({ name: 'home' })
    return
  }
  if (!active) return
  if (reading.cards.length > saved.spreadType) {
    reading = { ...reading, spreadType: saved.spreadType, cards: reading.cards.slice(0, saved.spreadType) }
    store.current = reading
  }

  if (!skipped.value) {
    // Slow or missing artwork must not block an answer that has already arrived.
    const images = preloadImages(reading.cards.map(card => versionedCardImage(card.imagePath)))
    await Promise.race([skipMotion, Promise.all([dealing, Promise.race([images, waitFor(2200)])])])
    if (active && !skipped.value) await Promise.race([skipMotion, reveal(reading)])
  }
  if (!active) return
  keepStream = true
  router.replace({ name: 'result' })
})
</script>

<template>
  <main ref="board" class="reading-board" :data-stage="skipped ? 'waiting' : stage"
    :style="{ '--deck-center': centerY + 'px', '--dial-size': dialSize + 'px' }">
    <ReadingSky v-if="!skipped" />
    <header ref="heading">
      <p class="question-ribbon">{{ question }}</p>
      <h1 role="status">{{ status }}</h1>
    </header>
    <div v-if="stage !== 'shuffling' && !skipped" class="cards-layer" aria-hidden="true">
      <div v-for="i in spread" :key="i" :ref="el => setCardRef(el as Element, i - 1)" class="card-slot">
        <div class="card-flight">
          <svg class="stardust" viewBox="0 0 100 165" fill="currentColor">
            <path d="M7-13Q8-4 14-4Q8-3 7 5Q6-3 0-4Q6-4 7-13M88 156Q89 167 97 167Q89 168 88 178Q87 168 79 167Q87 167 88 156" />
            <circle cx="22" cy="-10" r="1.6" /><circle cx="39" cy="-5" r="1" />
            <circle cx="79" cy="176" r="1.3" /><circle cx="65" cy="169" r="1.8" />
            <circle cx="97" cy="153" r="1.5" /><circle cx="5" cy="146" r="1.8" />
          </svg>
          <CardFlip :card="revealed?.cards[i - 1]" :face-up="flipped >= i" :width="cardWidth" />
        </div>
      </div>
    </div>
    <div v-else class="center" aria-hidden="true">
      <CardDeck :key="skipped ? 'still' : 'shuffling'" ref="deckRef" :size="deckWidth" :shuffling="!skipped" disabled />
    </div>
    <div ref="controls" class="reading-controls">
      <template v-if="!skipped">
        <button type="button" class="sound" :aria-label="muted ? 'Включить звук' : 'Отключить звук'" @click="muted = !muted">
          <VolumeX v-if="muted" :size="19" aria-hidden="true" />
          <Volume2 v-else :size="19" aria-hidden="true" />
        </button>
        <button type="button" class="glow-button" @click="skip">
          Пропустить анимацию <SkipForward :size="17" aria-hidden="true" />
        </button>
      </template>
      <p v-else>Покажем расклад, как только он будет готов.</p>
    </div>
  </main>
</template>

<style scoped>
.reading-board {
  position: relative;
  height: calc(100svh - 4.25rem);
  min-height: 16rem;
  overflow: hidden;
  contain: layout paint;
}
header, .reading-controls { position: absolute; inset-inline: .75rem; z-index: 1; text-align: center; }
header { top: clamp(1.15rem, 5vh, 3rem); }
.question-ribbon {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  overflow-wrap: anywhere;
  max-width: 39rem;
  margin: 0 auto .55rem;
  color: var(--subtle);
  font-size: .92rem;
}
h1 { color: var(--gold); font-size: clamp(1.2rem, 4vw, 2rem); line-height: 1.2; }
.center, .cards-layer { position: absolute; inset: 0; display: grid; place-items: center; pointer-events: none; }
.center { top: var(--deck-center); bottom: auto; translate: 0 -50%; }
.card-slot { position: absolute; top: 0; left: 0; }
.card-flight { position: relative; }
.stardust {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
  opacity: 0;
  color: #ffda92;
  filter: drop-shadow(0 0 4px #ffb85b);
}
.reading-sky { transition: opacity .55s, scale .8s cubic-bezier(.17,.72,.28,1); }
[data-stage=dealing] .reading-sky { scale: 1.1; opacity: .7; }
[data-stage=flipping] .reading-sky { scale: 1.17; opacity: .9; }
.reading-controls {
  bottom: max(1.2rem, env(safe-area-inset-bottom));
  display: flex;
  align-items: center;
  justify-content: center;
  gap: .65rem;
  font-size: .87rem;
  color: var(--subtle);
}
.reading-controls button { display: flex; justify-content: center; align-items: center; gap: .55rem; font-size: .86rem; }
.sound { min-width: 44px; height: 44px; border: 1px solid var(--rule); border-radius: 12px; }
@media (max-height: 490px) {
  .question-ribbon { display: none; }
  header { top: .65rem; }
  .reading-controls { bottom: .4rem; }
}
</style>
