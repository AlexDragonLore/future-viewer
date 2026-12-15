import { computed, onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'
import { useReadingStore } from '@/stores/useReadingStore'
import { safeMarkdown } from '@/utils/safeMarkdown'

// The model often divides a card name and its Markdown delimiters across tokens.
// Close an unfinished emphasis only for display. Never change the stored answer.
function liveMarkdown(source: string) {
  const line = source.slice(source.lastIndexOf('\n') + 1)
  if (/^#{1,3}\s*$/u.test(line)) return source.slice(0, -line.length)
  if ((line.match(/\*\*/gu)?.length ?? 0) % 2) {
    const end = source.trimEnd()
    if (end.endsWith('**')) return end.slice(0, -2)
    return end.replace(/\*$/u, '') + '**'
  }
  return source.replace(/(?<!\*)\*$/u, '')
}

// Split text nodes only after sanitizing the Markdown. The headings, emphasis,
// links and lists are already built, so revealing a word cannot cut an HTML tag.
function* revealWords(source: Node, target: Node, cursor: { visible: number, offset: number }): Generator<string> {
  for (const child of source.childNodes) {
    if (child.nodeType !== Node.TEXT_NODE) {
      const element = target.appendChild(child.cloneNode(false))
      yield* revealWords(child, element, cursor)
      continue
    }
    const value = child.textContent ?? ''
    const kept = Math.min(value.length, Math.max(0, cursor.visible - cursor.offset))
    if (kept) target.appendChild(document.createTextNode(value.slice(0, kept)))
    cursor.offset += kept
    for (const match of value.slice(kept).matchAll(/\s+|\S+\s*/gu)) {
      const word = match[0]
      cursor.offset += word.length
      if (!word.trim()) {
        target.appendChild(document.createTextNode(word))
        continue
      }
      const span = document.createElement('span')
      span.className = 'arriving-word'
      span.textContent = word
      target.appendChild(span)
      yield word
    }
  }
}

export function useInterpretationFlow(reducedMotion: Ref<boolean>, onProgress: () => void) {
  const store = useReadingStore()
  const prose = ref<HTMLElement | null>(null)
  const text = computed(() => store.streamingText || store.current?.interpretation || '')
  const live = computed(() => !store.current?.isPreview && !store.streamingDone
    && (store.loading || store.cardsReady || Boolean(store.streamingText)))
  const playing = ref(false)
  const bypass = ref(false)
  const canSkip = computed(() => (playing.value || live.value) && Boolean(text.value)
    && !bypass.value && !reducedMotion.value && !store.error)

  let timer: ReturnType<typeof setTimeout> | null = null
  let snapshot = ''
  let parsed = ''
  let html = ''
  let words: Generator<string> | null = null
  let cursor = { visible: 0, offset: 0 }
  let pace = 1
  let lastParse = -Infinity
  let lastArrival = -Infinity

  function stop() {
    if (timer !== null) clearTimeout(timer)
    timer = null
    words = null
    playing.value = false
  }

  function showImmediately() {
    stop()
    bypass.value = true
    if (!prose.value) return
    snapshot = text.value
    parse(snapshot)
    prose.value.innerHTML = html
  }

  function parse(markdown: string) {
    if (parsed === markdown) return
    parsed = markdown
    html = safeMarkdown(markdown)
    lastParse = performance.now()
  }

  function schedule(delay: number) {
    if (timer !== null) return
    timer = setTimeout(advance, delay)
  }

  function advance() {
    timer = null
    const element = prose.value
    if (!element) return
    if (!words) {
      // Read the latest network snapshot only when we need more words.
      // Dense deltas cannot cause a full Markdown parse on every animation tick.
      const now = performance.now()
      const interval = text.value.length > 10_000 ? 240 : 120
      const wait = lastParse + interval - now
      if (live.value && wait > 0) return schedule(wait)

      // Wait at most 210 ms for the other half of a split word. A stalled
      // connection must still let the reader see everything received so far.
      const hold = lastArrival + 210 - now
      const incoming = text.value
      const complete = live.value && !bypass.value && !reducedMotion.value && hold > 0
        ? incoming.replace(/\S+$/u, '')
        : incoming
      if (complete === snapshot && complete !== incoming) return schedule(hold)
      snapshot = complete
      parse(live.value ? liveMarkdown(snapshot) : snapshot)
      if (bypass.value || reducedMotion.value) {
        element.innerHTML = html
        return
      }
      const template = document.createElement('template')
      template.innerHTML = html
      cursor = { visible: element.textContent?.trimEnd().length ?? 0, offset: 0 }
      element.replaceChildren()
      words = revealWords(template.content, element, cursor)
    }

    // For a large backlog reveal short groups, keeping the catch-up time
    // bounded even on a ten-card reading. Never rush the last chunk on done.
    pace = Math.max(pace, Math.ceil((text.value.length - Math.max(cursor.visible, cursor.offset)) / 120))
    const start = cursor.offset
    let word = ''
    while (cursor.offset - start < pace) {
      const next = words.next()
      if (next.done) {
        words = null
        break
      }
      word = next.value.trimEnd()
    }
    if (word) onProgress()
    if (words || snapshot !== text.value) {
      const pause = /[.!?…]$/u.test(word) ? 48 : /[,;:]$/u.test(word) ? 24 : 0
      schedule(62 + pause)
    } else {
      // Remove transient spans. The final DOM is exactly the same as history.
      element.innerHTML = html
      playing.value = false
      pace = 1
    }
  }

  watch([() => store.current?.id, text, live, reducedMotion, () => store.error, prose],
    ([id, value, receiving, reduce, error, element], previous) => {
      if (id !== previous?.[0] || (receiving && !previous?.[2]) || !value.startsWith(snapshot)) {
        stop()
        element?.replaceChildren()
        snapshot = parsed = html = ''
        cursor = { visible: 0, offset: 0 }
        lastParse = -Infinity
        pace = 1
        const firstView = id && store.takeFirstView(id)
        bypass.value = !firstView && !receiving
        playing.value = Boolean(firstView && value && !reduce && !error)
      }
      if (value !== previous?.[1]) lastArrival = performance.now()
      if (!element || !id) return
      if (error || ((bypass.value || reduce) && !receiving)) {
        showImmediately()
        return
      }
      if (reduce && playing.value) showImmediately()
      if (value === snapshot && !words && (receiving || value === parsed)) return
      playing.value = !bypass.value && !reduce
      schedule(0)
    }, { immediate: true, flush: 'post' })

  function onVisibilityChange() {
    // Background tabs throttle timers. Don't leave a finished answer queued for the reader's return.
    if (document.hidden && (playing.value || live.value)) showImmediately()
  }

  onMounted(() => document.addEventListener('visibilitychange', onVisibilityChange))
  onBeforeUnmount(() => {
    document.removeEventListener('visibilitychange', onVisibilityChange)
    stop()
  })

  return { prose, text, live, playing, canSkip, showImmediately }
}
