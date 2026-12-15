<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, watch, nextTick } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/useAuthStore'
import { useDeckStore } from '@/stores/useDeckStore'
import { useAnnouncementStore } from '@/stores/useAnnouncementStore'
import { DeckType } from '@/types'
import { DECKS } from '@/data/decks'
import { Bell, ChevronDown, Check, GalleryVerticalEnd, UserRound } from 'lucide-vue-next'

const auth = useAuthStore()
const deck = useDeckStore()
const announcements = useAnnouncementStore()
const router = useRouter()

type Panel = 'menu' | 'deck' | 'burger' | 'announcement'
const panel = ref<Panel | null>(null)
const header = ref<HTMLElement | null>(null)
const mobilePanel = ref<HTMLElement | null>(null)
const deckButton = ref<HTMLButtonElement | null>(null)

function closePanel() {
  panel.value = null
}

function toggle(name: Panel) {
  panel.value = panel.value === name ? null : name
  if (panel.value === 'burger') nextTick(() => mobilePanel.value?.querySelector('a')?.focus())
}

function closeOutside(event: Event) {
  const target = event.target as Node
  if (!header.value?.contains(target) && !mobilePanel.value?.contains(target)) closePanel()
}

function onKeydown(event: KeyboardEvent) {
  if (panel.value && event.key === 'Escape') {
    header.value?.querySelector<HTMLButtonElement>('[aria-expanded="true"]')?.focus()
    closePanel()
  }
}

watch(() => router.currentRoute.value.fullPath, closePanel)
onMounted(() => {
  document.addEventListener('pointerdown', closeOutside)
  document.addEventListener('focusin', closeOutside)
  document.addEventListener('keydown', onKeydown)
})
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', closeOutside)
  document.removeEventListener('focusin', closeOutside)
  document.removeEventListener('keydown', onKeydown)
})

const currentDeckLabel = computed(
  () => DECKS.find((o) => o.value === deck.current)?.label ?? 'RWS',
)

function selectDeck(value: DeckType) {
  deck.select(value)
  closePanel()
  deckButton.value?.focus()
}

onMounted(async () => {
  if (auth.isAuthenticated && !auth.subscription) {
    await auth.refreshSubscription()
  }
  if (auth.isAuthenticated) {
    await announcements.load()
  }
})

watch(
  () => auth.isAuthenticated,
  async (isAuthenticated) => {
    if (isAuthenticated) {
      await announcements.load()
    } else {
      announcements.clear()
      closePanel()
    }
  },
)

function handleLogout() {
  auth.logout()
  announcements.clear()
  closePanel()
  router.push({ name: 'home' })
}

const quotaLabel = computed(() => {
  if (!auth.isAuthenticated) return null
  if (auth.isSubscribed) return 'PRO'
  const s = auth.subscription
  if (!s) return null
  const left = Math.max(0, s.freeReadingsDailyLimit - s.freeReadingsUsedToday)
  return `${left}/${s.freeReadingsDailyLimit}`
})

const unreadCount = computed(() => announcements.unread.length)

async function markAnnouncementRead(id: string) {
  await announcements.markRead(id)
  if (announcements.unread.length === 0) closePanel()
}

</script>

