<script setup lang="ts">
import { computed } from 'vue'
import type { AchievementInfo } from '@/types'
import { iconForAchievement } from '@/data/achievementIcons'

const props = defineProps<{
  achievement: AchievementInfo
}>()

const unlocked = computed(() => props.achievement.unlockedAt != null)

const unlockedDate = computed(() => {
  if (!props.achievement.unlockedAt) return null
  return new Date(props.achievement.unlockedAt).toLocaleDateString()
})

const iconComponent = computed(() => iconForAchievement(props.achievement.code))
</script>

<template>
  <div
    class="achievement-card"
    :class="{ unlocked, locked: !unlocked }"
    data-testid="achievement-card"
  >
    <div class="icon">
      <component
        :is="iconComponent"
        aria-hidden="true" class="icon-svg"
        :size="32"
        :stroke-width="1.5"
        data-testid="achievement-icon"
      />
    </div>
    <h2 class="title">{{ achievement.name }}</h2>
    <div class="desc">{{ achievement.description }}</div>
    <div v-if="unlocked" class="date">Получено: {{ unlockedDate }}</div>
    <div v-else class="locked-label">Ещё не открыто</div>
  </div>
</template>

<style scoped>
.achievement-card { display: flex; flex-direction: column; align-items: center; padding: 1.3rem 1rem; border-radius: 14px; border: 1px solid var(--rule); text-align: center; background: #20192d99; overflow-wrap: anywhere; }
.unlocked { border-color: #ebbd8075; background: radial-gradient(ellipse at 50% 0%, #ffc08320, transparent), var(--panel); }
.icon { display: grid; place-items: center; width: 3.5rem; height: 3.5rem; border-radius: 50%; background: #100d1c75; color: var(--subtle); border: 1px solid var(--rule); }
.unlocked .icon { color: var(--gold); border-color: #efbf7b8f; }
.title { font-size: 1.4rem; line-height: 1.2; margin: .9rem 0 .45rem; }
.desc { flex: 1; line-height: 1.5; font-size: .9rem; color: var(--subtle); }
.date, .locked-label { color: var(--subtle); margin-top: .7rem; font-size: .8rem; }
.date, .unlocked .title { color: var(--gold); }
</style>
