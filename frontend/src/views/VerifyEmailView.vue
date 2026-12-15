<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/useAuthStore'
import { extractApiError } from '@/api/httpClient'
import { extractOneTimeToken } from '@/utils/oneTimeToken'
import { getGuestContinuation, getUnlockedGuestReading } from '@/utils/guestReading'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const status = ref<'pending' | 'ok' | 'error'>('pending')
const message = ref<string | null>(null)
const canRetry = ref(false)
const hasResult = ref(false)

let token = ''
let active = true
let redirect: ReturnType<typeof setTimeout> | undefined
onBeforeUnmount(() => {
  active = false
  token = ''
  clearTimeout(redirect)
})

function invalidLink() {
  token = ''
  canRetry.value = false
  status.value = 'error'
  message.value = 'Эта ссылка уже использована или устарела.'
  hasResult.value = auth.isAuthenticated && Boolean(getUnlockedGuestReading(auth.userId))
}

async function verify() {
  if (!token) return invalidLink()
  canRetry.value = false
  status.value = 'pending'
  try {
    await auth.verifyEmail(token)
    if (!active) return
    token = ''
    status.value = 'ok'
    message.value = getGuestContinuation() || getUnlockedGuestReading(auth.userId)
      ? 'Почта подтверждена. Открываю твой расклад…' : 'Почта подтверждена. Открываю сайт…'
    redirect = setTimeout(() => router.replace(getGuestContinuation() || getUnlockedGuestReading(auth.userId) ? '/result' : '/'), 600)
  } catch (e) {
    if (!active) return
    const code = (e as { response?: { status?: number } }).response?.status
    if (code && code !== 429 && code < 500) return invalidLink()
    status.value = 'error'
    canRetry.value = true
    message.value = code === 429
      ? extractApiError(e, 'Подожди немного и попробуй снова.')
      : 'Не удалось проверить ссылку. Проверь подключение и попробуй снова.'
  }
}

onMounted(() => {
  token = extractOneTimeToken(route.hash, route.query.token)
  if (token) window.history.replaceState(null, '', route.path)
  void verify()
})
</script>

<template>
  <main class="verify-page min-h-[65svh] flex items-center justify-center px-4 sm:px-6 py-10">
    <section aria-live="polite" class="mystic-card p-6 sm:p-8 w-full max-w-md text-center">
      <div class="verify-kicker text-mystic-accent text-xs tracking-[0.4em] mb-2">ЛИЧНЫЙ КАБИНЕТ</div>
      <h1 class="font-display text-3xl gold-text mb-6">Подтверждение почты</h1>
      <p v-if="status === 'pending'" class="text-sm text-mystic-silver/70">Проверяем ссылку…</p>
      <p v-else-if="status === 'ok'" class="text-sm text-mystic-accent">{{ message }}</p>
      <div v-else class="space-y-4">
        <p class="text-sm text-red-300">{{ message }}</p>
        <button v-if="canRetry" class="primary-action" type="button" @click="verify">Повторить подтверждение</button>
        <RouterLink v-else-if="hasResult" class="primary-action" to="/result">Вернуться к раскладу</RouterLink>
        <RouterLink v-else-if="auth.isAuthenticated" class="primary-action" to="/history">Открыть историю</RouterLink>
        <template v-else>
          <p class="text-sm text-mystic-silver/90">Войди с почтой и паролем. Если почта ещё не подтверждена, на экране входа можно запросить новое письмо.</p>
          <RouterLink class="primary-action" to="/auth">Вернуться ко входу</RouterLink>
        </template>
      </div>
    </section>
  </main>
</template>

<style scoped>
@media (max-width: 640px) {
  .verify-page {
    align-items: flex-start;
    padding-top: 2.5rem;
  }
  .verify-kicker {
    letter-spacing: 0.14em;
  }
  h1 {
    font-size: 1.9rem;
    line-height: 1.15;
  }
}
</style>
