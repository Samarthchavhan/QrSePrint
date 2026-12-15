'use client'

import { useEffect, useState } from 'react'
import {
  Phone,
  Lock,
  Loader2,
  Plus,
  Copy,
  Check,
  MessageCircle,
  CheckCircle2,
  Store,
  LogOut,
} from 'lucide-react'
import { supabase } from '@/lib/supabase'

const TELECALLER_PASSCODE: string = process.env.NEXT_PUBLIC_TELECALLER_PASSCODE || 'Team@2026'
const AUTH_KEY = 'scan2print_telecaller_auth'
const DEFAULT_SHOP_PASSCODE = 'Shop@1234'
const DEFAULT_MONTHLY_FEE = 500
const DEFAULT_TRIAL_DAYS = '7'
const DAY_MS = 24 * 60 * 60 * 1000
const MAX_SLUG_ATTEMPTS = 6

const TRIAL_OPTIONS: { value: string; label: string }[] = [
  { value: '7', label: '7 Days Free Trial' },
  { value: '14', label: '14 Days Free Trial' },
  { value: '30', label: '30 Days Free Trial' },
]

interface CreatedShop {
  slug: string
  shopName: string
  ownerName: string
  phone: string
  passcode: string
  trialDays: number
  validUntil: string
  createdAt: string
}

const toSlug = (value: string): string =>
  value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

const formatDate = (iso: string): string =>
  new Date(iso).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })

const formatTime = (iso: string): string =>
  new Date(iso).toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  })

const randomTwoDigits = (): number => Math.floor(10 + Math.random() * 90)

const buildDetails = (shop: CreatedShop, origin: string): string =>
  [
    `Scan2Print - ${shop.shopName}`,
    `Shop Dashboard: ${origin}/s/${shop.slug}/shop`,
    `Customer QR Upload: ${origin}/s/${shop.slug}/upload`,
    `Shop Passcode: ${shop.passcode}`,
    `Free Trial: ${shop.trialDays} days (valid till ${formatDate(shop.validUntil)})`,
  ].join('\n')

const buildWhatsAppMessage = (shop: CreatedShop, origin: string): string => {
  const greetingName = shop.ownerName ? shop.ownerName : 'Sir/Madam'
  return [
    `Namaste ${greetingName}! 🙏`,
    ``,
    `Scan2Print mein aapka swagat hai. ${shop.shopName} ka account ready hai.`,
    ``,
    `📊 Shop Dashboard (orders yahan aayenge):`,
    `${origin}/s/${shop.slug}/shop`,
    `🔑 Passcode: ${shop.passcode}`,
    ``,
    `📱 Customer Upload Link (QR ke saath lagayein):`,
    `${origin}/s/${shop.slug}/upload`,
    ``,
    `🎁 ${shop.trialDays} din ka Free Trial active hai - ${formatDate(shop.validUntil)} tak bilkul free use karein.`,
    ``,
    `Koi bhi help chahiye ho toh reply karein. Thank you! 😊`,
  ].join('\n')
}

