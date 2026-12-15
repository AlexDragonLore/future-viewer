<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { ReadingRetentionDay } from '@/types/admin'

const props = defineProps<{ rows: ReadingRetentionDay[], from: string, through: string }>()
const start = ref(props.from)
const end = ref(props.through)
const fullWindow = computed(() => start.value === props.from && end.value === props.through)
const valid = computed(() => start.value >= props.from && end.value <= props.through && start.value <= end.value)
const filtered = computed(() => props.rows.filter(row => row.date >= start.value && row.date <= end.value))

function reset() {
  start.value = props.from
  end.value = props.through
}
watch(() => [props.from, props.through], reset)

const days = [
  { code: 'D1', name: 'На следующий день', key: 'returnedD1' },
  { code: 'D7', name: 'На седьмой день', key: 'returnedD7' },
] as const

const totals = computed(() => days.map(day => {
  let eligible = 0
  let returned = 0
  for (const row of filtered.value) {
    const count = row[day.key]
    if (count == null) continue
    eligible += row.started
    returned += count
  }
  return { ...day, eligible, returned }
}))

const percent = new Intl.NumberFormat('ru-RU', { style: 'percent', maximumFractionDigits: 1 })
function showDate(value: string) {
  return value.split('-').reverse().join('.')
}
</script>

<template>
  <section class="retention mystic-card" aria-labelledby="retention-heading" data-testid="retention">
    <h3 id="retention-heading">Возвращаются за раскладом</h3>
    <p>Выбери даты первого расклада. Для каждого аккаунта учитывается один возврат в указанный день по UTC.
      Гости без аккаунта и администраторы исключены.</p>
    <div class="filters">
      <label>С <input v-model="start" type="date" :min="from" :max="through" required /></label>
      <label>По <input v-model="end" type="date" :min="from" :max="through" required /></label>
      <button type="button" class="glow-button" :disabled="fullWindow" @click="reset">Все 28 дней</button>
    </div>
    <p v-if="!valid" role="alert">Укажи даты по порядку в пределах {{ showDate(from) }} – {{ showDate(through) }}.</p>
    <p v-else-if="!filtered.length" role="status">За эти даты нет первых раскладов.</p>
    <template v-else>
      <div class="measures" aria-live="polite">
        <div v-for="day in totals" :key="day.code" :data-testid="'retention-' + day.code">
          <h4>{{ day.code }} · {{ day.name }}</h4>
          <template v-if="day.eligible">
            <strong>{{ percent.format(day.returned / day.eligible) }}</strong>
            <span>Вернулись {{ day.returned }} из {{ day.eligible }}</span>
          </template>
          <p v-else>Ещё рано считать</p>
        </div>
      </div>
      <p>Учитываются только полностью прошедшие дни. Прочерк означает, что день возврата ещё не закончился.</p>
      <details>
        <summary>По датам первого расклада</summary>
        <table>
          <caption class="sr-only">Число аккаунтов, впервые сделавших расклад и вернувшихся за следующим</caption>
          <thead><tr><th scope="col">Дата</th><th scope="col">Начали</th><th scope="col">D1</th><th scope="col">D7</th></tr></thead>
          <tbody>
            <tr v-for="row in filtered" :key="row.date">
              <th scope="row">{{ showDate(row.date) }}</th>
              <td>{{ row.started }}</td>
              <td v-for="day in days" :key="day.key">{{ row[day.key] ?? '—' }}</td>
            </tr>
          </tbody>
        </table>
      </details>
    </template>
  </section>
</template>

<style scoped>
.retention { padding: clamp(1rem, 3vw, 1.6rem); font-variant-numeric: tabular-nums; }
h3 { font-size: clamp(1.45rem, 4vw, 1.8rem); margin-bottom: .4rem; }
p, span, label { color: var(--subtle); font-size: .88rem; line-height: 1.55; }
.filters { display: flex; flex-wrap: wrap; gap: .75rem; align-items: flex-end; margin: 1.2rem 0; }
input { background: #100d1c91; border: 1px solid var(--rule); border-radius: .6rem; padding: 0 .75rem; min-height: 46px; color: var(--ink); margin-left: .3rem; }
.measures { display: grid; gap: 1rem; grid-template-columns: repeat(2, 1fr); margin: .75rem 0; }
.measures > div { background: #120e213d; border: 1px solid var(--rule); border-radius: .85rem; padding: 1rem; }
h4 { font-size: .95rem; }
strong { display: inline-block; font-size: 2rem; margin-right: .9rem; color: var(--gold); }
summary { color: var(--gold); cursor: pointer; margin-top: .5rem; padding: .7rem 0; font-size: .93rem; }
table { width: 100%; font-size: .85rem; }
th, td { padding: .6rem .25rem; border-top: 1px solid var(--rule); text-align: right; }
th:first-child { text-align: left; }
tbody th { font-weight: 400; }
@media (max-width: 610px) {
  .measures { grid-template-columns: 1fr; }
  .filters label { width: 100%; display: flex; align-items: center; justify-content: space-between; }
  input { width: 80%; font-size: 1rem; }
}
</style>
