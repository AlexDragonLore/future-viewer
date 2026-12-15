import { clearAccountSession, accountSessionVersion, resetOnAccountChange } from '@/utils/accountSession'
import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { authApi } from '@/api/authApi'
import { subscriptionApi } from '@/api/subscriptionApi'
import { trackGoal, trackGoalOnce } from '@/analytics/metrika'
import { getGuestContinuation, saveGuestContinuation } from '@/utils/guestReading'
import type { AuthResponse, RegisterPayload, RegisterResponse, SubscriptionStatus } from '@/types'

export const useAuthStore = defineStore('auth', () => {
  const token = ref<string | null>(localStorage.getItem('fv_token'))
  const email = ref<string | null>(localStorage.getItem('fv_email'))
  const userId = ref<string | null>(localStorage.getItem('fv_user_id'))
  const isAdmin = ref<boolean>(localStorage.getItem('fv_is_admin') === 'true')
  const subscription = ref<SubscriptionStatus | null>(null)
  const subscriptionLoading = ref(false)
  let subscriptionGeneration = 0
  let subscriptionRequest: { session: number; token: string; promise: Promise<void> } | null = null
  resetOnAccountChange({ subscription, subscriptionLoading }, () => {
    subscriptionGeneration++
    subscriptionRequest = null
  })

  const isAuthenticated = computed(() => !!token.value)
  const isSubscribed = computed(() => subscription.value?.isActive ?? false)
  const canCreateReading = computed(() => subscription.value?.canCreateFreeReading ?? true)
  const canCreateIntroReading = computed(() => subscription.value?.canCreateIntroReading ?? false)

  function persist(account: AuthResponse | null) {
    const newToken = account?.accessToken ?? null
    const newEmail = account?.email ?? null
    const newUserId = account?.userId ?? null
    const newIsAdmin = account?.isAdmin ?? false
    clearAccountSession()
    subscription.value = null
    subscriptionLoading.value = false
    token.value = newToken
    email.value = newEmail
    userId.value = newUserId
    isAdmin.value = newIsAdmin
    if (newEmail) localStorage.setItem('fv_email', newEmail)
    else localStorage.removeItem('fv_email')
    if (newUserId) localStorage.setItem('fv_user_id', newUserId)
    else localStorage.removeItem('fv_user_id')
    if (newIsAdmin) localStorage.setItem('fv_is_admin', 'true')
    else localStorage.removeItem('fv_is_admin')
    if (account?.guestReading) {
      saveGuestContinuation({
        ticket: account.guestReading.ticket, expiresAt: account.guestReading.expiresAt, ownerUserId: account.userId,
      })
    } else {
      // Discard any authenticated continuation that belonged to the previous account.
      getGuestContinuation()
    }
    // Other tabs reload on this event, so publish the complete owner identity first.
    if (newToken) localStorage.setItem('fv_token', newToken)
    else localStorage.removeItem('fv_token')
  }

  async function login(e: string, password: string) {
    const response = await authApi.login(e, password)
    persist(response)
    void refreshSubscription()
  }

  async function register(payload: RegisterPayload): Promise<RegisterResponse> {
    const response = await authApi.register(payload)
    trackGoal('registration_submitted')
    return response
  }

  async function verifyEmail(token: string) {
    const response = await authApi.verifyEmail(token)
    persist(response)
    trackGoalOnce('email_verified', response.userId)
    void refreshSubscription()
  }

  async function resendVerification(e: string) {
    await authApi.resendVerification(e)
  }

  async function forgotPassword(e: string) {
    await authApi.forgotPassword(e)
  }

  async function resetPassword(resetToken: string, newPassword: string) {
    const response = await authApi.resetPassword(resetToken, newPassword)
    persist(response)
    void refreshSubscription()
  }

  function logout() {
    persist(null)
    subscription.value = null
  }

  function refreshSubscription({ force = false }: { force?: boolean } = {}): Promise<void> {
    const activeToken = token.value
    if (!activeToken) {
      subscriptionGeneration++
      subscriptionRequest = null
      subscription.value = null
      subscriptionLoading.value = false
      return Promise.resolve()
    }
    const session = accountSessionVersion()
    if (!force && subscriptionRequest?.session === session && subscriptionRequest.token === activeToken) {
      return subscriptionRequest.promise
    }
    // A mutation must observe status after that mutation, even if a page refresh is in flight.
    const generation = ++subscriptionGeneration
    const isCurrent = () => generation === subscriptionGeneration
      && session === accountSessionVersion() && token.value === activeToken
    subscriptionLoading.value = true
    const promise = subscriptionApi.status()
      .then(value => { if (isCurrent()) subscription.value = value })
      .catch(() => { if (isCurrent()) subscription.value = null })
      .finally(() => {
        if (!isCurrent()) return
        subscriptionRequest = null
        subscriptionLoading.value = false
      })
    subscriptionRequest = { session, token: activeToken, promise }
    return promise
  }

  return {
    token,
    email,
    userId,
    isAdmin,
    subscription,
    subscriptionLoading,
    isAuthenticated,
    isSubscribed,
    canCreateReading,
    canCreateIntroReading,
    login,
    register,
    verifyEmail,
    resendVerification,
    forgotPassword,
    resetPassword,
    logout,
    refreshSubscription,
  }
})
