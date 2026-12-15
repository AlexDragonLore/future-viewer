import axios, { AxiosError, CanceledError } from 'axios'
import { accountSessionVersion, clearAccountSession } from '@/utils/accountSession'

export const httpClient = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '',
  headers: { 'Content-Type': 'application/json' },
})

const requestSessions = new WeakMap<object, number>()

// These public endpoints authenticate a one-time email link independently
// of the current account. An expired link doesn't invalidate its session.
function usesEmailLink(path?: string) {
  return path === '/api/auth/verify-email' || path === '/api/auth/reset-password'
}

httpClient.interceptors.request.use((config) => {
  requestSessions.set(config, accountSessionVersion())
  const token = localStorage.getItem('fv_token')
  if (token && config.headers && !usesEmailLink(config.url)) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

httpClient.interceptors.response.use(
  (response) => {
    if (requestSessions.get(response.config) !== accountSessionVersion()) {
      throw new CanceledError('Сеанс изменён. Повторите запрос.')
    }
    return response
  },
  (error: AxiosError) => {
    if (error.config && requestSessions.get(error.config) !== accountSessionVersion()) {
      return Promise.reject(new CanceledError('Сеанс изменён. Повторите запрос.'))
    }
    if (error.response?.status === 401 && !usesEmailLink(error.config?.url) && localStorage.getItem('fv_token')) {
      clearAccountSession()
      localStorage.removeItem('fv_token')
      localStorage.removeItem('fv_email')
      localStorage.removeItem('fv_user_id')
      localStorage.removeItem('fv_is_admin')
      if (typeof window !== 'undefined' && window.location.pathname !== '/auth') {
        window.location.assign('/auth')
      }
    }
    return Promise.reject(error)
  },
)

export function extractApiError(e: unknown, fallback = 'Что-то пошло не так'): string {
  const err = e as AxiosError<{ message?: string; error?: string; details?: string[] }>
  const data = err?.response?.data
  const rawInternalError = data?.error === 'internal_error'
  if (data) {
    if (Array.isArray(data.details) && data.details.length > 0) return data.details.join('; ')
    if (typeof data.message === 'string' && data.message) return data.message
    if (typeof data.error === 'string' && data.error && data.error !== 'internal_error') return data.error
  }
  if (err?.message && !rawInternalError) return err.message
  return fallback
}
