import { httpClient } from './httpClient'
import { accountSessionVersion, clearAccountSession } from '@/utils/accountSession'
import { SpreadType, type DeckType, type Reading, type SpreadInfo } from '@/types'
import type { GuestContinuation } from '@/utils/guestReading'
import type { ReadingHistoryPage } from '@/types/history'

export interface GuestReadingResponse extends GuestContinuation {
  reading: Reading
}

export interface ReadingStreamHandlers {
  onCards: (reading: Reading) => void
  onChunk: (delta: string) => void
  onDone: () => void
  onError?: (error: unknown) => void
}

export interface ReadingApiError extends Error {
  status?: number
  code?: string
  suggestedQuestion?: string | null
}

export interface QuestionValidationResponse {
  status: 'accepted' | 'needs_rewrite' | 'rejected'
  reason: string
  suggestedQuestion: string | null
  message: string
  canContinue: boolean
  requiresSubscription: boolean
}

type StreamEvent =
  | { type: 'cards'; reading: Reading }
  | { type: 'chunk'; delta: string }
  | { type: 'done' }
  | { type: 'error'; message?: string }

export const readingApi = {
  async createGuest(question: string, deckType: DeckType, signal?: AbortSignal): Promise<GuestReadingResponse> {
    const { data } = await httpClient.post<GuestReadingResponse>('/api/readings/guest', {
      spreadType: SpreadType.ThreeCard, question, deckType,
    }, { signal })
    return data
  },

  async guestPreview(ticket: string): Promise<Reading> {
    const { data } = await httpClient.post<Reading>('/api/readings/guest/preview', { ticket })
    return data
  },

  async unlockGuest(ticket: string): Promise<Reading> {
    const { data } = await httpClient.post<Reading>('/api/readings/guest/unlock', { ticket })
    return data
  },

  async create(
    spreadType: SpreadType,
    question: string,
    deckType: DeckType,
    questionWarningAcknowledged = false,
  ): Promise<Reading> {
    const { data } = await httpClient.post<Reading>('/api/readings', {
      spreadType,
      question,
      deckType,
      clientDate: todayLocal(),
      clientTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      questionWarningAcknowledged,
    })
    return data
  },

  async validateQuestion(
    spreadType: SpreadType,
    question: string,
    deckType: DeckType,
  ): Promise<QuestionValidationResponse> {
    const { data } = await httpClient.post<QuestionValidationResponse>('/api/readings/validate-question', {
      spreadType,
      question,
      deckType,
      clientDate: todayLocal(),
      clientTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    })
    return data
  },

  async createStream(
    spreadType: SpreadType,
    question: string,
    deckType: DeckType,
    handlers: ReadingStreamHandlers,
    signal?: AbortSignal,
    questionWarningAcknowledged = false,
  ): Promise<void> {
    const baseURL = (httpClient.defaults.baseURL ?? '').replace(/\/$/, '')
    const token = localStorage.getItem('fv_token')
    const session = accountSessionVersion()
    const assertCurrentSession = () => {
      if (session !== accountSessionVersion() || token !== localStorage.getItem('fv_token')) {
        throw new DOMException('Сеанс завершён', 'AbortError')
      }
    }

    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    if (token) headers.Authorization = `Bearer ${token}`

    let response: Response
    try {
      response = await fetch(`${baseURL}/api/readings/stream`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          spreadType,
          question,
          deckType,
          clientDate: todayLocal(),
          clientTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          questionWarningAcknowledged,
        }),
        signal,
      })
    } catch (e) {
      handlers.onError?.(e)
      throw e
    }

    assertCurrentSession()
    if (!response.ok || !response.body) {
      let message = 'Не удалось создать расклад'
      let code: string | undefined
      let suggestedQuestion: string | null | undefined
      try {
        const errBody = (await response.json()) as { message?: string; error?: string; suggestedQuestion?: string | null }
        code = errBody?.error
        suggestedQuestion = errBody?.suggestedQuestion
        if (errBody?.message) message = errBody.message
        else if (errBody?.error && errBody.error !== 'internal_error') message = errBody.error
      } catch {
        // body not JSON — keep default message
      }
      if (response.status === 401 && localStorage.getItem('fv_token')) {
        clearAccountSession()
        localStorage.removeItem('fv_token')
        localStorage.removeItem('fv_email')
        localStorage.removeItem('fv_user_id')
        localStorage.removeItem('fv_is_admin')
        if (typeof window !== 'undefined' && window.location.pathname !== '/auth') {
          window.location.assign('/auth')
        }
      }
      const error = new Error(message) as ReadingApiError
      error.status = response.status
      error.code = code
      error.suggestedQuestion = suggestedQuestion
      handlers.onError?.(error)
      throw error
    }

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let sawDone = false
    let streamError: Error | null = null

    const handleLine = (line: string) => {
      assertCurrentSession()
      const evt = parseEvent(line)
      if (!evt) return
      switch (evt.type) {
        case 'cards':
          handlers.onCards(evt.reading)
          break
        case 'chunk':
          handlers.onChunk(evt.delta)
          break
        case 'done':
          sawDone = true
          handlers.onDone()
          break
        case 'error':
          streamError = new Error(evt.message ?? 'Поток прерван')
          break
      }
    }

    try {
      while (true) {
        const { value, done } = await reader.read()
        assertCurrentSession()
        if (done) break
        buffer += decoder.decode(value, { stream: true })

        let newlineIdx: number
        while ((newlineIdx = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, newlineIdx).trim()
          buffer = buffer.slice(newlineIdx + 1)
          if (!line) continue
          handleLine(line)
        }
      }

      const trailing = buffer.trim()
      if (trailing) handleLine(trailing)
    } catch (e) {
      await reader.cancel().catch(() => undefined)
      handlers.onError?.(e)
      throw e
    } finally {
      reader.releaseLock()
    }

    assertCurrentSession()
    if (streamError) {
      handlers.onError?.(streamError)
      throw streamError
    }
    if (!sawDone) {
      const err = new Error('Поток прерван до завершения')
      handlers.onError?.(err)
      throw err
    }
  },

  async get(id: string): Promise<Reading> {
    const { data } = await httpClient.get<Reading>(`/api/readings/${id}`)
    return data
  },

  async history(): Promise<Reading[]> {
    const { data } = await httpClient.get<Reading[]>('/api/readings/history')
    return data
  },

  async searchHistory(query: string, page = 1, pageSize = 20): Promise<ReadingHistoryPage> {
    const { data } = await httpClient.post<ReadingHistoryPage>('/api/readings/history/search', { query, page, pageSize })
    return data
  },
  async historySummary(page = 1, pageSize = 20): Promise<ReadingHistoryPage> {
    const { data } = await httpClient.get<ReadingHistoryPage>('/api/readings/history/summary', { params: { page, pageSize } })
    return data
  },

  async delete(id: string): Promise<void> {
    await httpClient.delete(`/api/readings/${id}`)
  },

  async spreads(): Promise<SpreadInfo[]> {
    const { data } = await httpClient.get<SpreadInfo[]>('/api/cards/spreads')
    return data
  },
}

function todayLocal(): string {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

function parseEvent(line: string): StreamEvent | null {
  try {
    return JSON.parse(line) as StreamEvent
  } catch {
    return null
  }
}
