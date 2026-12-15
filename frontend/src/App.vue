<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import Starfield from '@/components/fx/Starfield.vue'
import MistLayer from '@/components/fx/MistLayer.vue'
import SiteHeader from '@/components/SiteHeader.vue'
import SiteFooter from '@/components/SiteFooter.vue'
import CookiePreferences from '@/components/CookiePreferences.vue'
import { usePublicConfigStore } from '@/stores/usePublicConfigStore'

const publicConfig = usePublicConfigStore()
const route = useRoute()
const privateExperience = computed(() => route.meta.privateExperience === true)
const useRouteTransition = computed(() => route.name !== 'reading' && route.name !== 'result')
const showFooter = computed(() => route.name !== 'reading')

function syncSession(event: StorageEvent) {
  // Reload account-bound views if another tab changes or clears the credentials.
  if (event.storageArea === localStorage && (event.key === 'fv_token' || event.key === null)) {
    window.location.reload()
  }
}

onMounted(() => {
  if (!privateExperience.value) publicConfig.load()
  window.addEventListener('storage', syncSession)
})

onBeforeUnmount(() => {
  window.removeEventListener('storage', syncSession)
})
</script>

<template>
  <RouterView v-if="privateExperience" />
  <div v-else class="app-shell min-h-screen relative font-body">
    <MistLayer />
    <Starfield />
    <SiteHeader />
    <div class="page-content relative z-10 flex flex-col min-h-screen">
      <RouterView v-slot="{ Component }">
        <Transition v-if="useRouteTransition" name="fade" mode="out-in">
          <component :is="Component" />
        </Transition>
        <component v-else :is="Component" />
      </RouterView>
      <CookiePreferences v-if="showFooter" />
      <SiteFooter v-if="showFooter" />
    </div>
  </div>
</template>

<style>
.app-shell { color: var(--ink); }
.page-content { padding-top: 4.25rem; }
@media (max-width: 620px) { .page-content { padding-top: 3.75rem; } }
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.14s ease;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

</style>
