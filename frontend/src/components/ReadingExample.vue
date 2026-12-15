<script setup lang="ts">
import { ref } from 'vue'
import { ArrowRight, BookOpen, X } from 'lucide-vue-next'
import { versionedCardImage } from '@/utils/assets'

const emit = defineEmits<{ compose: [] }>()
const dialog = ref<HTMLDialogElement | null>(null)
const cards = [
  { position: 'Прошлое', name: 'Отшельник', image: '09', text: 'Ты долго обдумываешь идею в одиночку. Пора заметить, как много ты уже знаешь.' },
  { position: 'Настоящее', name: 'Маг', image: '01', text: 'На столе у Мага все инструменты под рукой. Что из того, что у тебя уже есть, поможет проверить идею за вечер?' },
  { position: 'Будущее', name: 'Солнце', image: '19', text: 'Чужой взгляд может добавить ясности. Покажи черновик тому, кому доверяешь, и спроси, что запомнилось.' },
]
function open(event: MouseEvent) {
  if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus({ preventScroll: true })
  dialog.value?.showModal()
}
function compose() {
  dialog.value?.close()
  emit('compose')
}
</script>

<template>
  <button class="open-example" type="button" aria-haspopup="dialog" @click="open">
    <BookOpen :size="17" aria-hidden="true" />
    Пример расклада
    <ArrowRight :size="16" aria-hidden="true" />
  </button>
  <dialog ref="dialog" class="example" aria-labelledby="sample-title" @click.self="dialog?.close()">
    <article>
      <button type="button" class="close" aria-label="Закрыть пример" @click="dialog?.close()">
        <X :size="20" aria-hidden="true" />
      </button>
      <p class="eyebrow">Пример · Три карты</p>
      <h2 id="sample-title">Как начать свой проект?</h2>
      <ol>
        <li v-for="card in cards" :key="card.position">
          <img :src="versionedCardImage(`/cards/major/${card.image}.jpg`)" loading="lazy" alt="" width="52" height="86" />
          <div>
            <h3>{{ card.name }} <span>· {{ card.position }}</span></h3>
            <p>{{ card.text }}</p>
          </div>
        </li>
      </ol>
      <p class="note">Это демонстрация. Твой бесплатный расклад остаётся доступен.</p>
      <button type="button" class="primary-action" @click="compose">Задать свой вопрос</button>
    </article>
  </dialog>
</template>

<style scoped>
.open-example {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: .6rem;
  min-height: 44px;
  color: var(--gold);
  font-size: .9rem;
  font-weight: 500;
}
.open-example:hover { color: #ffebcb; }
.example {
  position: fixed;
  inset: 0;
  width: min(32rem, calc(100% - 1.5rem));
  max-width: none;
  max-height: 90dvh;
  margin: auto;
  border: 1px solid #e6bf8c52;
  border-radius: 20px;
  background: #211932;
  color: var(--ink);
  text-align: left;
  box-shadow: 0 20px 70px #080514b3;
  overscroll-behavior: contain;
}
.example::backdrop { background: #070413c9; }
article { padding: clamp(1.2rem, 5vw, 2rem); }
.close { position: absolute; top: .55rem; right: .55rem; display: grid; place-items: center; width: 44px; height: 44px; }
h2 { font-size: clamp(1.5rem, 5vw, 2rem); line-height: 1.1; margin: .75rem 0 1.2rem; }
li { display: flex; padding: 1rem 0; gap: .95rem; border-top: 1px solid #ffffff1a; }
img { object-fit: cover; border-radius: 6px; flex-shrink: 0; align-self: flex-start; }
h3 { font: 600 1rem/1.5 system-ui, sans-serif; color: var(--gold); margin-bottom: .2rem; }
h3 span { font-size: .8rem; color: var(--subtle); font-weight: 400; }
li p { font-size: .9rem; line-height: 1.55; }
.note { font-size: .8rem; color: var(--subtle); margin: .5rem 0 1rem; }
</style>
