'use client';

import { useCallback, useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { useParams } from 'next/navigation';
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  Lock,
  LogOut,
  Printer,
  QrCode,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { supabase, PRINT_FILES_BUCKET } from '@/lib/supabase';
import type { PageLayoutOption, PrintOrder, PrintOrderFile, ShopAccount } from '@/lib/supabase';

const LAYOUT_GRID: Record<PageLayoutOption, { cols: number; rows: number }> = {
  '1/1': { cols: 1, rows: 1 },
  '1/2': { cols: 1, rows: 2 },
  '1/4': { cols: 2, rows: 2 },
  '1/6': { cols: 2, rows: 3 },
  '1/8': { cols: 2, rows: 4 },
};

const ORDER_TTL_MS = 60 * 60 * 1000;
const REFRESH_INTERVAL_MS = 60 * 1000;

type LiveState = 'live' | 'connecting' | 'offline';

function isPdfFile(file: PrintOrderFile): boolean {
  return (file.type || '') === 'application/pdf' || (file.name || '').toLowerCase().endsWith('.pdf');
}

function isImageFile(file: PrintOrderFile): boolean {
  return (file.type || '').startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp|avif)$/i.test(file.name || '');
}

function formatTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function isShopExpired(shop: ShopAccount | null): boolean {
  if (!shop || !shop.valid_until) return false;
  const validTime = new Date(shop.valid_until).getTime();
  return Number.isFinite(validTime) && validTime <= Date.now();
}

function isOrderExpired(createdAt: string): boolean {
  return Date.now() - new Date(createdAt).getTime() > ORDER_TTL_MS;
}

function pathFromUrl(url: string): string | null {
  const marker = `/${PRINT_FILES_BUCKET}/`;
  const index = url.indexOf(marker);
  if (index === -1) return null;
  const raw = url.slice(index + marker.length).split('?')[0];
  if (!raw) return null;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function collectPaths(files: PrintOrderFile[] | null | undefined): string[] {
  if (!Array.isArray(files)) return [];
  const paths: string[] = [];
  for (const file of files) {
    const path = file.path || (file.url ? pathFromUrl(file.url) : null);
    if (path) paths.push(path);
  }
  return paths;
}

function CenterMessage({
  icon,
  title,
  body,
}: {
  icon: ReactNode;
  title: string;
  body: string;
}) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 px-6">
      <div className="w-full max-w-sm rounded-2xl bg-white p-8 text-center shadow-sm ring-1 ring-slate-200">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-slate-100 text-slate-700">
          {icon}
        </div>
        <h1 className="text-xl font-semibold text-slate-900">{title}</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">{body}</p>
      </div>
    </main>
  );
}

