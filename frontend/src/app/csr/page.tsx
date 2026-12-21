import { Suspense } from "react";
import type { Metadata } from "next";
import Navbar from "@/components/Navbar";
import CatalogBenchmarkClient from "@/components/CatalogBenchmarkClient";

export const metadata: Metadata = {
  title: "Katalog Menu CSR | KantinLive",
  description:
    "Perbandingan halaman katalog menu KantinLive menggunakan Client-Side Rendering (CSR).",
};

function NavbarFallback() {
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto h-16 max-w-7xl px-4 sm:px-6" />
    </header>
  );
}

export default function CsrCatalogPage() {
  return (
    <div className="min-h-screen bg-slate-50">
      <Suspense fallback={<NavbarFallback />}>
        <Navbar />
      </Suspense>

      <CatalogBenchmarkClient
        mode="CSR"
        initialCategories={[]}
        initialMenus={[]}
        initialCacheStatus="N/A"
        initialError={null}
        initialFetchMs={null}
        initialTimeLabel={null}
      />
    </div>
  );
}