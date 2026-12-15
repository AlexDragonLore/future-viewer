<script setup lang="ts">
import { computed } from 'vue'
import type { ReadingCard } from '@/types'
import { versionedCardImage } from '@/utils/assets'

const props = defineProps<{
  card?: ReadingCard
  faceUp?: boolean
  width?: number
}>()

const w = computed(() => props.width ?? 140)
const h = computed(() => Math.round((props.width ?? 140) * 1.65))

const rotation = computed(() => (props.card?.isReversed ? 180 : 0))
const orientation = computed(() => (props.card?.isReversed ? 'перевёрнутая' : 'прямая'))
const compact = computed(() => w.value < 90)
</script>

<template>
  <div
    class="card-flip relative select-none"
    :class="{ compact }"
    :style="{ width: w + 'px', height: h + 'px', '--card-rotation': rotation + 'deg' }"
  >
    <div v-if="faceUp" class="reveal-light" aria-hidden="true" />
    <div class="card-inner" :class="{ 'is-flipped': faceUp }">
      <div class="card-face card-back"></div>
      <div class="card-face card-front">
        <div v-if="card" class="card-front-inner">
          <img
            v-if="card.imagePath"
            :src="versionedCardImage(card.imagePath)"
            :alt="card.cardName"
            class="card-img"
            decoding="async"
            loading="eager"
            :width="Math.round(w)"
            :height="h"
            draggable="false"
          />
          <div v-else class="card-image" aria-hidden="true">✵</div>
          <div class="card-orientation">{{ orientation }}</div>
          <div class="card-name-overlay font-display">{{ card.cardName }}</div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.card-flip {
  contain: layout style;
  transform: translateZ(0);
}

.card-inner {
  position: relative;
  width: 100%;
  height: 100%;
  perspective: 1200px;
}

/* Each face travels only to the edge, so a flattened 3D layer cannot
   expose a mirrored image in mobile WebKit. */
.is-flipped .card-back { transform: rotateY(90deg); visibility: hidden; }
.is-flipped .card-front { transform: rotateY(0); visibility: visible; }

.card-face {
  position: absolute;
  inset: 0;
  border-radius: 12px;
  backface-visibility: hidden;
  -webkit-backface-visibility: hidden;
  border: 1px solid rgba(245, 194, 107, 0.6);
  box-shadow:
    0 0 24px rgba(245, 194, 107, 0.25),
    inset 0 0 30px rgba(245, 194, 107, 0.12);
  overflow: hidden;
}

.card-back {
  background: #241937 url('@/assets/tarot/back.svg') center / 100% 100% no-repeat;
  border: none;
}
.card-front {
  visibility: hidden;
  transform: rotateY(-90deg);
  background: linear-gradient(180deg, #2a1248 0%, #13082a 100%);
  display: flex;
  align-items: center;
  justify-content: center;
}

.card-front-inner {
  position: relative;
  width: 100%;
  height: 100%;
}

.card-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  border-radius: 11px;
  display: block;
  user-select: none;
  transform: rotate(var(--card-rotation));
}

.card-name-overlay {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  padding: 0.3rem 0.25rem;
  background: linear-gradient(transparent, rgba(10, 4, 20, 0.85));
  border-radius: 0 0 11px 11px;
  font-size: 0.6rem;
  text-align: center;
  color: #f5c26b;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  line-height: 1.2;
}

.card-orientation {
  position: absolute;
  top: 0.35rem;
  left: 50%;
  transform: translateX(-50%);
  padding: 0.1rem 0.4rem;
  border-radius: 999px;
  background: rgba(10, 4, 20, 0.76);
  border: 1px solid rgba(245, 194, 107, 0.35);
  color: #e8d5a3;
  font-size: 0.52rem;
  line-height: 1.2;
  text-transform: uppercase;
  white-space: nowrap;
}

.card-image {
  font-size: 2.4rem;
  color: #f5c26b;
  text-shadow: 0 0 20px rgba(245, 194, 107, 0.7);
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
}
.card-flip.compact .card-orientation {
  display: none;
}
.card-flip.compact .card-name-overlay {
  font-size: 0.48rem;
  letter-spacing: 0.03em;
  padding: 0.22rem 0.18rem;
}
.card-flip.compact .card-face {
  border-radius: 8px;
}

@media (prefers-reduced-motion: no-preference) {
  .is-flipped .card-back { transition: transform .23s ease-in, visibility 0s .23s; }
  .is-flipped .card-front {
    transition: transform .37s cubic-bezier(.24,.56,.31,1) .23s, visibility 0s .23s;
  }
  .reveal-light {
    position: absolute;
    inset: -18% -30%;
    background: radial-gradient(closest-side, #ffd8a87a, #e6a2fe3b 58%, transparent);
    animation: illuminate .68s ease-out both;
  }
  .reveal-light::before, .reveal-light::after {
    content: "";
    position: absolute;
    width: 10%;
    aspect-ratio: .68;
    background: #ffe7b0;
    clip-path: polygon(50% 0, 60% 41%, 100% 50%, 60% 59%, 50% 100%, 40% 59%, 0 50%, 40% 41%);
  }
  .reveal-light::before { top: 7%; left: 18%; }
  .reveal-light::after { bottom: 6%; right: 17%; }
  .is-flipped .card-front::after {
    content: "";
    position: absolute;
    inset: 0;
    background: linear-gradient(115deg, transparent 20%, #ffda9114 35%, #fff8d89c 50%, #ffeba52b 57%, transparent 72%);
    animation: glint .43s .23s ease-out both;
  }
}
@keyframes illuminate {
  0% { opacity: 0; transform: scale(.8) rotate(-8deg); }
  45% { opacity: .9; }
  100% { opacity: 0; transform: scale(1.22) rotate(7deg); }
}
@keyframes glint {
  from { transform: translateX(-100%); }
  to { transform: translateX(100%); }
}
</style>