export default function ShopPage() {
  const { shopSlug } = useParams<{ shopSlug: string }>();

  const [shop, setShop] = useState<ShopAccount | null>(null);
  const [shopLoading, setShopLoading] = useState<boolean>(true);
  const [authed, setAuthed] = useState<boolean>(false);
  const [authChecked, setAuthChecked] = useState<boolean>(false);
  const [passInput, setPassInput] = useState<string>('');
  const [passError, setPassError] = useState<string | null>(null);

  const [orders, setOrders] = useState<PrintOrder[]>([]);
  const [ordersLoading, setOrdersLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [live, setLive] = useState<LiveState>('connecting');
  const [, setTick] = useState<number>(0);

  const [completingId, setCompletingId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [sheetFile, setSheetFile] = useState<PrintOrderFile | null>(null);

  const expired = isShopExpired(shop);

  const purgeExpiredOrders = useCallback(async (slug: string) => {
    const cutoff = new Date(Date.now() - ORDER_TTL_MS).toISOString();
    const { data, error } = await supabase
      .from('print_orders')
      .select('id, files, created_at')
      .eq('shop_slug', slug)
      .lt('created_at', cutoff);
    if (error || !data || data.length === 0) return;

    const rows = data as Pick<PrintOrder, 'id' | 'files' | 'created_at'>[];
    const paths = Array.from(new Set(rows.flatMap((row) => collectPaths(row.files))));

    if (paths.length > 0) {
      const { error: removeError } = await supabase.storage.from(PRINT_FILES_BUCKET).remove(paths);
      if (removeError) return;
    }

    await supabase
      .from('print_orders')
      .delete()
      .in(
        'id',
        rows.map((row) => row.id)
      );
  }, []);

  const loadOrders = useCallback(
    async (slug: string, showSpinner: boolean) => {
      if (showSpinner) setRefreshing(true);
      try {
        await purgeExpiredOrders(slug);
      } catch {
        setLoadError(null);
      }
      const { data, error } = await supabase
        .from('print_orders')
        .select('*')
        .eq('shop_slug', slug)
        .neq('status', 'completed')
        .order('created_at', { ascending: true });
      if (error) {
        setLoadError('Could not load orders. Check the internet connection and tap Refresh.');
      } else {
        setLoadError(null);
        const rows = (data ?? []) as PrintOrder[];
        setOrders(
          rows
            .filter(
              (row) =>
                row.shop_slug === slug && row.status !== 'completed' && !isOrderExpired(row.created_at)
            )
            .map((row) => ({ ...row, files: Array.isArray(row.files) ? row.files : [] }))
        );
      }
      setOrdersLoading(false);
      setRefreshing(false);
    },
    [purgeExpiredOrders]
  );

  useEffect(() => {
    let cancelled = false;
    setShopLoading(true);
    setAuthChecked(false);
    const run = async () => {
      const { data } = await supabase.from('shops').select('*').eq('slug', shopSlug).maybeSingle();
      if (cancelled) return;
      setShop((data as ShopAccount | null) ?? null);
      setShopLoading(false);
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [shopSlug]);

  useEffect(() => {
    if (!shop) {
      setAuthed(false);
      return;
    }
    try {
      setAuthed(localStorage.getItem(`qrseprint_shop_auth_${shop.slug}`) === shop.passcode);
    } catch {
      setAuthed(false);
    }
    setAuthChecked(true);
  }, [shop]);

  useEffect(() => {
    if (!shop || !authed || !shop.is_active || expired) return;
    const slug = shop.slug;
    setOrdersLoading(true);
    void loadOrders(slug, false);
    const channel = supabase
      .channel(`print_orders_${slug}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'print_orders', filter: `shop_slug=eq.${slug}` },
        () => {
          void loadOrders(slug, false);
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          setLive('live');
        } else if ((status as string) === 'CONNECTING') {
          setLive('connecting');
        } else {
          setLive('offline');
        }
      });
    const timer = window.setInterval(() => {
      setTick((value) => value + 1);
      void loadOrders(slug, false);
    }, REFRESH_INTERVAL_MS);
    return () => {
      window.clearInterval(timer);
      void supabase.removeChannel(channel);
    };
  }, [shop, authed, expired, loadOrders]);

  useEffect(() => {
    if (!sheetFile) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSheetFile(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sheetFile]);

  const handleUnlock = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!shop) return;
    if (passInput.trim() === shop.passcode) {
      try {
        localStorage.setItem(`qrseprint_shop_auth_${shop.slug}`, shop.passcode);
      } catch {
        setPassError(null);
      }
      setPassError(null);
      setPassInput('');
      setAuthed(true);
    } else {
      setPassError('Wrong passcode. Please try again.');
    }
  };

  const handleLogout = () => {
    if (shop) {
      try {
        localStorage.removeItem(`qrseprint_shop_auth_${shop.slug}`);
      } catch {
        setAuthed(false);
      }
    }
    setOrders([]);
    setSheetFile(null);
    setAuthed(false);
  };

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((current) => (current === key ? null : current));
      }, 1800);
    } catch {
      setActionError('Could not copy. Please select the password and copy it manually.');
    }
  };

  const handlePrint = (file: PrintOrderFile) => {
    if (isImageFile(file) && !isPdfFile(file)) {
      setSheetFile(file);
      return;
    }
    window.open(file.url, '_blank', 'noopener,noreferrer');
  };

  const handleComplete = async (order: PrintOrder) => {
    if (!shop || completingId) return;
    const confirmed = window.confirm(
      `Complete order ${order.order_code}? Its files will be deleted permanently.`
    );
    if (!confirmed) return;
    setCompletingId(order.id);
    setActionError(null);

    const bwCopies = order.files
      .filter((f) => f.colorMode !== 'COLOR')
      .reduce((sum, f) => sum + (f.copies || 1), 0);
    const colorCopies = order.files
      .filter((f) => f.colorMode === 'COLOR')
      .reduce((sum, f) => sum + (f.copies || 1), 0);

    try {
      await supabase
        .from('print_analytics')
        .insert({ shop_slug: shop.slug, bw_copies: bwCopies, color_copies: colorCopies });
    } catch {
      setCompletingId((current) => current);
    }

    try {
      const paths = collectPaths(order.files);
      if (paths.length > 0) {
        await supabase.storage.from(PRINT_FILES_BUCKET).remove(paths);
      }
      const { error } = await supabase
        .from('print_orders')
        .update({ status: 'completed' })
        .eq('id', order.id);
      if (error) throw error;
      setOrders((prev) => prev.filter((o) => o.id !== order.id));
    } catch {
      setActionError(`Could not complete order ${order.order_code}. Please try again.`);
    } finally {
      setCompletingId(null);
    }
  };

  if (shopLoading || (shop && !authChecked)) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-100">
        <Loader2 className="h-8 w-8 animate-spin text-slate-500" aria-label="Loading" />
      </main>
    );
  }

  if (!shop) {
    return (
      <CenterMessage
        icon={<AlertTriangle className="h-7 w-7" />}
        title="Shop Not Found"
        body="This shop link is not valid. Check the address or scan the shop's QR code again."
      />
    );
  }

  if (!shop.is_active) {
    return (
      <CenterMessage
        icon={<AlertTriangle className="h-7 w-7 text-amber-600" />}
        title="Subscription Paused"
        body={`Printing for ${shop.shop_name} is paused right now. Please contact Scan2Print to turn it back on.`}
      />
    );
  }

  if (expired) {
    return (
      <CenterMessage
        icon={<AlertTriangle className="h-7 w-7 text-red-600" />}
        title="Subscription / Free Trial Expired"
        body={`The subscription for ${shop.shop_name} ended${
          shop.valid_until ? ` on ${formatDate(shop.valid_until)}` : ''
        }. Please contact Scan2Print to renew and start receiving print orders again.`}
      />
    );
  }

  if (!authed) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-100 px-6">
        <form
          onSubmit={handleUnlock}
          className="w-full max-w-sm rounded-2xl bg-white p-8 shadow-sm ring-1 ring-slate-200"
        >
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-indigo-600 text-white">
            <Lock className="h-6 w-6" />
          </div>
          <h1 className="text-center text-xl font-semibold text-slate-900">{shop.shop_name}</h1>
          <p className="mt-1 text-center text-sm text-slate-600">Enter your shop passcode to see print orders.</p>
          <label htmlFor="shop-passcode" className="mt-6 block text-sm font-medium text-slate-700">
            Passcode
          </label>
          <input
            id="shop-passcode"
            type="password"
            autoComplete="current-password"
            autoFocus
            value={passInput}
            onChange={(e) => {
              setPassInput(e.target.value);
              setPassError(null);
            }}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-3 text-base text-slate-900 outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-200"
          />
          {passError && (
            <p role="alert" className="mt-2 flex items-center gap-1.5 text-sm text-red-600">
              <AlertTriangle className="h-4 w-4" />
              {passError}
            </p>
          )}
          <button
            type="submit"
            disabled={passInput.trim().length === 0}
            className="mt-5 w-full rounded-lg bg-indigo-600 px-4 py-3 text-base font-semibold text-white hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Open print queue
          </button>
        </form>
      </main>
    );
  }

  const liveLabel = live === 'live' ? 'Live' : live === 'connecting' ? 'Connecting' : 'Offline';
  const liveDot =
    live === 'live' ? 'bg-emerald-500' : live === 'connecting' ? 'bg-amber-500' : 'bg-red-500';

  const sheetGrid = sheetFile ? LAYOUT_GRID[sheetFile.layout || '1/1'] ?? LAYOUT_GRID['1/1'] : LAYOUT_GRID['1/1'];
  const sheetCells = Array.from({ length: sheetGrid.cols * sheetGrid.rows }, (_, i) => i);

  return (
    <>
      <div className="min-h-screen bg-slate-100 print:hidden">
        <header className="sticky top-0 z-20 border-b border-slate-200 bg-white">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white">
                <QrCode className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h1 className="truncate text-base font-semibold text-slate-900">{shop.shop_name}</h1>
                <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1.5">
                    <span className={`inline-block h-2 w-2 rounded-full ${liveDot}`} />
                    {liveLabel}
                  </span>
                  {shop.valid_until ? (
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700">
                      {`Valid till: ${formatDate(shop.valid_until)}`}
                    </span>
                  ) : null}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => void loadOrders(shop.slug, true)}
                disabled={refreshing}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 disabled:opacity-60"
              >
                <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300"
              >
                <LogOut className="h-4 w-4" />
                Log out
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-3xl px-4 py-5">
          {actionError && (
            <div
              role="alert"
              className="mb-4 flex items-start justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              <span className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                {actionError}
              </span>
              <button
                type="button"
                onClick={() => setActionError(null)}
                aria-label="Dismiss message"
                className="shrink-0 rounded p-0.5 hover:bg-red-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {loadError && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              {loadError}
            </div>
          )}

          {ordersLoading ? (
            <div className="flex justify-center py-20">
              <Loader2 className="h-8 w-8 animate-spin text-slate-500" aria-label="Loading orders" />
            </div>
          ) : orders.length === 0 ? (
            <div className="rounded-2xl bg-white px-6 py-16 text-center ring-1 ring-slate-200">
              <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-500" />
              <h2 className="mt-4 text-lg font-semibold text-slate-900">No orders waiting</h2>
              <p className="mt-1 text-sm text-slate-600">New print orders show up here by themselves.</p>
            </div>
          ) : (
            <>
              <p className="mb-3 text-sm font-medium text-slate-600">
                {orders.length} {orders.length === 1 ? 'order' : 'orders'} waiting
              </p>
              <ul className="space-y-5">
                {orders.map((order) => {
                  const completing = completingId === order.id;
                  return (
                    <li key={order.id} className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
                      <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3">
                        <div className="min-w-0">
                          <p className="font-mono text-2xl font-bold tracking-wide text-slate-900">{order.order_code}</p>
                          <p className="truncate text-sm text-slate-700">{order.customer_name}</p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="text-xs text-slate-600">{formatTime(order.created_at)}</p>
                          <span
                            className={`mt-1 inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${
                              order.status === 'printing'
                                ? 'bg-sky-100 text-sky-800'
                                : 'bg-slate-200 text-slate-700'
                            }`}
                          >
                            {order.status === 'printing' ? 'Printing' : 'Waiting'}
                          </span>
                        </div>
                      </div>

                      <ul className="divide-y divide-slate-100">
                        {order.files.map((file, index) => {
                          const rowKey = `${order.id}-${index}`;
                          const copied = copiedKey === rowKey;
                          const imageOnly = isImageFile(file) && !isPdfFile(file);
                          return (
                            <li key={rowKey} className="px-4 py-4">
                              <div className="flex items-start gap-3">
                                <FileText className="mt-0.5 h-5 w-5 shrink-0 text-slate-500" />
                                <div className="min-w-0 flex-1">
                                  <p className="break-words text-sm font-medium text-slate-900">{file.name}</p>
                                  <div className="mt-2 flex flex-wrap items-center gap-2">
                                    <span
                                      className={`rounded-md px-2 py-1 text-xs font-semibold ${
                                        file.colorMode === 'COLOR'
                                          ? 'bg-fuchsia-100 text-fuchsia-800'
                                          : 'bg-slate-200 text-slate-800'
                                      }`}
                                    >
                                      {`${file.colorMode === 'COLOR' ? 'Color' : 'B&W'} · ${file.copies || 1}x`}
                                    </span>
                                    <span className="inline-flex items-center gap-1 rounded-md bg-indigo-100 px-2 py-1 text-xs font-semibold text-indigo-800">
                                      <BookOpen className="h-3.5 w-3.5" />
                                      {`Layout: ${file.layout || '1/1'}`}
                                    </span>
                                  </div>

                                  {file.pdfPassword && (
                                    <div className="mt-2 flex flex-wrap items-center gap-2">
                                      <span className="rounded-md bg-amber-100 px-2 py-1 font-mono text-xs font-semibold text-amber-900">
                                        {`Password: ${file.pdfPassword}`}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => void handleCopy(rowKey, file.pdfPassword ?? '')}
                                        className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-white px-2 py-1 text-xs font-medium text-amber-900 hover:bg-amber-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                                      >
                                        {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                                        {copied ? 'Copied' : 'Copy'}
                                      </button>
                                      <a
                                        href={file.url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-800 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300"
                                      >
                                        <ExternalLink className="h-3.5 w-3.5" />
                                        Open PDF
                                      </a>
                                    </div>
                                  )}

                                  <div className="mt-3 flex flex-wrap items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => handlePrint(file)}
                                      className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300"
                                    >
                                      <Printer className="h-4 w-4" />
                                      {imageOnly ? 'Print Sheet' : 'Print Now'}
                                    </button>
                                    <a
                                      href={file.url}
                                      download={file.name}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300"
                                    >
                                      <Download className="h-4 w-4" />
                                      Download
                                    </a>
                                  </div>
                                </div>
                              </div>
                            </li>
                          );
                        })}
                      </ul>

                      <div className="border-t border-slate-200 bg-slate-50 px-4 py-3">
                        <button
                          type="button"
                          onClick={() => void handleComplete(order)}
                          disabled={completing}
                          className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-3 text-base font-semibold text-white hover:bg-emerald-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {completing ? <Loader2 className="h-5 w-5 animate-spin" /> : <Trash2 className="h-5 w-5" />}
                          {completing ? 'Completing…' : 'Complete & Auto-Delete'}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </main>
      </div>

      {sheetFile && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="A4 print sheet"
          className="fixed inset-0 z-50 flex flex-col bg-slate-900/95 print:static print:block print:bg-white"
        >
          <style>{`
            @page { size: A4; margin: 0; }
            @media print {
              html, body { margin: 0 !important; padding: 0 !important; background: #ffffff !important; height: auto !important; overflow: visible !important; }
              * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
              #print-sheet { width: 210mm !important; height: 297mm !important; margin: 0 !important; box-shadow: none !important; page-break-after: avoid; break-after: avoid; }
            }
          `}</style>

          <div className="flex items-center justify-between gap-3 border-b border-slate-700 bg-slate-900 px-4 py-3 print:hidden">
            <div className="min-w-0 text-white">
              <p className="truncate text-sm font-semibold">{sheetFile.name}</p>
              <p className="text-xs text-slate-300">
                {`${sheetFile.colorMode === 'COLOR' ? 'Color' : 'B&W'} · ${sheetFile.copies || 1}x · Layout: ${sheetFile.layout || '1/1'} · Set copies to ${sheetFile.copies || 1} in the print window`}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300"
              >
                <Printer className="h-4 w-4" />
                Print
              </button>
              <button
                type="button"
                onClick={() => setSheetFile(null)}
                aria-label="Close print sheet"
                className="rounded-lg border border-slate-600 p-2.5 text-white hover:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-auto p-4 print:overflow-visible print:p-0">
            <div className="mx-auto w-fit">
              <div
                id="print-sheet"
                className="grid h-[297mm] w-[210mm] shrink-0 bg-white shadow-2xl"
                style={{
                  gridTemplateColumns: `repeat(${sheetGrid.cols}, minmax(0, 1fr))`,
                  gridTemplateRows: `repeat(${sheetGrid.rows}, minmax(0, 1fr))`,
                }}
              >
                {sheetCells.map((cell) => (
                  <div
                    key={cell}
                    className="flex min-h-0 min-w-0 items-center justify-center overflow-hidden border border-dashed border-slate-300 p-[4mm]"
                  >
                    <img src={sheetFile.url} alt={sheetFile.name} className="h-full w-full object-contain" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
