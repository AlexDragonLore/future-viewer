<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/useAuthStore'
import { paymentApi } from '@/api/paymentApi'
import { getPendingPayment, clearPendingPayment } from '@/utils/pendingPayment'
import { trackGoalOnce } from '@/analytics/metrika'
import { getGuestContinuation } from '@/utils/guestReading'

const router = useRouter()
const auth = useAuthStore()
const refreshing = ref(false)
const failed = ref(false)
const checkFailed = ref(false)
const canCheck = ref(false)
const orderPaid = ref<boolean | null>(null)

onMounted(checkStatus)

async function checkStatus() {
  if (refreshing.value || failed.value) return
  refreshing.value = true
  checkFailed.value = false
  canCheck.value = false
  if (auth.isAuthenticated) {
    const paymentId = getPendingPayment(auth.userId)
    if (paymentId) {
      orderPaid.value = false
      try {
        const payment = await paymentApi.status(paymentId)
        if (payment.paid) {
          orderPaid.value = true
          trackGoalOnce('payment_completed', paymentId)
        } else if (['canceled', 'failed'].includes(payment.status)) {
          failed.value = true
          clearPendingPayment()
        } else canCheck.value = true
      } catch {
        checkFailed.value = true
        canCheck.value = true
      }
    }
    await auth.refreshSubscription({ force: true })
  }
  refreshing.value = false
}

const activated = computed(() => orderPaid.value ?? auth.isSubscribed)
const continueGuestReading = computed(() => activated.value && Boolean(getGuestContinuation()))

function goHome() {
  if (orderPaid.value) clearPendingPayment()
  router.replace(continueGuestReading.value ? '/result' : '/')
}
</script>

<template>
  <main class="payment-page min-h-[65svh] flex items-center justify-center px-4 sm:px-6 py-10">
    <section aria-live="polite" class="mystic-card p-6 sm:p-8 w-full max-w-md text-center">
      <div class="payment-kicker text-mystic-accent text-xs tracking-[0.4em] mb-3">✦ ПЛАТЁЖ ✦</div>

      <template v-if="refreshing">
        <h1 class="font-display text-3xl gold-text mb-4">Проверяем оплату…</h1>
        <p class="text-mystic-silver/70">Секунду, обновляем статус.</p>
      </template>

      <template v-else-if="activated">
        <h1 class="font-display text-3xl gold-text mb-4">Доступ активен</h1>
        <p class="text-mystic-silver/70 mb-6">
          Спасибо! Теперь тебе доступны все расклады без ограничений.
        </p>
        <button class="glow-button w-full" @click="goHome">{{ continueGuestReading ? 'Продолжить мой расклад' : 'К раскладам' }}</button>
      </template>

      <template v-else>
        <h1 class="font-display text-3xl gold-text mb-4">
          {{ failed ? 'Платёж не завершён' : checkFailed ? 'Не удалось проверить оплату' : canCheck ? 'Платёж в обработке' : 'Оплата не подтверждена' }}
        </h1>
        <p v-if="failed" class="text-mystic-silver/80 mb-6">Платёж отменён или отклонён. Условия доступа не изменились.</p>
        <p v-else-if="canCheck" class="text-mystic-silver/80 mb-6">
          {{ checkFailed ? 'Проверь подключение к интернету и попробуй ещё раз.' : 'Доступ откроется сразу после подтверждения платежа.' }}
          Повторно платить не нужно.
        </p>
        <p v-else class="text-mystic-silver/80 mb-6">
          Открой сайт в том же браузере и аккаунте, где была начата оплата. Проверь доступ в профиле.
        </p>
        <button v-if="canCheck" class="primary-action mb-3" @click="checkStatus">Проверить оплату</button>
        <button class="glow-button w-full" @click="goHome">На главную</button>
      </template>
    </section>
  </main>
</template>

<style scoped>
@media (max-width: 640px) {
  .payment-page {
    align-items: flex-start;
    padding-top: 2.5rem;
  }
  .payment-kicker {
    letter-spacing: 0.14em;
  }
  h1 {
    font-size: 1.9rem;
    line-height: 1.15;
  }
}
</style>
