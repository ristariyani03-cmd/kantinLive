"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { UtensilsCrossed, Search, Star, ShieldCheck } from "lucide-react";

const NAV_ITEMS = [
  { href: "/", label: "Katalog", icon: UtensilsCrossed },
  { href: "/track", label: "Lacak", icon: Search },
  { href: "/reviews", label: "Ulasan", icon: Star },
];

export default function Navbar() {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-600 text-white shadow-sm">
            <UtensilsCrossed className="h-5 w-5" />
          </span>
          <div className="leading-tight">
            <span className="block text-base font-bold text-slate-900">
              KantinLive
            </span>
            <span className="hidden text-[11px] font-medium text-slate-500 sm:block">
              Kantin Kampus Real-Time
            </span>
          </div>
        </Link>

        <nav className="flex items-center gap-1 sm:gap-2">
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
            const isActive =
              href === "/" ? pathname === "/" : pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium transition sm:px-3.5 sm:text-sm ${
                  isActive
                    ? "bg-orange-50 text-orange-700"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{label}</span>
              </Link>
            );
          })}

          <Link
            href="/login"
            className="ml-1 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-900 px-2.5 py-2 text-xs font-medium text-white transition hover:bg-slate-800 sm:ml-2 sm:px-3.5 sm:text-sm"
          >
            <ShieldCheck className="h-4 w-4" />
            <span className="hidden sm:inline">Pengelola</span>
          </Link>
        </nav>
      </div>
    </header>
  );
}