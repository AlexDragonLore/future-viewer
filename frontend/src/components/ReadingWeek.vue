<script setup lang="ts">
import { computed } from 'vue'
import { Star } from 'lucide-vue-next'
import { useAuthStore } from '@/stores/useAuthStore'

const props = defineProps<{ reset: Date, link?: boolean }>()
const auth = useAuthStore()
const activeDays = computed(() => new Set(auth.subscription?.recentReadingDays))
const days = computed(() => Array.from({ length: 7 }, (_, index) => {
  const date = new Date(props.reset)
  date.setUTCDate(date.getUTCDate() - 7 + index)
  const iso = date.toISOString().slice(0, 10)
  const label = date.toLocaleDateString('ru-RU', { timeZone: 'UTC', day: 'numeric', month: 'long' })
  return { iso, number: date.getUTCDate(), label, active: activeDays.value.has(iso) }
}))
</script>

<template>
  <div v-if="activeDays.size" class="week" data-testid="reading-week">
    <div class="caption">
      <span>Последние 7 дней · UTC</span>
      <RouterLink v-if="link" to="/achievements">Достижения</RouterLink>
    </div>
    <ol aria-label="Дни с раскладами">
      <li v-for="day in days" :key="day.iso" :class="{ active: day.active }">
        <time :datetime="day.iso" :aria-label="day.label + (day.active ? ', был расклад' : ', без расклада')">
          <span><Star v-if="day.active" :size="14" fill="currentColor" aria-hidden="true" /></span>
          {{ day.number }}
        </time>
      </li>
    </ol>
  </div>
</template>

<style scoped>
.week { max-width: 26rem; margin-inline: auto; font-size: .79rem; color: var(--subtle); }
.caption { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .3rem; }
a { color: var(--gold); padding-block: .4rem; text-decoration: underline; text-underline-offset: .2em; }
ol { display: flex; justify-content: space-between; margin-top: .5rem; }
time { display: grid; justify-items: center; gap: .22rem; font-variant-numeric: tabular-nums; }
time span { display: grid; place-items: center; width: clamp(1.38rem, 7vw, 1.8rem); aspect-ratio: 1; border-radius: 50%; border: 1px solid #d5bad24f; }
.active { color: var(--gold); }
.active time span { background: #e4b46e21; border-color: #efc69190; }
</style>
