"use client";

import { useMemo, useState } from "react";
import {
  Plus,
  Minus,
  Pencil,
  Trash2,
  Search,
  UtensilsCrossed,
  Tag,
  Save,
  Loader2,
  AlertCircle,
  CheckCircle2,
  X,
  RefreshCw,
  Power,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { formatRupiah, toNumber } from "@/lib/format";
import type { Category, Menu } from "@/types";

interface CatalogTabProps {
  categories: Category[];
  menus: Menu[];
  loading: boolean;
  onRefresh: () => Promise<void>;
  onMenuUpdated: (menu: Menu) => void;
}

export default function CatalogTab({
  categories,
  menus,
  loading,
  onRefresh,
  onMenuUpdated,
}: CatalogTabProps) {
  const [section, setSection] = useState<"menus" | "categories">("menus");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<number | "ALL">("ALL");

  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // State stok cepat per menu
  const [stockDrafts, setStockDrafts] = useState<Record<number, string>>({});
  const [busyMenuId, setBusyMenuId] = useState<number | null>(null);
  const [confirmDeleteMenuId, setConfirmDeleteMenuId] = useState<number | null>(
    null
  );

  // Modal Tambah/Edit Menu
  const [menuModalOpen, setMenuModalOpen] = useState(false);
  const [editingMenu, setEditingMenu] = useState<Menu | null>(null);
  const [menuCategoryId, setMenuCategoryId] = useState<string>("");
  const [menuName, setMenuName] = useState("");
  const [menuPrice, setMenuPrice] = useState("");
  const [menuStock, setMenuStock] = useState("10");
  const [menuAvailable, setMenuAvailable] = useState(true);
  const [menuImageUrl, setMenuImageUrl] = useState("");
  const [menuSaving, setMenuSaving] = useState(false);

  // Form Kategori
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [catName, setCatName] = useState("");
  const [catDesc, setCatDesc] = useState("");
  const [catSaving, setCatSaving] = useState(false);
  const [confirmDeleteCatId, setConfirmDeleteCatId] = useState<number | null>(
    null
  );
  const [busyCatId, setBusyCatId] = useState<number | null>(null);

  const showSuccess = (text: string) => setFeedback({ type: "success", text });
  const showError = (text: string) => setFeedback({ type: "error", text });

  const filteredMenus = useMemo(() => {
    const q = search.trim().toLowerCase();
    return menus.filter((m) => {
      if (categoryFilter !== "ALL" && m.category_id !== categoryFilter) {
        return false;
      }
      if (q) {
        return (
          m.name.toLowerCase().includes(q) ||
          m.category_name.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [menus, search, categoryFilter]);

  const openCreateMenu = () => {
    setFeedback(null);
    setEditingMenu(null);
    setMenuCategoryId(categories[0] ? String(categories[0].id) : "");
    setMenuName("");
    setMenuPrice("");
    setMenuStock("10");
    setMenuAvailable(true);
    setMenuImageUrl("");
    setMenuModalOpen(true);
  };

  const openEditMenu = (menu: Menu) => {
    setFeedback(null);
    setEditingMenu(menu);
    setMenuCategoryId(String(menu.category_id));
    setMenuName(menu.name);
    setMenuPrice(String(toNumber(menu.price)));
    setMenuStock(String(menu.stock));
    setMenuAvailable(menu.is_available);
    setMenuImageUrl(menu.image_url ?? "");
    setMenuModalOpen(true);
  };

  const handleSaveMenu = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const parsedCategoryId = Number(menuCategoryId);
    const parsedPrice = Number(menuPrice);
    const parsedStock = Number(menuStock);

    if (!parsedCategoryId) {
      showError("Pilih kategori menu terlebih dahulu.");
      return;
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      showError("Harga menu harus berupa angka 0 atau lebih.");
      return;
    }
    if (!Number.isInteger(parsedStock) || parsedStock < 0) {
      showError("Stok harus berupa bilangan bulat 0 atau lebih.");
      return;
    }

    setMenuSaving(true);
    try {
      const payload = {
        category_id: parsedCategoryId,
        name: menuName.trim(),
        price: parsedPrice,
        stock: parsedStock,
        is_available: menuAvailable,
        image_url: menuImageUrl.trim() || null,
      };

      if (editingMenu) {
        await api.updateMenu(editingMenu.id, payload);
        showSuccess(`Menu "${payload.name}" berhasil diperbarui.`);
      } else {
        await api.createMenu(payload);
        showSuccess(`Menu "${payload.name}" berhasil ditambahkan.`);
      }
      setMenuModalOpen(false);
      await onRefresh();
    } catch (err) {
      showError(
        err instanceof ApiError ? err.message : "Gagal menyimpan data menu."
      );
    } finally {
      setMenuSaving(false);
    }
  };

  const handleQuickStockSave = async (menu: Menu) => {
    const raw = stockDrafts[menu.id] ?? String(menu.stock);
    const parsed = Number(raw);
    if (!Number.isInteger(parsed) || parsed < 0) {
      showError("Stok harus berupa bilangan bulat 0 atau lebih.");
      return;
    }

    setBusyMenuId(menu.id);
    setFeedback(null);
    try {
      const updated = await api.updateMenuStock(menu.id, { stock: parsed });
      onMenuUpdated(updated);
      setStockDrafts((prev) => {
        const next = { ...prev };
        delete next[menu.id];
        return next;
      });
      showSuccess(`Stok "${menu.name}" diperbarui menjadi ${updated.stock}.`);
    } catch (err) {
      showError(
        err instanceof ApiError ? err.message : "Gagal memperbarui stok."
      );
    } finally {
      setBusyMenuId(null);
    }
  };

  const handleToggleAvailable = async (menu: Menu) => {
    setBusyMenuId(menu.id);
    setFeedback(null);
    try {
      const updated = await api.updateMenuStock(menu.id, {
        is_available: !menu.is_available,
      });
      onMenuUpdated(updated);
      showSuccess(
        `"${menu.name}" sekarang ${
          updated.is_available ? "Tersedia" : "Nonaktif"
        }.`
      );
    } catch (err) {
      showError(
        err instanceof ApiError
          ? err.message
          : "Gagal mengubah status ketersediaan."
      );
    } finally {
      setBusyMenuId(null);
    }
  };

  const handleDeleteMenu = async (menu: Menu) => {
    setBusyMenuId(menu.id);
    setFeedback(null);
    try {
      await api.deleteMenu(menu.id);
      setConfirmDeleteMenuId(null);
      showSuccess(`Menu "${menu.name}" berhasil dihapus.`);
      await onRefresh();
    } catch (err) {
      showError(
        err instanceof ApiError ? err.message : "Gagal menghapus menu."
      );
    } finally {
      setBusyMenuId(null);
    }
  };

  const resetCategoryForm = () => {
    setEditingCategory(null);
    setCatName("");
    setCatDesc("");
  };

  const startEditCategory = (cat: Category) => {
    setEditingCategory(cat);
    setCatName(cat.name);
    setCatDesc(cat.description ?? "");
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const cleanName = catName.trim();
    if (cleanName.length < 2) {
      showError("Nama kategori minimal 2 karakter.");
      return;
    }

    setCatSaving(true);
    try {
      const payload = {
        name: cleanName,
        description: catDesc.trim() || null,
      };
      if (editingCategory) {
        await api.updateCategory(editingCategory.id, payload);
        showSuccess(`Kategori "${cleanName}" berhasil diperbarui.`);
      } else {
        await api.createCategory(payload);
        showSuccess(`Kategori "${cleanName}" berhasil ditambahkan.`);
      }
      resetCategoryForm();
      await onRefresh();
    } catch (err) {
      showError(
        err instanceof ApiError ? err.message : "Gagal menyimpan kategori."
      );
    } finally {
      setCatSaving(false);
    }
  };

  const handleDeleteCategory = async (cat: Category) => {
    setBusyCatId(cat.id);
    setFeedback(null);
    try {
      await api.deleteCategory(cat.id);
      setConfirmDeleteCatId(null);
      if (editingCategory?.id === cat.id) resetCategoryForm();
      showSuccess(`Kategori "${cat.name}" berhasil dihapus.`);
      await onRefresh();
    } catch (err) {
      showError(
        err instanceof ApiError ? err.message : "Gagal menghapus kategori."
      );
    } finally {
      setBusyCatId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Sub-Switch Menu / Kategori */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
          <button
            type="button"
            onClick={() => setSection("menus")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
              section === "menus"
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <UtensilsCrossed className="h-3.5 w-3.5" />
            Daftar Menu ({menus.length})
          </button>
          <button
            type="button"
            onClick={() => setSection("categories")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
              section === "categories"
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Tag className="h-3.5 w-3.5" />
            Kategori ({categories.length})
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
            />
            Segarkan
          </button>
          {section === "menus" && (
            <button
              type="button"
              onClick={openCreateMenu}
              disabled={categories.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-orange-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              Tambah Menu
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-3 text-xs font-medium ${
            feedback.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-800"
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === "success" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="underline"
          >
            Tutup
          </button>
        </div>
      )}

      {/* === KELOLA MENU === */}
      {section === "menus" && (
        <div className="space-y-4">
          {categories.length === 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
              Belum ada kategori menu. Buat minimal 1 kategori terlebih dahulu
              di tab <strong>Kategori</strong>.
            </div>
          )}

          <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari menu..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm outline-none focus:border-orange-500 focus:bg-white"
              />
            </div>

            <select
              value={categoryFilter}
              onChange={(e) =>
                setCategoryFilter(
                  e.target.value === "ALL" ? "ALL" : Number(e.target.value)
                )
              }
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 outline-none focus:border-orange-500"
            >
              <option value="ALL">Semua Kategori</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Menu</th>
                    <th className="px-4 py-3">Harga</th>
                    <th className="px-4 py-3">Stok Cepat (Live)</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredMenus.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-4 py-12 text-center text-xs text-slate-500"
                      >
                        Belum ada data menu pada filter ini.
                      </td>
                    </tr>
                  ) : (
                    filteredMenus.map((menu) => {
                      const isBusy = busyMenuId === menu.id;
                      const draftValue =
                        stockDrafts[menu.id] ?? String(menu.stock);
                      const isDirty =
                        stockDrafts[menu.id] !== undefined &&
                        stockDrafts[menu.id] !== String(menu.stock);

                      return (
                        <tr key={menu.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3">
                            <p className="font-bold text-slate-900">
                              {menu.name}
                            </p>
                            <p className="text-xs text-slate-500">
                              {menu.category_name} · ID #{menu.id}
                            </p>
                          </td>
                          <td className="px-4 py-3 font-semibold text-slate-800">
                            {formatRupiah(menu.price)}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  const curr = Number(draftValue);
                                  const next = Math.max(
                                    0,
                                    (Number.isFinite(curr) ? curr : menu.stock) -
                                      1
                                  );
                                  setStockDrafts((prev) => ({
                                    ...prev,
                                    [menu.id]: String(next),
                                  }));
                                }}
                                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                                aria-label="Kurangi stok"
                              >
                                <Minus className="h-3.5 w-3.5" />
                              </button>
                              <input
                                type="number"
                                min={0}
                                value={draftValue}
                                onChange={(e) =>
                                  setStockDrafts((prev) => ({
                                    ...prev,
                                    [menu.id]: e.target.value,
                                  }))
                                }
                                className="h-8 w-16 rounded-lg border border-slate-200 bg-white px-2 text-center text-xs font-bold outline-none focus:border-orange-500"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const curr = Number(draftValue);
                                  const next =
                                    (Number.isFinite(curr) ? curr : menu.stock) +
                                    1;
                                  setStockDrafts((prev) => ({
                                    ...prev,
                                    [menu.id]: String(next),
                                  }));
                                }}
                                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                                aria-label="Tambah stok"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={isBusy || !isDirty}
                                onClick={() => handleQuickStockSave(menu)}
                                className="inline-flex h-8 items-center gap-1 rounded-lg bg-slate-900 px-2.5 text-xs font-semibold text-white transition hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                {isBusy ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <Save className="h-3 w-3" />
                                )}
                                Simpan
                              </button>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleToggleAvailable(menu)}
                              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition disabled:opacity-50 ${
                                menu.is_available
                                  ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                  : "border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200"
                              }`}
                            >
                              <Power className="h-3 w-3" />
                              {menu.is_available ? "Tersedia" : "Nonaktif"}
                            </button>
                          </td>
                          <td className="px-4 py-3 text-right">
                            {confirmDeleteMenuId === menu.id ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteMenuId(null)}
                                  disabled={isBusy}
                                  className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                                >
                                  Batal
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteMenu(menu)}
                                  disabled={isBusy}
                                  className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                                >
                                  {isBusy && (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  )}
                                  Hapus
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openEditMenu(menu)}
                                  className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                                  aria-label="Edit menu"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setConfirmDeleteMenuId(menu.id)
                                  }
                                  className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50"
                                  aria-label="Hapus menu"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* === KELOLA KATEGORI === */}
      {section === "categories" && (
        <div className="grid gap-5 lg:grid-cols-12">
          <form
            onSubmit={handleSaveCategory}
            className="h-fit space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-4"
          >
            <h3 className="text-sm font-bold text-slate-900">
              {editingCategory ? "Edit Kategori" : "Tambah Kategori Baru"}
            </h3>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Nama Kategori
              </label>
              <input
                type="text"
                required
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder="Contoh: Makanan Berat"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-orange-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Deskripsi (opsional)
              </label>
              <textarea
                rows={3}
                value={catDesc}
                onChange={(e) => setCatDesc(e.target.value)}
                placeholder="Contoh: Nasi, mie, dan lauk pauk utama."
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-orange-500"
              />
            </div>

            <div className="flex gap-2">
              {editingCategory && (
                <button
                  type="button"
                  onClick={resetCategoryForm}
                  className="flex-1 rounded-xl border border-slate-200 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
              )}
              <button
                type="submit"
                disabled={catSaving}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-orange-600 py-2 text-xs font-semibold text-white hover:bg-orange-700 disabled:opacity-60"
              >
                {catSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {editingCategory ? "Simpan Perubahan" : "Tambah Kategori"}
              </button>
            </div>
          </form>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm lg:col-span-8">
            <ul className="divide-y divide-slate-100">
              {categories.length === 0 ? (
                <li className="px-5 py-12 text-center text-xs text-slate-500">
                  Belum ada kategori menu.
                </li>
              ) : (
                categories.map((cat) => {
                  const isBusy = busyCatId === cat.id;
                  const menuCount = menus.filter(
                    (m) => m.category_id === cat.id
                  ).length;
                  return (
                    <li
                      key={cat.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 hover:bg-slate-50/70"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-bold text-slate-900">
                            {cat.name}
                          </p>
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                            {menuCount} menu
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {cat.description || "Tanpa deskripsi."}
                        </p>
                      </div>

                      {confirmDeleteCatId === cat.id ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteCatId(null)}
                            disabled={isBusy}
                            className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                          >
                            Batal
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteCategory(cat)}
                            disabled={isBusy}
                            className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                          >
                            {isBusy && (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            )}
                            Hapus
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => startEditCategory(cat)}
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                            aria-label="Edit kategori"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteCatId(cat.id)}
                            className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50"
                            aria-label="Hapus kategori"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })
              )}
            </ul>
          </div>
        </div>
      )}

      {/* Modal Tambah / Edit Menu */}
      {menuModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <h3 className="text-base font-bold text-slate-900">
                {editingMenu ? "Edit Menu" : "Tambah Menu Baru"}
              </h3>
              <button
                type="button"
                onClick={() => setMenuModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveMenu} className="space-y-3.5 p-5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Kategori
                </label>
                <select
                  required
                  value={menuCategoryId}
                  onChange={(e) => setMenuCategoryId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-orange-500"
                >
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Nama Menu
                </label>
                <input
                  type="text"
                  required
                  value={menuName}
                  onChange={(e) => setMenuName(e.target.value)}
                  placeholder="Contoh: Nasi Goreng Merah"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-orange-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Harga (Rp)
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    step={500}
                    value={menuPrice}
                    onChange={(e) => setMenuPrice(e.target.value)}
                    placeholder="15000"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-orange-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Stok
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    step={1}
                    value={menuStock}
                    onChange={(e) => setMenuStock(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-orange-500"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  URL Gambar (opsional)
                </label>
                <input
                  type="url"
                  value={menuImageUrl}
                  onChange={(e) => setMenuImageUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-orange-500"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={menuAvailable}
                  onChange={(e) => setMenuAvailable(e.target.checked)}
                  className="h-4 w-4 rounded accent-orange-600"
                />
                <span>Tampilkan sebagai menu tersedia</span>
              </label>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setMenuModalOpen(false)}
                  className="flex-1 rounded-xl border border-slate-200 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={menuSaving}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-orange-600 py-2.5 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-60"
                >
                  {menuSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                  {editingMenu ? "Simpan" : "Tambahkan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}