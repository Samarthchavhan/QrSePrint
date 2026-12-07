"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Check,
  Copy,
  ExternalLink,
  Loader2,
  Lock,
  LogOut,
  Plus,
  Power,
  Shield,
  Store,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import type { ShopAccount } from "@/lib/supabase";

const MASTER_PASSCODE = "Master@1234";
const AUTH_KEY = "qrseprint_superadmin_auth";

type AuthState = "checking" | "locked" | "unlocked";

const ROUTES: { path: string; label: string }[] = [
  { path: "qr", label: "Counter QR" },
  { path: "upload", label: "Customer Upload" },
  { path: "shop", label: "Shop Dashboard" },
];

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/&/g, " ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

function cleanSlugInput(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/-{2,}/g, "-")
    .slice(0, 40);
}

function formatInr(value: number): string {
  return value.toLocaleString("en-IN");
}

function MasterLock({ onUnlock }: { onUnlock: () => void }) {
  const [passcode, setPasscode] = useState<string>("");
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (passcode === MASTER_PASSCODE) {
      setError(null);
      onUnlock();
    } else {
      setError("Wrong master passcode. Please try again.");
      setPasscode("");
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 text-slate-900">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-7 shadow-lg"
      >
        <div className="flex flex-col items-center text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-600 text-white">
            <Shield className="h-7 w-7" />
          </div>
          <h1 className="mt-4 text-xl font-extrabold leading-tight">
            QRsePrint — Super Admin
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Enter the master passcode to continue
          </p>
        </div>

        <label
          htmlFor="master-passcode"
          className="mt-6 block text-sm font-medium text-slate-700"
        >
          Master Passcode
        </label>
        <input
          id="master-passcode"
          type="password"
          value={passcode}
          onChange={(e) => {
            setPasscode(e.target.value);
            if (error) setError(null);
          }}
          autoComplete="current-password"
          autoFocus
          placeholder="Enter passcode"
          className="mt-1.5 h-12 w-full rounded-xl border border-slate-200 bg-white px-4 text-base text-slate-900 outline-none placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200"
        />

        {error && (
          <p className="mt-3 flex items-start gap-2 rounded-xl bg-red-50 p-3 text-sm text-red-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </p>
        )}

        <button
          type="submit"
          disabled={passcode.length === 0}
          className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 text-base font-bold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300"
        >
          <Lock className="h-5 w-5" />
          Unlock Super Admin
        </button>
      </form>
    </main>
  );
}

