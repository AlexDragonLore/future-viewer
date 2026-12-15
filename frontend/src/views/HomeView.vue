<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useTextareaAutosize } from '@vueuse/core'
import { ArrowRight, BriefcaseBusiness, Check, ChevronDown, Compass, Copy, Heart, History, MoonStar, Sparkles, Sun, X } from 'lucide-vue-next'
import DeckIllustration from '@/components/cards/DeckIllustration.vue'
import ReadingExample from '@/components/ReadingExample.vue'
import NextDailyCard from '@/components/NextDailyCard.vue'
import { useReadingDay } from '@/composables/useReadingDay'
import { useAuthStore } from '@/stores/useAuthStore'
import { useDeckStore } from '@/stores/useDeckStore'
import { useReadingStore } from '@/stores/useReadingStore'
import { SpreadType } from '@/types'
import SubscriptionBanner from '@/components/SubscriptionBanner.vue'
import { usePublicConfigStore } from '@/stores/usePublicConfigStore'
import { findDeckMeta } from '@/data/decks'
import { SPREADS_META, findSpreadMeta } from '@/data/spreads'
import { extractApiError } from '@/api/httpClient'
import { readingApi } from '@/api/readingApi'
import { unlockAudio } from '@/composables/useAudio'
import type { AxiosError } from 'axios'
import { assessQuestionLocally, prepareProQuestion } from '@/utils/questionSafety'
import { getGuestContinuation } from '@/utils/guestReading'
import { accountSessionVersion } from '@/utils/accountSession'

const router = useRouter()
const auth = useAuthStore()
const deck = useDeckStore()
const readingStore = useReadingStore()
const publicConfig = usePublicConfigStore()
const tariffSummary = computed(() => publicConfig.paidProducts.map(product => `${product.price} за ${product.period}`).join(' или '))
const showGuestPaidOffer = computed(() => !auth.isAuthenticated && !guest.value
  && publicConfig.paymentsEnabled && publicConfig.paidProducts.length > 0)

const maxQuestionLength = 20_000
const question = ref('')
const validationMessage = ref<string | null>(null)
const validationSuggestion = ref<string | null>(null)
const proWarning = ref(false)
const preparedQuestion = computed(() => auth.isSubscribed ? prepareProQuestion(question.value) : question.value.trim())
const questionTooLong = computed(() => question.value.length > maxQuestionLength || preparedQuestion.value.length > maxQuestionLength)
const validatingQuestion = ref(false)
const checkoutBusy = ref(false)
const spreadType = ref<SpreadType>(!auth.isAuthenticated || auth.canCreateIntroReading ? SpreadType.ThreeCard : SpreadType.SingleCard)
let hasExplicitSpreadSelection = false
const guest = ref(getGuestContinuation())
const continuing = computed(() => !auth.isAuthenticated && Boolean(guest.value))
const guestExpiry = computed(() => guest.value && new Date(guest.value.expiresAt).toLocaleString('ru-RU', {
  day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit',
}))
const { dailyQuestion, nextReset } = useReadingDay()
const input = ref<HTMLTextAreaElement>()
const examplesOpen = ref(false)
if (typeof CSS === 'undefined' || !CSS.supports?.('field-sizing', 'content')) {
  useTextareaAutosize({ element: input, input: question })
}
const copyStatus = ref<'idle' | 'copying' | 'copied' | 'manual'>('idle')
const alternative = ref('')
const prompts = computed(() => [
  { icon: Heart, label: 'Отношения', text: 'Как мне лучше понять, что происходит в наших отношениях?' },
  { icon: BriefcaseBusiness, label: 'Работа', text: 'Что поможет мне сделать следующий шаг в работе?' },
  { icon: Compass, label: 'Выбор', text: 'Что я упускаю, когда сравниваю два варианта?' },
  { icon: Sun, label: 'Сегодня', text: dailyQuestion.value },
])

function clearHints() {
  copyStatus.value = 'idle'
  proWarning.value = false
  alternative.value = ''
  validationMessage.value = null
  validationSuggestion.value = null
}

async function copyQuestion() {
  const text = question.value.trim()
  if (!text || checkoutBusy.value || copyStatus.value === 'copying') return
  copyStatus.value = 'copying'
  try {
    await navigator.clipboard.writeText(text)
    if (active && text === question.value.trim()) copyStatus.value = 'copied'
  } catch {
    if (!active || text !== question.value.trim()) return
    copyStatus.value = 'manual'
    input.value?.focus()
    input.value?.select()
  }
}

