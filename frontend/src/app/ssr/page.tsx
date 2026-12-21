import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import Navbar from "@/components/Navbar";
import CatalogBenchmarkClient from "@/components/CatalogBenchmarkClient";
import { API_BASE_URL } from "@/lib/api";
import type { Category, Menu } from "@/types";

export const metadata: Metadata = {
  title: "Katalog Menu SSR | KantinLive",
  description:
    "Perbandingan halaman katalog menu KantinLive menggunakan Server-Side Rendering (SSR).",
};

function NavbarFallback() {
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto h-16 max-w-7xl px-4 sm:px-6" />
    </header>
  );
}

function SsrCatalogFallback() {
  return (
    <main className="mx-auto max-w-7xl px-4 pb-24 pt-6 sm:px-6 lg:pb-12">
      <section className="rounded-2xl bg-gradient-to-r from-slate-900 via-slate-800 to-orange-950 p-6 text-white shadow-sm sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-wider text-orange-300">
          Pemesanan Tanpa Antre · Uji SSR
        </p>
        <h1 className="mt-1 text-2xl font-bold sm:text-3xl">
          Pilih Menu Favoritmu, Pantau Langsung!
        </h1>
        <p className="mt-1.5 max-w-xl text-sm text-slate-300">
          Memuat katalog menu dari server Next.js...
        </p>
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        <section className="lg:col-span-8">
          <div className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white"
              />
            ))}
          </div>
        </section>
        <aside className="lg:col-span-4">
          <div className="h-96 animate-pulse rounded-2xl border border-slate-200 bg-white" />
        </aside>
      </div>
    </main>
  );
}

async function fetchCatalogSSR(): Promise<{
  categories: Category[];
  menus: Menu[];
  cacheStatus: string;
  error: string | null;
  fetchMs: number;
  timeLabel: string;
}> {
  // Wajib di luar try/catch agar Next.js 16 (cacheComponents) merender per request
  await connection();

  const start = Date.now();
  let categories: Category[] = [];
  let menus: Menu[] = [];
  let cacheStatus = "N/A";
  let error: string | null = null;

  const [catResult, menuResult] = await Promise.allSettled([
    fetch(`${API_BASE_URL}/api/categories`, { cache: "no-store" }),
    fetch(`${API_BASE_URL}/api/menus`, { cache: "no-store" }),
  ]);

  if (catResult.status === "fulfilled" && catResult.value.ok) {
    try {
      categories = (await catResult.value.json()) as Category[];
    } catch {
      categories = [];
    }
  }

  if (menuResult.status === "fulfilled") {
    const res = menuResult.value;
    cacheStatus = res.headers.get("X-Cache") ?? "N/A";
    if (!res.ok) {
      error = `Backend mengembalikan kode HTTP ${res.status}.`;
    } else {
      try {
        menus = (await res.json()) as Menu[];
      } catch {
        error = "Format data menu dari backend tidak valid.";
      }
    }
  } else {
    error =
      "Tidak dapat terhubung ke server backend. Pastikan Uvicorn berjalan di port 8000.";
  }

  const timeLabel = new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
    timeZone: "Asia/Makassar",
  }).format(new Date());

  return {
    categories,
    menus,
    cacheStatus,
    error,
    fetchMs: Date.now() - start,
    timeLabel,
  };
}

async function SsrCatalogContent() {
  const { categories, menus, cacheStatus, error, fetchMs, timeLabel } =
    await fetchCatalogSSR();

  return (
    <CatalogBenchmarkClient
      mode="SSR"
      initialCategories={categories}
      initialMenus={menus}
      initialCacheStatus={cacheStatus}
      initialError={error}
      initialFetchMs={fetchMs}
      initialTimeLabel={timeLabel}
    />
  );
}

export default function SsrCatalogPage() {
  return (
    <div className="min-h-screen bg-slate-50">
      <Suspense fallback={<NavbarFallback />}>
        <Navbar />
      </Suspense>

      <Suspense fallback={<SsrCatalogFallback />}>
        <SsrCatalogContent />
      </Suspense>
    </div>
  );
}