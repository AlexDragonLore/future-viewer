<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/useAuthStore'
import { extractApiError } from '@/api/httpClient'
import { extractOneTimeToken } from '@/utils/oneTimeToken'
import { getGuestContinuation } from '@/utils/guestReading'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const token = ref('')
const password = ref('')
const confirm = ref('')
const busy = ref(false)
const error = ref<string | null>(null)

onMounted(() => {
  token.value = extractOneTimeToken(route.hash, route.query.token)
  if (token.value) window.history.replaceState(null, '', route.path)
})

async function submit() {
  if (busy.value) return
  if (!token.value) {
    error.value = 'Ссылка недействительна.'
    return
  }
  if (password.value !== confirm.value) {
    error.value = 'Пароли не совпадают.'
    return
  }
  busy.value = true
  error.value = null
  try {
    await auth.resetPassword(token.value, password.value)
    password.value = confirm.value = ''
    router.replace(getGuestContinuation() ? '/result' : '/')
  } catch (e) {
    const request = e as { response?: { status?: number }; message?: string }
    const status = request.response?.status
    if (status === 401 || status === 404) {
      password.value = confirm.value = token.value = ''
    } else {
      error.value = (status && status >= 500) || request.message === 'Network Error'
        ? 'Не удалось сохранить пароль. Проверь подключение и попробуй снова.'
        : extractApiError(e)
    }
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <main class="reset-page min-h-[65svh] flex items-center justify-center px-4 sm:px-6 py-10">
    <section class="mystic-card p-6 sm:p-8 w-full max-w-md">
      <div class="reset-kicker text-mystic-accent text-xs tracking-[0.4em] mb-2 text-center">Личный кабинет</div>
      <h1 class="font-display text-3xl gold-text text-center mb-6">Новый пароль</h1>

      <div v-if="!token && !busy" role="alert" class="text-center space-y-4">
        <p class="text-sm text-red-300">Ссылка недействительна или истекла.</p>
        <router-link to="/forgot-password" class="underline text-mystic-accent text-sm">
          Запросить новое письмо
        </router-link>
      </div>

      <form v-else class="space-y-4" @submit.prevent="submit">
        <label class="block text-sm" for="new-password">Новый пароль · от 8 до 128 символов</label>
        <input
          id="new-password"
          v-model="password"
          type="password"
          required
          minlength="8" maxlength="128" autocomplete="new-password" :disabled="busy"
          class="w-full bg-black/30 border border-mystic-accent/30 rounded-lg p-3 focus:outline-none focus:border-mystic-accent"
        />
        <label class="block text-sm" for="repeat-password">Повторите пароль</label>
        <input
          id="repeat-password"
          v-model="confirm"
          type="password"
          required
          minlength="8" maxlength="128" autocomplete="new-password" :disabled="busy"
          class="w-full bg-black/30 border border-mystic-accent/30 rounded-lg p-3 focus:outline-none focus:border-mystic-accent"
        />
        <div v-if="error" role="alert" class="text-sm text-red-300">
          <p>{{ error }}</p>
          <RouterLink v-if="password === confirm" to="/forgot-password" class="inline-flex items-center min-h-11 underline text-mystic-accent">Запросить новое письмо</RouterLink>
        </div>
        <button type="submit" class="primary-action" :disabled="busy">
          {{ busy ? 'Сохраняем…' : 'Сохранить пароль' }}
        </button>
      </form>
    </section>
  </main>
</template>

<style scoped>
@media (max-width: 640px) {
  .reset-page {
    align-items: flex-start;
    padding-top: 2.5rem;
  }
  .reset-kicker {
    letter-spacing: 0.14em;
  }
}
</style>