function fillQuestion(text: string) {
  clearHints()
  question.value = text
  examplesOpen.value = false
  nextTick(() => input.value?.focus())
}

function toggleExamples() {
  examplesOpen.value = !examplesOpen.value
  alternative.value = ''
}

function tryPrompt(text: string) {
  if (question.value.trim() && !prompts.value.some(p => p.text === question.value)) {
    alternative.value = text
    return
  }
  fillQuestion(text)
}

function spreadAccess(type: SpreadType) {
  if (!auth.subscription || auth.subscriptionLoading) return ''
  if (auth.canCreateReading && (type === SpreadType.SingleCard || type === SpreadType.ThreeCard && auth.canCreateIntroReading)) return 'Бесплатно'
  return 'Платно'
}

let active = true
const session = accountSessionVersion()
const stopDraftTracking = router.afterEach((to, from, failure) => {
  // Keep the draft in this tab while the reader checks the help or the card guide.
  const destination = String(to.name)
  if (failure || from.name !== 'home') return
  if (!['faq', 'glossary', 'about'].includes(destination) && !destination.startsWith('legal-')
    && !destination.startsWith('tarot-')) return
  if (accountSessionVersion() !== session || !question.value.trim() || validationMessage.value
    || validatingQuestion.value || assessQuestionLocally(question.value).blocked) return
  readingStore.setPending({
    question: question.value, spreadType: spreadType.value, validated: false, questionWarningAcknowledged: false,
  })
})
onBeforeUnmount(() => {
  active = false
  stopDraftTracking()
})
watch(() => auth.userId, () => {
  question.value = ''
  examplesOpen.value = false
  clearHints()
  guest.value = getGuestContinuation()
  spreadType.value = SpreadType.ThreeCard
})

const currentDeckMeta = computed(() => findDeckMeta(deck.current))
const currentSpreadMeta = computed(() => findSpreadMeta(spreadType.value))
function ensureSuggestion(suggestedQuestion: string | null | undefined) {
  return suggestedQuestion?.trim() || 'Какой следующий шаг поможет мне в этой ситуации?'
}

function restorePendingPayload(payload: { question?: string; spreadType?: SpreadType } | null) {
  if (!payload) return
  question.value = payload.question ?? ''
  if (payload.spreadType) selectSpread(payload.spreadType)
}

function selectSpread(type: SpreadType) {
  if (proWarning.value) clearHints()
  hasExplicitSpreadSelection = true
  spreadType.value = type
}
watch([() => deck.current, () => auth.isSubscribed], () => {
  if (proWarning.value) clearHints()
})

onMounted(async () => {
  const pendingPayload = readingStore.takePending()
  if (pendingPayload && !pendingPayload.validated) restorePendingPayload(pendingPayload)

  const workflowIssue = readingStore.takeWorkflowIssue()
  if (workflowIssue) {
    validationMessage.value = workflowIssue.message
    validationSuggestion.value = workflowIssue.suggestedQuestion || null
  }

  if (auth.isAuthenticated) {
    await auth.refreshSubscription()
    if (!hasExplicitSpreadSelection) {
      spreadType.value = auth.canCreateIntroReading ? SpreadType.ThreeCard : SpreadType.SingleCard
    }
  }
})

const requiresSubscription = computed(() => {
  if (!auth.isAuthenticated) return false
  if (auth.isSubscribed) return false
  if (spreadType.value === SpreadType.ThreeCard && auth.canCreateIntroReading) return false
  return spreadType.value !== SpreadType.SingleCard
})

const freeQuotaExhausted = computed(() => {
  if (!auth.isAuthenticated) return false
  if (auth.isSubscribed) return false
  if (requiresSubscription.value) return false
  return !auth.canCreateReading
})

const blocked = computed(() => requiresSubscription.value || freeQuotaExhausted.value)
const startLabel = computed(() => {
  if (proWarning.value) return 'Продолжить с Pro'
  if (auth.isAuthenticated) return 'Начать расклад'
  return continuing.value ? 'Продолжить мой расклад' : 'Открыть 3 карты бесплатно'
})

