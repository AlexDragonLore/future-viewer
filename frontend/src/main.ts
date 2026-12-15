import { createApp, nextTick } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import { router } from './router'
import { startAnalytics } from './analytics/metrika'
import './assets/styles/main.css'

const app = createApp(App)
app.use(createPinia())
app.use(router)
const stopAnalytics = startAnalytics(router)
if (import.meta.hot) import.meta.hot.dispose(stopAnalytics)

async function mountApp() {
  try {
    // The initial route is lazy: reveal the site only after its view is mounted.
    await router.isReady()
    app.mount('#app')
    await nextTick()
    // A background tab opened from email may not get animation frames.
    // Unlock the mounted route in the same tick so it can already accept input.
    document.dispatchEvent(new Event('fv:app-ready'))
    const splash = document.getElementById('startup-splash')
    if (splash && !splash.classList.contains('startup-leaving')) {
      // Fallback when the standalone startup controller failed to load.
      document.body.classList.remove('startup-pending')
      const appRoot = document.getElementById('app')
      appRoot?.removeAttribute('inert')
      appRoot?.removeAttribute('aria-hidden')
      splash.remove()
    }
  } catch (error) {
    document.dispatchEvent(new Event('fv:app-error'))
    console.error('Unable to start the application', error)
  }
}

void mountApp()