<template>
  <header ref="header" class="site-header" data-testid="site-header">
    <div class="header-inner">
      <button
        class="burger"
        type="button"
        :aria-expanded="panel === 'burger'"
        aria-label="Меню"
        data-testid="burger-button"
        @click="toggle('burger')"
      >
        <span class="burger-bar" :class="{ open: panel === 'burger' }" />
        <span class="burger-bar middle" :class="{ open: panel === 'burger' }" />
        <span class="burger-bar" :class="{ open: panel === 'burger' }" />
      </button>

      <RouterLink to="/" class="logo" data-testid="site-logo">
        <svg class="logo-mark" viewBox="0 0 42 42" fill="none" stroke="currentColor" aria-hidden="true">
          <circle cx="21" cy="21" r="15" stroke-dasharray="1 3" />
          <path d="M21 1 25 16 41 21 25 26 21 41 17 26 1 21 17 16Z" fill="currentColor" />
          <path d="M10 21Q21 9 32 21Q21 33 10 21Z" stroke="#1b132e" fill="#1b132e" />
          <circle cx="21" cy="21" r="4" fill="currentColor" />
          <circle cx="21" cy="21" r="1.6" stroke="none" fill="#1b132e" />
        </svg>
        <span class="logo-text">Вуаль Грядущего</span>
      </RouterLink>

      <nav class="links" aria-label="Основная навигация">
        <RouterLink to="/" class="nav-link" @click="closePanel">Расклад</RouterLink>
        <RouterLink v-if="!auth.isAuthenticated" to="/faq" class="nav-link">Как это работает</RouterLink>
        <RouterLink to="/glossary" class="nav-link" data-testid="nav-glossary">Глоссарий</RouterLink>
        <RouterLink v-if="auth.isAuthenticated" to="/history" class="nav-link" data-testid="nav-history">
          История
        </RouterLink>
        <RouterLink v-if="auth.isAuthenticated" to="/achievements" class="nav-link" data-testid="nav-achievements">
          Достижения
        </RouterLink>
        <RouterLink v-if="auth.isAuthenticated && auth.isAdmin" to="/admin" class="nav-link" data-testid="nav-admin">
          Админ
        </RouterLink>
      </nav>

      <div class="right">
        <div class="deck-picker" data-testid="deck-picker">
          <button
            class="deck-button"
            type="button"
            ref="deckButton"
            :aria-label="'Выбрать колоду. Сейчас ' + currentDeckLabel"
            :aria-expanded="panel === 'deck'"
            @click="toggle('deck')"
          >
            <GalleryVerticalEnd :size="17" aria-hidden="true" />
            <span class="mobile-label">Колода</span>
            <span class="deck-label">{{ currentDeckLabel }}</span>
            <ChevronDown :size="15" aria-hidden="true" />
          </button>
          <ul v-if="panel === 'deck'" class="deck-menu" aria-label="Колоды">
            <li v-for="opt in DECKS" :key="opt.value">
              <button
                class="deck-option"
                :class="{ active: opt.value === deck.current }"
                :aria-pressed="opt.value === deck.current"
                type="button"
                @click="selectDeck(opt.value)"
              >
                {{ opt.label }} <Check v-if="opt.value === deck.current" :size="16" aria-hidden="true" />
              </button>
            </li>
          </ul>
        </div>

        <template v-if="auth.isAuthenticated">
          <div class="announcement-wrap">
            <button
              class="announcement-button"
              type="button"
              aria-label="Анонсы"
              :aria-expanded="panel === 'announcement'"
              data-testid="announcement-bell"
              @click="toggle('announcement')"
            >
              <Bell :size="17" aria-hidden="true" />
              <span v-if="unreadCount > 0" class="announcement-badge" data-testid="announcement-badge">
                {{ unreadCount }}
              </span>
            </button>
            <div v-if="panel === 'announcement'" class="announcement-dropdown" data-testid="announcement-dropdown">
              <div v-if="announcements.loading" class="announcement-state">загружаю…</div>
              <div v-else-if="announcements.error" class="announcement-state error">{{ announcements.error }}</div>
              <div v-else-if="announcements.unread.length === 0" class="announcement-state">Новых анонсов нет</div>
              <template v-else>
                <article v-for="item in announcements.unread" :key="item.id" class="announcement-item">
                  <div class="announcement-title">{{ item.title }}</div>
                  <p>{{ item.body }}</p>
                  <button
                    type="button"
                    class="announcement-read"
                    data-testid="announcement-read"
                    @click="markAnnouncementRead(item.id)"
                  >
                    Понятно
                  </button>
                </article>
              </template>
            </div>
          </div>
          <div class="quota desktop-account" :aria-label="auth.isSubscribed ? 'Доступ активен' : 'Бесплатных раскладов сегодня ' + quotaLabel" v-if="quotaLabel" data-testid="header-quota" :class="{ subscribed: auth.isSubscribed }">
            {{ quotaLabel }}
          </div>
          <div class="user-menu desktop-account">
            <button class="user-button" type="button" :aria-expanded="panel === 'menu'" @click="toggle('menu')" data-testid="user-button">
              <span class="user-email">{{ auth.email }}</span>
              <ChevronDown :size="15" aria-hidden="true" />
            </button>
            <ul v-if="panel === 'menu'" class="user-dropdown">
              <li>
                <RouterLink to="/profile" class="dd-link" @click="closePanel" data-testid="nav-profile">Профиль</RouterLink>
              </li>
              <li>
                <RouterLink to="/history" class="dd-link" @click="closePanel">История раскладов</RouterLink>
              </li>
              <li>
                <RouterLink to="/achievements" class="dd-link" @click="closePanel">Достижения</RouterLink>
              </li>
              <li>
                <button class="dd-link as-btn" type="button" @click="handleLogout" data-testid="logout-button">
                  Выйти
                </button>
              </li>
            </ul>
          </div>
        </template>
        <template v-else>
          <RouterLink to="/auth" class="auth-link" data-testid="nav-auth"><UserRound :size="16" aria-hidden="true" />Войти</RouterLink>
        </template>
      </div>
    </div>

  </header>

  <transition name="burger-panel">
    <div
      v-if="panel === 'burger'"
      class="burger-panel" ref="mobilePanel"
      data-testid="burger-panel"
      @click.self="closePanel"
    >
      <nav class="burger-nav" aria-label="Мобильная навигация">
        <div v-if="auth.isAuthenticated" class="burger-summary">
          <span v-if="auth.email" class="burger-email">{{ auth.email }}</span>
          <span v-if="quotaLabel" class="burger-quota" :class="{ subscribed: auth.isSubscribed }">
            {{ auth.isSubscribed ? 'Доступ активен' : `Бесплатно сегодня · ${quotaLabel}` }}
          </span>
        </div>
        <RouterLink to="/" class="burger-link" @click="closePanel">Новый расклад</RouterLink>
        <RouterLink to="/faq" class="burger-link" @click="closePanel">Как это работает</RouterLink>
        <RouterLink to="/glossary" class="burger-link" data-testid="burger-glossary" @click="closePanel">
          Глоссарий
        </RouterLink>
        <RouterLink v-if="auth.isAuthenticated" to="/history" class="burger-link" data-testid="burger-history" @click="closePanel">
          История
        </RouterLink>
        <RouterLink v-if="auth.isAuthenticated" to="/achievements" class="burger-link" data-testid="burger-achievements" @click="closePanel">
          Достижения
        </RouterLink>
        <RouterLink v-if="auth.isAuthenticated" to="/profile" class="burger-link" data-testid="burger-profile" @click="closePanel">
          Профиль
        </RouterLink>
        <button
          v-if="auth.isAuthenticated"
          class="burger-link burger-announcement-link"
          type="button"
          data-testid="burger-announcements"
          @click="toggle('announcement')"
        >
          <span>Анонсы</span>
          <span v-if="unreadCount > 0" class="burger-announcement-badge">
            {{ unreadCount }}
          </span>
        </button>
        <RouterLink v-if="auth.isAuthenticated && auth.isAdmin" to="/admin" class="burger-link" data-testid="burger-admin" @click="closePanel">
          Админ
        </RouterLink>
        <button
          v-if="auth.isAuthenticated"
          class="burger-link as-btn"
          type="button"
          data-testid="burger-logout"
          @click="handleLogout"
        >
          Выйти
        </button>
        <RouterLink v-else to="/auth" class="burger-link" data-testid="burger-auth" @click="closePanel">
          Войти
        </RouterLink>
      </nav>
    </div>
  </transition>
