import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Check,
  Copy,
  Flag,
  Loader2,
  LogOut,
  Shield,
  Users,
  Crown,
  Search,
  Plus,
} from 'lucide-react'
import { apiService } from '../services/api'
import type {
  ClanJoinMode,
  ClanLeaderboardEntry,
  ClanQuestView,
  ClanSummary,
} from '../types/game'
import ClanEmblem from '../components/clan/ClanEmblem'
import ClanQuestList from '../components/clan/ClanQuestList'

type Mode = 'overview' | 'create' | 'join' | 'browse'

const EMBLEMS = ['shield', 'sword', 'crown', 'flame', 'star', 'wolf', 'eagle', 'dragon']
const COLORS = [
  { id: 'gold-night', label: 'Gold' },
  { id: 'crimson-ink', label: 'Crimson' },
  { id: 'azure-depth', label: 'Azure' },
  { id: 'emerald-grove', label: 'Emerald' },
  { id: 'violet-dusk', label: 'Violet' },
  { id: 'amber-forge', label: 'Amber' },
]

const ClanScreen: React.FC = () => {
  const [loading, setLoading] = useState(true)
  const [enabled, setEnabled] = useState(true)
  const [clan, setClan] = useState<ClanSummary | null>(null)
  const [quests, setQuests] = useState<ClanQuestView[]>([])
  const [leaderboard, setLeaderboard] = useState<ClanLeaderboardEntry[]>([])
  const [browse, setBrowse] = useState<ClanSummary[]>([])
  const [mode, setMode] = useState<Mode>('overview')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [claimingId, setClaimingId] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [inviteCode, setInviteCode] = useState('')
  const [search, setSearch] = useState('')
  const [applications, setApplications] = useState<
    Array<{ id: string; displayName: string; message: string; createdAt: string }>
  >([])
  const [createForm, setCreateForm] = useState({
    name: '',
    tag: '',
    description: '',
    joinMode: 'INVITE_ONLY' as ClanJoinMode,
    emblem: 'shield',
    colorId: 'gold-night',
  })

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [mine, board] = await Promise.all([
        apiService.getMyClan(),
        apiService.getClanLeaderboard(10).catch(() => ({ seasonKey: null, entries: [] })),
      ])

      if (mine.enabled === false) {
        setEnabled(false)
        setClan(null)
        setQuests([])
        setLeaderboard([])
        return
      }

      setEnabled(true)
      setClan(mine.clan)
      setLeaderboard(board.entries || [])

      if (mine.clan?.id) {
        const [q, apps] = await Promise.all([
          apiService.getClanQuests(mine.clan.id),
          mine.clan.myRole === 'LEADER' || mine.clan.myRole === 'OFFICER'
            ? apiService.listClanApplications(mine.clan.id).catch(() => [])
            : Promise.resolve([]),
        ])
        setQuests(q.quests || [])
        setApplications(apps)
      } else {
        setQuests([])
        setApplications([])
        const list = await apiService.browseClans('', 20).catch(() => [])
        setBrowse(list)
      }
    } catch (err: any) {
      if (err?.status === 503) {
        setEnabled(false)
      } else {
        setError(err?.message || 'Failed to load clans')
      }
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const myRank = useMemo(() => {
    if (!clan?.tag) return null
    return leaderboard.find((e) => e.tag === clan.tag) || null
  }, [clan, leaderboard])

  const copyInvite = async () => {
    if (!clan?.inviteCode) return
    try {
      await navigator.clipboard.writeText(clan.inviteCode)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setError('Could not copy invite code')
    }
  }

  const handleCreate = async () => {
    setBusy(true)
    setError(null)
    try {
      await apiService.createClan({
        ...createForm,
        tag: createForm.tag.toUpperCase(),
      })
      setMode('overview')
      await load()
    } catch (err: any) {
      setError(err?.message || 'Failed to create clan')
    } finally {
      setBusy(false)
    }
  }

  const handleJoin = async () => {
    setBusy(true)
    setError(null)
    try {
      await apiService.joinClan(inviteCode.trim().toUpperCase())
      setMode('overview')
      setInviteCode('')
      await load()
    } catch (err: any) {
      setError(err?.message || 'Failed to join clan')
    } finally {
      setBusy(false)
    }
  }

  const handleLeave = async () => {
    if (!window.confirm('Leave this clan? You cannot rejoin or create for 24 hours.')) return
    setBusy(true)
    try {
      await apiService.leaveClan()
      await load()
    } catch (err: any) {
      setError(err?.message || 'Failed to leave')
    } finally {
      setBusy(false)
    }
  }

  const handleClaim = async (questId: string) => {
    if (!clan?.id) return
    setClaimingId(questId)
    try {
      await apiService.claimClanQuest(clan.id, questId)
      const q = await apiService.getClanQuests(clan.id)
      setQuests(q.quests || [])
    } catch (err: any) {
      setError(err?.message || 'Claim failed')
    } finally {
      setClaimingId(null)
    }
  }

  const handleReport = async () => {
    if (!clan?.id) return
    const reason = window.prompt('Report reason (required):')
    if (!reason?.trim()) return
    try {
      await apiService.reportClan(clan.id, reason.trim())
      setError(null)
      window.alert('Report submitted')
    } catch (err: any) {
      setError(err?.message || 'Report failed')
    }
  }

  const manageMember = async (
    action: 'kick' | 'promote' | 'demote' | 'transfer',
    memberKey: string
  ) => {
    if (!clan?.id) return
    setBusy(true)
    try {
      if (action === 'kick') await apiService.kickClanMember(clan.id, memberKey)
      if (action === 'promote') await apiService.promoteClanMember(clan.id, memberKey)
      if (action === 'demote') await apiService.demoteClanMember(clan.id, memberKey)
      if (action === 'transfer') await apiService.transferClanLeadership(clan.id, memberKey)
      await load()
    } catch (err: any) {
      setError(err?.message || 'Action failed')
    } finally {
      setBusy(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center p-6">
        <Loader2 className="w-8 h-8 text-[#e8c547] animate-spin" />
      </div>
    )
  }

  if (!enabled) {
    return (
      <div className="p-4 max-w-md mx-auto">
        <div className="tg-card p-6 text-center">
          <Shield className="w-10 h-10 mx-auto mb-3 text-white/40" />
          <h1 className="text-xl font-semibold mb-2">Clans paused</h1>
          <p className="text-white/60 text-sm mb-4">
            Clans are temporarily unavailable. Your YP and progress are safe.
          </p>
          <Link to="/leagues" className="text-[#e8c547] text-sm underline">
            View leagues
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="p-4 max-w-md mx-auto pb-8">
      <div className="text-center mb-5">
        <p className="font-yorza-display tracking-[0.2em] text-[#e8c547] text-sm mb-1">YORZA</p>
        <h1 className="text-2xl font-semibold">Clans</h1>
        <p className="text-white/50 text-sm mt-1">Team up. Climb the season board together.</p>
      </div>

      {error && (
        <div className="mb-4 text-sm text-red-300 border border-red-500/30 bg-red-500/10 px-3 py-2">
          {error}
        </div>
      )}

      <AnimatePresence mode="wait">
        {!clan && mode === 'overview' && (
          <motion.div
            key="lobby"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="space-y-4"
          >
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setMode('create')}
                className="yorza-cta flex items-center justify-center gap-2 py-3 text-sm font-semibold text-black"
              >
                <Plus className="w-4 h-4" /> Create
              </button>
              <button
                type="button"
                onClick={() => setMode('join')}
                className="border border-[#e8c547]/40 text-[#e8c547] flex items-center justify-center gap-2 py-3 text-sm"
              >
                <Users className="w-4 h-4" /> Join
              </button>
            </div>

            <section>
              <h2 className="text-sm font-semibold text-white/80 mb-2">Season clan ranks</h2>
              <div className="space-y-2">
                {leaderboard.slice(0, 5).map((entry) => (
                  <div
                    key={entry.tag}
                    className="flex items-center justify-between border border-white/10 px-3 py-2"
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-white/40 w-5">#{entry.rank}</span>
                      <ClanEmblem emblem={entry.emblem} colors={entry.colors} size="sm" />
                      <div>
                        <p className="text-sm font-medium">
                          [{entry.tag}] {entry.name}
                        </p>
                        <p className="text-[10px] text-white/40">{entry.memberCount} members</p>
                      </div>
                    </div>
                    <span className="text-sm text-[#e8c547]">
                      {entry.seasonScore.toLocaleString()}
                    </span>
                  </div>
                ))}
                {!leaderboard.length && (
                  <p className="text-xs text-white/40">No ranked clans yet this season.</p>
                )}
              </div>
            </section>

            <section>
              <div className="flex items-center justify-between mb-2">
                <h2 className="text-sm font-semibold text-white/80">Browse</h2>
                <button
                  type="button"
                  onClick={() => setMode('browse')}
                  className="text-[11px] text-[#e8c547]"
                >
                  Search
                </button>
              </div>
              <div className="space-y-2">
                {browse.slice(0, 6).map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center justify-between border border-white/10 px-3 py-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <ClanEmblem emblem={c.emblem} colors={c.colors} tag={c.tag} size="sm" />
                      <div className="min-w-0">
                        <p className="text-sm truncate">
                          [{c.tag}] {c.name}
                        </p>
                        <p className="text-[10px] text-white/40">
                          {c.memberCount}/{c.memberCap} · {c.joinMode === 'OPEN_APPLICATION' ? 'Apply' : 'Invite'}
                        </p>
                      </div>
                    </div>
                    {c.joinMode === 'OPEN_APPLICATION' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true)
                          try {
                            await apiService.applyToClan(c.id)
                            setError(null)
                            window.alert('Application sent')
                          } catch (err: any) {
                            setError(err?.message || 'Apply failed')
                          } finally {
                            setBusy(false)
                          }
                        }}
                        className="text-[11px] px-2 py-1 border border-white/20 text-white/70"
                      >
                        Apply
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </section>
          </motion.div>
        )}

        {!clan && mode === 'create' && (
          <motion.div
            key="create"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-3"
          >
            <button type="button" onClick={() => setMode('overview')} className="text-xs text-white/50">
              ← Back
            </button>
            <h2 className="text-lg font-semibold">Create a clan</h2>
            <p className="text-xs text-white/45">
              Stars members create free. Others pay a large YP cost (server-checked).
            </p>
            <input
              className="yorza-input w-full"
              placeholder="Name"
              value={createForm.name}
              onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
            />
            <input
              className="yorza-input w-full uppercase"
              placeholder="Tag (2–5)"
              maxLength={5}
              value={createForm.tag}
              onChange={(e) =>
                setCreateForm({
                  ...createForm,
                  tag: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''),
                })
              }
            />
            <textarea
              className="yorza-input w-full"
              rows={2}
              placeholder="Description"
              value={createForm.description}
              onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })}
            />
            <select
              className="yorza-input w-full"
              value={createForm.joinMode}
              onChange={(e) =>
                setCreateForm({
                  ...createForm,
                  joinMode: e.target.value as ClanJoinMode,
                })
              }
            >
              <option value="INVITE_ONLY">Invite only</option>
              <option value="OPEN_APPLICATION">Open application</option>
            </select>
            <div className="flex flex-wrap gap-2">
              {EMBLEMS.map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setCreateForm({ ...createForm, emblem: id })}
                  className={`px-2 py-1 text-[11px] border ${
                    createForm.emblem === id
                      ? 'border-[#e8c547] text-[#e8c547]'
                      : 'border-white/15 text-white/50'
                  }`}
                >
                  {id}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              {COLORS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCreateForm({ ...createForm, colorId: c.id })}
                  className={`px-2 py-1 text-[11px] border ${
                    createForm.colorId === c.id
                      ? 'border-[#e8c547] text-[#e8c547]'
                      : 'border-white/15 text-white/50'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={handleCreate}
              className="yorza-cta w-full py-3 text-sm font-semibold text-black disabled:opacity-50"
            >
              {busy ? 'Creating…' : 'Create clan'}
            </button>
          </motion.div>
        )}

        {!clan && mode === 'join' && (
          <motion.div
            key="join"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-3"
          >
            <button type="button" onClick={() => setMode('overview')} className="text-xs text-white/50">
              ← Back
            </button>
            <h2 className="text-lg font-semibold">Join with invite code</h2>
            <input
              className="yorza-input w-full uppercase"
              placeholder="Invite code"
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
            />
            <button
              type="button"
              disabled={busy || !inviteCode.trim()}
              onClick={handleJoin}
              className="yorza-cta w-full py-3 text-sm font-semibold text-black disabled:opacity-50"
            >
              {busy ? 'Joining…' : 'Join clan'}
            </button>
          </motion.div>
        )}

        {!clan && mode === 'browse' && (
          <motion.div
            key="browse"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-3"
          >
            <button type="button" onClick={() => setMode('overview')} className="text-xs text-white/50">
              ← Back
            </button>
            <div className="flex gap-2">
              <input
                className="yorza-input flex-1"
                placeholder="Search name or tag"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <button
                type="button"
                onClick={async () => {
                  const list = await apiService.browseClans(search, 30)
                  setBrowse(list)
                }}
                className="px-3 border border-white/20"
              >
                <Search className="w-4 h-4" />
              </button>
            </div>
            {browse.map((c) => (
              <div key={c.id} className="border border-white/10 p-3">
                <p className="font-medium">
                  [{c.tag}] {c.name}
                </p>
                <p className="text-xs text-white/45 mt-1">{c.description || 'No description'}</p>
              </div>
            ))}
          </motion.div>
        )}

        {clan && (
          <motion.div
            key="clan"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-5"
          >
            <div className="flex items-center gap-3">
              <ClanEmblem emblem={clan.emblem} colors={clan.colors} tag={clan.tag} size="lg" />
              <div className="min-w-0">
                <h2 className="text-xl font-semibold truncate">
                  [{clan.tag}] {clan.name}
                </h2>
                <p className="text-xs text-white/50 mt-1">{clan.description || 'No description'}</p>
                <p className="text-[11px] text-white/40 mt-1">
                  {clan.memberCount}/{clan.memberCap} · {clan.myRole}
                  {myRank ? ` · Season #${myRank.rank}` : ''}
                  {typeof clan.seasonScore === 'number'
                    ? ` · ${clan.seasonScore.toLocaleString()} pts`
                    : ''}
                </p>
              </div>
            </div>

            {clan.inviteCode && (
              <div className="border border-white/10 p-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[10px] uppercase tracking-wider text-white/40">
                    Invite code
                  </p>
                  <p className="text-sm font-mono tracking-wider text-white/90">
                    {clan.inviteCode}
                  </p>
                  <p className="text-[10px] text-white/40 mt-1">
                    Share this code — friends join via Clans → Join (not a deep link).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={copyInvite}
                  className="p-2 border border-white/15 text-[#e8c547]"
                  aria-label="Copy invite code"
                >
                  {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                </button>
              </div>
            )}

            <section>
              <h3 className="text-sm font-semibold mb-2">Weekly clan quests</h3>
              <ClanQuestList
                quests={quests}
                claimingId={claimingId}
                onClaim={handleClaim}
              />
            </section>

            <section>
              <h3 className="text-sm font-semibold mb-2 flex items-center gap-2">
                <Users className="w-4 h-4 text-[#e8c547]" /> Members
              </h3>
              <div className="space-y-2">
                {(clan.members || []).map((m) => (
                  <div
                    key={m.memberKey}
                    className="flex items-center justify-between border border-white/10 px-3 py-2"
                  >
                    <div>
                      <p className="text-sm">
                        {m.displayName}
                        {m.isMe ? ' (you)' : ''}
                      </p>
                      <p className="text-[10px] text-white/40 flex items-center gap-1">
                        {m.role === 'LEADER' && <Crown className="w-3 h-3 text-[#e8c547]" />}
                        {m.role}
                      </p>
                    </div>
                    {!m.isMe && clan.myRole === 'LEADER' && (
                      <div className="flex flex-wrap gap-1 justify-end">
                        {m.role === 'MEMBER' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => manageMember('promote', m.memberKey)}
                            className="text-[10px] px-1.5 py-0.5 border border-white/15"
                          >
                            Promote
                          </button>
                        )}
                        {m.role === 'OFFICER' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => manageMember('demote', m.memberKey)}
                            className="text-[10px] px-1.5 py-0.5 border border-white/15"
                          >
                            Demote
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => manageMember('transfer', m.memberKey)}
                          className="text-[10px] px-1.5 py-0.5 border border-white/15"
                        >
                          Transfer
                        </button>
                        {m.role !== 'LEADER' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => manageMember('kick', m.memberKey)}
                            className="text-[10px] px-1.5 py-0.5 border border-red-400/40 text-red-300"
                          >
                            Kick
                          </button>
                        )}
                      </div>
                    )}
                    {!m.isMe &&
                      clan.myRole === 'OFFICER' &&
                      m.role === 'MEMBER' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => manageMember('kick', m.memberKey)}
                          className="text-[10px] px-1.5 py-0.5 border border-red-400/40 text-red-300"
                        >
                          Kick
                        </button>
                      )}
                  </div>
                ))}
              </div>
            </section>

            {applications.length > 0 && (
              <section>
                <h3 className="text-sm font-semibold mb-2">Pending applications</h3>
                <div className="space-y-2">
                  {applications.map((app) => (
                    <div
                      key={app.id}
                      className="border border-white/10 p-3 flex items-center justify-between gap-2"
                    >
                      <div>
                        <p className="text-sm">{app.displayName}</p>
                        <p className="text-[11px] text-white/45">{app.message || 'No message'}</p>
                      </div>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true)
                            try {
                              await apiService.reviewClanApplication(clan.id, app.id, 'approve')
                              await load()
                            } catch (err: any) {
                              setError(err?.message || 'Approve failed')
                            } finally {
                              setBusy(false)
                            }
                          }}
                          className="text-[10px] px-2 py-1 bg-emerald-500/20 text-emerald-300"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true)
                            try {
                              await apiService.reviewClanApplication(clan.id, app.id, 'reject')
                              await load()
                            } catch (err: any) {
                              setError(err?.message || 'Reject failed')
                            } finally {
                              setBusy(false)
                            }
                          }}
                          className="text-[10px] px-2 py-1 border border-white/15"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleReport}
                className="flex-1 inline-flex items-center justify-center gap-1 py-2 text-xs border border-white/15 text-white/60"
              >
                <Flag className="w-3.5 h-3.5" /> Report
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleLeave}
                className="flex-1 inline-flex items-center justify-center gap-1 py-2 text-xs border border-red-400/30 text-red-300"
              >
                <LogOut className="w-3.5 h-3.5" /> Leave
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

export default ClanScreen
