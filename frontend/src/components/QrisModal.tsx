"use client";

import { useState } from "react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import {
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Copy,
  Check,
  ArrowRight,
  Store,
  X,
  XCircle,
  RefreshCw,
  Loader2,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { formatDateTime, formatRupiah } from "@/lib/format";
import type { OrderCreateResponse } from "@/types";

interface QrisModalProps {
  result: OrderCreateResponse;
  onClose: () => void;
}

export default function QrisModal({ result, onClose }: QrisModalProps) {
  const { payment_info: paymentInfo } = result;
  const [order, setOrder] = useState(result.order);
  const [copied, setCopied] = useState(false);

  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);

  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const isCancelled = order.status === "DIBATALKAN";
  const isPaid = !isCancelled && order.payment_status === "LUNAS";
  const canCancel =
    order.status === "MENUNGGU" && order.payment_status === "BELUM_LUNAS";
  const isQrisSuccess =
    !isCancelled && Boolean(paymentInfo?.success && paymentInfo.qr_string);
  const isFallback =
    !isCancelled && Boolean(paymentInfo?.fallback_triggered || order.is_fallback);
  const activeError = payError || cancelError;

  const handleCopyUuid = async () => {
    try {
      await navigator.clipboard.writeText(order.order_uuid);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleConfirmQris = async () => {
    setPaying(true);
    setPayError(null);
    setCancelError(null);
    setConfirmCancel(false);
    try {
      const updated = await api.confirmQrisPayment(
        order.order_uuid,
        paymentInfo?.reference_id ?? undefined
      );
      setOrder(updated);
    } catch (err) {
      setPayError(
        err instanceof ApiError
          ? err.message
          : "Gagal mengonfirmasi pembayaran QRIS. Silakan coba lagi."
      );
    } finally {
      setPaying(false);
    }
  };

  const handleCancelOrder = async () => {
    setCancelling(true);
    setCancelError(null);
    setPayError(null);
    try {
      const updated = await api.cancelOrderByUuid(order.order_uuid);
      setOrder(updated);
      setConfirmCancel(false);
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
    >
      <div className="relative max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <button
          onClick={onClose}
          aria-label="Tutup modal"
          className="absolute right-4 top-4 rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
        >
          <X className="h-5 w-5" />
        </button>

        {/* Header */}
        <div
          className={`px-6 pb-5 pt-6 ${
            isCancelled
              ? "border-b border-rose-200 bg-rose-50"
              : isFallback && !isPaid
              ? "border-b border-amber-200 bg-amber-50"
              : "border-b border-emerald-200 bg-emerald-50"
          }`}
        >
          <div className="flex items-start gap-3 pr-6">
            {isCancelled ? (
              <XCircle className="mt-0.5 h-6 w-6 shrink-0 text-rose-600" />
            ) : isFallback && !isPaid ? (
              <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-amber-600" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600" />
            )}
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                {isCancelled
                  ? "Pesanan Dibatalkan"
                  : isPaid
                  ? "Pembayaran QRIS Berhasil!"
                  : isFallback
                  ? "Pesanan Diamankan (Fallback Kasir)"
                  : "Pesanan Berhasil Dibuat!"}
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                {isCancelled
                  ? "Pesanan Anda telah dibatalkan dan stok menu dikembalikan otomatis ke katalog."
                  : isPaid
                  ? "Status pembayaran sudah LUNAS dan langsung diteruskan ke antrean kasir/dapur."
                  : isQrisSuccess
                  ? paymentInfo?.message
                  : isFallback
                  ? paymentInfo?.message
                  : "Silakan lakukan pembayaran langsung di kasir dengan menyebutkan nama atau kode pesanan Anda."}
              </p>
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="space-y-4 p-6">
          {/* Status QRIS Lunas */}
          {isPaid && (
            <div className="flex flex-col items-center rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-center">
              <CheckCircle2 className="h-10 w-10 text-emerald-600" />
              <p className="mt-2 text-sm font-bold text-emerald-900">
                Pembayaran Terverifikasi (LUNAS)
              </p>
              {paymentInfo?.reference_id && (
                <p className="mt-1 text-xs text-emerald-800">
                  Ref:{" "}
                  <span className="font-mono font-medium">
                    {paymentInfo.reference_id}
                  </span>
                </p>
              )}
              <p className="mt-1 text-xs text-emerald-700">
                Pesanan langsung masuk ke layar pengelola secara real-time.
              </p>
            </div>
          )}

          {/* QRIS Section (saat belum dibayar) */}
          {isQrisSuccess && !isPaid && paymentInfo?.qr_string && (
            <div className="flex flex-col items-center rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
                <QRCodeSVG
                  value={paymentInfo.qr_string}
                  size={184}
                  level="M"
                />
              </div>

              {paymentInfo.attempts > 1 && (
                <div className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-xs font-medium text-sky-700">
                  <RefreshCw className="h-3.5 w-3.5" />
                  Berhasil lewat retry (percobaan ke-{paymentInfo.attempts})
                </div>
              )}

              <div className="mt-3 w-full space-y-1 text-center text-xs text-slate-500">
                <p>
                  Ref:{" "}
                  <span className="font-mono font-medium text-slate-700">
                    {paymentInfo.reference_id}
                  </span>
                </p>
                {paymentInfo.expires_at && (
                  <p>Berlaku hingga {formatDateTime(paymentInfo.expires_at)}</p>
                )}
              </div>

              <button
                type="button"
                onClick={handleConfirmQris}
                disabled={paying || cancelling}
                className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
              >
                {paying ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
                {paying
                  ? "Memverifikasi Pembayaran..."
                  : "Simulasi Bayar Berhasil (Demo)"}
              </button>
              <p className="mt-1.5 text-center text-[11px] text-slate-500">
                Tombol demo pengganti webhook otomatis payment gateway.
              </p>
            </div>
          )}

          {/* Fallback / Kasir Card */}
          {!isCancelled && !isQrisSuccess && !isPaid && (
            <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white text-orange-600 shadow-sm">
                <Store className="h-5 w-5" />
              </span>
              <div className="text-sm">
                <p className="font-semibold text-slate-900">
                  Metode Aktif: {order.payment_method}
                </p>
                <p className="text-xs text-slate-600">
                  {isFallback
                    ? `QRIS gagal setelah ${paymentInfo?.attempts ?? 3}x percobaan, otomatis dialihkan ke KASIR.`
                    : "Pembayaran dilakukan tunai/non-tunai di meja kasir."}
                </p>
              </div>
            </div>
          )}

          {/* Ringkasan & Kode Pesanan */}
          <div className="space-y-2 rounded-xl border border-slate-200 p-4 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Pemesan / Meja</span>
              <span className="font-semibold text-slate-900">
                {order.customer_name} · {order.table_number}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Total Tagihan</span>
              <span
                className={`text-base font-bold ${
                  isCancelled ? "text-slate-400 line-through" : "text-orange-600"
                }`}
              >
                {formatRupiah(order.total_amount)}
              </span>
            </div>
            <div className="border-t border-slate-100 pt-2">
              <span className="block text-xs text-slate-500">
                Kode Lacak Pesanan (simpan kode ini)
              </span>
              <div className="mt-1 flex items-center gap-2">
                <code className="flex-1 truncate rounded-lg bg-slate-100 px-2.5 py-1.5 font-mono text-xs text-slate-800">
                  {order.order_uuid}
                </code>
                <button
                  type="button"
                  onClick={handleCopyUuid}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      Tersalin
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Salin
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          {activeError && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{activeError}</span>
            </div>
          )}

          {/* Konfirmasi Pembatalan Inline */}
          {canCancel && confirmCancel && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5">
              <p className="text-xs font-medium text-rose-900">
                Yakin ingin membatalkan pesanan ini? Stok menu akan langsung
                dikembalikan ke katalog.
              </p>
              <div className="mt-2.5 flex gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmCancel(false)}
                  disabled={cancelling}
                  className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  Tidak jadi
                </button>
                <button
                  type="button"
                  onClick={handleCancelOrder}
                  disabled={cancelling}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                >
                  {cancelling && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Ya, Batalkan
                </button>
              </div>
            </div>
          )}

          {/* Actions */}
          <div className="flex gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              {isCancelled ? "Kembali ke Katalog" : "Pesan Lagi"}
            </button>
            <Link
              href={`/track?code=${encodeURIComponent(order.order_uuid)}`}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-orange-700"
            >
              {isCancelled ? "Lihat Detail" : "Lacak Pesanan"}
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          {canCancel && !confirmCancel && (
            <button
              type="button"
              onClick={() => {
                setCancelError(null);
                setPayError(null);
                setConfirmCancel(true);
              }}
              disabled={paying}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-white px-4 py-2 text-xs font-semibold text-rose-600 transition hover:bg-rose-50 disabled:opacity-60"
            >
              <XCircle className="h-4 w-4" />
              Batalkan Pesanan
            </button>
          )}
        </div>
      </div>
    </div>
  );
}