"use client";

import { useMemo, useState } from "react";
import {
  Search,
  RefreshCw,
  Clock,
  ChefHat,
  Truck,
  CheckCircle2,
  XCircle,
  CreditCard,
  Store,
  QrCode,
  AlertTriangle,
  AlertCircle,
  Copy,
  Check,
  Loader2,
  ReceiptText,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import {
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
  formatDateTime,
  formatRupiah,
  toNumber,
} from "@/lib/format";
import type { Order, OrderStatus, PaymentMethod, PaymentStatus } from "@/types";

interface OrdersTabProps {
  orders: Order[];
  loading: boolean;
  recentOrderId: number | null;
  onOrderUpdated: (order: Order) => void;
  onRefresh: () => Promise<void>;
}

const STATUS_FILTER_OPTIONS: Array<OrderStatus | "ALL"> = [
  "ALL",
  "MENUNGGU",
  "DIPROSES",
  "DIANTAR",
  "SELESAI",
  "DIBATALKAN",
];

export default function OrdersTab({
  orders,
  loading,
  recentOrderId,
  onOrderUpdated,
  onRefresh,
}: OrdersTabProps) {
  const [statusFilter, setStatusFilter] = useState<OrderStatus | "ALL">("ALL");
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<
    PaymentStatus | "ALL"
  >("ALL");
  const [paymentMethodFilter, setPaymentMethodFilter] = useState<
    PaymentMethod | "ALL"
  >("ALL");
  const [search, setSearch] = useState("");

  const [busyOrderId, setBusyOrderId] = useState<number | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<number | null>(null);
  const [copiedUuid, setCopiedUuid] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const metrics = useMemo(() => {
    let menunggu = 0;
    let diproses = 0;
    let diantar = 0;
    let omzetLunas = 0;

    for (const order of orders) {
      if (order.status === "MENUNGGU") menunggu += 1;
      if (order.status === "DIPROSES") diproses += 1;
      if (order.status === "DIANTAR") diantar += 1;
      if (order.payment_status === "LUNAS" && order.status !== "DIBATALKAN") {
        omzetLunas += toNumber(order.total_amount);
      }
    }

    return { menunggu, diproses, diantar, omzetLunas };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((order) => {
      if (statusFilter !== "ALL" && order.status !== statusFilter) return false;
      if (
        paymentStatusFilter !== "ALL" &&
        order.payment_status !== paymentStatusFilter
      ) {
        return false;
      }
      if (
        paymentMethodFilter !== "ALL" &&
        order.payment_method !== paymentMethodFilter
      ) {
        return false;
      }
      if (q) {
        const matchName = order.customer_name.toLowerCase().includes(q);
        const matchTable = order.table_number.toLowerCase().includes(q);
        const matchUuid = order.order_uuid.toLowerCase().includes(q);
        const matchMenu = order.items.some((i) =>
          i.menu_name.toLowerCase().includes(q)
        );
        return matchName || matchTable || matchUuid || matchMenu;
      }
      return true;
    });
  }, [orders, statusFilter, paymentStatusFilter, paymentMethodFilter, search]);

  const handleStatusChange = async (orderId: number, status: OrderStatus) => {
    setBusyOrderId(orderId);
    setActionError(null);
    try {
      const updated = await api.updateOrderStatus(orderId, status);
      onOrderUpdated(updated);
      setConfirmCancelId(null);
    } catch (err) {
      setActionError(
        err instanceof ApiError
          ? err.message
          : "Gagal memperbarui status pesanan."
      );
    } finally {
      setBusyOrderId(null);
    }
  };

  const handlePaymentToggle = async (
    orderId: number,
    nextStatus: PaymentStatus
  ) => {
    setBusyOrderId(orderId);
    setActionError(null);
    try {
      const updated = await api.updateOrderPayment(orderId, nextStatus);
      onOrderUpdated(updated);
    } catch (err) {
      setActionError(
        err instanceof ApiError
          ? err.message
          : "Gagal memperbarui status pembayaran."
      );
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleCopy = async (uuid: string) => {
    try {
      await navigator.clipboard.writeText(uuid);
      setCopiedUuid(uuid);
      setTimeout(() => setCopiedUuid(null), 2000);
    } catch {
      setCopiedUuid(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* KPI Ringkas */}
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-amber-700">
            <span>Menunggu</span>
            <Clock className="h-4 w-4" />
          </div>
          <p className="mt-1.5 text-2xl font-extrabold text-slate-900">
            {metrics.menunggu}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-sky-700">
            <span>Diproses Dapur</span>
            <ChefHat className="h-4 w-4" />
          </div>
          <p className="mt-1.5 text-2xl font-extrabold text-slate-900">
            {metrics.diproses}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-indigo-700">
            <span>Sedang Diantar</span>
            <Truck className="h-4 w-4" />
          </div>
          <p className="mt-1.5 text-2xl font-extrabold text-slate-900">
            {metrics.diantar}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-emerald-700">
            <span>Omzet Lunas</span>
            <CreditCard className="h-4 w-4" />
          </div>
          <p className="mt-1.5 text-2xl font-extrabold text-emerald-700">
            {formatRupiah(metrics.omzetLunas)}
          </p>
        </div>
      </section>

      {/* Filter & Pencarian */}
      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama pemesan, meja, menu, atau UUID..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm outline-none focus:border-orange-500 focus:bg-white focus:ring-2 focus:ring-orange-100"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <select
              value={paymentStatusFilter}
              onChange={(e) =>
                setPaymentStatusFilter(e.target.value as PaymentStatus | "ALL")
              }
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 outline-none focus:border-orange-500"
            >
              <option value="ALL">Semua Bayar</option>
              <option value="BELUM_LUNAS">Belum Lunas</option>
              <option value="LUNAS">Lunas</option>
            </select>

            <select
              value={paymentMethodFilter}
              onChange={(e) =>
                setPaymentMethodFilter(e.target.value as PaymentMethod | "ALL")
              }
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 outline-none focus:border-orange-500"
            >
              <option value="ALL">Semua Metode</option>
              <option value="QRIS">QRIS</option>
              <option value="KASIR">KASIR</option>
            </select>

            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              />
              Muat Ulang
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {STATUS_FILTER_OPTIONS.map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => setStatusFilter(opt)}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                statusFilter === opt
                  ? "bg-orange-600 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {opt === "ALL" ? "Semua Status" : ORDER_STATUS_META[opt].label}
            </button>
          ))}
        </div>
      </section>

      {actionError && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{actionError}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="text-xs font-semibold underline"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Daftar Pesanan */}
      {loading && orders.length === 0 ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-52 animate-pulse rounded-2xl border border-slate-200 bg-white"
            />
          ))}
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
          <ReceiptText className="mx-auto h-10 w-10 text-slate-300" />
          <p className="mt-3 text-sm font-semibold text-slate-700">
            Tidak ada pesanan yang cocok
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Pesanan baru dari pembeli akan muncul di sini secara otomatis.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {filteredOrders.map((order) => {
            const isBusy = busyOrderId === order.id;
            const isHighlighted = recentOrderId === order.id;
            const canCancel =
              order.status === "MENUNGGU" || order.status === "DIPROSES";
            const showConfirmCancel = confirmCancelId === order.id;

            return (
              <article
                key={order.id}
                className={`flex flex-col justify-between rounded-2xl border bg-white p-5 shadow-sm transition ${
                  isHighlighted
                    ? "border-orange-400 ring-2 ring-orange-200"
                    : "border-slate-200"
                }`}
              >
                <div>
                  {/* Header Card */}
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-bold text-slate-400">
                          #{order.id}
                        </span>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                            ORDER_STATUS_META[order.status].className
                          }`}
                        >
                          {ORDER_STATUS_META[order.status].label}
                        </span>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                            PAYMENT_STATUS_META[order.payment_status].className
                          }`}
                        >
                          {PAYMENT_STATUS_META[order.payment_status].label}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                          {order.payment_method === "QRIS" ? (
                            <QrCode className="h-3 w-3" />
                          ) : (
                            <Store className="h-3 w-3" />
                          )}
                          {order.payment_method}
                        </span>
                        {order.is_fallback && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                            <AlertTriangle className="h-3 w-3" />
                            Fallback
                          </span>
                        )}
                      </div>

                      <h3 className="mt-2 text-base font-bold text-slate-900">
                        {order.customer_name}{" "}
                        <span className="text-sm font-medium text-slate-500">
                          · Meja {order.table_number}
                        </span>
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        {formatDateTime(order.created_at)}
                      </p>
                    </div>

                    <div className="text-right">
                      <p className="text-base font-extrabold text-orange-600">
                        {formatRupiah(order.total_amount)}
                      </p>
                      <button
                        type="button"
                        onClick={() => handleCopy(order.order_uuid)}
                        className="mt-1 inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-0.5 font-mono text-[10px] text-slate-600 hover:bg-slate-50"
                        title={order.order_uuid}
                      >
                        {copiedUuid === order.order_uuid ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-600" />
                            Disalin
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            {order.order_uuid.slice(0, 8)}...
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Daftar Item */}
                  <ul className="mt-3 space-y-1.5 text-sm">
                    {order.items.map((item) => (
                      <li
                        key={item.id}
                        className="flex items-start justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold text-slate-900">
                            {item.quantity}x
                          </span>{" "}
                          <span className="text-slate-800">
                            {item.menu_name}
                          </span>
                          {item.notes && (
                            <p className="text-xs italic text-slate-500">
                              Catatan: {item.notes}
                            </p>
                          )}
                        </div>
                        <span className="shrink-0 text-xs font-semibold text-slate-600">
                          {formatRupiah(item.subtotal)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                {order.status === "MENUNGGU" && order.payment_method === "QRIS" && (
                  <div
                    className={`mt-3 rounded-xl border px-3 py-2 text-xs font-medium ${
                      order.payment_status === "LUNAS"
                        ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                        : "border-amber-200 bg-amber-50 text-amber-800"
                    }`}
                  >
                    {order.payment_status === "LUNAS"
                      ? "Pembayaran QRIS terverifikasi (LUNAS) — siap diproses."
                      : "Menunggu pembeli menyelesaikan pembayaran QRIS."}
                  </div>
                )}

                {/* Konfirmasi Pembatalan */}
                {showConfirmCancel && (
                  <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3">
                    <p className="text-xs font-medium text-rose-900">
                      Batalkan pesanan ini? Stok menu akan dikembalikan otomatis.
                    </p>
                    <div className="mt-2 flex gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmCancelId(null)}
                        disabled={isBusy}
                        className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                      >
                        Tidak
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleStatusChange(order.id, "DIBATALKAN")
                        }
                        disabled={isBusy}
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                      >
                        {isBusy && <Loader2 className="h-3 w-3 animate-spin" />}
                        Ya, Batalkan
                      </button>
                    </div>
                  </div>
                )}

                {/* Tombol Aksi */}
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                  {order.status === "MENUNGGU" && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleStatusChange(order.id, "DIPROSES")}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-sky-700 disabled:opacity-50"
                    >
                      {isBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <ChefHat className="h-3.5 w-3.5" />
                      )}
                      Proses
                    </button>
                  )}

                  {order.status === "DIPROSES" && (
                    <>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleStatusChange(order.id, "DIANTAR")}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Truck className="h-3.5 w-3.5" />
                        )}
                        Antar
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleStatusChange(order.id, "SELESAI")}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Selesai
                      </button>
                    </>
                  )}

                  {order.status === "DIANTAR" && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleStatusChange(order.id, "SELESAI")}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                    >
                      {isBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      )}
                      Tandai Selesai
                    </button>
                  )}

                  {order.status !== "DIBATALKAN" && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        handlePaymentToggle(
                          order.id,
                          order.payment_status === "LUNAS"
                            ? "BELUM_LUNAS"
                            : "LUNAS"
                        )
                      }
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
                        order.payment_status === "LUNAS"
                          ? "border-orange-200 bg-orange-50 text-orange-700 hover:bg-orange-100"
                          : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                      }`}
                    >
                      <CreditCard className="h-3.5 w-3.5" />
                      {order.payment_status === "LUNAS"
                        ? "Set Belum Lunas"
                        : "Tandai Lunas"}
                    </button>
                  )}

                  {canCancel && !showConfirmCancel && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setConfirmCancelId(order.id)}
                      className="ml-auto inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-600 transition hover:bg-rose-50 disabled:opacity-50"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Batalkan
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}