/** Production GitHub Pages origin for TON Connect manifest (must be absolute HTTPS). */
export const PRODUCTION_MANIFEST_URL =
  'https://faiqali-dot.github.io/tapEarn/tonconnect-manifest.json'

export const PRODUCTION_ICON_URL =
  'https://faiqali-dot.github.io/tapEarn/icon.png'

export const TON_TESTNET_EXPLORER_BASE = 'https://testnet.tonscan.org'

/** Public settlement / treasury proof explorer (mainnet Tonviewer by default). */
export const TONVIEWER_BASE = 'https://tonviewer.com'

export function resolvePublicTonviewerBase(): string {
  const fromEnv = (import.meta as any).env?.VITE_PUBLIC_TONVIEWER_BASE as string | undefined
  if (fromEnv) return fromEnv.replace(/\/+$/, '')
  return TONVIEWER_BASE
}

/** Official public treasury (optional build-time value; API may override at runtime). */
export function resolvePublicTreasuryAddress(): string | null {
  const fromEnv = (import.meta as any).env?.VITE_PUBLIC_TON_TREASURY_ADDRESS as
    | string
    | undefined
  const trimmed = typeof fromEnv === 'string' ? fromEnv.trim() : ''
  return trimmed || null
}

export function maskWalletAddress(address: string | null | undefined): string | null {
  if (!address || typeof address !== 'string') return null
  const trimmed = address.trim()
  if (trimmed.length < 10) return `${trimmed.slice(0, 2)}…`
  return `${trimmed.slice(0, 4)}…${trimmed.slice(-4)}`
}

export function resolveTonConnectManifestUrl(): string {
  const fromEnv = (import.meta as any).env?.VITE_TON_CONNECT_MANIFEST_URL as string | undefined
  if (fromEnv) return fromEnv

  if (typeof window !== 'undefined') {
    const host = window.location.hostname
    if (host === 'faiqali-dot.github.io' || host.endsWith('.github.io')) {
      return PRODUCTION_MANIFEST_URL
    }
    // Local dev: absolute URL so Telegram Mini App webviews can fetch the manifest
    if (host === 'localhost' || host === '127.0.0.1') {
      return `${window.location.origin}/tonconnect-manifest.json`
    }
  }

  const baseUrl = import.meta.env.BASE_URL
  if (baseUrl.startsWith('http://') || baseUrl.startsWith('https://')) {
    return `${baseUrl.replace(/\/$/, '')}/tonconnect-manifest.json`
  }

  if (typeof window !== 'undefined') {
    const base = baseUrl.startsWith('/') ? baseUrl : `/${baseUrl}`
    return `${window.location.origin}${base}tonconnect-manifest.json`.replace(/([^:]\/)\/+/g, '$1')
  }

  return PRODUCTION_MANIFEST_URL
}

export function tonExplorerAddressUrl(address: string): string {
  return `${TON_TESTNET_EXPLORER_BASE}/address/${address}`
}

export function tonExplorerTxUrl(txHash: string): string {
  return `${TON_TESTNET_EXPLORER_BASE}/tx/${txHash}`
}

export function tonviewerAddressUrl(address: string): string {
  return `${resolvePublicTonviewerBase()}/${encodeURIComponent(address)}`
}

export function tonviewerTxUrl(txHash: string): string {
  return `${resolvePublicTonviewerBase()}/transaction/${encodeURIComponent(txHash)}`
}
