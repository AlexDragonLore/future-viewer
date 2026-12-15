<script setup lang="ts">
import { nextTick, reactive, ref, watch } from 'vue'
import { X } from 'lucide-vue-next'
import { COOKIE_POLICY_VERSION, useCookiePreferences } from '@/composables/useCookiePreferences'

const cookiePreferences = useCookiePreferences()
const draft = reactive({ preferences: false, analytics: false, marketing: false })
const detailsOpen = ref(false)
const closeButton = ref<HTMLButtonElement>()
const toggleButton = ref<HTMLButtonElement>()
let previousFocus: HTMLElement | null = null

function close() {
  if (cookiePreferences.hasChoice.value) cookiePreferences.closeCookieSettings()
  else {
    detailsOpen.value = false
    nextTick(() => toggleButton.value?.focus())
  }
}

function toggleDetails() {
  detailsOpen.value = !detailsOpen.value
  if (detailsOpen.value) nextTick(() => closeButton.value?.focus())
}

watch(
  () => cookiePreferences.settingsOpen.value,
  (open) => {
    if (!open) {
      const origin = previousFocus
      previousFocus = null
      if (origin) nextTick(() => origin.focus())
      return
    }
    const current = cookiePreferences.preferences.value
    detailsOpen.value = current !== null
    if (current) {
      previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
      nextTick(() => closeButton.value?.focus())
    }
    draft.preferences = current?.preferences ?? false
    draft.analytics = current?.analytics ?? false
    draft.marketing = current?.marketing ?? false
  },
  { immediate: true },
)

cookiePreferences.loadCookiePreferences()

function saveDetailed() {
  cookiePreferences.saveDetailed({ ...draft })
}
</script>

<template>
  <div
    v-if="cookiePreferences.settingsOpen.value"
    class="cookie-layer"
    :class="{ expanded: detailsOpen, revisiting: cookiePreferences.hasChoice.value }"
    role="dialog"
    aria-modal="false"
    aria-labelledby="cookie-title"
    data-testid="cookie-preferences"
    @keydown.esc="close"
  >
    <section class="cookie-panel">
      <div class="cookie-intro">
        <button v-if="detailsOpen || cookiePreferences.hasChoice.value" ref="closeButton" type="button" class="dismiss"
          aria-label="Закрыть настройки cookies" @click="close">
          <X :size="18" aria-hidden="true" />
        </button>
        <h2 id="cookie-title">Cookies и аналитика</h2>
        <p>Cookies нужны для входа. Аналитика включается только с твоего согласия.</p>
      </div>

      <div v-if="detailsOpen" class="cookie-details" data-testid="cookie-details">
        <p>Версия политики: {{ COOKIE_POLICY_VERSION }}.</p>
        <label>
          <input type="checkbox" checked disabled />
          <span><strong>Необходимые</strong> — вход, безопасность и сохранение этого выбора.</span>
        </label>
        <label>
          <input v-model="draft.preferences" type="checkbox" data-testid="cookie-preferences-toggle" />
          <span><strong>Настройки</strong> — например, выбранная колода.</span>
        </label>
        <label>
          <input v-model="draft.analytics" type="checkbox" data-testid="cookie-analytics-toggle" />
          <span><strong>Аналитические</strong> — Яндекс Метрика помогает понять, откуда приходят посетители и сколько регистраций и оплат приносит реклама.</span>
        </label>
        <label>
          <input v-model="draft.marketing" type="checkbox" data-testid="cookie-marketing-toggle" />
          <span><strong>Рекламные</strong> — сейчас сервис не использует рекламные скрипты.</span>
        </label>
        <button type="button" class="cookie-secondary" data-testid="save-cookie-details" @click="saveDetailed">
          Сохранить настройки
        </button>
      </div>

      <div class="cookie-actions">
        <button type="button" class="cookie-secondary" data-testid="accept-necessary" @click="cookiePreferences.acceptNecessary">
          Только необходимые
        </button>
        <button type="button" class="cookie-secondary" data-testid="accept-all" @click="cookiePreferences.acceptAll">
          Принять все
        </button>
      </div>
      <div class="cookie-links">
        <button v-if="!cookiePreferences.hasChoice.value" ref="toggleButton" type="button" class="details-toggle" :aria-expanded="detailsOpen" @click="toggleDetails">
          {{ detailsOpen ? 'Скрыть детали' : 'Детальная настройка' }}
        </button>
        <RouterLink to="/legal/cookies" target="_blank" rel="noopener" class="cookie-link">Политика cookies</RouterLink>
      </div>
    </section>
  </div>
</template>

<style scoped>
.cookie-layer {
  position: relative;
  z-index: 20;
  padding: .5rem 1rem max(.7rem, env(safe-area-inset-bottom));
}
.cookie-layer.expanded, .cookie-layer.revisiting {
  position: fixed;
  inset: auto 0 0;
}
.cookie-panel {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: .1rem 1.5rem;
  width: min(68rem, 100%);
  max-height: calc(100dvh - 5.5rem);
  margin: auto;
  padding: .8rem 1.2rem;
  overflow-y: auto;
  overscroll-behavior: contain;
  color: var(--subtle);
  background: #1c172b;
  border: 1px solid var(--rule);
  border-radius: 16px;
  font-size: .81rem;
  line-height: 1.55;
}
.dismiss { float: right; width: 44px; height: 44px; margin: -.45rem -.55rem 0 .4rem; display: grid; place-items: center; color: var(--ink); }
.cookie-intro h2 {
  display: inline;
  margin-right: .55rem;
  color: var(--ink);
  font: 600 .85rem/1.5 system-ui, sans-serif;
}
.cookie-intro p { display: inline; }
.expanded .cookie-panel {
  max-width: 39rem;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: .65rem;
  padding: 1.3rem;
  box-shadow: 0 18px 80px #070211bd;
}
.cookie-links, .cookie-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: .2rem .85rem;
}
.cookie-links { font-size: .78rem; }
.cookie-actions { grid-area: 1 / 2 / 3 / 3; gap: .55rem; }
.cookie-links > * {
  min-height: 28px;
  display: inline-flex;
  align-items: center;
  color: var(--gold);
}
.cookie-links > *:hover { text-decoration: underline; text-underline-offset: .2rem; }
.cookie-details {
  display: grid;
  gap: .85rem;
  padding: .9rem 0;
  border-block: 1px solid var(--rule);
}
.cookie-details label { display: flex; align-items: flex-start; gap: .75rem; cursor: pointer; }
.cookie-details input { margin-top: .2rem; width: 16px; height: 16px; flex-shrink: 0; accent-color: var(--gold); }
.cookie-secondary {
  min-height: 44px;
  padding: .55rem .95rem;
  border: 1px solid #d6bad14f;
  border-radius: 10px;
  background: #f0cef509;
  color: var(--ink);
  font-weight: 500;
}
.cookie-secondary:hover { background: #f0cef51f; }
@media (max-width: 760px) {
  .cookie-layer { padding: .4rem .75rem .9rem; }
  .cookie-panel, .expanded .cookie-panel {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    padding: .9rem;
    gap: .5rem;
    font-size: .78rem;
    max-width: 35rem;
  }
  .cookie-intro h2 { display: block; margin-bottom: .15rem; }
  .cookie-actions > * { flex: 1; padding-inline: .35rem; }
  .cookie-links { justify-content: space-between; font-size: .75rem; }
}
@media (max-width: 359px) {
  .cookie-links { gap: .2rem .4rem; font-size: .7rem; }
  .cookie-actions { gap: .4rem; font-size: .73rem; }
  .cookie-actions > :first-child { flex: 1.3; }
}
</style>
