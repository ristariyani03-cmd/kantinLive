"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Search,
  ShoppingCart,
  Plus,
  Minus,
  Trash2,
  UtensilsCrossed,
  Database,
  RefreshCw,
  AlertCircle,
  ChevronDown,
  ChevronUp,
  QrCode,
  Store,
  Loader2,
  SlidersHorizontal,
  Clock,
} from "lucide-react";
import QrisModal from "@/components/QrisModal";
import { api, ApiError } from "@/lib/api";
import { formatRupiah, toNumber } from "@/lib/format";
import type {
  Category,
  Menu,
  OrderCreateResponse,
  PaymentMethod,
} from "@/types";

interface CartItem {
  menu: Menu;
  quantity: number;
  notes: string;
}

interface CatalogBenchmarkClientProps {
  mode: "CSR" | "SSR";
  initialCategories: Category[];
  initialMenus: Menu[];
  initialCacheStatus: string;
  initialError: string | null;
  initialFetchMs: number | null;
  initialTimeLabel: string | null;
}

const RECENT_ORDERS_KEY = "kantinlive_recent_orders";

function formatWitaTime(date: Date): string {
  return new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
    timeZone: "Asia/Makassar",
  }).format(date);
}

function saveRecentOrder(order: OrderCreateResponse["order"]): void {
  if (typeof window === "undefined") return;
  try {
    const raw = window.localStorage.getItem(RECENT_ORDERS_KEY);
    const parsed = raw
      ? (JSON.parse(raw) as Array<Record<string, unknown>>)
      : [];
    const filtered = parsed.filter(
      (item) => item.order_uuid !== order.order_uuid
    );
    const updated = [
      {
        order_uuid: order.order_uuid,
        customer_name: order.customer_name,
        table_number: order.table_number,
        total_amount: order.total_amount,
        created_at: order.created_at,
      },
      ...filtered,
    ].slice(0, 6);
    window.localStorage.setItem(RECENT_ORDERS_KEY, JSON.stringify(updated));
  } catch {
    // Abaikan jika localStorage tidak tersedia
  }
}

function MenuImage({ src, alt }: { src: string | null; alt: string }) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div className="flex h-40 w-full items-center justify-center bg-gradient-to-br from-orange-50 via-amber-50 to-slate-100 text-orange-300">
        <UtensilsCrossed className="h-12 w-12" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      onError={() => setFailed(true)}
      className="h-40 w-full object-cover"
    />
  );
}

