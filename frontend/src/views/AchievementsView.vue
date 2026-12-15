<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { Trophy } from 'lucide-vue-next'
import { useAchievementStore } from '@/stores/useAchievementStore'
import { useReadingDay } from '@/composables/useReadingDay'
import ReadingWeek from '@/components/ReadingWeek.vue'
import AchievementCard from '@/components/AchievementCard.vue'

const store = useAchievementStore()
const { nextReset } = useReadingDay()
const unlockedCount = computed(() => store.items.filter(a => a.unlockedAt != null).length)
onMounted(() => store.loadMine())
</script>

<template>
  <main class="achievements-page">
    <header>
      <p class="eyebrow"><Trophy :size="17" aria-hidden="true" /> Личный прогресс</p>
      <h1>Достижения</h1>
      <p v-if="!store.loading && !store.error" data-testid="achievements-counter">Открыто {{ unlockedCount }} из {{ store.items.length }}</p>
      <ReadingWeek :reset="nextReset" />
    </header>
    <p v-if="store.loading" class="text-center" data-testid="achievements-loading" role="status">Загружаю достижения…</p>
    <div v-else-if="store.error" class="text-center" data-testid="achievements-error">
      <p role="alert">{{ store.error }}</p>
      <button type="button" class="glow-button mt-4" @click="store.loadMine()">Попробовать ещё раз</button>
    </div>
    <p v-else-if="!store.items.length" class="text-center" data-testid="achievements-empty">Пока нет доступных достижений.</p>
    <section v-else class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4" data-testid="achievements-grid">
      <AchievementCard v-for="a in store.items" :key="a.id" :achievement="a" />
    </section>
    <nav aria-label="К раскладам">
      <RouterLink to="/history">История раскладов</RouterLink>
      <RouterLink to="/" class="glow-button">Новый расклад</RouterLink>
    </nav>
  </main>
</template>

<style scoped>
.achievements-page { width: min(100% - 2rem, 60rem); margin: 0 auto; padding: clamp(2rem, 5vw, 3.5rem) 0; }
header { margin-bottom: 1.75rem; text-align: center; color: var(--subtle); }
.eyebrow, nav { justify-content: center; }
h1 { margin: .55rem 0; color: var(--ink); font-size: clamp(2.2rem, 5vw, 3rem); line-height: 1.15; }
.week { margin-top: 1.3rem; }
nav { display: flex; gap: 1rem; flex-wrap: wrap; align-items: center; margin-top: 2rem; }
nav a:first-child { color: var(--gold); font-size: .9rem; text-underline-offset: .2em; text-decoration: underline; }
</style>
