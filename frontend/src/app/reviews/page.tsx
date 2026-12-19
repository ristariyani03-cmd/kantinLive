"use client";

import { useCallback, useEffect, useState } from "react";
import { Star, Sparkles, MessageSquareText, RefreshCw } from "lucide-react";
import Navbar from "@/components/Navbar";
import { api, ApiError } from "@/lib/api";
import { AI_GRADE_META, formatDateTime } from "@/lib/format";
import type { AIGrade, Review, ReviewSummary } from "@/types";

const GRADE_OPTIONS: Array<AIGrade | "ALL"> = ["ALL", "A", "B", "C", "D"];

const GRADE_BAR_COLOR: Record<AIGrade, string> = {
  A: "bg-emerald-500",
  B: "bg-sky-500",
  C: "bg-amber-500",
  D: "bg-rose-500",
};

export default function ReviewsPage() {
  const [summary, setSummary] = useState<ReviewSummary | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [selectedGrade, setSelectedGrade] = useState<AIGrade | "ALL">("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [summaryRes, listRes] = await Promise.all([
        api.getReviewSummary(),
        api.listReviews({
          ai_grade: selectedGrade === "ALL" ? undefined : selectedGrade,
          limit: 50,
        }),
      ]);
      setSummary(summaryRes);
      setReviews(listRes);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Gagal memuat data ulasan dari backend."
      );
    } finally {
      setLoading(false);
    }
  }, [selectedGrade]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />

      <main className="mx-auto max-w-5xl px-4 pb-16 pt-8 sm:px-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Ulasan Pembeli & Analisis AI
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Transparansi kepuasan mahasiswa berdasarkan penilaian bintang dan
              sentimen komentar otomatis.
            </p>
          </div>
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Segarkan
          </button>
        </div>

        {error && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            {error}
          </div>
        )}

        {/* Kartu Ringkasan */}
        <section className="mt-6 grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-semibold uppercase tracking-wide">
                Total Ulasan
              </span>
              <MessageSquareText className="h-4 w-4 text-orange-500" />
            </div>
            <p className="mt-2 text-3xl font-extrabold text-slate-900">
              {summary ? summary.total_reviews : "-"}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-semibold uppercase tracking-wide">
                Rata-Rata Rating
              </span>
              <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
            </div>
            <p className="mt-2 text-3xl font-extrabold text-slate-900">
              {summary ? summary.average_rating.toFixed(2) : "-"}
              <span className="text-base font-medium text-slate-400"> / 5</span>
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-semibold uppercase tracking-wide">
                Rata-Rata Skor AI
              </span>
              <Sparkles className="h-4 w-4 text-sky-500" />
            </div>
            <p className="mt-2 text-3xl font-extrabold text-slate-900">
              {summary ? summary.average_ai_score.toFixed(2) : "-"}
              <span className="text-base font-medium text-slate-400">
                {" "}
                / 1.00
              </span>
            </p>
          </div>
        </section>

        {/* Distribusi Grade A-D */}
        {summary && (
          <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-sm font-bold text-slate-900">
              Distribusi Grade AI
            </h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-4">
              {(["A", "B", "C", "D"] as AIGrade[]).map((grade) => {
                const count = summary.grade_distribution[grade] ?? 0;
                const percent =
                  summary.total_reviews > 0
                    ? Math.round((count / summary.total_reviews) * 100)
                    : 0;
                return (
                  <div key={grade} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-800">
                        Grade {grade}
                      </span>
                      <span className="text-slate-500">
                        {count} ({percent}%)
                      </span>
                    </div>
                    <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full transition-all ${GRADE_BAR_COLOR[grade]}`}
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Filter Grade */}
        <div className="mt-6 flex flex-wrap gap-2">
          {GRADE_OPTIONS.map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => setSelectedGrade(opt)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                selectedGrade === opt
                  ? "bg-slate-900 text-white"
                  : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              {opt === "ALL" ? "Semua Grade" : `Grade ${opt}`}
            </button>
          ))}
        </div>

        {/* Daftar Ulasan */}
        {loading ? (
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {[1, 2].map((n) => (
              <div
                key={n}
                className="h-36 animate-pulse rounded-2xl border border-slate-200 bg-white"
              />
            ))}
          </div>
        ) : reviews.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
            <MessageSquareText className="mx-auto h-9 w-9 text-slate-300" />
            <p className="mt-3 text-sm font-semibold text-slate-700">
              Belum ada ulasan pada filter ini
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Ulasan dapat dikirim dari halaman Lacak setelah pesanan selesai.
            </p>
          </div>
        ) : (
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {reviews.map((item) => (
              <article
                key={item.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-slate-900">
                        {item.customer_name}
                      </p>
                      <p className="text-xs text-slate-500">
                        Meja {item.table_number} ·{" "}
                        {formatDateTime(item.created_at)}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                        AI_GRADE_META[item.ai_grade].className
                      }`}
                    >
                      Grade {item.ai_grade} ({item.ai_score})
                    </span>
                  </div>

                  <div className="mt-2.5 flex items-center gap-0.5">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <Star
                        key={star}
                        className={`h-4 w-4 ${
                          star <= item.rating
                            ? "fill-amber-400 text-amber-400"
                            : "text-slate-300"
                        }`}
                      />
                    ))}
                  </div>

                  <p className="mt-2.5 text-sm text-slate-800">
                    {item.comment ? (
                      <>
                        &ldquo;{item.comment}&rdquo;
                      </>
                    ) : (
                      <span className="italic text-slate-400">
                        Tidak ada komentar tertulis.
                      </span>
                    )}
                  </p>
                </div>

                {item.ai_notes && (
                  <p className="mt-3 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                    <span className="font-semibold text-slate-800">AI: </span>
                    {item.ai_notes}
                  </p>
                )}
              </article>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}