export default function TelecallerPage() {
  const [authChecked, setAuthChecked] = useState<boolean>(false)
  const [authed, setAuthed] = useState<boolean>(false)
  const [gateInput, setGateInput] = useState<string>('')
  const [gateError, setGateError] = useState<string>('')

  const [shopName, setShopName] = useState<string>('')
  const [ownerName, setOwnerName] = useState<string>('')
  const [phone, setPhone] = useState<string>('')
  const [passcode, setPasscode] = useState<string>(DEFAULT_SHOP_PASSCODE)
  const [trialDays, setTrialDays] = useState<string>(DEFAULT_TRIAL_DAYS)
  const [creating, setCreating] = useState<boolean>(false)
  const [formError, setFormError] = useState<string>('')

  const [created, setCreated] = useState<CreatedShop | null>(null)
  const [recent, setRecent] = useState<CreatedShop[]>([])
  const [copiedKey, setCopiedKey] = useState<string | null>(null)

  useEffect(() => {
    setAuthed(sessionStorage.getItem(AUTH_KEY) === 'true')
    setAuthChecked(true)
  }, [])

  const generatedSlug = toSlug(shopName)

  const handleUnlock = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (gateInput === TELECALLER_PASSCODE) {
      sessionStorage.setItem(AUTH_KEY, 'true')
      setAuthed(true)
      setGateInput('')
      setGateError('')
    } else {
      setGateError('Incorrect team passcode')
    }
  }

  const handleLock = () => {
    sessionStorage.removeItem(AUTH_KEY)
    setAuthed(false)
    setCreated(null)
  }

  const handlePhoneChange = (value: string) => {
    setPhone(value.replace(/\D/g, '').slice(0, 10))
  }

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setFormError('')

    const name = shopName.trim()
    const baseSlug = toSlug(name)
    const days = Math.floor(Number(trialDays))
    const shopPasscode = passcode.trim()

    if (!name || !baseSlug) {
      setFormError('Enter a shop name')
      return
    }
    if (!shopPasscode) {
      setFormError('Enter a shop passcode')
      return
    }
    if (phone && phone.length !== 10) {
      setFormError('Mobile number must be exactly 10 digits')
      return
    }
    if (!Number.isFinite(days) || days < 0) {
      setFormError('Select a valid trial period')
      return
    }

    setCreating(true)

    const validUntil = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString()

    const existing = await supabase.from('shops').select('slug').eq('slug', baseSlug).maybeSingle()
    if (existing.error) {
      setCreating(false)
      setFormError(existing.error.message)
      return
    }

    let candidate = existing.data ? `${baseSlug}-${randomTwoDigits()}` : baseSlug
    let finalSlug = ''
    let lastError = ''

    for (let attempt = 0; attempt < MAX_SLUG_ATTEMPTS; attempt += 1) {
      const { error } = await supabase.from('shops').insert({
        slug: candidate,
        shop_name: name,
        owner_name: ownerName.trim() ? ownerName.trim() : null,
        passcode: shopPasscode,
        monthly_fee: DEFAULT_MONTHLY_FEE,
        is_active: true,
        trial_days: days,
        valid_until: validUntil,
      })
      if (!error) {
        finalSlug = candidate
        break
      }
      lastError = error.message
      if (error.code === '23505') {
        candidate = `${baseSlug}-${randomTwoDigits()}`
        continue
      }
      break
    }

    setCreating(false)

    if (!finalSlug) {
      setFormError(lastError || 'Could not create the shop. Please try again.')
      return
    }

    const record: CreatedShop = {
      slug: finalSlug,
      shopName: name,
      ownerName: ownerName.trim(),
      phone,
      passcode: shopPasscode,
      trialDays: days,
      validUntil,
      createdAt: new Date().toISOString(),
    }

    setCreated(record)
    setRecent((previous) => [record, ...previous])
    setShopName('')
    setOwnerName('')
    setPhone('')
    setPasscode(DEFAULT_SHOP_PASSCODE)
    setTrialDays(DEFAULT_TRIAL_DAYS)
  }

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedKey(key)
      window.setTimeout(() => {
        setCopiedKey((current) => (current === key ? null : current))
      }, 1800)
    } catch {
      setFormError('Copy failed. Allow clipboard access and try again.')
    }
  }

  const openWhatsApp = (shop: CreatedShop) => {
    const text = encodeURIComponent(buildWhatsAppMessage(shop, window.location.origin))
    const base = shop.phone ? `https://wa.me/91${shop.phone}` : 'https://wa.me/'
    window.open(`${base}?text=${text}`, '_blank', 'noopener,noreferrer')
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
              <Phone className="h-7 w-7" />
            </div>
            <h1 className="text-xl font-semibold text-white">Scan2Print Telecaller</h1>
            <p className="mt-1 text-sm text-slate-400">Enter the team passcode to continue</p>
          </div>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              type="password"
              value={gateInput}
              onChange={(event) => setGateInput(event.target.value)}
              placeholder="Team passcode"
              autoFocus
              className="w-full rounded-xl border border-slate-700 bg-slate-950 py-3 pl-10 pr-3 text-sm text-white placeholder-slate-500 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30"
            />
          </div>
          {gateError ? <p className="mt-3 text-sm text-red-400">{gateError}</p> : null}
          <button
            type="submit"
            className="mt-5 w-full rounded-xl bg-indigo-500 py-3 text-sm font-semibold text-white transition hover:bg-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-300"
          >
            Unlock
          </button>
        </form>
      </main>
    )
  }

  const origin = typeof window !== 'undefined' ? window.location.origin : ''

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100">
      <header className="sticky top-0 z-10 border-b border-slate-800 bg-slate-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-2xl items-center justify-between px-4 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-400">
              <Store className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-semibold text-white">Scan2Print — Partner Onboarding</h1>
              <p className="text-xs text-slate-400">Create a new shop in under a minute</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLock}
            className="flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-300 transition hover:border-slate-500 hover:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
          >
            <LogOut className="h-4 w-4" />
            <span>Lock</span>
          </button>
        </div>
      </header>

      <div className="mx-auto max-w-2xl space-y-6 px-4 py-8">
        {created ? (
          <section className="rounded-2xl border border-emerald-500/30 bg-slate-900 p-6">
            <div className="mb-5 flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h2 className="truncate text-lg font-semibold text-white">{created.shopName} is live</h2>
                <p className="font-mono text-sm text-slate-400">{`@${created.slug}`}</p>
              </div>
            </div>

            <div className="space-y-3">
              <div className="rounded-xl border border-slate-800 bg-slate-950 px-4 py-3">
                <p className="text-xs text-slate-500">Shop Dashboard URL</p>
                <div className="mt-1 flex items-center justify-between gap-2">
                  <p className="break-all font-mono text-sm text-slate-200">{`${origin}/s/${created.slug}/shop`}</p>
                  <button
                    type="button"
                    onClick={() => void copyText('shop', `${origin}/s/${created.slug}/shop`)}
                    aria-label="Copy shop dashboard URL"
                    className="shrink-0 rounded-md p-2 text-slate-400 transition hover:bg-slate-800 hover:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                  >
                    {copiedKey === 'shop' ? (
                      <Check className="h-4 w-4 text-emerald-400" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-950 px-4 py-3">
                <p className="text-xs text-slate-500">Customer QR Upload URL</p>
                <div className="mt-1 flex items-center justify-between gap-2">
                  <p className="break-all font-mono text-sm text-slate-200">{`${origin}/s/${created.slug}/upload`}</p>
                  <button
                    type="button"
                    onClick={() => void copyText('upload', `${origin}/s/${created.slug}/upload`)}
                    aria-label="Copy customer upload URL"
                    className="shrink-0 rounded-md p-2 text-slate-400 transition hover:bg-slate-800 hover:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                  >
                    {copiedKey === 'upload' ? (
                      <Check className="h-4 w-4 text-emerald-400" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-slate-800 bg-slate-950 px-4 py-3">
                  <p className="text-xs text-slate-500">Shop Passcode</p>
                  <p className="mt-1 truncate font-mono text-sm text-slate-200">{created.passcode}</p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950 px-4 py-3">
                  <p className="text-xs text-slate-500">Trial Expiry</p>
                  <p className="mt-1 text-sm text-slate-200">
                    {`${formatDate(created.validUntil)} (${created.trialDays} days)`}
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => void copyText('details', buildDetails(created, origin))}
                className="flex items-center justify-center gap-2 rounded-xl border border-slate-700 px-4 py-3 text-sm font-semibold text-slate-100 transition hover:border-indigo-500 hover:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              >
                {copiedKey === 'details' ? (
                  <Check className="h-4 w-4 text-emerald-400" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
                {copiedKey === 'details' ? 'Copied' : 'Copy Details'}
              </button>
              <button
                type="button"
                onClick={() => openWhatsApp(created)}
                className="flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-3 text-sm font-semibold text-white transition hover:bg-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-300"
              >
                <MessageCircle className="h-4 w-4" />
                Send on WhatsApp
              </button>
            </div>
            {!created.phone ? (
              <p className="mt-3 text-xs text-slate-500">
                No mobile number was entered, so WhatsApp will open and ask you to pick a contact.
              </p>
            ) : null}
            <button
              type="button"
              onClick={() => setCreated(null)}
              className="mt-4 w-full rounded-xl bg-indigo-500/15 px-4 py-2.5 text-sm font-semibold text-indigo-300 transition hover:bg-indigo-500/25 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
            >
              Onboard another shop
            </button>
          </section>
        ) : (
          <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <div className="mb-5 flex items-center gap-2">
              <Plus className="h-5 w-5 text-indigo-400" />
              <h2 className="text-lg font-semibold text-white">New shop</h2>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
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

              <div className="grid gap-4 sm:grid-cols-2">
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
                  <label htmlFor="phone" className="mb-1.5 block text-sm font-medium text-slate-300">
                    Owner mobile / WhatsApp
                  </label>
                  <input
                    id="phone"
                    type="tel"
                    inputMode="numeric"
                    value={phone}
                    onChange={(event) => handlePhoneChange(event.target.value)}
                    placeholder="9876543210"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 font-mono text-sm text-white placeholder-slate-600 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30"
                  />
                  <p className="mt-1.5 text-xs text-slate-500">10 digits, optional</p>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="passcode" className="mb-1.5 block text-sm font-medium text-slate-300">
                    Shop dashboard passcode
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
                  <label htmlFor="trial_days" className="mb-1.5 block text-sm font-medium text-slate-300">
                    Free trial
                  </label>
                  <select
                    id="trial_days"
                    value={trialDays}
                    onChange={(event) => setTrialDays(event.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30"
                  >
                    {TRIAL_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {formError ? (
                <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
                  {formError}
                </div>
              ) : null}

              <button
                type="submit"
                disabled={creating}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-500 px-5 py-3 text-sm font-semibold text-white transition hover:bg-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-300 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                {creating ? 'Creating shop' : 'Create shop'}
              </button>
            </form>
          </section>
        )}

        {formError && created ? (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {formError}
          </div>
        ) : null}

        <section>
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-400">
            Recent shops created this session
          </h2>
          {recent.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-700 px-6 py-8 text-center">
              <p className="text-sm text-slate-500">Shops you create will appear here.</p>
            </div>
          ) : (
            <ul className="space-y-2">
              {recent.map((shop) => (
                <li
                  key={`${shop.slug}-${shop.createdAt}`}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900 px-4 py-3"
                >
                  <button
                    type="button"
                    onClick={() => setCreated(shop)}
                    className="min-w-0 flex-1 text-left focus:outline-none"
                  >
                    <p className="truncate text-sm font-semibold text-white">{shop.shopName}</p>
                    <p className="truncate font-mono text-xs text-slate-400">
                      {`@${shop.slug} · ${shop.passcode} · till ${formatDate(shop.validUntil)} · ${formatTime(shop.createdAt)}`}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => openWhatsApp(shop)}
                    aria-label={`Send WhatsApp to ${shop.shopName}`}
                    className="shrink-0 rounded-md p-2 text-emerald-400 transition hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                  >
                    <MessageCircle className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  )
}
