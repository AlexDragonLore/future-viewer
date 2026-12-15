<script setup lang="ts">
import axios from 'axios'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { Eye, EyeOff, MailCheck, Sparkles } from 'lucide-vue-next'
import { useRouter, useRoute } from 'vue-router'
import { useAuthStore } from '@/stores/useAuthStore'
import { extractApiError } from '@/api/httpClient'
import { legalDocumentVersions, loadLegalDocuments } from '@/content/legal'
import { trackGoal } from '@/analytics/metrika'
import type { RegisterPayload } from '@/types'
import { getGuestContinuation, getUnlockedGuestReading } from '@/utils/guestReading'

const auth = useAuthStore()
const router = useRouter()
const route = useRoute()

const mode = ref<'login' | 'register'>(route.query.mode === 'register' ? 'register' : 'login')
const preview = ref(getGuestContinuation())
const continuesReading = computed(() => Boolean(preview.value))
const previewUntil = computed(() => preview.value && new Date(preview.value.expiresAt)
  .toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }))
watch(mode, (value) => {
  if (value === 'register') trackGoal('registration_started')
}, { immediate: true })

function destination() {
  if (getGuestContinuation() || getUnlockedGuestReading(auth.userId)) return '/result'
  const redirect = route.query.redirect
  return typeof redirect === 'string' && redirect.startsWith('/') && !redirect.startsWith('//') ? redirect : '/'
}
// Email verification may finish in a second tab and reload this registration tab.
if (auth.isAuthenticated) {
  void router.replace(destination())
}
const email = ref('')
const password = ref('')
const error = ref<string | null>(null)
const errorHint = ref<string | null>(null)
const busy = ref(false)
const info = ref<string | null>(route.query.accountDeletion === 'requested'
  ? 'Запрос на удаление аккаунта принят. Вход заблокирован, сеанс завершён. По вопросам выполнения запроса обратитесь к оператору через раздел «Права и обращения».'
  : null)
const needsVerification = ref(false)
const showPassword = ref(false)
const confirmedAddress = ref('')
const title = ref<HTMLElement>()
const emailField = ref<HTMLInputElement>()
const remaining = ref(0)
let nextSend = 0
let lastAddress = ''
let timer: ReturnType<typeof setInterval> | undefined

function updateCooldown() {
  remaining.value = email.value.toLowerCase() === lastAddress
    ? Math.max(0, Math.ceil((nextSend - Date.now()) / 1000))
    : 0
  if (!remaining.value) clearInterval(timer)
}

function startCooldown() {
  lastAddress = email.value.toLowerCase()
  nextSend = Date.now() + 60_000
  resumeCooldown()
}

function resumeCooldown() {
  clearInterval(timer)
  updateCooldown()
  if (remaining.value) timer = setInterval(updateCooldown, 1000)
}

onBeforeUnmount(() => clearInterval(timer))

function changeMode(value: 'login' | 'register') {
  mode.value = value
  confirmedAddress.value = ''
  needsVerification.value = false
  personalDataConsentAccepted.value = false
  showPassword.value = false
  password.value = ''
  info.value = error.value = errorHint.value = null
  void nextTick(() => emailField.value?.focus())
}

function changeEmail() {
  if (!needsVerification.value) return
  needsVerification.value = false
  info.value = error.value = errorHint.value = null
}

const resendBusy = ref(false)
const personalDataConsentAccepted = ref(false)

const registrationReady = computed(() => personalDataConsentAccepted.value)

function getAuthError(e: unknown) {
  if (axios.isAxiosError(e)) {
    const status = e.response?.status
    const data = e.response?.data as { error?: string; message?: string } | undefined
    if (!e.response || e.message === 'Network Error') {
      return {
        message: 'Не удалось связаться с сервисом.',
        hint: 'Проверьте подключение к интернету и попробуйте ещё раз через несколько минут.',
      }
    }
    if (status === 401 || data?.error === 'unauthorized' || data?.message === 'Invalid credentials') {
      return { message: 'Неверный email или пароль', hint: 'Проверь почту и пароль или восстанови доступ.' }
    }
    if (status === 403 && data?.error === 'email_not_verified') {
      return { message: 'Подтверди почту, чтобы войти.', hint: 'Можно отправить письмо повторно.' }
    }
    if (status === 409 && data?.error === 'conflict') {
      return { message: 'Аккаунт с такой почтой уже существует.', hint: 'Переключись на вход и войди с этим email.' }
    }
  }
  return { message: extractApiError(e), hint: 'Проверь данные и попробуй ещё раз.' }
}

