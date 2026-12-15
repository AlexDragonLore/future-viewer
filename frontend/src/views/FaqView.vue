<script setup lang="ts">
import { ArrowRight, ChevronDown } from 'lucide-vue-next'
import { FAQ_ITEMS } from '@/data/tarotSeoCatalog.js'
import { useAuthStore } from '@/stores/useAuthStore'
import { getGuestContinuation } from '@/utils/guestReading'

const auth = useAuthStore()
const hasPreview = !auth.isAuthenticated && Boolean(getGuestContinuation())
</script>

<template>
  <main class="faq-page">
    <header>
      <p class="eyebrow">Таро онлайн · 18+</p>
      <h1>Как это работает</h1>
      <ol>
        <li>
          <h2>Задай вопрос</h2>
          <p>Что волнует тебя сегодня? Напиши свой вопрос или выбери тему и отредактируй готовый пример.</p>
        </li>
        <li>
          <h2>Открой карты</h2>
          <p>Без регистрации увидишь три карты и начало толкования ИИ. Нажми на карту, чтобы рассмотреть её крупнее.</p>
        </li>
        <li>
          <h2>Дочитай ответ</h2>
          <p>Создай аккаунт и подтверди почту. Полный текст первого расклада откроется бесплатно и сохранится в истории.</p>
        </li>
      </ol>
      <RouterLink class="primary-action" :to="hasPreview ? '/result' : '/'">
        {{ hasPreview ? 'Продолжить мой расклад' : 'К вопросу' }} <ArrowRight :size="18" aria-hidden="true" />
      </RouterLink>
    </header>

    <section aria-labelledby="questions">
      <h2 id="questions">Частые вопросы</h2>
      <details v-for="(item, index) in FAQ_ITEMS" :key="item.question" :open="index === 0">
        <summary>{{ item.question }} <ChevronDown :size="18" aria-hidden="true" /></summary>
        <p>{{ item.answer }}</p>
      </details>
    </section>
    <nav aria-label="Полезные ссылки">
      <RouterLink to="/">К раскладам</RouterLink>
      <RouterLink v-if="auth.isAuthenticated" to="/history">Моя история</RouterLink>
      <RouterLink to="/glossary">Значения карт</RouterLink>
      <RouterLink to="/about">О сервисе</RouterLink>
    </nav>
  </main>
</template>

<style scoped>
.faq-page { width: min(100% - 2.5rem, 55rem); margin: 0 auto; padding: clamp(2rem, 6vw, 4rem) 0; color: var(--ink); }
header { text-align: center; }
h1 { font-size: clamp(2.4rem, 6vw, 3.8rem); margin: .4rem 0 1.5rem; line-height: 1.13; }
.eyebrow { justify-content: center; font-size: .79rem; letter-spacing: .14em; color: var(--gold); text-transform: uppercase; }
ol { display: grid; grid-template-columns: repeat(3, 1fr); gap: 1.8rem; counter-reset: step; text-align: left; }
li { counter-increment: step; }
li::before { content: counter(step, decimal-leading-zero); display: block; border-bottom: 1px solid var(--rule); padding-bottom: .6rem; color: var(--gold); font-variant-numeric: tabular-nums; }
li h2 { font-size: 1.4rem; margin: .9rem 0 .25rem; }
li p { font-size: .94rem; }
p { line-height: 1.6; color: var(--subtle); }
.primary-action { width: min(100%, 20rem); margin: 1.6rem auto 0; }
section, nav { max-width: 43rem; margin: 2.6rem auto 0; }
section h2 { font-size: 1.9rem; margin-bottom: .75rem; }
details { border-top: 1px solid var(--rule); }
details:last-child { border-bottom: 1px solid var(--rule); }
summary { display: flex; padding: 1.1rem 0; align-items: center; justify-content: space-between; gap: .75rem; cursor: pointer; font-weight: 500; }
summary::-webkit-details-marker { display: none; }
summary svg { flex: none; color: var(--gold); }
details[open] svg { transform: rotate(180deg); }
summary:hover, details[open] summary, nav a { color: var(--gold); }
details p { padding-bottom: 1.2rem; }
nav { display: flex; flex-wrap: wrap; column-gap: 1.35rem; margin-top: 1.2rem; }
nav a { display: flex; align-items: center; min-height: 44px; font-size: .92rem; }
nav a:hover { text-decoration: underline; }
@media (max-width: 680px) {
  ol { grid-template-columns: 1fr; gap: 1.25rem; }
  li { display: grid; grid-template-columns: 2.3rem 1fr; }
  li::before { grid-row: span 2; border: 0; padding-top: .33rem; }
  li h2 { margin: 0 0 .25rem; }
}
</style>