const canBegin = computed(() => {
  if (validatingQuestion.value || checkoutBusy.value) return false
  if (auth.isAuthenticated && (auth.subscriptionLoading || !auth.subscription)) return false
  if (!continuing.value && questionTooLong.value) return false
  if (auth.isAuthenticated && !question.value.trim()) return false
  if (!auth.isAuthenticated) return continuing.value || Boolean(question.value.trim())
  return !blocked.value
})

const badgeText = computed(() => {
  if (!auth.isAuthenticated) return null
  if (auth.isSubscribed || auth.subscriptionLoading) return null
  if (auth.canCreateIntroReading) return 'Первый расклад: 3 карты бесплатно'
  const s = auth.subscription
  if (!s) return null
  const left = Math.max(0, s.freeReadingsDailyLimit - s.freeReadingsUsedToday)
  return `Бесплатно сегодня: ${left}/${s.freeReadingsDailyLimit}`
})

function resumeGuest() {
  guest.value = getGuestContinuation()
  if (!guest.value) {
    validationMessage.value = 'Срок хранения гостевого расклада истёк. Можно задать новый вопрос.'
    nextTick(() => input.value?.focus())
    return
  }
  if (!readingStore.current?.isPreview) readingStore.reset()
  router.push({ name: 'result' })
}

async function begin() {
  if (!canBegin.value) return
  unlockAudio()
  if (continuing.value || !auth.isAuthenticated && getGuestContinuation()) {
    resumeGuest()
    return
  }
  if (!question.value.trim()) return
  validationMessage.value = null
  validationSuggestion.value = null
  const pending = {
    spreadType: auth.isAuthenticated ? spreadType.value : SpreadType.ThreeCard,
    question: preparedQuestion.value,
    questionWarningAcknowledged: auth.isSubscribed && proWarning.value,
    validated: false,
  }

  const localSafety = assessQuestionLocally(pending.question)
  if (localSafety.blocked) {
    validationMessage.value = localSafety.message ?? 'Попробуй описать ситуацию в общих чертах.'
    validationSuggestion.value = localSafety.suggestedQuestion ?? null
    return
  }

  if (!auth.isAuthenticated || pending.questionWarningAcknowledged) {
    readingStore.setPending({ ...pending, validated: true })
    router.push({ name: 'reading' })
    return
  }

  validatingQuestion.value = true
  try {
    const validatedDeck = deck.current
    const validation = await readingApi.validateQuestion(pending.spreadType, pending.question, validatedDeck)
    if (!active || !auth.isAuthenticated || accountSessionVersion() !== session) return
    if (validatedDeck !== deck.current) {
      validationMessage.value = 'Колода изменилась. Проверь выбор и начни расклад ещё раз.'
      return
    }
    if (validation.status !== 'accepted' || !validation.canContinue) {
      proWarning.value = Boolean(auth.isSubscribed && validation.status === 'needs_rewrite'
        && validation.canContinue && !validation.requiresSubscription)
      validationMessage.value = proWarning.value
        ? 'С Pro можно продолжить без правок. Для толкования ИИ возьмёт такой вариант вопроса.'
        : validation.message || 'Попробуй уточнить вопрос.'
      validationSuggestion.value = ensureSuggestion(validation.suggestedQuestion)
      return
    }
  } catch (e) {
    if (!active || accountSessionVersion() !== session) return
    const err = e as AxiosError<{ message?: string; error?: string; suggestedQuestion?: string | null }>
    const code = err.response?.data?.error
    if (code === 'question_needs_rewrite' || code === 'question_rejected' || code === 'question_requires_subscription') {
      validationMessage.value = extractApiError(e, 'Вопрос нужно уточнить')
      validationSuggestion.value = ensureSuggestion(err.response?.data?.suggestedQuestion)
      return
    }
    validationMessage.value = extractApiError(e, 'Не удалось проверить вопрос')
    return
  } finally {
    validatingQuestion.value = false
  }

  readingStore.setPending({ ...pending, validated: true })
  router.push({ name: 'reading' })
}
</script>

