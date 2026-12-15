// Independent of the app bundle, including its failure and slow-network paths.
(() => {
  const splash = document.getElementById('startup-splash')
  const app = document.getElementById('app')
  const status = document.getElementById('startup-status')
  const retry = document.getElementById('startup-retry')
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  let ready = false
  document.body.classList.add('startup-pending')
  app.setAttribute('inert', '')
  app.setAttribute('aria-hidden', 'true')

  function showRetry(failed) {
    if (ready) return
    if (failed) clearTimeout(watchdog)
    status.textContent = failed ? 'Не удалось открыть сайт' : 'Загрузка занимает чуть больше времени…'
    splash.classList.toggle('startup-failed', failed)
    retry.hidden = false
  }

  const watchdog = setTimeout(() => showRetry(false), 12000)
  const onError = () => showRetry(true)
  document.addEventListener('fv:app-error', onError)
  window.addEventListener('error', onError)
  // Resource errors do not bubble. A failed entry module also needs a retry.
  const onResourceError = (event) => {
    if (event.target instanceof HTMLScriptElement && event.target.type === 'module') showRetry(true)
  }
  window.addEventListener('error', onResourceError, true)

  document.addEventListener('fv:app-ready', () => {
    ready = true
    clearTimeout(watchdog)
    document.removeEventListener('fv:app-error', onError)
    window.removeEventListener('error', onError)
    window.removeEventListener('error', onResourceError, true)
    // Reveal the prepared view immediately, including on repeat visits.
    app.removeAttribute('inert')
    app.removeAttribute('aria-hidden')
    document.body.classList.remove('startup-pending')
    splash.classList.add('startup-leaving')
    setTimeout(() => splash.remove(), motion.matches ? 0 : 200)
  }, { once: true })
})()