</template>

<style scoped>
.site-header {
  position: fixed;
  inset: 0 0 auto;
  z-index: 30;
  background: #130f21e8;
  border-bottom: 1px solid #dac1f421;
  backdrop-filter: blur(15px);
}
.header-inner, .links, .right, .logo, .announcement-button, .deck-button, .auth-link, .user-button {
  display: flex;
  align-items: center;
}
.header-inner {
  height: 4.25rem;
  width: min(91%, 75rem);
  margin: auto;
  gap: clamp(1.75rem, 5vw, 4.5rem);
  font-size: .88rem;
}
.logo { gap: .55rem; font: 1.32rem/1.2 var(--display); white-space: nowrap; flex-shrink: 0; }
.logo-mark { width: 34px; height: 34px; color: var(--gold); flex-shrink: 0; }
.links { gap: clamp(.85rem, 2.3vw, 2rem); white-space: nowrap; flex-shrink: 0; }
.nav-link { padding: .8rem 0; color: var(--subtle); }
.nav-link:hover, .nav-link.router-link-active, .burger-link.router-link-active { color: var(--gold); }
.nav-link.router-link-exact-active { position: relative; }
.nav-link.router-link-exact-active::after {
  content: '';
  position: absolute;
  height: 2px;
  inset: auto 0 -11px;
  background: var(--gold);
}
.right { margin-left: auto; gap: .85rem; }
.deck-picker, .quota, .announcement-wrap, .auth-link { flex: none; }
.user-menu { min-width: 3.8rem; }
.deck-picker, .user-menu, .announcement-wrap { position: relative; }
.deck-button, .user-button, .auth-link, .announcement-button {
  gap: .48rem;
  min-height: 42px;
  border-radius: 11px;
  white-space: nowrap;
  color: #e4d7ed;
  justify-content: center;
}
.deck-button { font-size: .84rem; padding: 0 .45rem; }
.deck-button svg, .user-button svg, .auth-link svg { flex-shrink: 0; }
.deck-button svg:first-child { color: var(--gold); }
.auth-link, .user-button { border: 1px solid #efc69170; color: var(--gold); padding: 0 1.08rem; }
.auth-link:hover, .user-button:hover, .deck-button:hover, .announcement-button:hover { background: #e7b5ff0f; }
.user-button { max-width: 100%; padding: 0 .7rem; }
.user-email { overflow: hidden; text-overflow: ellipsis; max-width: 10rem; }
.announcement-button { position: relative; width: 42px; }
.announcement-badge, .burger-announcement-badge {
  display: inline-grid;
  place-items: center;
  font-size: .69rem;
  min-width: 18px;
  height: 18px;
  background: var(--gold);
  color: #1c1328;
  border-radius: 50%;
  font-weight: 600;
}
.announcement-badge { position: absolute; right: 0; top: 0; }
.announcement-dropdown, .deck-menu, .user-dropdown {
  position: absolute;
  top: calc(100% + .55rem);
  right: 0;
  width: 14rem;
  max-width: calc(100vw - 1.5rem);
  border: 1px solid #e6c09242;
  background: #211a33;
  box-shadow: 0 12px 40px #09041699;
  padding: .4rem;
  border-radius: 14px;
  max-height: calc(100dvh - 5.5rem);
  overflow: auto;
}
.deck-option, .dd-link, .burger-link {
  display: flex;
  justify-content: space-between;
  align-items: center;
  width: 100%;
  min-height: 44px;
  padding: .65rem .85rem;
  border-radius: 9px;
  color: #f0e5f7;
  text-align: left;
}
.deck-option:hover, .dd-link:hover, .burger-link:hover, .deck-option.active {
  background: #ead2fe10;
  color: var(--gold);
}
.announcement-dropdown { width: 21rem; padding: 1rem; line-height: 1.55; }
.announcement-title { font-weight: 600; color: var(--gold); margin-bottom: .35rem; }
.announcement-item { overflow-wrap: anywhere; }
.announcement-item + .announcement-item { padding-top: .75rem; border-top: 1px solid var(--rule); }
.announcement-read { min-height: 44px; color: var(--gold); font-weight: 600; }
.announcement-state, .announcement-item p { color: var(--subtle); }
.as-btn, .error { color: #ffb6bd; }
.quota { font-size: .78rem; font-weight: 600; color: var(--gold); white-space: nowrap; }
.burger, .mobile-label, .burger-panel { display: none; }

@media (min-width: 1021px) and (max-width: 1310px) {
  .header-inner { gap: clamp(1.1rem, 3vw, 2.5rem); }
  .right { gap: .6rem; }
  .links { gap: 1.3rem; }
}
@media (max-width: 1150px) {
  .header-inner { width: 96%; gap: 1.1rem; }
  .links { gap: 1rem; }
  .right { gap: .55rem; }
  .logo { font-size: 1.16rem; }
}
@media (min-width: 1021px) and (max-width: 1140px) {
  .deck-label { display: none; }
  .mobile-label { display: inline; }
}
@media (max-width: 1020px) {
  .links, .desktop-account { display: none; }
  .burger {
    order: 2;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 5px;
    flex-shrink: 0;
    width: 44px;
    height: 44px;
  }
  .burger-bar { width: 20px; height: 1.5px; background: var(--ink); border-radius: 2px; }
  .burger-bar.open:first-child { transform: translateY(6.5px) rotate(45deg); }
  .burger-bar.open.middle { opacity: 0; }
  .burger-bar.open:last-child { transform: translateY(-6.5px) rotate(-45deg); }
  .burger-panel {
    display: block;
    position: fixed;
    inset: 4.25rem 0 0;
    z-index: 29;
    overflow: auto;
    overscroll-behavior: contain;
    background: #07031195;
  }
  .burger-nav { padding: 1rem; background: #1a142b; border-bottom: 1px solid var(--rule); }
  .burger-summary { color: var(--subtle); font-size: .85rem; padding: .25rem .85rem .75rem; border-bottom: 1px solid var(--rule); }
  .burger-email { display: block; overflow-wrap: anywhere; }
  .burger-quota { color: var(--gold); }
  .announcement-dropdown, .deck-menu { position: fixed; top: 4.15rem; right: .75rem; }
}
@media (max-width: 620px) {
  .header-inner { gap: .28rem; width: 100%; padding: 0 .45rem 0 .9rem; height: 3.75rem; }
  .right { gap: .35rem; }
  .logo { font-size: 1.1rem; gap: .4rem; }
  .logo-mark { width: 29px; height: 29px; }
  .deck-label, .deck-button svg:last-child, .auth-link svg { display: none; }
  .mobile-label { display: inline; }
  .deck-button { min-width: 44px; min-height: 44px; font-size: .79rem; padding: .35rem; }
  .auth-link { padding: 0 .7rem; min-height: 38px; font-size: .82rem; }
  .burger-panel { top: 3.75rem; }
  .announcement-dropdown, .deck-menu { top: 3.7rem; }
}
@media (max-width: 405px) {
  .mobile-label { display: none; }
  .header-inner, .right { gap: .1rem; }
}
@media (max-width: 350px) {
  .logo { font-size: 1rem; }
  .logo-mark { width: 24px; height: 24px; }
  .header-inner { padding: 0 .1rem 0 .55rem; }
  .auth-link { padding: 0 .5rem; }
  .logo { gap: .25rem; font-size: .95rem; }
  .logo-mark { width: 21px; height: 21px; }
}
</style>
