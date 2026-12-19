"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Search,
  Clock,
  ChefHat,
  Truck,
  CheckCircle2,
  XCircle,
  Wifi,
  WifiOff,
  RefreshCw,
  AlertTriangle,
  AlertCircle,
  Star,
  Sparkles,
  Copy,
  Check,
  Loader2,
  ReceiptText,
} from "lucide-react";
import Navbar from "@/components/Navbar";
import { api, ApiError } from "@/lib/api";
import {
  AI_GRADE_META,
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
  formatDateTime,
  formatRupiah,
} from "@/lib/format";
import { connectSocket, joinOrderRoom } from "@/lib/socket";
import type { Order, OrderStatus, Review } from "@/types";

interface RecentOrderEntry {
  order_uuid: string;
  customer_name: string;
  table_number: string;
  total_amount: string | number;
  created_at: string;
}

const RECENT_ORDERS_KEY = "kantinlive_recent_orders";

const ORDER_STEPS: Array<{
  status: OrderStatus;
  label: string;
  icon: typeof Clock;
}> = [
  { status: "MENUNGGU", label: "Menunggu", icon: Clock },
  { status: "DIPROSES", label: "Diproses", icon: ChefHat },
  { status: "DIANTAR", label: "Diantar", icon: Truck },
  { status: "SELESAI", label: "Selesai", icon: CheckCircle2 },
];