async function submit() {
  if (busy.value || resendBusy.value || confirmedAddress.value) return
  email.value = email.value.trim()
  error.value = null
  errorHint.value = null
  info.value = null
  needsVerification.value = false
  busy.value = true
  try {
    if (mode.value === 'login') {
      await auth.login(email.value, password.value)
      router.replace(destination())
    } else {
      if (!registrationReady.value) {
        error.value = 'Для регистрации нужно дать согласие на обработку персональных данных.'
        return
      }
      await loadLegalDocuments()
      preview.value = getGuestContinuation()
      const payload: RegisterPayload = {
        email: email.value,
        password: password.value,
        ...(preview.value ? { guestReadingTicket: preview.value.ticket } : {}),
        offerAccepted: true,
        privacyAcknowledged: true,
        personalDataConsentAccepted: true,
        ageConfirmed18: true,
        documentVersions: {
          offer: legalDocumentVersions.offer,
          privacy: legalDocumentVersions.privacy,
          personalDataConsent: legalDocumentVersions.personalDataConsent,
          marketingConsent: legalDocumentVersions.marketingConsent,
          cookies: legalDocumentVersions.cookies,
        },
        optionalConsents: { personalization: false, marketing: false, analytics: false },
        collectionSource: 'registration',
      }
      const result = await auth.register(payload)
      if (result.verificationRequired) {
        password.value = ''
        showPassword.value = false
        confirmedAddress.value = result.email
        needsVerification.value = true
        startCooldown()
        await nextTick()
        title.value?.focus()
      } else {
        await auth.login(email.value, password.value)
        router.replace(destination())
      }
    }
  } catch (e) {
    const authError = getAuthError(e)
    error.value = authError.message
    errorHint.value = authError.hint
    if (axios.isAxiosError(e) && e.response?.status === 403 && e.response?.data?.error === 'email_not_verified') {
      needsVerification.value = true
      resumeCooldown()
    }
  } finally {
    busy.value = false
  }
}

async function resendVerification() {
  if (busy.value || resendBusy.value || !needsVerification.value || remaining.value) return
  error.value = null
  errorHint.value = null
  info.value = null
  resendBusy.value = true
  try {
    await auth.resendVerification(email.value)
    startCooldown()
    info.value = 'Запрос отправлен. Проверь почту и папку «Спам».'
  } catch (e) {
    const authError = getAuthError(e)
    error.value = authError.message
    errorHint.value = authError.hint
  } finally {
    resendBusy.value = false
  }
}
</script>

<template>
  <main class="auth-page">
    <section class="mystic-card auth-panel" aria-labelledby="auth-title">
      <div class="eyebrow">
        <MailCheck v-if="confirmedAddress" :size="19" aria-hidden="true" />
        <Sparkles v-else :size="16" aria-hidden="true" />
        {{ confirmedAddress ? 'Последний шаг' : continuesReading ? 'Продолжить расклад' : 'Личный кабинет' }}
      </div>
      <h1 id="auth-title" ref="title" tabindex="-1">
        {{ confirmedAddress ? 'Проверь почту' : mode === 'login' ? 'Войти' : 'Регистрация' }}
      </h1>

      <template v-if="confirmedAddress">
        <p class="sent" role="status">{{ confirmedAddress }}</p>
        <p class="explanation">Подтверди почту по ссылке из письма.{{ continuesReading ? ' Затем бесплатно откроется полное толкование твоего расклада.' : ' Ссылка действует 24 часа.' }}</p>
        <p v-if="continuesReading" class="explanation">
          Можно открыть письмо на другом устройстве. Твои карты ждут до {{ previewUntil }}.
        </p>
        <p class="explanation">Письма нет? Проверь адрес и папку «Спам». <span>Если адрес уже подтверждён, просто войди.</span></p>
      </template>

      <form v-else :aria-busy="busy" @submit.prevent="submit">
        <p v-if="continuesReading" class="explanation" data-testid="auth-continue-reading">
          {{ mode === 'register'
            ? 'Подтверди почту, чтобы дочитать толкование бесплатно. Расклад сохранится в новом аккаунте. Проверь адрес перед отправкой.'
            : 'Войди, чтобы вернуться к своим картам и проверить доступ к полному толкованию.' }}
        </p>
        <div>
          <label for="auth-email">Электронная почта</label>
          <input id="auth-email" ref="emailField" v-model="email" type="email" autocomplete="email" maxlength="256"
            autocapitalize="none" spellcheck="false" placeholder="name@example.com" required
            :disabled="busy || resendBusy" @input="changeEmail" />
        </div>
        <div>
          <div class="field-label">
            <label for="auth-password">Пароль</label>
            <span v-if="mode === 'register'" id="password-hint">От 8 символов</span>
            <RouterLink v-else to="/forgot-password">Забыли пароль?</RouterLink>
          </div>
          <div class="password">
            <input id="auth-password" v-model="password" :type="showPassword ? 'text' : 'password'"
              :autocomplete="mode === 'register' ? 'new-password' : 'current-password'" required minlength="8" maxlength="128"
              :aria-describedby="mode === 'register' ? 'password-hint' : undefined" :disabled="busy || resendBusy" />
            <button type="button" :aria-label="showPassword ? 'Скрыть пароль' : 'Показать пароль'" @click="showPassword = !showPassword">
              <component :is="showPassword ? EyeOff : Eye" :size="19" aria-hidden="true" />
            </button>
          </div>
        </div>
        <template v-if="mode === 'register'">
          <label class="registration-consent" data-testid="registration-consents">
            <input v-model="personalDataConsentAccepted" type="checkbox" required :disabled="busy" data-testid="personal-data-consent-acceptance" />
            <span>Даю <RouterLink to="/legal/personal-data-consent" target="_blank" rel="noopener">согласие на обработку персональных данных</RouterLink>.</span>
          </label>
          <p class="registration-terms" data-testid="registration-terms">
            Нажимая «Создать», принимаю <RouterLink to="/legal/offer" target="_blank" rel="noopener">оферту</RouterLink>, подтверждаю ознакомление с
            <RouterLink to="/legal/privacy" target="_blank" rel="noopener">политикой конфиденциальности</RouterLink> и возраст 18+.
          </p>
        </template>
        <button type="submit" class="primary-action" :disabled="busy || resendBusy || (mode === 'register' && !registrationReady)">
          {{ busy ? 'Подожди…' : mode === 'login' ? 'Войти' : 'Создать' }}
        </button>
      </form>

      <div v-if="error" class="auth-error" role="alert">
        <p>{{ error }}</p>
        <p v-if="errorHint">{{ errorHint }}</p>
      </div>
      <p v-if="info" role="status" class="info">{{ info }}</p>
      <button v-if="needsVerification" type="button" class="glow-button w-full"
        :disabled="resendBusy || busy || remaining > 0" @click="resendVerification">
        {{ resendBusy ? 'Отправляем…' : remaining ? 'Повторить отправку через ' + remaining + ' с' : 'Отправить письмо повторно' }}
      </button>
      <div class="auth-secondary-actions">
        <button v-if="confirmedAddress" type="button" class="auth-secondary-action" :disabled="resendBusy" @click="changeMode('register')">
          Изменить почту
        </button>
        <button type="button" class="auth-secondary-action" :disabled="busy || resendBusy"
          @click="changeMode(mode === 'login' ? 'register' : 'login')">
          {{ mode === 'login' ? 'Создать аккаунт' : confirmedAddress ? 'Войти' : 'У меня уже есть аккаунт' }}
        </button>
      </div>
    </section>
  </main>
