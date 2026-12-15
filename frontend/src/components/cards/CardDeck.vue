<script setup lang="ts">
defineProps<{ size?: number; disabled?: boolean; shuffling?: boolean }>()
defineEmits<{ (e: 'shuffle'): void }>()
</script>

<template>
  <button
    class="deck-button"
    :class="{ breathe: !disabled, shuffling }"
    :disabled="disabled"
    @click="$emit('shuffle')"
    :style="{ width: (size ?? 140) + 'px', height: ((size ?? 140) * 1.65) + 'px' }"
  >
    <div class="deck-stack">
      <div class="deck-card deck-card-3"></div>
      <div class="deck-card deck-card-2"></div>
      <div class="deck-card deck-card-1"></div>
    </div>
  </button>
</template>

<style scoped>
.deck-button {
  background: transparent;
  border: none;
  cursor: pointer;
  position: relative;
  padding: 0;
  transform: translateZ(0);
}

.deck-button:disabled {
  cursor: wait;
  opacity: 1;
}

.deck-stack {
  position: relative;
  width: 100%;
  height: 100%;
}

.deck-card {
  position: absolute;
  inset: 0;
  border-radius: 12px;
  border: 1px solid rgba(245, 194, 107, 0.6);
  background: #241937 url('@/assets/tarot/back.svg') center / 100% 100% no-repeat;
  box-shadow:
    0 0 24px rgba(245, 194, 107, 0.25),
    inset 0 0 30px rgba(245, 194, 107, 0.12);
}

.deck-card-1 {
  transform: translate(0, 0);
  z-index: 3;
  overflow: hidden;
}

@media (prefers-reduced-motion: no-preference) {
  .deck-button.shuffling .deck-card-1::after {
    content: "";
    position: absolute;
    inset: 0;
    background: linear-gradient(112deg, transparent 28%, #ffd78329 42%, #ffe6aa7d 50%, transparent 68%);
    animation: foil .86s .07s ease-in-out both;
  }
}
@keyframes foil {
  from { transform: translateX(-100%); }
  to { transform: translateX(100%); }
}
.deck-card-2 {
  transform: translate(3px, -3px);
  z-index: 2;
  opacity: 0.85;
}
.deck-card-3 {
  transform: translate(6px, -6px);
  z-index: 1;
  opacity: 0.7;
}

.deck-button:hover:not(:disabled) .deck-card-1 {
  box-shadow:
    0 0 40px rgba(245, 194, 107, 0.6),
    inset 0 0 30px rgba(245, 194, 107, 0.25);
}
</style>
