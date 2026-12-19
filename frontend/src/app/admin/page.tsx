"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  UtensilsCrossed,
  ClipboardList,
  Layers,
  Star,
  Users,
  Wifi,
  WifiOff,
  LogOut,
  ExternalLink,
  Loader2,
  Bell,
  X,
} from "lucide-react";
import OrdersTab from "@/components/admin/OrdersTab";
import CatalogTab from "@/components/admin/CatalogTab";
import ReviewsTab from "@/components/admin/ReviewsTab";
import UsersTab from "@/components/admin/UsersTab";
import {
  api,
  clearAuthSession,
  getStoredToken,
} from "@/lib/api";
import { connectSocket, getSocket, joinStaffRoom } from "@/lib/socket";
import type {
  Category,
  Menu,
  Order,
  Review,
  ReviewSummary,
  StockUpdatedEvent,
  User,
} from "@/types";

type AdminTab = "orders" | "catalog" | "reviews" | "users";

export default function AdminDashboardPage() {
  const router = useRouter();

  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [activeTab, setActiveTab] = useState<AdminTab>("orders");

  const [socketConnected, setSocketConnected] = useState(false);
  const [staffRoomJoined, setStaffRoomJoined] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [recentOrderId, setRecentOrderId] = useState<number | null>(null);

  const [orders, setOrders] = useState<Order[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);

  const [categories, setCategories] = useState<Category[]>([]);
  const [menus, setMenus] = useState<Menu[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);

  const [reviews, setReviews] = useState<Review[]>([]);
  const [reviewSummary, setReviewSummary] = useState<ReviewSummary | null>(
    null
  );
  const [reviewsLoading, setReviewsLoading] = useState(false);

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 5000);
  }, []);

  const fetchOrders = useCallback(async () => {
    setOrdersLoading(true);
    try {
      const data = await api.listOrders({ limit: 100 });
      setOrders(data);
    } finally {
      setOrdersLoading(false);
    }
  }, []);

  const fetchCatalog = useCallback(async () => {
    setCatalogLoading(true);
    try {
      const [catData, menuData] = await Promise.all([
        api.listCategories(),
        api.listMenus(),
      ]);
      setCategories(catData);
      setMenus(menuData);
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  const fetchReviews = useCallback(async () => {
    setReviewsLoading(true);
    try {
      const [listData, summaryData] = await Promise.all([
        api.listReviews({ limit: 100 }),
        api.getReviewSummary(),
      ]);
      setReviews(listData);
      setReviewSummary(summaryData);
    } finally {
      setReviewsLoading(false);
    }
  }, []);

  // Cek sesi JWT saat membuka /admin
  useEffect(() => {
    let active = true;

    const checkAuth = async () => {
      const token = getStoredToken();
      if (!token) {
        router.replace("/login");
        return;
      }

      try {
        const user = await api.getMe();
        if (!active) return;
        setCurrentUser(user);
        setAuthChecking(false);
      } catch {
        clearAuthSession();
        if (active) router.replace("/login");
      }
    };

    checkAuth();
    return () => {
      active = false;
    };
  }, [router]);

  // Muat seluruh data awal setelah user terverifikasi
  useEffect(() => {
    if (!currentUser) return;
    fetchOrders();
    fetchCatalog();
    fetchReviews();
  }, [currentUser, fetchOrders, fetchCatalog, fetchReviews]);

  // Koneksi Socket.IO & bergabung ke room staff_dashboard
  useEffect(() => {
    if (!currentUser) return;
    const token = getStoredToken();
    if (!token) return;

    const socket = connectSocket();

    const enterStaffRoom = async () => {
      const ack = await joinStaffRoom(token);
      setStaffRoomJoined(Boolean(ack.ok));
    };

    const onConnect = () => {
      setSocketConnected(true);
      enterStaffRoom();
    };
    const onDisconnect = () => {
      setSocketConnected(false);
      setStaffRoomJoined(false);
    };
    const onNewOrder = (newOrder: Order) => {
      setOrders((prev) => {
        if (prev.some((item) => item.id === newOrder.id)) {
          return prev.map((item) =>
            item.id === newOrder.id ? newOrder : item
          );
        }
        return [newOrder, ...prev];
      });
      setRecentOrderId(newOrder.id);
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
      highlightTimerRef.current = setTimeout(
        () => setRecentOrderId(null),
        6000
      );
      showToast(
        `Pesanan baru #${newOrder.id} dari ${newOrder.customer_name} (Meja ${newOrder.table_number})`
      );
    };
    const onOrderUpdated = (updated: Order) => {
      setOrders((prev) => {
        const exists = prev.some((item) => item.id === updated.id);
        if (!exists) return [updated, ...prev];
        return prev.map((item) => (item.id === updated.id ? updated : item));
      });
    };
    const onStockUpdated = (payload: StockUpdatedEvent) => {
      setMenus((prev) =>
        prev.map((m) =>
          m.id === payload.menu_id
            ? { ...m, stock: payload.stock, is_available: payload.is_available }
            : m
        )
      );
    };
    const onNewReview = (newReview: Review) => {
      setReviews((prev) => {
        if (prev.some((item) => item.id === newReview.id)) return prev;
        return [newReview, ...prev];
      });
      api
        .getReviewSummary()
        .then(setReviewSummary)
        .catch(() => undefined);
      showToast(
        `Ulasan baru dari ${newReview.customer_name} (Grade ${newReview.ai_grade})`
      );
    };

    if (socket.connected) {
      onConnect();
    } else {
      enterStaffRoom();
    }

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("order:new", onNewOrder);
    socket.on("order:updated", onOrderUpdated);
    socket.on("menu:stock_updated", onStockUpdated);
    socket.on("review:new", onNewReview);

    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("order:new", onNewOrder);
      socket.off("order:updated", onOrderUpdated);
      socket.off("menu:stock_updated", onStockUpdated);
      socket.off("review:new", onNewReview);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    };
  }, [currentUser, showToast]);

  const handleOrderUpdatedLocal = useCallback((updated: Order) => {
    setOrders((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item))
    );
  }, []);

  const handleMenuUpdatedLocal = useCallback((updated: Menu) => {
    setMenus((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item))
    );
  }, []);

  const handleLogout = () => {
    getSocket().disconnect();
    clearAuthSession();
    router.replace("/login");
  };

  if (authChecking || !currentUser) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="flex items-center gap-2 text-sm text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin text-orange-600" />
          Memuat dashboard pengelola...
        </div>
      </main>
    );
  }

  const pendingOrdersCount = orders.filter(
    (o) => o.status === "MENUNGGU"
  ).length;

  const tabs: Array<{
    id: AdminTab;
    label: string;
    icon: typeof ClipboardList;
    badge?: number;
  }> = [
    {
      id: "orders",
      label: "Pesanan",
      icon: ClipboardList,
      badge: pendingOrdersCount > 0 ? pendingOrdersCount : undefined,
    },
    { id: "catalog", label: "Menu & Kategori", icon: Layers },
    { id: "reviews", label: "Ulasan AI", icon: Star },
    ...(currentUser.role === "owner"
      ? [{ id: "users" as const, label: "Pengguna", icon: Users }]
      : []),
  ];

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Header Pengelola */}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-slate-900 text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-600 text-white shadow-sm">
              <UtensilsCrossed className="h-5 w-5" />
            </span>
            <div className="leading-tight">
              <span className="block text-sm font-bold sm:text-base">
                KantinLive Admin
              </span>
              <span className="block text-[11px] text-slate-300">
                {currentUser.name} · {currentUser.role.toUpperCase()}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                staffRoomJoined
                  ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                  : socketConnected
                  ? "border-amber-400/40 bg-amber-500/15 text-amber-200"
                  : "border-rose-400/40 bg-rose-500/15 text-rose-200"
              }`}
            >
              {socketConnected ? (
                <Wifi className="h-3 w-3" />
              ) : (
                <WifiOff className="h-3 w-3" />
              )}
              {staffRoomJoined
                ? "Live Staff Aktif"
                : socketConnected
                ? "Menghubungkan Room..."
                : "Offline"}
            </span>

            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-white/20"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Lihat Katalog</span>
            </Link>

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/30 bg-rose-500/20 px-3 py-1.5 text-xs font-semibold text-rose-100 transition hover:bg-rose-500/30"
            >
              <LogOut className="h-3.5 w-3.5" />
              Logout
            </button>
          </div>
        </div>

        {/* Navigasi Tab */}
        <div className="border-t border-white/10 bg-slate-800/80">
          <div className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 py-2 sm:px-6">
            {tabs.map(({ id, label, icon: Icon, badge }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className={`inline-flex shrink-0 items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition sm:text-sm ${
                    active
                      ? "bg-orange-600 text-white shadow-sm"
                      : "text-slate-300 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{label}</span>
                  {badge !== undefined && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                        active
                          ? "bg-white text-orange-700"
                          : "bg-amber-400 text-slate-900"
                      }`}
                    >
                      {badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Toast Real-Time */}
      {toast && (
        <div className="fixed bottom-4 right-4 z-50 flex max-w-sm items-center gap-2.5 rounded-xl border border-orange-200 bg-slate-900 px-4 py-3 text-xs font-medium text-white shadow-xl">
          <Bell className="h-4 w-4 shrink-0 text-orange-400" />
          <span>{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="ml-1 rounded p-0.5 text-slate-400 hover:text-white"
            aria-label="Tutup notifikasi"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Konten Tab Aktif */}
      <main className="mx-auto max-w-7xl px-4 pb-16 pt-6 sm:px-6">
        {activeTab === "orders" && (
          <OrdersTab
            orders={orders}
            loading={ordersLoading}
            recentOrderId={recentOrderId}
            onOrderUpdated={handleOrderUpdatedLocal}
            onRefresh={fetchOrders}
          />
        )}

        {activeTab === "catalog" && (
          <CatalogTab
            categories={categories}
            menus={menus}
            loading={catalogLoading}
            onRefresh={fetchCatalog}
            onMenuUpdated={handleMenuUpdatedLocal}
          />
        )}

        {activeTab === "reviews" && (
          <ReviewsTab
            reviews={reviews}
            summary={reviewSummary}
            loading={reviewsLoading}
            onRefresh={fetchReviews}
          />
        )}

        {activeTab === "users" && currentUser.role === "owner" && (
          <UsersTab currentUser={currentUser} />
        )}
      </main>
    </div>
  );
}