export default function CatalogBenchmarkClient({
  mode,
  initialCategories,
  initialMenus,
  initialCacheStatus,
  initialError,
  initialFetchMs,
  initialTimeLabel,
}: CatalogBenchmarkClientProps) {
  const [categories, setCategories] = useState<Category[]>(initialCategories);
  const [menus, setMenus] = useState<Menu[]>(initialMenus);
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(
    null
  );
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [onlyAvailable, setOnlyAvailable] = useState(false);

  const [cacheStatus, setCacheStatus] = useState<string>(initialCacheStatus);
  const [fetchMs, setFetchMs] = useState<number | null>(initialFetchMs);
  const [timeLabel, setTimeLabel] = useState<string | null>(initialTimeLabel);
  const [loading, setLoading] = useState(mode === "CSR");
  const [refreshing, setRefreshing] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(initialError);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [customerName, setCustomerName] = useState("");
  const [tableNumber, setTableNumber] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("QRIS");
  const [showSimulator, setShowSimulator] = useState(false);
  const [simFailures, setSimFailures] = useState(0);
  const [simOutage, setSimOutage] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [orderResult, setOrderResult] = useState<OrderCreateResponse | null>(
    null
  );

  const cartSectionRef = useRef<HTMLElement | null>(null);
  const hasInteractedFilterRef = useRef(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearchQuery(searchInput.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchCategories = useCallback(async () => {
    try {
      const res = await api.listCategoriesWithMeta();
      setCategories(res.data);
    } catch {
      // Error utama akan ditampilkan oleh fetchMenus
    }
  }, []);

  const fetchMenus = useCallback(
    async (silent = false) => {
      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setCatalogError(null);
      const start = performance.now();

      try {
        const res = await api.listMenusWithMeta({
          category_id: selectedCategoryId ?? undefined,
          search: searchQuery || undefined,
          only_available: onlyAvailable,
        });
        setMenus(res.data);
        setCacheStatus(res.cacheStatus ?? "N/A");
        setFetchMs(Math.round(performance.now() - start));
        setTimeLabel(formatWitaTime(new Date()));

        setCart((prev) =>
          prev
            .map((entry) => {
              const latest = res.data.find((m) => m.id === entry.menu.id);
              if (!latest) return entry;
              if (!latest.is_available || latest.stock <= 0) return null;
              return {
                ...entry,
                menu: latest,
                quantity: Math.min(entry.quantity, latest.stock),
              };
            })
            .filter((item): item is CartItem => item !== null)
        );
      } catch (err) {
        setCatalogError(
          err instanceof ApiError
            ? err.message
            : "Gagal memuat daftar menu dari backend."
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [selectedCategoryId, searchQuery, onlyAvailable]
  );

  // CSR selalu mengambil kategori & menu di browser saat komponen dimuat.
  // SSR melewati fetch awal agar tidak terjadi permintaan ganda ke backend.
  useEffect(() => {
    if (mode === "CSR") {
      fetchCategories();
    }
  }, [mode, fetchCategories]);

  useEffect(() => {
    if (mode === "SSR" && !hasInteractedFilterRef.current) return;
    fetchMenus(false);
  }, [mode, fetchMenus]);

  const handleRefreshClick = () => {
    if (mode === "SSR") {
      window.location.reload();
      return;
    }
    fetchMenus(true);
  };

  const cartQtyMap = useMemo(() => {
    const map = new Map<number, number>();
    cart.forEach((item) => map.set(item.menu.id, item.quantity));
    return map;
  }, [cart]);

  const totalItems = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart]
  );

  const totalPrice = useMemo(
    () =>
      cart.reduce(
        (sum, item) => sum + toNumber(item.menu.price) * item.quantity,
        0
      ),
    [cart]
  );

  const addToCart = (menu: Menu) => {
    if (!menu.is_available || menu.stock <= 0) return;
    setCheckoutError(null);
    setCart((prev) => {
      const existing = prev.find((item) => item.menu.id === menu.id);
      if (existing) {
        if (existing.quantity >= menu.stock) return prev;
        return prev.map((item) =>
          item.menu.id === menu.id
            ? { ...item, menu, quantity: item.quantity + 1 }
            : item
        );
      }
      return [...prev, { menu, quantity: 1, notes: "" }];
    });
  };

  const changeQty = (menuId: number, delta: number) => {
    setCheckoutError(null);
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.menu.id !== menuId) return item;
          const nextQty = item.quantity + delta;
          if (nextQty <= 0) return null;
          return {
            ...item,
            quantity: Math.min(nextQty, item.menu.stock),
          };
        })
        .filter((item): item is CartItem => item !== null)
    );
  };

  const updateItemNotes = (menuId: number, notes: string) => {
    setCart((prev) =>
      prev.map((item) => (item.menu.id === menuId ? { ...item, notes } : item))
    );
  };

  const removeFromCart = (menuId: number) => {
    setCart((prev) => prev.filter((item) => item.menu.id !== menuId));
  };

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    setCheckoutError(null);

    if (cart.length === 0) {
      setCheckoutError("Keranjang masih kosong. Pilih minimal satu menu.");
      return;
    }

    const cleanName = customerName.trim();
    const cleanTable = tableNumber.trim();
    if (cleanName.length < 2) {
      setCheckoutError("Nama pemesan minimal 2 karakter.");
      return;
    }
    if (!cleanTable) {
      setCheckoutError("Nomor meja / lokasi antar wajib diisi.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await api.createOrder({
        customer_name: cleanName,
        table_number: cleanTable,
        payment_method: paymentMethod,
        items: cart.map((item) => ({
          menu_id: item.menu.id,
          quantity: item.quantity,
          notes: item.notes.trim() || null,
        })),
        simulate_qris_failures: paymentMethod === "QRIS" ? simFailures : 0,
        simulate_qris_outage: paymentMethod === "QRIS" ? simOutage : false,
      });

      saveRecentOrder(response.order);
      setOrderResult(response);
      setCart([]);
      setSimFailures(0);
      setSimOutage(false);
      await fetchMenus(true);
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : "Gagal memproses pesanan. Silakan coba lagi.";
      setCheckoutError(msg);
      if (err instanceof ApiError && err.status === 409) {
        fetchMenus(true);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const isSSR = mode === "SSR";

  return (
    <>
      <main className="mx-auto max-w-7xl px-4 pb-24 pt-6 sm:px-6 lg:pb-12">
        {/* Banner Ringkas + Identitas Mode Rendering & Metrik */}
        <section className="rounded-2xl bg-gradient-to-r from-slate-900 via-slate-800 to-orange-950 p-6 text-white shadow-sm sm:p-8">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-orange-300">
                Pemesanan Tanpa Antre · Uji {mode}
              </p>
              <h1 className="mt-1 text-2xl font-bold sm:text-3xl">
                Pilih Menu Favoritmu, Pantau Langsung!
              </h1>
              <p className="mt-1.5 max-w-xl text-sm text-slate-300">
                {isSSR
                  ? "Mode Server-Side Rendering: data kategori dan menu diambil server Next.js lalu dikirim dalam respons HTML awal."
                  : "Mode Client-Side Rendering: data kategori dan menu diambil browser lewat useEffect setelah JavaScript dimuat."}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium ${
                  isSSR
                    ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                    : "border-sky-400/40 bg-sky-500/15 text-sky-200"
                }`}
              >
                {isSSR ? "SSR · Server-Side" : "CSR · Client-Side"}
              </span>

              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-medium text-slate-100">
                <Database className="h-3.5 w-3.5" />
                X-Cache: {cacheStatus}
              </span>

              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-medium text-slate-100">
                <Clock className="h-3.5 w-3.5" />
                {fetchMs !== null ? `${fetchMs} ms` : "-"}
                {timeLabel ? ` · ${timeLabel} WITA` : ""}
              </span>

              <button
                type="button"
                onClick={handleRefreshClick}
                disabled={refreshing || loading}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-white/20 disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
                />
                Segarkan
              </button>

              <Link
                href={isSSR ? "/csr" : "/ssr"}
                className="inline-flex items-center gap-1.5 rounded-full border border-orange-300/40 bg-orange-500/20 px-3 py-1.5 text-xs font-medium text-orange-100 transition hover:bg-orange-500/30"
              >
                Bandingkan {isSSR ? "/csr" : "/ssr"}
              </Link>
            </div>
          </div>
        </section>

        <div className="mt-6 grid gap-6 lg:grid-cols-12">
          {/* Kolom Katalog Menu */}
          <section className="lg:col-span-8">
            <h2 className="sr-only">Daftar Menu</h2>

            {/* Bar Pencarian & Filter */}
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchInput}
                    onChange={(e) => {
                      hasInteractedFilterRef.current = true;
                      setSearchInput(e.target.value);
                    }}
                    placeholder="Cari nama makanan atau minuman..."
                    aria-label="Cari nama makanan atau minuman"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-4 text-sm text-slate-900 outline-none transition focus:border-orange-500 focus:bg-white focus:ring-2 focus:ring-orange-100"
                  />
                </div>

                <label className="inline-flex cursor-pointer select-none items-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-700 hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={onlyAvailable}
                    onChange={(e) => {
                      hasInteractedFilterRef.current = true;
                      setOnlyAvailable(e.target.checked);
                    }}
                    className="h-4 w-4 rounded accent-orange-600"
                  />
                  <span>Hanya tersedia</span>
                </label>
              </div>

              {/* Filter Kategori */}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    hasInteractedFilterRef.current = true;
                    setSelectedCategoryId(null);
                  }}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                    selectedCategoryId === null
                      ? "bg-orange-600 text-white shadow-sm"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  Semua Kategori
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      hasInteractedFilterRef.current = true;
                      setSelectedCategoryId(cat.id);
                    }}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                      selectedCategoryId === cat.id
                        ? "bg-orange-600 text-white shadow-sm"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {cat.name}
                  </button>
                ))}
              </div>
            </div>

            {catalogError && (
              <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
                <div className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{catalogError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => fetchMenus(false)}
                  className="shrink-0 font-semibold underline"
                >
                  Coba Lagi
                </button>
              </div>
            )}

            {/* Grid Menu */}
            {loading ? (
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                {[1, 2, 3, 4].map((n) => (
                  <div
                    key={n}
                    className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white"
                  />
                ))}
              </div>
            ) : menus.length === 0 ? (
              <div className="mt-4 rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
                <UtensilsCrossed className="mx-auto h-10 w-10 text-slate-300" />
                <p className="mt-3 text-sm font-semibold text-slate-700">
                  Menu tidak ditemukan
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Coba ganti kata kunci pencarian atau pilih kategori lain.
                </p>
              </div>
            ) : (
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                {menus.map((menu) => {
                  const inCartQty = cartQtyMap.get(menu.id) ?? 0;
                  const unavailable = !menu.is_available || menu.stock <= 0;

                  return (
                    <article
                      key={menu.id}
                      className={`group flex flex-col overflow-hidden rounded-2xl border bg-white shadow-sm transition hover:shadow-md ${
                        unavailable
                          ? "border-slate-200 opacity-75"
                          : "border-slate-200"
                      }`}
                    >
                      <div className="relative overflow-hidden">
                        <MenuImage src={menu.image_url} alt={menu.name} />
                        <span className="absolute left-3 top-3 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-semibold text-slate-700 shadow-sm backdrop-blur">
                          {menu.category_name}
                        </span>
                        <span
                          className={`absolute right-3 top-3 rounded-full px-2.5 py-1 text-[11px] font-semibold shadow-sm ${
                            unavailable
                              ? "bg-rose-600 text-white"
                              : menu.stock <= 5
                              ? "bg-amber-500 text-white"
                              : "bg-emerald-600 text-white"
                          }`}
                        >
                          {unavailable ? "Habis" : `Stok: ${menu.stock}`}
                        </span>
                      </div>

                      <div className="flex flex-1 flex-col justify-between p-4">
                        <div>
                          <h3 className="text-base font-bold text-slate-900">
                            {menu.name}
                          </h3>
                          <p className="mt-1 text-lg font-extrabold text-orange-600">
                            {formatRupiah(menu.price)}
                          </p>
                        </div>

                        <div className="mt-4">
                          {unavailable ? (
                            <button
                              type="button"
                              disabled
                              className="w-full cursor-not-allowed rounded-xl bg-slate-100 py-2.5 text-sm font-medium text-slate-400"
                            >
                              Tidak Tersedia
                            </button>
                          ) : inCartQty === 0 ? (
                            <button
                              type="button"
                              onClick={() => addToCart(menu)}
                              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 py-2.5 text-sm font-semibold text-white transition hover:bg-orange-600"
                            >
                              <Plus className="h-4 w-4" />
                              Tambah ke Keranjang
                            </button>
                          ) : (
                            <div className="flex items-center justify-between rounded-xl border border-orange-200 bg-orange-50 p-1">
                              <button
                                type="button"
                                onClick={() => changeQty(menu.id, -1)}
                                className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-slate-700 shadow-sm transition hover:bg-slate-100"
                                aria-label="Kurangi jumlah"
                              >
                                <Minus className="h-4 w-4" />
                              </button>
                              <span className="text-sm font-bold text-orange-800">
                                {inCartQty} di keranjang
                              </span>
                              <button
                                type="button"
                                onClick={() => changeQty(menu.id, 1)}
                                disabled={inCartQty >= menu.stock}
                                className="flex h-9 w-9 items-center justify-center rounded-lg bg-orange-600 text-white shadow-sm transition hover:bg-orange-700 disabled:cursor-not-allowed disabled:opacity-40"
                                aria-label="Tambah jumlah"
                              >
                                <Plus className="h-4 w-4" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* Kolom Keranjang & Checkout */}
          <aside ref={cartSectionRef} className="lg:col-span-4">
            <div className="sticky top-20 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <ShoppingCart className="h-5 w-5 text-orange-600" />
                  <h2 className="text-base font-bold text-slate-900">
                    Keranjang Pesanan
                  </h2>
                </div>
                <span className="rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-semibold text-orange-700">
                  {totalItems} item
                </span>
              </div>

              {cart.length === 0 ? (
                <div className="py-8 text-center">
                  <p className="text-sm font-medium text-slate-500">
                    Keranjang masih kosong
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    Pilih menu di samping untuk mulai memesan.
                  </p>
                </div>
              ) : (
                <div className="mt-3 max-h-64 space-y-3 overflow-y-auto pr-1">
                  {cart.map((item) => (
                    <div
                      key={item.menu.id}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-slate-900">
                            {item.menu.name}
                          </p>
                          <p className="text-xs font-medium text-orange-600">
                            {formatRupiah(
                              toNumber(item.menu.price) * item.quantity
                            )}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeFromCart(item.menu.id)}
                          className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          aria-label="Hapus item"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="mt-2 flex items-center gap-2">
                        <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-1 py-0.5">
                          <button
                            type="button"
                            onClick={() => changeQty(item.menu.id, -1)}
                            aria-label="Kurangi jumlah item"
                            className="p-1 text-slate-600 hover:text-slate-900"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="min-w-[1.5rem] text-center text-xs font-bold">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => changeQty(item.menu.id, 1)}
                            disabled={item.quantity >= item.menu.stock}
                            aria-label="Tambah jumlah item"
                            className="p-1 text-slate-600 hover:text-slate-900 disabled:opacity-30"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>

                        <input
                          type="text"
                          value={item.notes}
                          onChange={(e) =>
                            updateItemNotes(item.menu.id, e.target.value)
                          }
                          placeholder="Catatan (mis. tidak pedas)"
                          aria-label={`Catatan untuk ${item.menu.name}`}
                          maxLength={300}
                          className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-orange-500"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Form Checkout */}
              <form
                onSubmit={handleCheckout}
                className="mt-4 space-y-3 border-t border-slate-100 pt-4"
              >
                <div>
                  <label
                    htmlFor={`customer-name-${mode}`}
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Nama Pemesan
                  </label>
                  <input
                    id={`customer-name-${mode}`}
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Contoh: Raka Pratama"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor={`table-number-${mode}`}
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Nomor Meja / Lokasi
                  </label>
                  <input
                    id={`table-number-${mode}`}
                    type="text"
                    required
                    value={tableNumber}
                    onChange={(e) => setTableNumber(e.target.value)}
                    placeholder="Contoh: Meja A-04 / Gazebo"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100"
                  />
                </div>

                <div>
                  <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Metode Pembayaran
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setPaymentMethod("QRIS")}
                      className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-semibold transition ${
                        paymentMethod === "QRIS"
                          ? "border-orange-500 bg-orange-50 text-orange-700"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      <QrCode className="h-4 w-4" />
                      QRIS
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaymentMethod("KASIR")}
                      className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-semibold transition ${
                        paymentMethod === "KASIR"
                          ? "border-orange-500 bg-orange-50 text-orange-700"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      <Store className="h-4 w-4" />
                      Bayar Kasir
                    </button>
                  </div>
                </div>

                {/* Panel Simulasi Retry & Fallback QRIS */}
                {paymentMethod === "QRIS" && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50">
                    <button
                      type="button"
                      onClick={() => setShowSimulator((v) => !v)}
                      className="flex w-full items-center justify-between px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <SlidersHorizontal className="h-3.5 w-3.5" />
                        Simulasi Gangguan QRIS (Demo)
                      </span>
                      {showSimulator ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </button>

                    {showSimulator && (
                      <div className="space-y-2.5 border-t border-slate-200 px-3 py-3 text-xs">
                        <div>
                          <label
                            htmlFor={`sim-failures-${mode}`}
                            className="mb-1 block font-medium text-slate-700"
                          >
                            Gagal sementara sebelum berhasil (Retry Backoff):
                          </label>
                          <select
                            id={`sim-failures-${mode}`}
                            value={simFailures}
                            onChange={(e) =>
                              setSimFailures(Number(e.target.value))
                            }
                            disabled={simOutage}
                            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 outline-none focus:border-orange-500 disabled:opacity-50"
                          >
                            <option value={0}>0x (Normal langsung sukses)</option>
                            <option value={1}>
                              1x gagal (sukses percobaan ke-2)
                            </option>
                            <option value={2}>
                              2x gagal (sukses percobaan ke-3)
                            </option>
                          </select>
                        </div>

                        <label className="flex cursor-pointer items-center gap-2 text-slate-700">
                          <input
                            type="checkbox"
                            checked={simOutage}
                            onChange={(e) => setSimOutage(e.target.checked)}
                            className="h-4 w-4 rounded accent-orange-600"
                          />
                          <span>
                            Simulasi server QRIS down (auto-fallback KASIR)
                          </span>
                        </label>
                      </div>
                    )}
                  </div>
                )}

                {checkoutError && (
                  <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{checkoutError}</span>
                  </div>
                )}

                <div className="flex items-center justify-between pt-1">
                  <span className="text-sm text-slate-600">Total Bayar</span>
                  <span className="text-lg font-extrabold text-slate-900">
                    {formatRupiah(totalPrice)}
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={submitting || cart.length === 0}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-orange-600 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-orange-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  {submitting ? "Memproses Pesanan..." : "Pesan Sekarang"}
                </button>
              </form>
            </div>
          </aside>
        </div>
      </main>

      {/* Tombol Keranjang Mengambang (Mobile) */}
      {totalItems > 0 && (
        <div className="fixed bottom-4 left-4 right-4 z-30 lg:hidden">
          <button
            type="button"
            onClick={() =>
              cartSectionRef.current?.scrollIntoView({ behavior: "smooth" })
            }
            className="flex w-full items-center justify-between rounded-2xl bg-slate-900 px-5 py-3.5 text-sm font-semibold text-white shadow-xl"
          >
            <span>
              <ShoppingCart className="mr-2 inline h-4 w-4" />
              {totalItems} item di keranjang
            </span>
            <span className="text-orange-400">{formatRupiah(totalPrice)}</span>
          </button>
        </div>
      )}

      {orderResult && (
        <QrisModal result={orderResult} onClose={() => setOrderResult(null)} />
      )}
    </>
  );
}