function TrackOrderContent() {
  const searchParams = useSearchParams();
  const initialCode = searchParams.get("code") ?? "";

  const [codeInput, setCodeInput] = useState(initialCode);
  const [recentOrders, setRecentOrders] = useState<RecentOrderEntry[]>([]);
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [socketConnected, setSocketConnected] = useState(false);
  const [joinedRoom, setJoinedRoom] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // State pembatalan pembeli
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [cancelSuccess, setCancelSuccess] = useState<string | null>(null);

  // State ulasan AI
  const [review, setReview] = useState<Review | null>(null);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(RECENT_ORDERS_KEY);
      if (raw) {
        setRecentOrders(JSON.parse(raw) as RecentOrderEntry[]);
      }
    } catch {
      // Abaikan jika gagal membaca localStorage
    }
  }, []);

  const loadExistingReview = useCallback(async (orderUuid: string) => {
    setReviewLoading(true);
    try {
      const data = await api.getReviewByOrder(orderUuid);
      setReview(data);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setReview(null);
      }
    } finally {
      setReviewLoading(false);
    }
  }, []);

  const fetchOrder = useCallback(
    async (rawUuid: string) => {
      const cleanUuid = rawUuid.trim();
      if (!cleanUuid) {
        setError("Masukkan kode UUID pesanan terlebih dahulu.");
        return;
      }

      setLoading(true);
      setError(null);
      setReviewError(null);
      setConfirmCancel(false);
      setCancelError(null);
      setCancelSuccess(null);

      try {
        const data = await api.trackOrder(cleanUuid);
        setOrder(data);
        setCodeInput(data.order_uuid);
        if (data.status === "SELESAI") {
          loadExistingReview(data.order_uuid);
        } else {
          setReview(null);
        }
      } catch (err) {
        setOrder(null);
        setReview(null);
        setError(
          err instanceof ApiError
            ? err.message
            : "Gagal memuat detail pesanan."
        );
      } finally {
        setLoading(false);
      }
    },
    [loadExistingReview]
  );

  // Otomatis cari jika ada query ?code=...
  useEffect(() => {
    if (initialCode.trim()) {
      fetchOrder(initialCode);
    }
  }, [initialCode, fetchOrder]);

  // Bergabung ke room order:<order_uuid> untuk update status real-time
  const activeOrderUuid = order?.order_uuid ?? null;
  useEffect(() => {
    const socket = connectSocket();

    const enterRoom = async () => {
      if (!activeOrderUuid) return;
      const ack = await joinOrderRoom(activeOrderUuid);
      if (ack.ok && ack.room) {
        setJoinedRoom(ack.room);
      }
    };

    const onConnect = () => {
      setSocketConnected(true);
      enterRoom();
    };
    const onDisconnect = () => {
      setSocketConnected(false);
      setJoinedRoom(null);
    };
    const onOrderUpdated = (updated: Order) => {
      if (!activeOrderUuid || updated.order_uuid !== activeOrderUuid) return;
      setOrder(updated);
      if (
        updated.status !== "MENUNGGU" ||
        updated.payment_status !== "BELUM_LUNAS"
      ) {
        setConfirmCancel(false);
      }
      if (updated.status === "SELESAI") {
        loadExistingReview(updated.order_uuid);
      }
    };

    if (socket.connected) {
      onConnect();
    } else {
      enterRoom();
    }

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("order:updated", onOrderUpdated);

    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("order:updated", onOrderUpdated);
    };
  }, [activeOrderUuid, loadExistingReview]);

  const handleSubmitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    fetchOrder(codeInput);
  };

  const handleCopy = async () => {
    if (!order) return;
    try {
      await navigator.clipboard.writeText(order.order_uuid);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleCancelOrder = async () => {
    if (!order) return;
    setCancelling(true);
    setCancelError(null);
    setCancelSuccess(null);

    try {
      const updated = await api.cancelOrderByUuid(order.order_uuid);
      setOrder(updated);
      setConfirmCancel(false);
      setCancelSuccess(
        "Pesanan berhasil dibatalkan. Stok menu telah dikembalikan otomatis ke katalog."
      );
    } catch (err) {
      setCancelError(
        err instanceof ApiError
          ? err.message
          : "Gagal membatalkan pesanan. Silakan coba lagi."
      );
    } finally {
      setCancelling(false);
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!order) return;
    setReviewSubmitting(true);
    setReviewError(null);

    try {
      const created = await api.createReview({
        order_uuid: order.order_uuid,
        rating,
        comment: comment.trim() || null,
      });
      setReview(created);
      setComment("");
    } catch (err) {
      setReviewError(
        err instanceof ApiError ? err.message : "Gagal mengirim ulasan."
      );
    } finally {
      setReviewSubmitting(false);
    }
  };

  const currentStepIndex = order
    ? ORDER_STEPS.findIndex((s) => s.status === order.status)
    : -1;

  const canCancelOrder = Boolean(
    order &&
      order.status === "MENUNGGU" &&
      order.payment_status === "BELUM_LUNAS"
  );

  return (
    <main className="mx-auto max-w-4xl px-4 pb-16 pt-8 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Lacak Pesanan Real-Time
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Masukkan kode UUID pesanan untuk melihat progres dapur tanpa perlu
            refresh halaman.
          </p>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium ${
            socketConnected
              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
              : "border-rose-200 bg-rose-50 text-rose-700"
          }`}
        >
          {socketConnected ? (
            <Wifi className="h-3.5 w-3.5" />
          ) : (
            <WifiOff className="h-3.5 w-3.5" />
          )}
          {joinedRoom ? "Live Room Aktif" : socketConnected ? "Live Siap" : "Terputus"}
        </span>
      </div>

      {/* Form Cari Pesanan */}
      <form
        onSubmit={handleSubmitSearch}
        className="mt-5 flex flex-col gap-2.5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row"
      >
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={codeInput}
            onChange={(e) => setCodeInput(e.target.value)}
            placeholder="Tempel kode UUID pesanan Anda..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 font-mono text-sm outline-none focus:border-orange-500 focus:bg-white focus:ring-2 focus:ring-orange-100"
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-orange-700 disabled:opacity-60"
        >
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Search className="h-4 w-4" />
          )}
          Cek Status
        </button>
      </form>

      {/* Riwayat Pesanan Terbaru dari Browser */}
      {recentOrders.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-500">
            Pesanan terbaru Anda:
          </span>
          {recentOrders.map((entry) => (
            <button
              key={entry.order_uuid}
              type="button"
              onClick={() => fetchOrder(entry.order_uuid)}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                order?.order_uuid === entry.order_uuid
                  ? "border-orange-500 bg-orange-50 text-orange-700"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              {entry.customer_name} · Meja {entry.table_number}
            </button>
          ))}
        </div>
      )}

      {error && (
        <div className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      {!order && !loading && !error && (
        <div className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
          <ReceiptText className="mx-auto h-10 w-10 text-slate-300" />
          <p className="mt-3 text-sm font-semibold text-slate-700">
            Belum ada pesanan yang ditampilkan
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Masukkan kode UUID pesanan di atas atau pilih dari riwayat terbaru.
          </p>
        </div>
      )}

      {order && (
        <div className="mt-6 space-y-6">
          {/* Kartu Status Utama */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                      ORDER_STATUS_META[order.status].className
                    }`}
                  >
                    {ORDER_STATUS_META[order.status].label}
                  </span>
                  <span
                    className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                      PAYMENT_STATUS_META[order.payment_status].className
                    }`}
                  >
                    {PAYMENT_STATUS_META[order.payment_status].label}
                  </span>
                  <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-700">
                    {order.payment_method}
                  </span>
                </div>

                <h2 className="mt-3 text-lg font-bold text-slate-900">
                  {order.customer_name} · Meja {order.table_number}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Dibuat {formatDateTime(order.created_at)}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      UUID Tersalin
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Salin UUID
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => fetchOrder(order.order_uuid)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Refresh
                </button>
                {canCancelOrder && !confirmCancel && (
                  <button
                    type="button"
                    onClick={() => {
                      setCancelError(null);
                      setCancelSuccess(null);
                      setConfirmCancel(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Batalkan Pesanan
                  </button>
                )}
              </div>
            </div>

            {cancelSuccess && (
              <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>{cancelSuccess}</span>
              </div>
            )}

            {cancelError && (
              <div className="mt-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
                <span>{cancelError}</span>
              </div>
            )}

            {canCancelOrder && confirmCancel && (
              <div className="mt-4 flex flex-col gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs font-medium text-rose-900">
                  Yakin ingin membatalkan pesanan ini? Stok menu akan langsung
                  dikembalikan ke katalog.
                </p>
                <div className="flex shrink-0 gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmCancel(false)}
                    disabled={cancelling}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                  >
                    Tidak jadi
                  </button>
                  <button
                    type="button"
                    onClick={handleCancelOrder}
                    disabled={cancelling}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                  >
                    {cancelling && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    )}
                    Ya, Batalkan
                  </button>
                </div>
              </div>
            )}

            {order.is_fallback && order.status !== "DIBATALKAN" && (
              <div className="mt-4 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                <span>
                  Pembayaran otomatis dialihkan ke <strong>KASIR</strong> karena
                  gangguan sementara pada layanan QRIS saat checkout.
                </span>
              </div>
            )}

            {/* Progress Tracker */}
            {order.status === "DIBATALKAN" ? (
              <div className="mt-5 flex items-center gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-800">
                <XCircle className="h-6 w-6 shrink-0" />
                <div>
                  <p className="text-sm font-bold">Pesanan Dibatalkan</p>
                  <p className="text-xs">
                    Stok menu pada pesanan ini telah dikembalikan otomatis ke
                    katalog.
                  </p>
                </div>
              </div>
            ) : (
              <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {ORDER_STEPS.map(({ status, label, icon: Icon }, idx) => {
                  const isDone = idx <= currentStepIndex;
                  const isCurrent = idx === currentStepIndex;
                  return (
                    <div
                      key={status}
                      className={`flex flex-col items-center rounded-xl border p-3 text-center transition ${
                        isCurrent
                          ? "border-orange-500 bg-orange-50 shadow-sm"
                          : isDone
                          ? "border-emerald-200 bg-emerald-50"
                          : "border-slate-200 bg-slate-50"
                      }`}
                    >
                      <span
                        className={`flex h-9 w-9 items-center justify-center rounded-full ${
                          isCurrent
                            ? "bg-orange-600 text-white"
                            : isDone
                            ? "bg-emerald-600 text-white"
                            : "bg-slate-200 text-slate-400"
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <span
                        className={`mt-2 text-xs font-semibold ${
                          isCurrent
                            ? "text-orange-800"
                            : isDone
                            ? "text-emerald-800"
                            : "text-slate-500"
                        }`}
                      >
                        {label}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Rincian Item */}
            <div className="mt-6 border-t border-slate-100 pt-4">
              <h3 className="text-sm font-bold text-slate-900">
                Rincian Pesanan
              </h3>
              <ul className="mt-3 divide-y divide-slate-100">
                {order.items.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-start justify-between gap-4 py-2.5 text-sm"
                  >
                    <div>
                      <p className="font-medium text-slate-900">
                        {item.quantity}x {item.menu_name}
                      </p>
                      <p className="text-xs text-slate-500">
                        {formatRupiah(item.unit_price)} / porsi
                        {item.notes ? ` · Catatan: ${item.notes}` : ""}
                      </p>
                    </div>
                    <span className="font-semibold text-slate-800">
                      {formatRupiah(item.subtotal)}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex items-center justify-between border-t border-slate-200 pt-3">
                <span className="text-sm font-semibold text-slate-700">
                  Total Pembayaran
                </span>
                <span className="text-lg font-extrabold text-orange-600">
                  {formatRupiah(order.total_amount)}
                </span>
              </div>
            </div>
          </section>

          {/* Bagian Ulasan AI (Hanya aktif saat SELESAI) */}
          {order.status === "SELESAI" && (
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-orange-600" />
                <h3 className="text-base font-bold text-slate-900">
                  Ulasan & Penilaian AI
                </h3>
              </div>

              {reviewLoading ? (
                <div className="mt-4 flex items-center gap-2 text-sm text-slate-500">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Memeriksa ulasan pesanan...
                </div>
              ) : review ? (
                <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1 text-amber-500">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <Star
                          key={star}
                          className={`h-4 w-4 ${
                            star <= review.rating
                              ? "fill-amber-400 text-amber-400"
                              : "text-slate-300"
                          }`}
                        />
                      ))}
                      <span className="ml-1.5 text-sm font-bold text-slate-800">
                        {review.rating}/5
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                          AI_GRADE_META[review.ai_grade].className
                        }`}
                      >
                        Grade {review.ai_grade} ·{" "}
                        {AI_GRADE_META[review.ai_grade].label}
                      </span>
                      <span className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                        Skor AI: {review.ai_score}
                      </span>
                    </div>
                  </div>

                  {review.comment && (
                    <p className="mt-3 text-sm text-slate-800">
                      &ldquo;{review.comment}&rdquo;
                    </p>
                  )}

                  {review.ai_notes && (
                    <p className="mt-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600">
                      <span className="font-semibold text-slate-800">
                        Analisis AI:{" "}
                      </span>
                      {review.ai_notes}
                    </p>
                  )}
                </div>
              ) : (
                <form onSubmit={handleSubmitReview} className="mt-4 space-y-4">
                  <p className="text-xs text-slate-600">
                    Pesanan Anda sudah selesai! Beri rating & komentar agar
                    sistem AI menganalisis kualitas pelayanan kantin secara
                    otomatis.
                  </p>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      Rating Bintang
                    </label>
                    <div className="flex items-center gap-1.5">
                      {[1, 2, 3, 4, 5].map((value) => (
                        <button
                          key={value}
                          type="button"
                          onClick={() => setRating(value)}
                          className="rounded-lg p-1 transition hover:bg-amber-50"
                          aria-label={`Beri ${value} bintang`}
                        >
                          <Star
                            className={`h-7 w-7 ${
                              value <= rating
                                ? "fill-amber-400 text-amber-400"
                                : "text-slate-300"
                            }`}
                          />
                        </button>
                      ))}
                      <span className="ml-2 text-sm font-semibold text-slate-700">
                        {rating}/5
                      </span>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Komentar (opsional)
                    </label>
                    <textarea
                      rows={3}
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      maxLength={1000}
                      placeholder="Contoh: Nasi gorengnya enak banget, hangat, dan pelayanannya cepat!"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100"
                    />
                  </div>

                  {reviewError && (
                    <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                      {reviewError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={reviewSubmitting}
                    className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-orange-600 disabled:opacity-60"
                  >
                    {reviewSubmitting && (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    )}
                    Kirim Ulasan
                  </button>
                </form>
              )}
            </section>
          )}
        </div>
      )}
    </main>
  );
}

export default function TrackOrderPage() {
  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />
      <Suspense
        fallback={
          <div className="mx-auto max-w-4xl px-4 py-16 text-center text-sm text-slate-500">
            Memuat halaman pelacakan...
          </div>
        }
      >
        <TrackOrderContent />
      </Suspense>
    </div>
  );
}