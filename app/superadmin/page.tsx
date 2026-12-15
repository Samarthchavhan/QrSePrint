'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Shield,
  Plus,
  Power,
  Copy,
  Check,
  ExternalLink,
  Store,
  Lock,
  LogOut,
  Loader2,
  BarChart3,
  Printer,
  CalendarDays,
} from 'lucide-react'
import { supabase } from '@/lib/supabase'
import type { ShopAccount, PrintAnalyticRow } from '@/lib/supabase'

const MASTER_PASSCODE = 'Master@1234'
const AUTH_KEY = 'qrseprint_superadmin_auth'
const BW_RATE = 5
const COLOR_RATE = 15
const DAY_MS = 24 * 60 * 60 * 1000
const TRIAL_PRESETS: number[] = [7, 14, 30]

interface ShopUsage {
  bw: number
  color: number
}

interface ShopValidity {
  label: string
  tone: string
  dateText: string
  expired: boolean
}

const toSlug = (value: string): string =>
  value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

const formatNumber = (value: number): string => value.toLocaleString('en-IN')

const formatDate = (iso: string): string =>
  new Date(iso).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })

const getValidity = (shop: ShopAccount): ShopValidity => {
  if (!shop.valid_until) {
    return {
      label: 'No expiry set',
      tone: 'bg-slate-500/15 text-slate-300',
      dateText: 'Not set',
      expired: false,
    }
  }
  const validTime = new Date(shop.valid_until).getTime()
  const now = Date.now()
  if (validTime <= now) {
    return {
      label: 'Expired',
      tone: 'bg-red-500/15 text-red-400',
      dateText: formatDate(shop.valid_until),
      expired: true,
    }
  }
  const daysLeft = Math.ceil((validTime - now) / DAY_MS)
  const unit = daysLeft === 1 ? 'day' : 'days'
  const inTrial = typeof shop.trial_days === 'number' && daysLeft <= shop.trial_days
  return {
    label: inTrial ? `Trial: ${daysLeft} ${unit} left` : `Active: ${daysLeft} ${unit} left`,
    tone: shop.is_active ? 'bg-emerald-500/15 text-emerald-400' : 'bg-slate-500/15 text-slate-300',
    dateText: formatDate(shop.valid_until),
    expired: false,
  }
}

