<script setup lang="ts">
import { ref } from 'vue'
import { useAuthStore } from '@/stores/useAuthStore'
import { extractApiError } from '@/api/httpClient'

const auth = useAuthStore()

const email = ref('')
const busy = ref(false)
const error = ref<string | null>(null)
const sent = ref(false)

async function submit() {
  if (busy.value || sent.value) return
  email.value = email.value.trim()
  busy.value = true
  error.value = null
  try {
    await auth.forgotPassword(email.value)
    sent.value = true
  } catch (e) {
    error.value = extractApiError(e)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <main class="forgot-page min-h-[65svh] flex items-center justify-center px-4 sm:px-6 py-10">
    <section class="mystic-card p-6 sm:p-8 w-full max-w-md">
      <div class="forgot-kicker text-mystic-accent text-xs tracking-[0.4em] mb-2 text-center">Личный кабинет</div>
      <h1 class="font-display text-3xl gold-text text-center mb-6">Забыли пароль?</h1>

      <div v-if="sent" role="status" class="text-center space-y-4">
        <p class="text-sm text-mystic-accent">
          Если на этот адрес зарегистрирован аккаунт, мы отправили письмо. Ссылка действует один час. Проверьте также папку «Спам».
        </p>
        <router-link to="/auth" class="underline text-mystic-accent text-sm">
          Вернуться ко входу
        </router-link>
      </div>

      <form v-else class="space-y-4" @submit.prevent="submit">
        <p class="text-sm text-mystic-silver/90">
          Укажите адрес, с которым регистрировались. На него придёт ссылка для восстановления пароля.
        </p>
        <label class="block text-sm" for="recovery-email">Электронная почта</label>
        <input
          id="recovery-email"
          maxlength="256" autocapitalize="none" spellcheck="false" :disabled="busy"
          v-model="email"
          type="email"
          placeholder="name@example.com"
          autocomplete="email"
          required
          class="w-full bg-black/30 border border-mystic-accent/30 rounded-lg p-3 focus:outline-none focus:border-mystic-accent"
        />
        <div v-if="error" role="alert" class="text-sm text-red-300">{{ error }}</div>
        <button type="submit" class="primary-action" :disabled="busy">
          {{ busy ? 'Отправляем…' : 'Отправить письмо' }}
        </button>
        <div class="text-center text-sm text-mystic-silver/90">
          <router-link to="/auth" class="underline hover:text-mystic-accent">
            Вернуться ко входу
          </router-link>
        </div>
      </form>
    </section>
  </main>
</template>

<style scoped>
@media (max-width: 640px) {
  .forgot-page {
    align-items: flex-start;
    padding-top: 2.5rem;
  }
  .forgot-kicker {
    letter-spacing: 0.14em;
  }
  p {
    overflow-wrap: anywhere;
  }
}
</style>
