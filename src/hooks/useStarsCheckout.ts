import { useCallback, useState } from 'react'
import { apiService } from '../services/api'
import { useTelegram } from './useTelegram'

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function openInvoice(url: string): Promise<string> {
  const webApp = window.Telegram?.WebApp
  if (!webApp?.openInvoice) return Promise.resolve('failed')
  return new Promise((resolve) => {
    webApp.openInvoice(url, (status) => resolve(status || 'failed'))
  })
}

/**
 * Invoice popup status is never treated as payment. Perks turn on only after
 * the backend has recorded Telegram's successful_payment.
 */
export function useStarsCheckout(onConfirmed: () => void | Promise<void>) {
  const { showAlert } = useTelegram()
  const [busy, setBusy] = useState(false)

  const start = useCallback(async () => {
    if (busy) return
    setBusy(true)
    try {
      const created = await apiService.createStarsInvoice()
      const popupStatus = await openInvoice(created.invoiceLink)
      const attempts = popupStatus === 'cancelled' || popupStatus === 'failed' ? 2 : 10
      let confirmed = false
      for (let i = 0; i < attempts; i += 1) {
        const status = await apiService.getStarsInvoice(created.paymentId)
        if (status.status === 'CONFIRMED') {
          confirmed = true
          break
        }
        if (status.status === 'FAILED' || status.status === 'EXPIRED') break
        await wait(1500)
      }
      if (confirmed) {
        await onConfirmed()
        showAlert('Subscription active for 30 days.')
        return
      }
      if (popupStatus === 'cancelled') {
        showAlert('Invoice closed. Telegram has not confirmed a payment.')
        return
      }
      showAlert('Telegram has not confirmed this payment yet. Perks stay off until it does.')
    } catch (error: any) {
      if (error?.status === 409) {
        showAlert(
          error?.message ||
            'You already have an active auto-renewing membership. Cancel it in Telegram Stars settings or wait until it expires before starting a new one.'
        )
        return
      }
      showAlert(error?.message || 'Could not start Stars checkout')
    } finally {
      setBusy(false)
    }
  }, [busy, onConfirmed, showAlert])

  return { start, busy }
}
