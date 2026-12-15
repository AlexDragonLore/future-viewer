<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { ArrowDown, ChevronLeft, ChevronRight, X, ZoomIn } from 'lucide-vue-next'
import type { ReadingCard } from '@/types'
import { versionedCardImage } from '@/utils/assets'

const props = defineProps<{ cards: ReadingCard[], preview?: boolean }>()
const dialog = ref<HTMLDialogElement | null>(null)
const index = ref(0)

async function inspect(i: number, event: MouseEvent) {
  // A tap on WebKit does not always focus the opener before showModal().
  if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus({ preventScroll: true })
  index.value = i
  await nextTick()
  dialog.value?.showModal()
}
function move(step: number) {
  index.value = (index.value + step + props.cards.length) % props.cards.length
}
</script>

<template>
  <section v-if="cards.length" class="spread-cards" aria-label="Карты расклада">
    <div class="cards-grid" :class="{ many: cards.length > 3, single: cards.length === 1 }">
      <button v-for="(card, i) of cards" :key="card.position" type="button" class="card-entry"
        :aria-label="`${card.positionName} — ${card.cardName}${card.isReversed ? ', перевёрнутая' : ''}. Рассмотреть карту`"
        aria-haspopup="dialog" @click="inspect(i, $event)">
        <span class="position">{{ card.positionName }}</span>
        <span v-if="cards.length > 3" class="number" aria-hidden="true">{{ i + 1 }}</span>
        <span class="picture">
          <img v-if="card.imagePath" :src="versionedCardImage(card.imagePath)" :alt="card.cardName" :class="{ reversed: card.isReversed }" />
          <span v-else class="fallback">✦</span>
        </span>
        <span class="name">
          <ArrowDown v-if="card.isReversed" :size="14" aria-hidden="true" />
          {{ card.cardName }}
        </span>
      </button>
    </div>
    <p class="hint"><ZoomIn :size="15" aria-hidden="true" />
      {{ preview ? 'Нажми на карту, чтобы рассмотреть её' : 'Нажми на карту, чтобы узнать её значение' }}
    </p>
    <dialog v-if="cards[index]" ref="dialog" aria-labelledby="card-title"
      @click.self="dialog?.close()" @keydown.left.prevent="move(-1)" @keydown.right.prevent="move(1)">
      <article>
        <button type="button" class="close" aria-label="Закрыть карту" @click="dialog?.close()">
          <X :size="20" aria-hidden="true" />
        </button>
        <div class="enlarged">
          <button v-if="cards.length > 1" type="button" aria-label="Предыдущая карта" @click="move(-1)">
            <ChevronLeft :size="24" aria-hidden="true" />
          </button>
          <div class="picture">
            <img v-if="cards[index].imagePath" :src="versionedCardImage(cards[index].imagePath)"
              :alt="cards[index].cardName" :class="{ reversed: cards[index].isReversed }" />
            <span v-else class="fallback">✦</span>
          </div>
          <button v-if="cards.length > 1" type="button" aria-label="Следующая карта" @click="move(1)">
            <ChevronRight :size="24" aria-hidden="true" />
          </button>
        </div>
        <div aria-live="polite">
          <p class="position">{{ cards[index].positionName }} · {{ cards[index].isReversed ? 'Перевёрнутая' : 'Прямая' }}</p>
          <h2 id="card-title">{{ cards[index].cardName }}</h2>
          <template v-if="!preview">
            <p v-if="cards[index].positionMeaning" class="muted">{{ cards[index].positionMeaning }}</p>
            <p class="meaning">{{ cards[index].meaning }}</p>
          </template>
        </div>
      </article>
    </dialog>
  </section>
</template>

<style scoped>
.spread-cards { width: 100%; text-align: center; margin: 1.65rem 0 1.4rem; }
.cards-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 8rem));
  justify-content: center;
  align-items: start;
  gap: clamp(.55rem, 3.2vw, 2rem);
}
.cards-grid.single { grid-template-columns: 8.25rem; }
.cards-grid.many { grid-template-columns: repeat(5, minmax(0, 6.1rem)); gap: .95rem .6rem; }
.number { display: none; }
.card-entry { display: grid; gap: .55rem; width: 100%; border-radius: 9px; }
.position { color: var(--gold); font-size: .78rem; }
.name { color: var(--ink); font-size: .88rem; font-weight: 500; }
.position, .name { line-height: 1.4; overflow-wrap: anywhere; }
.name svg { display: inline-block; vertical-align: text-bottom; color: var(--gold); }
.picture {
  display: grid;
  place-items: center;
  width: 100%;
  aspect-ratio: 3 / 5;
  border-radius: 10px;
  overflow: hidden;
  border: 1px solid #ffd699a6;
  background: #261b42;
  box-shadow: 0 6px 26px #0e05186b;
  transition: transform .18s ease, box-shadow .18s;
}
.picture img { width: 100%; height: 100%; object-fit: cover; min-height: 0; }
.reversed { transform: rotate(180deg); }
.fallback { color: var(--gold); font-size: 2rem; }
.card-entry:hover .picture { transform: translateY(-3px); box-shadow: 0 4px 25px #e6b77833; }
.hint { color: var(--subtle); font-size: .78rem; margin-top: .9rem; }
.hint svg { display: inline; vertical-align: text-bottom; margin-right: .18rem; }
dialog {
  position: fixed;
  inset: 0;
  width: min(27rem, calc(100% - 1.5rem));
  max-width: none;
  max-height: 92dvh;
  margin: auto;
  border: 1px solid var(--rule);
  border-radius: 20px;
  color: var(--ink);
  background: #211932;
  text-align: center;
  overscroll-behavior: contain;
}
dialog::backdrop { background: #070413d9; }
article { padding: 2.8rem 1rem 1.4rem; }
article button { display: grid; place-items: center; width: 44px; height: 44px; flex-shrink: 0; color: var(--gold); }
.close { position: absolute; top: .22rem; right: .45rem; }
.enlarged { display: flex; justify-content: center; align-items: center; gap: .5rem; margin: auto auto 1.25rem; }
.enlarged .picture { width: min(13.5rem, 27dvh); }
h2 { font-size: 2rem; line-height: 1.15; margin: .4rem 0; }
.muted { font-size: .92rem; color: var(--subtle); }
.meaning { line-height: 1.55; margin: .6rem auto 0; max-width: 22rem; overflow-wrap: anywhere; }
@media (max-width: 500px) {
  .spread-cards { margin: 1.3rem 0 1.25rem; }
  .position { font-size: .72rem; }
  .name { font-size: .8rem; }
  .many .position, .many .name { display: none; }
  .many .picture { border-radius: 6px; }
  .many .number { display: block; font-size: .73rem; color: var(--gold); }
  .card-entry { gap: .4rem; }
}
</style>
