import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useAuthStore } from '@/stores/useAuthStore'

// SubscriptionService counts calendar days in UTC. Display the boundary in the
// reader's time zone, and ask the server for access again when a new day starts.
const dayLength = 86_400_000
const dayQuestions = [
  'На что мне сегодня стоит обратить внимание?',
  'Что поможет мне провести этот день спокойнее?',
  'Какой маленький шаг приблизит меня к важной цели?',
  'Что сегодня можно сделать по-другому?',
  'Какой разговор мне давно пора начать?',
  'На что сегодня стоит оставить больше времени?',
  'Что из недавнего опыта пригодится мне сегодня?',
  'В чём я могу сегодня проявить больше смелости?',
  'Какую возможность я пока не замечаю?',
  'Что поможет мне сегодня найти общий язык с близкими?',
  'От чего мне стоит отдохнуть сегодня?',
  'Что поможет мне не отложить важное дело?',
  'Чему я могу порадоваться уже сегодня?',
  'Где сегодня мне пригодится терпение?',
]

export function questionForDay(date: Date) {
  return dayQuestions[Math.floor(date.getTime() / dayLength) % dayQuestions.length]
}

export function useReadingDay() {
  const auth = useAuthStore()
  const day = ref(Math.floor(Date.now() / dayLength))
  const nextReset = ref(new Date((day.value + 1) * dayLength))
  const dailyQuestion = computed(() => questionForDay(new Date(day.value * dayLength)))
  let timer: ReturnType<typeof setTimeout>

  function sync() {
    clearTimeout(timer)
    const now = Date.now()
    const crossed = now >= nextReset.value.getTime()
    day.value = Math.floor(now / dayLength)
    // A cached response can still contain yesterday's boundary after the tab wakes.
    const serverReset = Date.parse(auth.subscription?.dailyResetAt ?? '')
    const reset = serverReset > now && serverReset <= now + dayLength
      ? serverReset : (day.value + 1) * dayLength
    nextReset.value = new Date(reset)
    timer = setTimeout(sync, reset - now + 500)
    if (crossed && auth.isAuthenticated) void auth.refreshSubscription()
  }

  watch(() => auth.subscription?.dailyResetAt, sync)
  onMounted(() => {
    sync()
    document.addEventListener('visibilitychange', sync)
  })
  onUnmounted(() => {
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', sync)
  })
  return { dailyQuestion, nextReset }
}
