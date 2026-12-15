<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useProfileStore } from '@/stores/useProfileStore'
import { useAuthStore } from '@/stores/useAuthStore'
import SubscriptionBanner from '@/components/SubscriptionBanner.vue'
import PrivacyCenter from '@/components/PrivacyCenter.vue'
import { extractApiError } from '@/api/httpClient'
import { usePrivacyStore } from '@/stores/usePrivacyStore'

const store = useProfileStore()
const auth = useAuthStore()
const privacy = usePrivacyStore()
const saving = ref(false)

const firstName = ref('')
const lastName = ref('')
const birthYear = ref('')
const personalizationError = ref<string | null>(null)
const personalizationSaved = ref(false)
const accessExpiresLabel = computed(() => {
  const expiresAt = auth.subscription?.expiresAt
  if (!expiresAt) return null
  return new Date(expiresAt).toLocaleDateString()
})
const accessMessage = computed(() =>
  auth.isSubscribed ? 'Продлить доступ' : 'Полный доступ',
)
const accessButtonLabel = computed(() =>
  auth.isSubscribed ? 'Продлить доступ' : 'Оплатить доступ',
)
const personalizationConsentActive = computed(() => privacy.consents.some((consent) =>
  consent.consentType.toLowerCase() === 'personalization' && !consent.revokedAt,
))

watch(
  () => store.personalization,
  (value) => {
    firstName.value = value?.firstName ?? ''
    lastName.value = value?.lastName ?? ''
    birthYear.value = value?.birthYear ? String(value.birthYear) : ''
  },
  { immediate: true },
)

onMounted(() => {
  store.loadAll()
  if (auth.isAuthenticated) {
    auth.refreshSubscription()
  }
})

async function savePersonalization() {
  if (!personalizationConsentActive.value || saving.value) return
  saving.value = true
  personalizationError.value = null
  personalizationSaved.value = false
  try {
    await store.savePersonalization({
      firstName: firstName.value.trim() || null,
      lastName: lastName.value.trim() || null,
      birthYear: birthYear.value ? Number(birthYear.value) : null,
    })
    personalizationSaved.value = true
  } catch (e) {
    personalizationError.value = extractApiError(e, 'Не удалось сохранить изменения')
  } finally {
    saving.value = false
  }
}

async function deleteMemory(id: string) {
  personalizationError.value = null
  try {
    await store.deleteMemoryRule(id)
  } catch (e) {
    personalizationError.value = extractApiError(e, 'Не удалось удалить память')
  }
}

async function clearMemory() {
  personalizationError.value = null
  try {
    await store.clearMemory()
  } catch (e) {
    personalizationError.value = extractApiError(e, 'Не удалось очистить память')
  }
}
</script>

