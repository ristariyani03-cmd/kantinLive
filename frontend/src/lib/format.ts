import type { AIGrade, OrderStatus, PaymentStatus } from "@/types";

export function toNumber(value: string | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function formatRupiah(value: string | number | null | undefined): string {
  const num = toNumber(value);
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(num);
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export const ORDER_STATUS_META: Record<
  OrderStatus,
  { label: string; className: string }
> = {
  MENUNGGU: {
    label: "Menunggu",
    className: "bg-amber-100 text-amber-800 border-amber-200",
  },
  DIPROSES: {
    label: "Diproses",
    className: "bg-sky-100 text-sky-800 border-sky-200",
  },
  DIANTAR: {
    label: "Diantar",
    className: "bg-indigo-100 text-indigo-800 border-indigo-200",
  },
  SELESAI: {
    label: "Selesai",
    className: "bg-emerald-100 text-emerald-800 border-emerald-200",
  },
  DIBATALKAN: {
    label: "Dibatalkan",
    className: "bg-rose-100 text-rose-800 border-rose-200",
  },
};

export const PAYMENT_STATUS_META: Record<
  PaymentStatus,
  { label: string; className: string }
> = {
  BELUM_LUNAS: {
    label: "Belum Lunas",
    className: "bg-orange-100 text-orange-800 border-orange-200",
  },
  LUNAS: {
    label: "Lunas",
    className: "bg-emerald-100 text-emerald-800 border-emerald-200",
  },
};

export const AI_GRADE_META: Record<
  AIGrade,
  { label: string; className: string }
> = {
  A: {
    label: "Sangat Baik",
    className: "bg-emerald-100 text-emerald-800 border-emerald-200",
  },
  B: {
    label: "Baik",
    className: "bg-sky-100 text-sky-800 border-sky-200",
  },
  C: {
    label: "Cukup",
    className: "bg-amber-100 text-amber-800 border-amber-200",
  },
  D: {
    label: "Perlu Evaluasi",
    className: "bg-rose-100 text-rose-800 border-rose-200",
  },
};