<template>
  <main class="home-page" :class="{ account: auth.isAuthenticated, pro: auth.isSubscribed }">
    <div class="workspace">
      <header class="home-intro">
        <p v-if="!auth.isAuthenticated" class="eyebrow">
          <MoonStar :size="16" aria-hidden="true" />
          Таро онлайн <span>·</span> 18+
        </p>
        <h1 v-if="continuing">Расклад <em>уже ждёт</em></h1>
        <h1 v-else-if="!auth.isAuthenticated">Открой свой <em>расклад</em></h1>
        <div v-else class="account-title">
          <h1>Твой <em>расклад</em></h1>
          <span v-if="auth.isSubscribed" class="subscription-badge pro-badge">
            <Sparkles :size="13" aria-hidden="true" /> Pro<span class="sr-only"> · Доступ активен</span>
          </span>
          <RouterLink to="/history"><History :size="17" aria-hidden="true" /><span>История</span></RouterLink>
        </div>
        <p v-if="continuing" class="lead">
          Три карты уже открыты. В этом браузере можно вернуться к толкованию до {{ guestExpiry }}.
        </p>
        <p v-else-if="!auth.isAuthenticated" class="lead">
          Три карты и начало толкования ИИ — бесплатно, без регистрации.
          Чтобы дочитать, создай аккаунт и подтверди почту.
        </p>
        <span v-else-if="badgeText" class="subscription-badge">
          <Sparkles :size="15" aria-hidden="true" /> {{ badgeText }}
        </span>
      </header>

      <button v-if="auth.isAuthenticated && guest" type="button" class="pending-link text-left"
        :disabled="checkoutBusy || validatingQuestion" @click="resumeGuest">
        <span>Вернуться к гостевому раскладу <small>Доступен до {{ guestExpiry }}</small></span>
        <ArrowRight :size="18" aria-hidden="true" />
      </button>
      <section v-if="auth.isAuthenticated" class="spread-picker" aria-label="Выбор расклада">
        <div class="spreads">
          <button
            v-for="spread in SPREADS_META" :key="spread.type"
            type="button" class="spread-option"
            :disabled="validatingQuestion || checkoutBusy"
            :class="{ active: spreadType === spread.type }"
            :aria-pressed="spreadType === spread.type"
            @click="selectSpread(spread.type)"
          >
            <span>{{ spread.label }}</span>
            <small v-if="!auth.isSubscribed">{{ spreadAccess(spread.type) }}</small>
          </button>
        </div>
        <p v-if="auth.subscription && !auth.isSubscribed && !auth.subscriptionLoading" class="policy" data-testid="free-reading-policy">
          <template v-if="auth.canCreateIntroReading && spreadType === SpreadType.SingleCard">
            В первом раскладе можно открыть сразу три карты. Если выбрать одну, она займёт первую бесплатную попытку.
          </template>
          <template v-else-if="auth.canCreateIntroReading">
            Первый расклад на 3 карты займёт бесплатную попытку на сегодня. Затем — одна карта в день бесплатно.
          </template>
          <template v-else>Одна карта в день — бесплатно. Расклады на 3 и 10 карт доступны с Pro.</template>
        </p>
      </section>

      <section v-if="!continuing" class="composer">
        <div class="label-row">
          <label for="reading-question">{{ auth.isAuthenticated ? 'Вопрос' : 'Твой вопрос' }}</label>
          <span id="reading-question-count" class="counter" :class="{ 'sr-only': auth.isAuthenticated && question.length < 1000 }">
            {{ question.length.toLocaleString('ru-RU') }} / {{ maxQuestionLength.toLocaleString('ru-RU') }}
          </span>
          <button v-if="auth.isAuthenticated" type="button" class="prompt-toggle"
            :aria-expanded="examplesOpen" aria-controls="question-examples" :disabled="validatingQuestion" @click="toggleExamples">
            Примеры <ChevronDown :size="15" aria-hidden="true" />
          </button>
        </div>
        <textarea
          id="reading-question"
          ref="input"
          v-model="question"
          :disabled="validatingQuestion"
          rows="3"
          :placeholder="auth.isAuthenticated && spreadType === SpreadType.SingleCard ? dailyQuestion : 'Что тебе сейчас важно понять?'"
          :maxlength="maxQuestionLength"
          required
          :aria-invalid="questionTooLong || (Boolean(validationMessage) && !proWarning)"
          :aria-describedby="questionTooLong ? 'reading-question-count reading-question-length-error' : validationMessage ? 'reading-question-count question-issue' : 'reading-question-count'"
          @input="clearHints"
          @keydown.ctrl.enter.prevent="begin"
          @keydown.meta.enter.prevent="begin"
        />
        <p v-if="questionTooLong" id="reading-question-length-error" class="hint-box warning" role="alert">
          Сократи вопрос до {{ maxQuestionLength.toLocaleString('ru-RU') }} символов.
        </p>
        <div v-show="!auth.isAuthenticated || examplesOpen" id="question-examples"
          class="prompts" role="group" aria-label="Примеры вопросов по темам">
          <button v-for="prompt in prompts" :key="prompt.label" type="button" :disabled="validatingQuestion"
            :aria-pressed="question === prompt.text || alternative === prompt.text"
            @click="tryPrompt(prompt.text)">
            <component :is="prompt.icon" :size="15" aria-hidden="true" />
            {{ prompt.label }}
          </button>
        </div>
        <div v-if="alternative" class="hint-box" aria-live="polite">
          <p>{{ alternative }}</p>
          <button type="button" @click="fillQuestion(alternative)">
            <Check :size="16" aria-hidden="true" /> Заменить вопрос
          </button>
          <button type="button" @click="alternative = ''"><X :size="16" aria-hidden="true" /> Отмена</button>
        </div>
        <p v-if="auth.isSubscribed && preparedQuestion !== question.trim() && !validationMessage" class="policy pro-preview">
          Для расклада и истории · «{{ preparedQuestion }}»
        </p>
      </section>

      <div v-if="validationMessage" id="question-issue" class="hint-box" :class="{ warning: !proWarning }"
        data-testid="question-validation" :role="proWarning ? 'status' : 'alert'">
        <p>{{ validationMessage }}</p>
        <button v-if="validationSuggestion" type="button" data-testid="apply-suggested-question"
          @click="fillQuestion(validationSuggestion)">
          {{ validationSuggestion }}
        </button>
      </div>

      <p v-if="auth.isAuthenticated && auth.subscriptionLoading" role="status">Проверяю доступ…</p>
      <div v-else-if="auth.isAuthenticated && !auth.subscription" class="hint-box warning" role="alert">
        <p>Не удалось проверить доступ к раскладам. Твой вопрос останется в форме.</p>
        <button type="button" @click="auth.refreshSubscription()">Проверить ещё раз</button>
      </div>
      <template v-else-if="blocked">
        <NextDailyCard v-if="freeQuotaExhausted" :reset="nextReset" />
        <div v-if="question.trim() && publicConfig.paymentsEnabled" class="policy checkout-draft">
          <span role="status">
            <template v-if="copyStatus === 'copied'">Вопрос скопирован. После оплаты вставь его в поле.</template>
            <template v-else-if="copyStatus === 'manual'">Скопируй выделенный текст и вставь его после оплаты.</template>
            <template v-else>При переходе к оплате поле очистится.</template>
          </span>
          <button type="button" data-testid="copy-question" @click="copyQuestion" :disabled="checkoutBusy || copyStatus === 'copying'">
            <Check v-if="copyStatus === 'copied'" :size="16" aria-hidden="true" />
            <Copy v-else :size="16" aria-hidden="true" />
            {{ copyStatus === 'copied' ? 'Скопировать ещё раз' : 'Скопировать вопрос' }}
          </button>
        </div>
        <SubscriptionBanner @busy="checkoutBusy = $event" :message="requiresSubscription ? 'Открой все расклады' : 'Все расклады на выбранный срок'" />
      </template>
      <div v-else>
        <button type="button" class="glow-button primary-action" :disabled="!canBegin"
          :data-testid="proWarning ? 'continue-with-warning' : undefined" @click="begin">
          <span v-if="validatingQuestion" role="status" data-testid="question-validating">Проверяю вопрос…</span>
          <template v-else>
            {{ startLabel }}
            <ArrowRight :size="19" aria-hidden="true" />
          </template>
        </button>
        <p v-if="showGuestPaidOffer" class="guest-paid-offer" data-testid="guest-paid-offer">
          Все 3 формата без ограничений — {{ tariffSummary }}. Без автосписаний.
        </p>
        <p v-if="continuing" class="guest-paid-offer">После подтверждения почты откроется полный ответ. Затем — одна бесплатная карта в день.</p>
      </div>
    </div>

    <aside class="art">
      <DeckIllustration />
      <ReadingExample v-if="!auth.isAuthenticated && !continuing" @compose="input?.focus()" />
      <template v-if="auth.isAuthenticated">
        <details v-if="currentSpreadMeta && currentDeckMeta" class="learn">
          <summary>О раскладе и колоде <ChevronDown :size="16" aria-hidden="true" /></summary>
          <div class="eyebrow">Таро онлайн · 18+</div>
          <div data-testid="home-spread-blurb">
            <RouterLink :to="currentSpreadMeta.seoPath">{{ currentSpreadMeta.label }} →</RouterLink>
            <p>{{ currentSpreadMeta.shortDescription }}</p>
          </div>
          <div data-testid="home-deck-blurb">
            <RouterLink :to="currentDeckMeta.seoPath">{{ currentDeckMeta.label }} →</RouterLink>
            <p>{{ currentDeckMeta.shortDescription }}</p>
          </div>
        </details>
      </template>
    </aside>
  </main>