export default function SuperAdminPage() {
  const [authChecked, setAuthChecked] = useState<boolean>(false)
  const [authed, setAuthed] = useState<boolean>(false)
  const [gateInput, setGateInput] = useState<string>('')
  const [gateError, setGateError] = useState<string>('')

  const [shops, setShops] = useState<ShopAccount[]>([])
  const [analytics, setAnalytics] = useState<PrintAnalyticRow[]>([])
  const [loading, setLoading] = useState<boolean>(false)
  const [loadError, setLoadError] = useState<string>('')

  const [shopName, setShopName] = useState<string>('')
  const [ownerName, setOwnerName] = useState<string>('')
  const [passcode, setPasscode] = useState<string>('Shop@1234')
  const [monthlyFee, setMonthlyFee] = useState<string>('500')
  const [trialDays, setTrialDays] = useState<string>('7')
  const [creating, setCreating] = useState<boolean>(false)
  const [formError, setFormError] = useState<string>('')
  const [formSuccess, setFormSuccess] = useState<string>('')

  const [togglingId, setTogglingId] = useState<string | null>(null)
  const [extendingKey, setExtendingKey] = useState<string | null>(null)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)

  useEffect(() => {
    setAuthed(localStorage.getItem(AUTH_KEY) === 'true')
    setAuthChecked(true)
  }, [])

  const loadData = useCallback(async () => {
    setLoading(true)
    setLoadError('')
    const [shopsResult, analyticsResult] = await Promise.all([
      supabase.from('shops').select('*').order('created_at', { ascending: false }),
      supabase.from('print_analytics').select('*'),
    ])
    if (shopsResult.error) {
      setLoadError(shopsResult.error.message)
    } else {
      setShops((shopsResult.data ?? []) as ShopAccount[])
    }
    if (analyticsResult.error) {
      setLoadError((previous) => previous || analyticsResult.error!.message)
    } else {
      setAnalytics((analyticsResult.data ?? []) as PrintAnalyticRow[])
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    if (authed) {
      void loadData()
    }
  }, [authed, loadData])

  const usageBySlug = useMemo(() => {
    const map = new Map<string, ShopUsage>()
    for (const row of analytics) {
      const current = map.get(row.shop_slug) ?? { bw: 0, color: 0 }
      current.bw += row.bw_copies ?? 0
      current.color += row.color_copies ?? 0
      map.set(row.shop_slug, current)
    }
    return map
  }, [analytics])

  const totals = useMemo(() => {
    const activeShops = shops.filter((shop) => shop.is_active).length
    const subscriptionRevenue = shops
      .filter((shop) => shop.is_active)
      .reduce((sum, shop) => sum + (shop.monthly_fee ?? 0), 0)
    const bw = analytics.reduce((sum, row) => sum + (row.bw_copies ?? 0), 0)
    const color = analytics.reduce((sum, row) => sum + (row.color_copies ?? 0), 0)
    return {
      activeShops,
      totalShops: shops.length,
      subscriptionRevenue,
      bw,
      color,
      volume: bw * BW_RATE + color * COLOR_RATE,
    }
  }, [shops, analytics])

  const generatedSlug = toSlug(shopName)

  const handleUnlock = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (gateInput === MASTER_PASSCODE) {
      localStorage.setItem(AUTH_KEY, 'true')
      setAuthed(true)
      setGateInput('')
      setGateError('')
    } else {
      setGateError('Incorrect master passcode')
    }
  }

  const handleLock = () => {
    localStorage.removeItem(AUTH_KEY)
    setAuthed(false)
    setShops([])
    setAnalytics([])
  }

  const handleProvision = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setFormError('')
    setFormSuccess('')

    const name = shopName.trim()
    const slug = toSlug(name)
    const fee = Number(monthlyFee)
    const days = Math.floor(Number(trialDays))

    if (!name || !slug) {
      setFormError('Enter a shop name')
      return
    }
    if (!passcode.trim()) {
      setFormError('Enter a shop passcode')
      return
    }
    if (!Number.isFinite(fee) || fee < 0) {
      setFormError('Enter a valid monthly fee')
      return
    }
    if (!Number.isFinite(days) || days < 0) {
      setFormError('Enter valid free trial days')
      return
    }
    if (shops.some((shop) => shop.slug === slug)) {
      setFormError(`The slug @${slug} is already in use`)
      return
    }

    const validUntil = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString()

    setCreating(true)
    const { error } = await supabase.from('shops').insert({
      slug,
      shop_name: name,
      owner_name: ownerName.trim() ? ownerName.trim() : null,
      passcode: passcode.trim(),
      monthly_fee: fee,
      is_active: true,
      trial_days: days,
      valid_until: validUntil,
    })
    setCreating(false)

    if (error) {
      setFormError(error.message)
      return
    }

    setFormSuccess(`${name} is live at /s/${slug}/shop with a ${days}-day trial`)
    setShopName('')
    setOwnerName('')
    setPasscode('Shop@1234')
    setMonthlyFee('500')
    setTrialDays('7')
    await loadData()
  }

  const handleToggle = async (shop: ShopAccount) => {
    setTogglingId(shop.id)
    const { error } = await supabase
      .from('shops')
      .update({ is_active: !shop.is_active })
      .eq('id', shop.id)
    setTogglingId(null)
    if (error) {
      setLoadError(error.message)
      return
    }
    setShops((previous) =>
      previous.map((item) =>
        item.id === shop.id ? { ...item, is_active: !shop.is_active } : item
      )
    )
  }

  const handleExtend = async (shop: ShopAccount, days: number) => {
    const key = `${shop.id}-${days}`
    setExtendingKey(key)
    const currentValid = shop.valid_until ? new Date(shop.valid_until).getTime() : 0
    const base = Math.max(Date.now(), currentValid)
    const nextValidUntil = new Date(base + days * DAY_MS).toISOString()
    const { error } = await supabase
      .from('shops')
      .update({ valid_until: nextValidUntil })
      .eq('id', shop.id)
    setExtendingKey(null)
    if (error) {
      setLoadError(error.message)
      return
    }
    setShops((previous) =>
      previous.map((item) =>
        item.id === shop.id ? { ...item, valid_until: nextValidUntil } : item
      )
    )
  }

  const handleCopy = async (key: string, path: string) => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${path}`)
      setCopiedKey(key)
      window.setTimeout(() => {
        setCopiedKey((current) => (current === key ? null : current))
      }, 1800)
    } catch {
      setLoadError('Copy failed. Allow clipboard access and try again.')
    }
  }

  if (!authChecked) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950">
        <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
      </main>
    )
  }

  if (!authed) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950 px-4">
        <form
          onSubmit={handleUnlock}
          className="w-full max-w-sm rounded-2xl border border-slate-800 bg-slate-900 p-8 shadow-2xl"
        >
          <div className="mb-6 flex flex-col items-center text-center">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-500/15 text-indigo-400">
              <Shield className="h-7 w-7" />
            </div>
            <h1 className="text-xl font-semibold text-white">Scan2Print Founder Console</h1>
            <p className="mt-1 text-sm text-slate-400">Enter the master passcode to continue</p>
          </div>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              type="password"
              value={gateInput}
              onChange={(event) => setGateInput(event.target.value)}
              placeholder="Master passcode"
              autoFocus
              className="w-full rounded-xl border border-slate-700 bg-slate-950 py-3 pl-10 pr-3 text-sm text-white placeholder-slate-500 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30"
            />
          </div>
          {gateError ? <p className="mt-3 text-sm text-red-400">{gateError}</p> : null}
          <button
            type="submit"
            className="mt-5 w-full rounded-xl bg-indigo-500 py-3 text-sm font-semibold text-white transition hover:bg-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-300"
          >
            Unlock console
          </button>
        </form>
      </main>
    )
  }

  const kpis = [
    {
      label: 'Active Shops',
      value: `${totals.activeShops} / ${totals.totalShops}`,
      note: 'active of total shops',
      icon: Store,
      tone: 'bg-emerald-500/15 text-emerald-400',
    },
    {
      label: 'Monthly OTC Subscription Revenue',
      value: `₹${formatNumber(totals.subscriptionRevenue)}`,
      note: 'from active shops',
      icon: Shield,
      tone: 'bg-indigo-500/15 text-indigo-400',
    },
    {
      label: 'Total Network Prints',
      value: formatNumber(totals.bw + totals.color),
      note: `${formatNumber(totals.bw)} B&W + ${formatNumber(totals.color)} Color`,
      icon: Printer,
      tone: 'bg-sky-500/15 text-sky-400',
    },
    {
      label: 'Estimated Total Shop Volume',
      value: `₹${formatNumber(totals.volume)}`,
      note: `B&W ₹${BW_RATE} and Color ₹${COLOR_RATE} per copy`,
      icon: BarChart3,
      tone: 'bg-amber-500/15 text-amber-400',
    },
  ]

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100">
      <header className="sticky top-0 z-10 border-b border-slate-800 bg-slate-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-400">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-semibold text-white">Scan2Print Founder Console</h1>
              <p className="text-xs text-slate-400">Shops, subscriptions and network usage</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLock}
            className="flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-300 transition hover:border-slate-500 hover:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
          >
            <Lock className="h-4 w-4" />
            <span>Lock</span>
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      <div className="mx-auto max-w-6xl space-y-8 px-4 py-8">
        {loadError ? (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {loadError}
          </div>
        ) : null}

        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {kpis.map((kpi) => {
            const Icon = kpi.icon
            return (
              <div key={kpi.label} className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-sm font-medium text-slate-400">{kpi.label}</p>
                  <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${kpi.tone}`}>
                    <Icon className="h-4 w-4" />
                  </div>
                </div>
                <p className="mt-4 text-3xl font-semibold tracking-tight text-white">
                  {loading && shops.length === 0 && analytics.length === 0 ? '—' : kpi.value}
                </p>
                <p className="mt-1 text-xs text-slate-500">{kpi.note}</p>
              </div>
            )
          })}
        </section>

        <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
          <div className="mb-5 flex items-center gap-2">
            <Plus className="h-5 w-5 text-indigo-400" />
            <h2 className="text-lg font-semibold text-white">Provision new shop</h2>
          </div>
          <form onSubmit={handleProvision} className="grid gap-4 md:grid-cols-2 lg:grid-cols-5">
            <div className="lg:col-span-2">
              <label htmlFor="shop_name" className="mb-1.5 block text-sm font-medium text-slate-300">
                Shop name
              </label>
              <input
                id="shop_name"
                type="text"
                value={shopName}
                onChange={(event) => setShopName(event.target.value)}
                placeholder="Sharma Xerox & Prints"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white placeholder-slate-600 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30"
              />
              <p className="mt-1.5 text-xs text-slate-500">
                Shop link:{' '}
                <span className="font-mono text-slate-300">
                  /s/{generatedSlug || 'shop-name'}/shop
                </span>
              </p>
            </div>
            <div>
              <label htmlFor="owner_name" className="mb-1.5 block text-sm font-medium text-slate-300">
                Owner name
              </label>
              <input
                id="owner_name"
                type="text"
                value={ownerName}
                onChange={(event) => setOwnerName(event.target.value)}
                placeholder="Rakesh Sharma"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white placeholder-slate-600 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30"
              />
            </div>
            <div>
              <label htmlFor="passcode" className="mb-1.5 block text-sm font-medium text-slate-300">
                Shop passcode
              </label>
              <input
                id="passcode"
                type="text"
                value={passcode}
                onChange={(event) => setPasscode(event.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 font-mono text-sm text-white outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30"
              />
            </div>
            <div>
              <label htmlFor="monthly_fee" className="mb-1.5 block text-sm font-medium text-slate-300">
                Monthly fee (₹)
              </label>
              <input
                id="monthly_fee"
                type="number"
                min={0}
                value={monthlyFee}
                onChange={(event) => setMonthlyFee(event.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30"
              />
            </div>
            <div className="md:col-span-2 lg:col-span-5">
              <label htmlFor="trial_days" className="mb-1.5 block text-sm font-medium text-slate-300">
                Free trial days
              </label>
              <div className="flex flex-wrap items-center gap-2">
                {TRIAL_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setTrialDays(String(preset))}
                    className={`rounded-lg border px-3 py-2 text-sm font-medium transition focus:outline-none focus:ring-2 focus:ring-indigo-500/40 ${
                      trialDays === String(preset)
                        ? 'border-indigo-500 bg-indigo-500/15 text-indigo-300'
                        : 'border-slate-700 text-slate-300 hover:border-slate-500 hover:text-white'
                    }`}
                  >
                    {`${preset} days`}
                  </button>
                ))}
                <input
                  id="trial_days"
                  type="number"
                  min={0}
                  value={trialDays}
                  onChange={(event) => setTrialDays(event.target.value)}
                  className="w-28 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30"
                />
                <span className="text-xs text-slate-500">custom days</span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-4 md:col-span-2 lg:col-span-5">
              <button
                type="submit"
                disabled={creating}
                className="flex items-center gap-2 rounded-xl bg-indigo-500 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-300 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                {creating ? 'Creating shop' : 'Create shop'}
              </button>
              {formError ? <p className="text-sm text-red-400">{formError}</p> : null}
              {formSuccess ? <p className="text-sm text-emerald-400">{formSuccess}</p> : null}
            </div>
          </form>
        </section>

        <section>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-semibold text-white">Shops</h2>
            {loading ? <Loader2 className="h-4 w-4 animate-spin text-slate-400" /> : null}
          </div>

          {!loading && shops.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-700 px-6 py-12 text-center">
              <Store className="mx-auto h-8 w-8 text-slate-600" />
              <p className="mt-3 text-sm text-slate-400">No shops yet. Create your first shop above.</p>
            </div>
          ) : null}

          <div className="grid gap-5 lg:grid-cols-2">
            {shops.map((shop) => {
              const usage = usageBySlug.get(shop.slug) ?? { bw: 0, color: 0 }
              const totalPrints = usage.bw + usage.color
              const bwShare = totalPrints === 0 ? 0 : (usage.bw / totalPrints) * 100
              const colorShare = totalPrints === 0 ? 0 : 100 - bwShare
              const validity = getValidity(shop)
              const links = [
                { key: `${shop.id}-qr`, label: 'QR poster', path: `/s/${shop.slug}/qr` },
                { key: `${shop.id}-upload`, label: 'Upload page', path: `/s/${shop.slug}/upload` },
                { key: `${shop.id}-shop`, label: 'Shop dashboard', path: `/s/${shop.slug}/shop` },
              ]

              return (
                <article
                  key={shop.id}
                  className={`rounded-2xl border bg-slate-900 p-5 ${
                    shop.is_active && !validity.expired ? 'border-slate-800' : 'border-red-500/30'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="truncate text-base font-semibold text-white">{shop.shop_name}</h3>
                      <p className="font-mono text-sm text-slate-400">{`@${shop.slug}`}</p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1.5">
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-semibold ${
                          shop.is_active
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : 'bg-red-500/15 text-red-400'
                        }`}
                      >
                        {shop.is_active ? 'ACTIVE' : 'SUSPENDED'}
                      </span>
                      <span className={`rounded-full px-3 py-1 text-xs font-semibold ${validity.tone}`}>
                        {validity.label}
                      </span>
                    </div>
                  </div>

                  <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                    <div>
                      <dt className="text-xs text-slate-500">Owner</dt>
                      <dd className="truncate text-slate-200">{shop.owner_name ?? 'Not set'}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500">Passcode</dt>
                      <dd className="truncate font-mono text-slate-200">{shop.passcode}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500">Subscription</dt>
                      <dd className="text-slate-200">{`₹${shop.monthly_fee}/mo`}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500">Valid until</dt>
                      <dd className={validity.expired ? 'text-red-300' : 'text-slate-200'}>
                        {validity.dateText}
                      </dd>
                    </div>
                  </dl>

                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <CalendarDays className="h-4 w-4 text-slate-500" />
                    <button
                      type="button"
                      onClick={() => void handleExtend(shop, 7)}
                      disabled={extendingKey !== null}
                      className="flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-indigo-500 hover:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {extendingKey === `${shop.id}-7` ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Plus className="h-3.5 w-3.5" />
                      )}
                      Extend 7 Days
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleExtend(shop, 30)}
                      disabled={extendingKey !== null}
                      className="flex items-center gap-1.5 rounded-lg bg-indigo-500 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-300 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {extendingKey === `${shop.id}-30` ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Plus className="h-3.5 w-3.5" />
                      )}
                      Extend 30 Days
                    </button>
                  </div>

                  <div className="mt-5 rounded-xl border border-slate-800 bg-slate-950 p-4">
                    <div className="mb-3 flex items-center justify-between">
                      <div className="flex items-center gap-2 text-sm font-medium text-slate-300">
                        <BarChart3 className="h-4 w-4 text-indigo-400" />
                        Usage
                      </div>
                      <span className="text-xs text-slate-500">{formatNumber(totalPrints)} prints</span>
                    </div>
                    <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
                      <div className="h-full bg-slate-300" style={{ width: `${bwShare}%` }} />
                      <div className="h-full bg-fuchsia-500" style={{ width: `${colorShare}%` }} />
                    </div>
                    <div className="mt-3 flex items-center justify-between text-sm">
                      <span className="flex items-center gap-2 text-slate-300">
                        <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
                        {`${formatNumber(usage.bw)} B&W prints`}
                      </span>
                      <span className="flex items-center gap-2 text-slate-300">
                        <span className="h-2.5 w-2.5 rounded-full bg-fuchsia-500" />
                        {`${formatNumber(usage.color)} Color prints`}
                      </span>
                    </div>
                    <p className="mt-3 text-sm font-semibold text-amber-400">
                      {`Est. Shop Earnings: ₹${usage.bw * BW_RATE + usage.color * COLOR_RATE}`}
                    </p>
                  </div>

                  <div className="mt-5 space-y-2">
                    {links.map((link) => (
                      <div
                        key={link.key}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs text-slate-500">{link.label}</p>
                          <p className="truncate font-mono text-xs text-slate-300">{link.path}</p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleCopy(link.key, link.path)}
                            aria-label={`Copy ${link.label} link`}
                            className="rounded-md p-2 text-slate-400 transition hover:bg-slate-800 hover:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                          >
                            {copiedKey === link.key ? (
                              <Check className="h-4 w-4 text-emerald-400" />
                            ) : (
                              <Copy className="h-4 w-4" />
                            )}
                          </button>
                          <a
                            href={link.path}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Open ${link.label}`}
                            className="rounded-md p-2 text-slate-400 transition hover:bg-slate-800 hover:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                          >
                            <ExternalLink className="h-4 w-4" />
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleToggle(shop)}
                    disabled={togglingId === shop.id}
                    className={`mt-5 flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:opacity-60 ${
                      shop.is_active
                        ? 'bg-red-500/15 text-red-300 hover:bg-red-500/25 focus:ring-red-400/40'
                        : 'bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 focus:ring-emerald-400/40'
                    }`}
                  >
                    {togglingId === shop.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Power className="h-4 w-4" />
                    )}
                    {shop.is_active ? 'Suspend Access' : 'Restore Access'}
                  </button>
                </article>
              )
            })}
          </div>
        </section>
      </div>
    </main>
  )
}