</template>

<style scoped>
.auth-page { display: grid; place-items: center; padding: clamp(1.25rem, 6vh, 4rem) 1rem; }
.auth-panel { width: min(100%, 28rem); padding: clamp(1.15rem, 5vw, 2rem); overflow-wrap: anywhere; }
.eyebrow { justify-content: center; }
h1 { margin: .5rem 0 1.3rem; text-align: center; font-size: clamp(2rem, 6vw, 2.45rem); line-height: 1.15; outline: 0; }
.sent, .explanation { margin-bottom: 1rem; text-align: center; }
.explanation, .info { color: var(--subtle); font-size: .91rem; line-height: 1.55; }
form { display: grid; gap: 1rem; }
form .explanation { margin: -.25rem 0 .25rem; }
label, .field-label { font-size: .9rem; }
.field-label, .auth-secondary-actions { display: flex; align-items: center; gap: .75rem; justify-content: space-between; }
.field-label span, .field-label a { font-size: .8rem; color: var(--subtle); }
input:not([type=checkbox]) {
  width: 100%; background: #100d1c9c; border: 1px solid #bba8da61; border-radius: .7rem;
  font-size: 1rem; color: var(--ink); margin-top: .4rem; padding: .7rem .85rem;
}
.password { position: relative; }
.password input:not([type=checkbox]) { padding-right: 3rem; }
.password button { display: grid; place-items: center; position: absolute; right: 0; top: .4rem; bottom: 0; width: 3rem; color: var(--subtle); }
.registration-consent { display: flex; gap: .65rem; font-size: .85rem; cursor: pointer; }
.registration-consent input { flex: 0 0 auto; width: 1.15rem; height: 1.15rem; margin-top: .12rem; accent-color: var(--gold); }
.registration-terms { color: var(--subtle); font-size: .79rem; line-height: 1.55; }
a, .auth-secondary-action { color: var(--gold); text-decoration: underline; text-underline-offset: .2em; }
.auth-secondary-actions { justify-content: center; flex-wrap: wrap; margin-top: .7rem; }
.auth-secondary-action { font-size: .9rem; min-height: 44px; padding: 0 .35rem; }
.auth-error, .info { margin: .9rem 0; font-size: .86rem; }
.auth-error { border: 1px solid #f8717159; border-radius: .75rem; background: #7f1d1d29; padding: .75rem .85rem; color: #ffbeb9; }
.auth-error p + p { margin-top: .35rem; color: var(--ink); }
@media (max-width: 400px) {
  .auth-page { padding: .9rem .75rem; }
  form { gap: .8rem; }
  h1 { margin-bottom: 1rem; }
}
</style>