</template>

<style scoped>
.home-page {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.04fr);
  align-items: center;
  gap: clamp(2rem, 5vw, 5.5rem);
  margin: 0 auto;
  padding: clamp(2rem, 5.5vh, 5rem) 0;
  width: min(89%, 71rem);
  min-height: calc(100svh - 8.5rem);
}
.home-page:has(+ .cookie-layer) { min-height: calc(100svh - 11.6rem); }
.workspace { display: grid; gap: 1.15rem; }
.home-intro h1 {
  margin: 1rem 0 1.3rem;
  font-size: clamp(3.9rem, 6.1vw, 5.5rem);
  line-height: .99;
  letter-spacing: -.029em;
  text-wrap: balance;
}
h1 em { font-weight: 400; color: var(--gold); }
.lead {
  max-width: 32rem;
  font-size: clamp(1rem, 1.25vw, 1.08rem);
  line-height: 1.55;
  color: #dbd1e4;
  text-wrap: pretty;
}
.art { text-align: center; }
.art .deck-art { max-width: 35rem; margin-inline: auto; }
.composer { margin-top: .5rem; }
.label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: .6rem;
  font-size: .88rem;
}
.label-row { margin-bottom: .6rem; }
.label-row label { font-weight: 600; }
.counter { font-size: .75rem; color: var(--subtle); font-variant-numeric: tabular-nums; }
textarea {
  display: block;
  width: 100%;
  field-sizing: content;
  min-height: 6rem;
  max-height: clamp(15rem, 42svh, 30rem);
  overflow-y: auto;
  padding: .9rem 1rem;
  font-size: 1rem;
  color: var(--ink);
  line-height: 1.48;
  border-radius: 14px;
  resize: vertical;
  background: #221b31e6;
  border: 1px solid #d5bee755;
  box-shadow: inset 0 1px 5px #0f09212b;
  transition: background .2s, border-color .2s;
}
textarea::placeholder { color: #aea4bf; }
textarea:hover { border-color: #dbcaeb82; }
textarea:focus { border-color: var(--gold); background: #251d35; outline: 3px solid #dbb26e17; outline-offset: 0; }
.prompts { display: flex; flex-wrap: wrap; gap: .5rem; margin-top: .7rem; }
.prompts button {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: .36rem;
  min-height: 38px;
  color: #e4d8ec;
  background: #ceb9e30a;
  border-radius: 100px;
  border: 1px solid var(--rule);
  padding: .4rem .82rem;
  font-size: .82rem;
  transition: background .2s, border-color .2s;
}
.prompts button svg { color: var(--gold); }
.prompts button:hover, .prompts button[aria-pressed=true] {
  border-color: #ecc48999;
  background: #f1c99218;
}
.policy, .guest-paid-offer {
  color: var(--subtle);
  font-size: .8rem;
  line-height: 1.55;
  margin-top: .8rem;
}
.subscription-badge, .account-title a, summary, .hint-box button {
  display: inline-flex;
  align-items: center;
  gap: .45rem;
}
.guest-paid-offer { text-align: center; text-wrap: balance; }
.pro-preview { overflow-wrap: anywhere; }
.checkout-draft { display: flex; flex-wrap: wrap; align-items: center; gap: 0 .75rem; }
.checkout-draft button { color: var(--gold); display: inline-flex; gap: .4rem; align-items: center; min-height: 44px; }
.account-title {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: .55rem;
  margin-bottom: .55rem;
}
.account .account-title h1 { margin: 0; font-size: clamp(2rem, 3.65vw, 3.2rem); }
.account-title a {
  margin-left: auto;
  min-height: 44px;
  min-width: 44px;
  justify-content: center;
  font-size: .88rem;
}
.account .home-intro { text-align: left; }
.subscription-badge { font-size: .84rem; }
.subscription-badge.pro-badge {
  gap: .3rem;
  border-radius: 999px;
  color: #ffda9d;
  background: #e8ad6020;
  padding: .2rem .52rem;
  font-size: .75rem;
  font-weight: 600;
}
.account .label-row { justify-content: flex-start; margin: 0 0 .22rem; }
.prompt-toggle {
  display: inline-flex;
  align-items: center;
  gap: .32rem;
  color: var(--gold);
  font-size: .84rem;
  min-height: 44px;
  margin-left: auto;
}
.prompt-toggle[aria-expanded=true] svg { transform: rotate(180deg); }
.account .workspace { gap: .8rem; }
.pending-link { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: .7rem 1rem; border-radius: .75rem; background: #eab97613; border: 1px solid #f3c88433; font-size: .92rem; }
.pending-link small { display: block; color: var(--subtle); font-size: .8rem; margin-top: .2rem; }
.account .composer { margin-top: 0; }
.account textarea {
  min-height: clamp(10rem, 24svh, 14rem);
  padding: .95rem 1rem;
  line-height: 1.55;
}
.subscription-badge { color: #dac5f1; }
a, summary, .hint-box button { color: var(--gold); }
a:hover, summary:hover, .hint-box button:hover { color: #fff0d9; }
summary { cursor: pointer; min-height: 44px; font-size: .9rem; }
summary::-webkit-details-marker { display: none; }
details[open] summary svg { transform: rotate(180deg); }
.learn > div {
  padding: .65rem .5rem;
  text-align: left;
  font-size: .88rem;
  line-height: 1.65;
  color: var(--subtle);
}
.spreads { display: grid; grid-template-columns: 1fr 1fr 1.25fr; gap: .55rem; }
.spread-option {
  display: grid;
  align-content: center;
  gap: .22rem;
  min-height: 4.65rem;
  padding: .6rem .45rem;
  border: 1px solid var(--rule);
  border-radius: 12px;
  background: #ffffff06;
  font-size: .92rem;
  font-weight: 500;
  line-height: 1.35;
}
.spread-option small { font-size: .77rem; color: var(--subtle); }
.spread-option:hover { border-color: #e9c99794; }
.spread-option.active { background: #e1b1781a; border-color: var(--gold); }
.spread-option.active small { color: var(--gold); }
.pro .spreads {
  padding: .25rem;
  border-radius: 14px;
  gap: .15rem;
  background: #0e091c80;
  box-shadow: inset 0 0 0 1px #e6cef921;
}
.pro .spread-option {
  min-height: 44px;
  border-color: transparent;
  border-radius: 10px;
  color: #d3c7e0;
  background: transparent;
  padding: .45rem .15rem;
  font-size: clamp(.8rem, 3.45vw, .93rem);
}
.pro .spread-option:hover { color: var(--ink); background: #ffffff09; }
.pro .spread-option.active {
  color: #ffe1ad;
  background: linear-gradient(120deg, #67496399, #6e503f77);
  border-color: #efbf8780;
  box-shadow: 0 2px 6px #0f081755;
}
.hint-box {
  color: var(--ink);
  padding: .75rem 1rem;
  border-radius: 12px;
  border: 1px solid var(--rule);
  background: #cbc0e109;
  font-size: .9rem;
  line-height: 1.55;
  overflow-wrap: anywhere;
}
.hint-box { margin-top: .7rem; }
.hint-box button { min-height: 42px; margin-right: .9rem; text-align: left; }
.warning { color: #ffc4c4; border-color: #ec919149; }
@media (min-width: 861px) and (max-height: 810px) {
  .home-page { padding: 1.5rem 0; }
  .workspace { gap: .9rem; }
  .home-intro h1 { font-size: clamp(3.5rem, 5.7vw, 4.6rem); margin: .6rem 0 .9rem; }
  .composer { margin-top: .15rem; }
  .art .deck-art { max-width: 32rem; }
}
@media (min-width: 861px) and (max-height: 755px) {
  .home-page { padding: .95rem 0; }
  .workspace { gap: .7rem; }
  .home-intro h1 { font-size: 4.12rem; margin-block: .4rem .8rem; }
  textarea { min-height: 5rem; }
  .guest-paid-offer { margin-top: .55rem; }
}
@media (min-width: 1021px) {
  /* Desktop navigation already shows the status and history link. */
  .account-title .pro-badge, .account-title a { display: none; }
}
@media (max-width: 1080px) and (min-width: 861px) {
  .home-page { grid-template-columns: 1.18fr 1fr; gap: 1rem; width: 92%; }
  .prompts button { padding-inline: .62rem; }
}
@media (max-width: 860px) {
  .home-page {
    display: flex;
    flex-direction: column-reverse;
    width: min(100% - 2rem, 33rem);
    justify-content: center;
    gap: .55rem;
    padding: 1.2rem 0 1.8rem;
    min-height: auto;
  }
  .home-page.account { flex-direction: column; padding-top: clamp(1rem, 3.5svh, 2rem); }
  textarea { resize: none; }
  .account .workspace { gap: .85rem; }
  .account .primary-action { margin-top: .3rem; }
  .account textarea { min-height: clamp(10rem, 26svh, 15rem); }
  .account .deck-art { display: none; }
  .art { width: 100%; }
  .art .deck-art { width: min(66%, 29svh); }
  .art :deep(.open-example) { font-size: .8rem; min-height: 36px; }
  .workspace { gap: .95rem; width: 100%; }
  .home-intro { text-align: center; }
  .eyebrow { justify-content: center; font-size: .66rem; }
  .home-intro h1 {
    font-size: clamp(1.95rem, 8.65vw, 3rem);
    margin: .5rem 0 .75rem;
    letter-spacing: -.04em;
    line-height: 1.1;
  }
  .account .account-title h1 { font-size: clamp(1.7rem, 8vw, 2.45rem); }
  .account-title a { font-size: .82rem; gap: .35rem; }
  .account-title { column-gap: .45rem; }
  .lead { font-size: .94rem; line-height: 1.5; text-wrap: balance; }
  .prompts { gap: .4rem; }
  .prompts button { padding-inline: .6rem; font-size: .78rem; min-height: 40px; }
  .guest-paid-offer { font-size: .77rem; }
  .spread-option { font-size: .82rem; padding-inline: .2rem; }
  .spread-option small { font-size: .72rem; }
}
@media (max-width: 489px) {
  .prompts { display: grid; grid-template-columns: repeat(4, 1fr); gap: .38rem; }
  .prompts button { font-size: .73rem; padding: .35rem .1rem; flex-direction: column; gap: .25rem; border-radius: 10px; }
  .prompts button svg { width: 17px; height: 17px; }
  .composer { margin-top: 0; }
  .policy { font-size: .76rem; margin-top: .55rem; }
  textarea { min-height: 5rem; padding: .75rem; }
}
@media (max-height: 750px) and (max-width: 860px) {
  .home-page { padding-top: .35rem; gap: .35rem; }
  .art .deck-art { width: min(55%, 22svh); }
}
@media (max-width: 350px) {
  .home-page { width: calc(100% - 1.4rem); }
  .spreads { gap: .35rem; }
  .account-title { gap: .35rem; }
  .account-title a span { position: absolute; width: 1px; overflow: hidden; clip-path: inset(50%); }
  .pro .spread-option { font-size: .77rem; }
  .prompts button { font-size: .68rem; }
  .home-intro h1 { font-size: 1.8rem; }
}
@media (max-width: 860px) and (max-height: 700px) {
  .home-page:not(.account) .workspace { gap: .7rem; }
  .home-intro h1 { margin-block: .35rem .5rem; }
  .lead { font-size: .9rem; line-height: 1.4; }
  .art .deck-art { width: min(52%, 20svh); }
}
@media (max-width: 860px) and (max-height: 620px) {
  .home-page:not(.account) .art { display: flex; justify-content: center; align-items: center; gap: .9rem; }
  .home-page:not(.account) .art .deck-art { width: 15svh; margin: 0; }
  .home-page:not(.account) .art :deep(.open-example) { min-height: 44px; }
  .home-intro h1 { margin-block: .2rem .4rem; }
  .lead { font-size: .87rem; }
  textarea { min-height: 4.25rem; padding: .6rem .8rem; }
  .prompts { margin-top: .5rem; }
}

</style>