function SuperAdminDashboard({ onLock }: { onLock: () => void }) {
  const [shops, setShops] = useState<ShopAccount[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [origin, setOrigin] = useState<string>("");

  const [shopName, setShopName] = useState<string>("");
  const [ownerName, setOwnerName] = useState<string>("");
  const [slug, setSlug] = useState<string>("");
  const [slugEdited, setSlugEdited] = useState<boolean>(false);
  const [passcode, setPasscode] = useState<string>("Shop@1234");
  const [fee, setFee] = useState<string>("500");
  const [creating, setCreating] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const fetchShops = useCallback(async () => {
    const { data, error } = await supabase
      .from("shops")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      setLoadError(error.message);
      setLoading(false);
      return;
    }
    setLoadError(null);
    setShops((data ?? []) as ShopAccount[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    void fetchShops();
  }, [fetchShops]);

  const handleShopNameChange = (value: string) => {
    setShopName(value);
    if (!slugEdited) setSlug(slugify(value));
  };

  const handleSlugChange = (value: string) => {
    setSlugEdited(true);
    setSlug(cleanSlugInput(value));
  };

  const handleCreate = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (creating) return;
    setFormError(null);
    setFormSuccess(null);

    const name = shopName.trim();
    const finalSlug = slug.replace(/^-+|-+$/g, "");
    const code = passcode.trim();
    const monthly = Number(fee);

    if (!name) {
      setFormError("Shop name is required.");
      return;
    }
    if (!finalSlug) {
      setFormError("URL slug is required.");
      return;
    }
    if (code.length < 4) {
      setFormError("Passcode must be at least 4 characters.");
      return;
    }
    if (!Number.isFinite(monthly) || monthly < 0) {
      setFormError("Monthly subscription must be a valid amount.");
      return;
    }

    setCreating(true);
    try {
      const { error } = await supabase.from("shops").insert({
        slug: finalSlug,
        shop_name: name,
        owner_name: ownerName.trim() || null,
        passcode: code,
        monthly_fee: Math.round(monthly),
        is_active: true,
      });

      if (error) {
        if (error.code === "23505") {
          setFormError(`The slug "${finalSlug}" is already taken. Edit it and try again.`);
        } else {
          setFormError(`Could not create the shop: ${error.message}`);
        }
        return;
      }

      setFormSuccess(`Shop "${name}" is ready at /s/${finalSlug}.`);
      setShopName("");
      setOwnerName("");
      setSlug("");
      setSlugEdited(false);
      setPasscode("Shop@1234");
      setFee("500");
      await fetchShops();
    } finally {
      setCreating(false);
    }
  };

  const handleToggle = async (shop: ShopAccount) => {
    if (togglingId) return;
    setActionError(null);
    setTogglingId(shop.id);
    const next = !shop.is_active;

    setShops((prev) =>
      prev.map((s) => (s.id === shop.id ? { ...s, is_active: next } : s))
    );

    const { data, error } = await supabase
      .from("shops")
      .update({ is_active: next })
      .eq("id", shop.id)
      .select("id");

    if (error || !data || data.length === 0) {
      setShops((prev) =>
        prev.map((s) =>
          s.id === shop.id ? { ...s, is_active: shop.is_active } : s
        )
      );
      setActionError(
        error
          ? `Could not update "${shop.shop_name}": ${error.message}`
          : `Could not update "${shop.shop_name}". Check your Supabase update policy.`
      );
    }
    setTogglingId(null);
  };

  const handleCopy = async (key: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((current) => (current === key ? null : current));
      }, 2000);
    } catch {
      setActionError("Could not copy to the clipboard.");
    }
  };

  const total = shops.length;
  const activeCount = shops.filter((s) => s.is_active).length;
  const suspendedCount = total - activeCount;
  const revenue = shops
    .filter((s) => s.is_active)
    .reduce((sum, s) => sum + (Number(s.monthly_fee) || 0), 0);

  const metrics: { label: string; value: string; tone: string }[] = [
    { label: "Total Shops", value: String(total), tone: "text-slate-900" },
    { label: "Active Shops", value: String(activeCount), tone: "text-emerald-600" },
    { label: "Suspended Shops", value: String(suspendedCount), tone: "text-red-600" },
    {
      label: "Monthly OTC Revenue",
      value: `₹${formatInr(revenue)}`,
      tone: "text-emerald-600",
    },
  ];

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold leading-tight">
                QRsePrint — Super Admin
              </h1>
              <p className="text-xs text-slate-500">Shop provisioning &amp; billing</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onLock}
            className="flex h-9 items-center gap-1.5 rounded-xl bg-red-50 px-3 text-xs font-semibold text-red-700 hover:bg-red-100"
          >
            <LogOut className="h-4 w-4" />
            Lock
          </button>
        </div>
      </header>

      <div className="mx-auto max-w-5xl space-y-8 px-4 py-6">
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2">
            <Plus className="h-5 w-5 text-emerald-600" />
            <h2 className="text-lg font-extrabold">Provision New Shop Environment</h2>
          </div>

          <form onSubmit={handleCreate} className="mt-4 grid gap-4 md:grid-cols-2">
            <div>
              <label
                htmlFor="shop-name"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                Shop Name
              </label>
              <input
                id="shop-name"
                type="text"
                value={shopName}
                onChange={(e) => handleShopNameChange(e.target.value)}
                maxLength={80}
                placeholder="Sai Xerox & Prints"
                className="h-12 w-full rounded-xl border border-slate-200 bg-white px-4 text-base outline-none placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200"
              />
            </div>

            <div>
              <label
                htmlFor="owner-name"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                Owner Name <span className="text-slate-400">(optional)</span>
              </label>
              <input
                id="owner-name"
                type="text"
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                maxLength={80}
                placeholder="e.g. Sai Patil"
                className="h-12 w-full rounded-xl border border-slate-200 bg-white px-4 text-base outline-none placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200"
              />
            </div>

            <div className="md:col-span-2">
              <label
                htmlFor="shop-slug"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                URL Slug
              </label>
              <div className="flex h-12 items-center rounded-xl border border-slate-200 bg-white pl-4 focus-within:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-200">
                <span className="shrink-0 text-sm text-slate-400">
                  {origin ? origin.replace(/^https?:\/\//, "") : "your-site"}/s/
                </span>
                <input
                  id="shop-slug"
                  type="text"
                  value={slug}
                  onChange={(e) => handleSlugChange(e.target.value)}
                  placeholder="sai-xerox-prints"
                  className="h-full min-w-0 flex-1 bg-transparent px-1 text-base font-semibold outline-none placeholder:font-normal placeholder:text-slate-400"
                />
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Auto-generated from the shop name. Lowercase letters, numbers and
                hyphens only. You can edit it before creating.
              </p>
            </div>

            <div>
              <label
                htmlFor="shop-passcode"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                Passcode
              </label>
              <input
                id="shop-passcode"
                type="text"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                maxLength={40}
                className="h-12 w-full rounded-xl border border-slate-200 bg-white px-4 text-base outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200"
              />
            </div>

            <div>
              <label
                htmlFor="shop-fee"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                Monthly Subscription (INR)
              </label>
              <input
                id="shop-fee"
                type="number"
                inputMode="numeric"
                min={0}
                value={fee}
                onChange={(e) => setFee(e.target.value)}
                className="h-12 w-full rounded-xl border border-slate-200 bg-white px-4 text-base outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200"
              />
              <p className="mt-1 text-xs text-slate-500">
                Collected over-the-counter (cash/UPI). Not charged online.
              </p>
            </div>

            {formError && (
              <p className="flex items-start gap-2 rounded-xl bg-red-50 p-3 text-sm text-red-700 md:col-span-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{formError}</span>
              </p>
            )}
            {formSuccess && (
              <p className="flex items-start gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-700 md:col-span-2">
                <Check className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{formSuccess}</span>
              </p>
            )}

            <div className="md:col-span-2">
              <button
                type="submit"
                disabled={creating}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 text-base font-bold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300 sm:w-auto sm:px-8"
              >
                {creating ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <Plus className="h-5 w-5" />
                )}
                {creating ? "Creating…" : "Create Shop"}
              </button>
            </div>
          </form>
        </section>

        <section>
          <div className="mb-4 flex items-center gap-2">
            <Store className="h-5 w-5 text-emerald-600" />
            <h2 className="text-lg font-extrabold">Active Shops Management</h2>
          </div>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {metrics.map((metric) => (
              <div
                key={metric.label}
                className="rounded-2xl border border-slate-200 bg-white p-4"
              >
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {metric.label}
                </p>
                <p className={`mt-1 text-2xl font-black ${metric.tone}`}>
                  {metric.value}
                </p>
              </div>
            ))}
          </div>

          {actionError && (
            <p className="mt-4 flex items-start gap-2 rounded-xl bg-red-50 p-3 text-sm text-red-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{actionError}</span>
            </p>
          )}

          {loadError && (
            <p className="mt-4 flex items-start gap-2 rounded-xl bg-red-50 p-3 text-sm text-red-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>Could not load shops: {loadError}</span>
            </p>
          )}

          {loading ? (
            <div className="flex items-center justify-center py-16 text-slate-500">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
          ) : shops.length === 0 ? (
            <div className="mt-4 rounded-2xl border border-slate-200 bg-white px-6 py-14 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                <Store className="h-6 w-6" />
              </div>
              <p className="mt-3 text-base font-bold">No shops yet</p>
              <p className="mt-1 text-sm text-slate-500">
                Create your first shop using the form above.
              </p>
            </div>
          ) : (
            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              {shops.map((shop) => {
                const toggling = togglingId === shop.id;
                return (
                  <article
                    key={shop.id}
                    className="rounded-2xl border border-slate-200 bg-white p-5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="truncate text-base font-extrabold">
                          {shop.shop_name}
                        </h3>
                        <p className="text-sm font-semibold text-emerald-700">
                          @{shop.slug}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${
                          shop.is_active
                            ? "bg-emerald-100 text-emerald-700"
                            : "bg-red-100 text-red-700"
                        }`}
                      >
                        {shop.is_active ? "ACTIVE" : "SUSPENDED"}
                      </span>
                    </div>

                    <dl className="mt-4 grid grid-cols-3 gap-2 text-sm">
                      <div className="rounded-xl bg-slate-50 p-2.5 ring-1 ring-slate-200">
                        <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                          Owner
                        </dt>
                        <dd className="mt-0.5 truncate font-semibold text-slate-900">
                          {shop.owner_name || "—"}
                        </dd>
                      </div>
                      <div className="rounded-xl bg-slate-50 p-2.5 ring-1 ring-slate-200">
                        <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                          Passcode
                        </dt>
                        <dd className="mt-0.5 truncate font-mono font-semibold text-slate-900">
                          {shop.passcode}
                        </dd>
                      </div>
                      <div className="rounded-xl bg-slate-50 p-2.5 ring-1 ring-slate-200">
                        <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                          Fee
                        </dt>
                        <dd className="mt-0.5 truncate font-semibold text-slate-900">
                          ₹{shop.monthly_fee}/mo
                        </dd>
                      </div>
                    </dl>

                    <ul className="mt-4 space-y-2">
                      {ROUTES.map((route) => {
                        const path = `/s/${shop.slug}/${route.path}`;
                        const fullUrl = `${origin}${path}`;
                        const key = `${shop.id}:${route.path}`;
                        const copied = copiedKey === key;
                        return (
                          <li
                            key={route.path}
                            className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 ring-1 ring-slate-200"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-700">
                                {route.label}
                              </p>
                              <p className="truncate text-xs text-slate-500">{path}</p>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void handleCopy(key, fullUrl)}
                                className="inline-flex h-8 items-center gap-1 rounded-lg bg-white px-2.5 text-xs font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-100"
                                aria-label={`Copy ${route.label} link`}
                              >
                                {copied ? (
                                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                                {copied ? "Copied" : "Copy"}
                              </button>
                              <a
                                href={path}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex h-8 items-center gap-1 rounded-lg bg-slate-900 px-2.5 text-xs font-semibold text-white hover:bg-slate-800"
                                aria-label={`Open ${route.label}`}
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                                Open
                              </a>
                            </div>
                          </li>
                        );
                      })}
                    </ul>

                    <button
                      type="button"
                      onClick={() => void handleToggle(shop)}
                      disabled={toggling}
                      className={`mt-4 flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-bold disabled:cursor-not-allowed disabled:opacity-60 ${
                        shop.is_active
                          ? "bg-red-50 text-red-700 hover:bg-red-100"
                          : "bg-emerald-600 text-white hover:bg-emerald-700"
                      }`}
                    >
                      {toggling ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Power className="h-4 w-4" />
                      )}
                      {shop.is_active ? "Suspend Access" : "Restore Access"}
                    </button>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

export default function SuperAdminPage() {
  const [auth, setAuth] = useState<AuthState>("checking");

  useEffect(() => {
    let unlocked = false;
    try {
      unlocked = window.localStorage.getItem(AUTH_KEY) === "true";
    } catch {
      unlocked = false;
    }
    setAuth(unlocked ? "unlocked" : "locked");
  }, []);

  const handleUnlock = () => {
    try {
      window.localStorage.setItem(AUTH_KEY, "true");
    } catch {
      setAuth("unlocked");
      return;
    }
    setAuth("unlocked");
  };

  const handleLock = () => {
    try {
      window.localStorage.removeItem(AUTH_KEY);
    } catch {
      setAuth("locked");
      return;
    }
    setAuth("locked");
  };

  if (auth === "checking") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50">
        <Loader2 className="h-6 w-6 animate-spin text-slate-500" />
      </main>
    );
  }

  if (auth === "locked") {
    return <MasterLock onUnlock={handleUnlock} />;
  }

  return <SuperAdminDashboard onLock={handleLock} />;
}