import React, { useState, useEffect, useCallback } from 'react'
import { motion } from 'framer-motion'
import { useTonConnectUI, useTonAddress, useTonWallet } from '@tonconnect/ui-react'
import { useTelegram } from '../hooks/useTelegram'
import { GameState } from '../types/game'
import { apiService } from '../services/api'
import { tonExplorerAddressUrl } from '../config/ton'
import {
  Wallet,
  Copy,
  Check,
  ExternalLink,
  Shield,
  AlertCircle,
  BadgeCheck,
} from 'lucide-react'

interface ConnectWalletScreenProps {
  gameState: GameState
  onSetWalletConnection: (connected: boolean, address?: string) => void
}

const ConnectWalletScreen: React.FC<ConnectWalletScreenProps> = ({
  gameState,
  onSetWalletConnection,
}) => {
  const [tonConnectUI] = useTonConnectUI()
  const address = useTonAddress(true)
  const wallet = useTonWallet()
  const { hapticFeedback, showAlert, showConfirm } = useTelegram()
  const [isConnecting, setIsConnecting] = useState(false)
  const [copied, setCopied] = useState(false)
  const [walletVerified, setWalletVerified] = useState(Boolean(gameState.walletVerified))
  const [isVerifying, setIsVerifying] = useState(false)

  const connected = !!address && !!wallet

  useEffect(() => {
    if (connected && address) {
      onSetWalletConnection(true, address)
    } else {
      onSetWalletConnection(false)
      setWalletVerified(false)
    }
  }, [connected, address, onSetWalletConnection])

  useEffect(() => {
    setWalletVerified(Boolean(gameState.walletVerified))
  }, [gameState.walletVerified])

  const handleConnect = async () => {
    try {
      setIsConnecting(true)
      tonConnectUI.setConnectRequestParameters({
        state: 'ready',
        value: { tonProof: '<placeholder>' },
      })
      await tonConnectUI.connectWallet()
      hapticFeedback('light')
    } catch (error) {
      console.error('Connection failed:', error)
      showAlert('Failed to connect wallet. Please try again.')
    } finally {
      setIsConnecting(false)
      tonConnectUI.setConnectRequestParameters(null)
    }
  }

  const handleVerifyWallet = useCallback(async () => {
    if (!wallet?.account) {
      showAlert('Connect a wallet first.')
      return
    }

    try {
      setIsVerifying(true)
      const challenge = await apiService.getTonProofChallenge()
      const nonce = challenge.data.nonce

      tonConnectUI.setConnectRequestParameters({
        state: 'ready',
        value: { tonProof: nonce },
      })

      const reconnect = await tonConnectUI.connectWallet()
      const tonProof = reconnect?.connectItems?.tonProof
      if (!tonProof || tonProof.name !== 'ton_proof') {
        throw new Error('Wallet did not return ton_proof')
      }
      if ('error' in tonProof) {
        throw new Error(tonProof.error.message || 'ton_proof rejected')
      }

      if (!wallet.account.publicKey) {
        throw new Error('Wallet public key unavailable')
      }

      const result = await apiService.verifyTonProof({
        address: wallet.account.address,
        publicKey: wallet.account.publicKey,
        proof: tonProof.proof as any,
      })

      setWalletVerified(true)
      hapticFeedback('light')
      showAlert(`Wallet verified (testnet): ${result.data.walletAddress.slice(0, 8)}…`)
    } catch (error: any) {
      console.error('Verify failed:', error)
      showAlert(error?.message || 'Wallet verification failed')
    } finally {
      setIsVerifying(false)
      tonConnectUI.setConnectRequestParameters(null)
    }
  }, [wallet, tonConnectUI, hapticFeedback, showAlert])

  const handleDisconnect = async () => {
    const confirmed = await showConfirm('Disconnect your testnet wallet?')
    if (!confirmed) return
    try {
      await tonConnectUI.disconnect()
      setWalletVerified(false)
      hapticFeedback('light')
    } catch {
      showAlert('Failed to disconnect wallet.')
    }
  }

  const copyAddress = async () => {
    if (!address) return
    try {
      await navigator.clipboard.writeText(address)
      setCopied(true)
      hapticFeedback('light')
      setTimeout(() => setCopied(false), 2000)
    } catch {
      /* ignore */
    }
  }

  const walletFeatures = [
    {
      title: 'Verify Wallet Ownership',
      description: 'Cryptographic ton_proof — required before referral TON can be sent',
      icon: BadgeCheck,
      color: 'from-purple-500 to-violet-500',
    },
    {
      title: 'Secure & Non-custodial',
      description: 'Server never holds keys; YP stays off-chain; Stars checkout is separate',
      icon: Shield,
      color: 'from-green-500 to-emerald-500',
    },
  ]

  return (
    <div className="min-h-screen p-4">
      <div className="text-center mb-6">
        <h1 className="text-2xl font-bold text-gray-800 mb-2">Payout wallet</h1>
        <p className="text-gray-600">Connect and verify the wallet that can receive referral TON</p>
      </div>

      <div className="tg-card p-6 mb-6">
        <div className="text-center">
          <div
            className={`w-20 h-20 mx-auto mb-4 rounded-full flex items-center justify-center ${
              connected ? 'bg-green-100' : 'bg-gray-100'
            }`}
          >
            <Wallet className={`w-10 h-10 ${connected ? 'text-green-600' : 'text-gray-600'}`} />
          </div>

          <h2 className="text-xl font-bold text-gray-800 mb-2">
            {connected ? 'Wallet Connected' : 'Wallet Not Connected'}
          </h2>

          {!connected ? (
            <button
              onClick={handleConnect}
              disabled={isConnecting}
              className="tg-button w-full max-w-xs disabled:opacity-50"
            >
              {isConnecting ? 'Connecting…' : 'Connect TON Wallet (Testnet)'}
            </button>
          ) : (
            <div className="space-y-2 max-w-xs mx-auto">
              <button onClick={handleDisconnect} className="tg-button-secondary w-full">
                Disconnect
              </button>
              {!walletVerified && (
                <button
                  onClick={handleVerifyWallet}
                  disabled={isVerifying}
                  className="tg-button w-full disabled:opacity-50"
                >
                  {isVerifying ? 'Verifying…' : 'Verify Wallet (ton_proof)'}
                </button>
              )}
              {walletVerified && (
                <p className="text-sm text-green-700 flex items-center justify-center gap-1">
                  <BadgeCheck className="w-4 h-4" /> Verified testnet wallet
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {connected && address && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="tg-card p-4 mb-6"
        >
          <h3 className="text-lg font-semibold text-gray-800 mb-4">Wallet Information</h3>
          <div className="space-y-3">
            <div className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
              <span className="text-sm text-gray-600">Address</span>
              <div className="flex items-center space-x-2">
                <span className="text-sm font-mono text-gray-800">
                  {address.slice(0, 8)}…{address.slice(-8)}
                </span>
                <button onClick={copyAddress} className="p-1 text-gray-500">
                  {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <div className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
              <span className="text-sm text-gray-600">Network</span>
              <span className="text-sm font-medium text-amber-700">TON Testnet</span>
            </div>
            <button
              onClick={() => window.open(tonExplorerAddressUrl(address), '_blank')}
              className="w-full p-3 bg-blue-50 text-blue-600 rounded-lg flex items-center justify-center space-x-2"
            >
              <ExternalLink className="w-4 h-4" />
              <span>View on testnet.tonscan.org</span>
            </button>
          </div>
        </motion.div>
      )}

      <div className="tg-card p-4 mb-6">
        <h3 className="font-semibold mb-1">Subscription is 100 Stars</h3>
        <p className="text-sm text-gray-600">
          Pay from the You tab. This screen only connects the wallet that can receive referral TON later.
        </p>
      </div>

      <div className="tg-card p-4 mb-6">
        <h3 className="text-lg font-semibold text-gray-800 mb-4">Wallet Features</h3>
        <div className="space-y-3">
          {walletFeatures.map((feature, index) => {
            const IconComponent = feature.icon
            return (
              <motion.div
                key={feature.title}
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: index * 0.1 }}
                className="flex items-center space-x-3 p-3 bg-gray-50 rounded-lg"
              >
                <div
                  className={`w-10 h-10 bg-gradient-to-r ${feature.color} rounded-full flex items-center justify-center`}
                >
                  <IconComponent className="w-5 h-5 text-white" />
                </div>
                <div className="flex-1">
                  <h4 className="font-medium text-gray-800">{feature.title}</h4>
                  <p className="text-sm text-gray-600">{feature.description}</p>
                </div>
              </motion.div>
            )
          })}
        </div>
      </div>

      <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
        <div className="flex items-start space-x-3">
          <AlertCircle className="w-5 h-5 text-blue-600 mt-0.5 flex-shrink-0" />
          <div>
            <h4 className="font-medium text-blue-800 mb-1">Your keys stay in your wallet</h4>
            <p className="text-sm text-blue-700">
              YP stays off-chain. YORZA never stores your seed phrase. Referral TON is sent only after a Stars payment is confirmed.
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}

export default ConnectWalletScreen
