<script setup lang="ts">
defineProps<{
  label: string
  value: number | string
  hint?: string
  testId?: string
}>()
</script>

<template>
  <div class="stat-tile mystic-card" :data-testid="testId">
    <div class="label">{{ label }}</div>
    <div class="value">{{ value }}</div>
    <div v-if="hint" class="hint">{{ hint }}</div>
  </div>
</template>

<style scoped>
.stat-tile {
  padding: 1.2rem;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  min-height: 110px;
  justify-content: center;
}
.label {
  font-size: .86rem;
  color: var(--subtle);
  overflow-wrap: anywhere;
}
.value {
  font-size: 2.25rem;
  font-weight: 600;
  color: var(--gold);
  font-variant-numeric: tabular-nums;
  line-height: 1.1;
}
.hint {
  font-size: 0.72rem;
  color: var(--subtle);
  letter-spacing: 0.03em;
  overflow-wrap: anywhere;
}
@media (max-width: 640px) {
  .stat-tile {
    min-height: auto;
    padding: 1rem;
  }
  .value {
    font-size: 1.85rem;
  }
}
</style>
