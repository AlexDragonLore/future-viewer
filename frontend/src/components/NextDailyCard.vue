<script setup lang="ts">
import { computed } from 'vue'
import { CalendarPlus, Sun } from 'lucide-vue-next'
import ReadingWeek from '@/components/ReadingWeek.vue'
import { questionForDay } from '@/composables/useReadingDay'
import { morningAfter, cardCalendar } from '@/utils/cardCalendar'

const props = defineProps<{ reset: Date, included?: boolean }>()
const resetLabel = computed(() => format(props.reset))
const morning = computed(() => morningAfter(props.reset))
const href = computed(() => 'data:text/calendar;charset=utf-8,' + encodeURIComponent(cardCalendar(morning.value)))

function format(date: Date) {
  return date.toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
}
</script>

<template>
  <section class="next-card" data-testid="next-free">
    <Sun :size="23" aria-hidden="true" />
    <div class="next-content">
      <h2>{{ included ? 'Вопрос следующего дня' : 'Следующая карта дня' }}</h2>
      <p class="tomorrow">«{{ questionForDay(reset) }}»</p>
      <p v-if="!included">Бесплатный расклад на одну карту откроется {{ resetLabel }} по твоему времени.</p>
      <details>
        <summary><CalendarPlus :size="16" aria-hidden="true" /> Добавить в календарь</summary>
        <p>Одно событие «Пять минут для себя» на {{ format(morning) }}. Открой файл в календаре, чтобы сохранить или изменить время.</p>
        <a :href="href" download="card-of-the-day.ics">Скачать событие (.ics)</a>
      </details>
      <ReadingWeek :reset="reset" link />
    </div>
  </section>
</template>

<style scoped>
.next-card {
  display: flex;
  gap: .85rem;
  padding: 1.15rem 1.25rem .7rem;
  border-radius: 16px;
  border: 1px solid #efbd8838;
  background: linear-gradient(110deg, #edb8770f, #bd8ffc0d);
  text-align: left;
}
.next-card > svg { flex-shrink: 0; color: var(--gold); margin-top: .13rem; }
.next-content { flex: 1; }
.next-content .week { border-top: 1px solid var(--rule); padding: .3rem 0 .45rem; margin: .25rem 0 0; }
.next-content .tomorrow { color: var(--ink); font-size: .97rem; }
h2 { font-size: 1.35rem; line-height: 1.3; }
p { font-size: .88rem; line-height: 1.55; margin: .35rem 0 0; color: var(--subtle); }
summary, a { color: var(--gold); display: inline-flex; gap: .5rem; align-items: center; min-height: 44px; cursor: pointer; font-size: .86rem; }
summary::-webkit-details-marker { display: none; }
summary:hover, a:hover { color: var(--ink); }
a { text-decoration: underline; text-underline-offset: .22em; }
@media (max-width: 400px) {
  .next-card { padding: .9rem .9rem .5rem; gap: .65rem; }
  .next-card > svg { width: 18px; }
  h2 { font-size: 1.2rem; }
}
</style>