<template>
  <main class="profile-page w-full min-h-screen px-4 sm:px-6 py-8 sm:py-10 max-w-3xl mx-auto">
    <header class="mb-8 text-center">
      <div class="profile-kicker text-mystic-accent text-xs tracking-[0.4em] mb-2">Личный кабинет</div>
      <h1 class="profile-title font-display text-4xl gold-text">{{ auth.email ?? 'Мой профиль' }}</h1>
      <nav class="profile-navigation" aria-label="Разделы профиля">
        <a href="#profile-access">Доступ</a>
        <a href="#profile-personalization">Персонализация</a>
        <a href="#privacy-center">Мои данные</a>
      </nav>
    </header>

    <section id="profile-access" class="mystic-card p-4 sm:p-6 mb-6" data-testid="profile-access">
      <h2>Доступ к раскладам</h2>
      <p v-if="auth.subscriptionLoading" role="status">Проверяю доступ…</p>
      <div v-else-if="!auth.subscription" role="alert">
        <p>Пока не удалось проверить доступ.</p>
        <button type="button" class="memory-action mt-3" @click="auth.refreshSubscription()">Проверить ещё раз</button>
      </div>
      <template v-else>
        <p class="access-summary">
          <template v-if="auth.isSubscribed">
            Платный доступ активен<template v-if="accessExpiresLabel"> до {{ accessExpiresLabel }}</template>.
            Автосписаний нет. Продлить доступ можно вручную.
          </template>
          <template v-else>
            Первый расклад на 3 карты — бесплатно, затем — одна карта в день.
            <span>
              {{ auth.canCreateReading ? 'Сегодня доступен бесплатный расклад.' : 'Бесплатный расклад на сегодня уже использован.' }}
            </span>
          </template>
        </p>
        <SubscriptionBanner :message="accessMessage" :button-label="accessButtonLabel" />
      </template>
    </section>

    <section id="profile-personalization" class="mystic-card p-4 sm:p-6 mb-6" data-testid="profile-personalization">
      <h2>Персонализация и память</h2>
      <div v-if="store.loading" role="status" data-testid="profile-loading">Загружаю настройки…</div>
      <div v-else-if="store.error" role="alert" data-testid="profile-error">
        <p>{{ store.error }}</p>
        <button type="button" class="memory-action mt-3" @click="store.loadAll()">Загрузить ещё раз</button>
      </div>
      <template v-else>
        <p class="access-summary">Все поля необязательны. Персонализация доступна только при отдельном согласии.</p>
        <form @submit.prevent="savePersonalization" @input="personalizationSaved = false">
          <fieldset class="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4" :disabled="!personalizationConsentActive || saving">
            <label>Имя
              <input v-model="firstName" class="profile-input" maxlength="80" autocomplete="given-name" data-testid="profile-first-name" />
            </label>
            <label>Фамилия
              <input v-model="lastName" class="profile-input" maxlength="80" autocomplete="family-name" data-testid="profile-last-name" />
            </label>
            <label>Год рождения
              <input v-model="birthYear" class="profile-input" type="number" min="1900"
                :max="new Date().getFullYear() - 18" inputmode="numeric" autocomplete="bday-year" data-testid="profile-birth-year" />
            </label>
          </fieldset>
          <button type="submit" class="memory-action primary" :disabled="!personalizationConsentActive || saving"
            data-testid="save-personalization">
            {{ saving ? 'Сохраняю…' : 'Сохранить' }}
          </button>
          <p v-if="personalizationSaved" role="status" class="text-sm text-mystic-accent mt-2">Сохранено</p>
          <p v-if="!privacy.loading && !personalizationConsentActive" class="text-sm mt-2">
            Персонализация выключена. <a href="#privacy-center" class="underline">Проверить согласия</a>
          </p>
          <p v-if="personalizationError" role="alert" class="text-sm text-red-300 mt-2">{{ personalizationError }}</p>
        </form>

        <div class="memory-head">
          <span>Память ИИ</span>
          <button
            v-if="store.personalization?.memoryRules.length"
            class="memory-action"
            @click="clearMemory"
            data-testid="clear-memory"
          >
            Очистить
          </button>
        </div>
        <div v-if="!store.personalization?.memoryRules.length" class="text-sm text-mystic-silver/60">
          ИИ пока ничего не сохранил для будущих раскладов.
        </div>
        <ul v-else class="memory-list">
          <li v-for="rule in store.personalization.memoryRules" :key="rule.id" class="memory-row">
            <span>{{ rule.text }}</span>
            <button class="memory-action" @click="deleteMemory(rule.id)" data-testid="delete-memory-rule">Удалить</button>
          </li>
        </ul>
      </template>
    </section>

    <PrivacyCenter />
  </main>
</template>

<style scoped>
.profile-navigation { display: flex; flex-wrap: wrap; column-gap: 1.25rem; justify-content: center; margin: .85rem auto 0; }
.profile-navigation a { display: inline-flex; align-items: center; min-height: 44px; color: var(--gold); font-size: .94rem; }
.profile-navigation a:hover { text-decoration: underline; }
.profile-kicker { text-transform: uppercase; }
.profile-page h2 { font-size: 1.55rem; margin-bottom: .65rem; }
.access-summary { color: var(--subtle); line-height: 1.6; margin-bottom: 1rem; font-size: .94rem; }
fieldset, label { min-width: 0; }
label { font-size: .9rem; }
.profile-title {
  overflow-wrap: anywhere;
}
.profile-input {
  display: block;
  margin-top: .35rem;
  font-size: 1rem;
  width: 100%;
  border: 1px solid rgba(245, 194, 107, 0.25);
  border-radius: 8px;
  background: rgba(0, 0, 0, 0.25);
  padding: 0.7rem 0.8rem;
  color: #e0d4ba;
  outline: none;
}
.profile-input:focus {
  border-color: #f5c26b;
}
.memory-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  margin: 1.2rem 0 0.75rem;
  font-size: 0.72rem;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: rgba(245, 194, 107, 0.8);
}
.memory-list {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}
.memory-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.7rem 0.8rem;
  border: 1px solid rgba(245, 194, 107, 0.15);
  border-radius: 8px;
  background: rgba(0, 0, 0, 0.22);
  color: rgba(224, 212, 186, 0.86);
  font-size: 0.86rem;
  line-height: 1.45;
  overflow-wrap: anywhere;
}
.memory-action {
  min-height: 44px;
  flex: 0 0 auto;
  border: 1px solid rgba(245, 194, 107, 0.28);
  border-radius: 8px;
  padding: 0.45rem 0.7rem;
  color: #f5c26b;
  background: rgba(245, 194, 107, 0.06);
  font-size: .9rem;
}
.memory-action.primary {
  width: 100%;
  padding: 0.7rem;
}
.memory-action:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
@media (max-width: 640px) {
  .profile-page {
    padding-top: 2rem;
    padding-bottom: 2.5rem;
  }
  .profile-kicker {
    letter-spacing: 0.14em;
  }
  .profile-title {
    font-size: 2rem;
    line-height: 1.15;
  }
  .memory-row {
    flex-direction: column;
  }
}
</style>
