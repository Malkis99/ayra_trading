"use client";

import React from "react";
import { Check, ChevronRight } from "lucide-react";
import { useApp } from "@/lib/context";
import { EMOTIONS_CATALOG, type DayReview, type TradingPlan } from "@/lib/journal/types";
import type { DayPlanUpdate } from "./types";

/** A fresh review for a plan that has none yet (unchanged legacy defaults: rating 0, followedPlan "yes" until confirmed). */
export const emptyDayReview = (): DayReview => ({
  rating: 0,
  followedPlan: "yes",
  emotions: [],
  whatWorked: "",
  whatToImprove: "",
  lesson: "",
});

/** Applies a change to the day review, starting from an empty review when there is none. */
export const updateDayReview = (update: DayPlanUpdate, updater: (prevReview: DayReview) => DayReview) =>
  update((prev) => ({
    ...prev,
    review: updater(prev.review || emptyDayReview()),
  }));

/** Day review: rating, explicit «followed the plan», emotions, three reflections and «Complete day». */
export function PlanReviewSection({ plan, update, onComplete }: { plan: TradingPlan; update: DayPlanUpdate; onComplete: () => void }) {
  const { dict } = useApp();
  const reviewState = plan.review || emptyDayReview();
  const handleUpdateReview = (updater: (prevReview: DayReview) => DayReview) => updateDayReview(update, updater);

  return (
            <details id="plan-review" className="scroll-mt-24 data-[focused=true]:ring-2 data-[focused=true]:ring-vi card p-5 space-y-4 border border-line lg:col-span-2 bg-s2/40">
              <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-2 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi">
                <div className="flex items-center gap-2">
                  <h4 className="font-serif font-bold text-base text-tx">
                    {dict.journal.tradingPlan.reviewTitle}
                  </h4>
                  {plan.review?.completedAt && (
                    <span className="badge-free text-[10px] bg-emerald-500/20 text-emerald-400 border-emerald-500/30">
                      ✓ {dict.journal.tradingPlan.completedBadge}
                    </span>
                  )}
                </div>
                <ChevronRight size={15} aria-hidden="true" />
              </summary>

              {/* Day Rating 1-5 */}
              <div className="space-y-1">
                <label className="text-xs text-mu block font-semibold">
                  {dict.journal.tradingPlan.dayRatingLabel} (1–5)
                </label>
                <div className="flex gap-2">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() =>
                        handleUpdateReview((prev) => ({ ...prev, rating: star }))
                      }
                      className={`min-w-[44px] min-h-[44px] md:min-w-9 md:min-h-9 rounded-xl border text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi ${
                        reviewState.rating >= star
                          ? "bg-amber-500/20 border-amber-500 text-amber-400"
                          : "bg-s1 border-line text-mu hover:text-tx"
                      }`}
                    >
                      {star}★
                    </button>
                  ))}
                </div>
              </div>

              {!reviewState.followedPlanConfirmedAt && <p className="text-xs text-mu">{dict.journal.planIdentity.reviewUnanswered}</p>}
              {/* Followed Plan? */}
              <div className="space-y-1">
                <label className="text-xs text-mu block font-semibold">
                  {dict.journal.tradingPlan.followedPlanLabel}
                </label>
                <div className="flex rounded-xl bg-s1 border border-line p-1 max-w-sm text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() =>
                      handleUpdateReview((prev) => ({ ...prev, followedPlan: "yes", followedPlanConfirmedAt: new Date().toISOString() }))
                    }
                    className={`flex-1 min-h-[44px] md:min-h-[36px] py-1.5 px-3 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-vi ${
                      reviewState.followedPlanConfirmedAt && reviewState.followedPlan === "yes"
                        ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 font-bold"
                        : "text-mu hover:text-tx"
                    }`}
                  >
                    {dict.journal.tradingPlan.followedYes}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleUpdateReview((prev) => ({ ...prev, followedPlan: "partly", followedPlanConfirmedAt: new Date().toISOString() }))
                    }
                    className={`flex-1 min-h-[44px] md:min-h-[36px] py-1.5 px-3 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-vi ${
                      reviewState.followedPlan === "partly"
                        ? "bg-amber-500/20 text-amber-300 border border-amber-500/30 font-bold"
                        : "text-mu hover:text-tx"
                    }`}
                  >
                    {dict.journal.tradingPlan.followedPartly}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleUpdateReview((prev) => ({ ...prev, followedPlan: "no", followedPlanConfirmedAt: new Date().toISOString() }))
                    }
                    className={`flex-1 min-h-[44px] md:min-h-[36px] py-1.5 px-3 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-vi ${
                      reviewState.followedPlan === "no"
                        ? "bg-rose-500/20 text-rose-400 border border-rose-500/30 font-bold"
                        : "text-mu hover:text-tx"
                    }`}
                  >
                    {dict.journal.tradingPlan.followedNo}
                  </button>
                </div>
              </div>

              {/* Day Emotions Multi-select */}
              <div className="space-y-1">
                <label className="text-xs text-mu block font-semibold">
                  {dict.journal.emotionsHeader}
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {EMOTIONS_CATALOG.map((emo) => {
                    const active = (reviewState.emotions || []).includes(emo);
                    return (
                      <button
                        key={emo}
                        type="button"
                        onClick={() =>
                          handleUpdateReview((prev) => {
                            const curEmos = prev.emotions || [];
                            const nextEmos = curEmos.includes(emo)
                              ? curEmos.filter((e) => e !== emo)
                              : [...curEmos, emo];
                            return { ...prev, emotions: nextEmos };
                          })
                        }
                        className={`min-h-[44px] md:min-h-[36px] px-3 py-1 text-xs rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi ${
                          active
                            ? "bg-vi/20 border-vi text-tx font-bold"
                            : "bg-s1 border-line text-mu hover:text-tx"
                        }`}
                      >
                        {dict.journal.emotions[emo]}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Three Text Areas: What worked, What to improve, Lesson */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs text-mu block font-semibold mb-1">
                    {dict.journal.tradingPlan.whatWorkedLabel}
                  </label>
                  <textarea
                    value={reviewState.whatWorked || ""}
                    onChange={(e) =>
                      handleUpdateReview((prev) => ({
                        ...prev,
                        whatWorked: e.target.value.slice(0, 300),
                      }))
                    }
                    maxLength={300}
                    rows={3}
                    placeholder={dict.journal.tradingPlan.whatWorkedPlaceholder}
                    className="input text-xs w-full"
                  />
                </div>

                <div>
                  <label className="text-xs text-mu block font-semibold mb-1">
                    {dict.journal.tradingPlan.whatToImproveLabel}
                  </label>
                  <textarea
                    value={reviewState.whatToImprove || ""}
                    onChange={(e) =>
                      handleUpdateReview((prev) => ({
                        ...prev,
                        whatToImprove: e.target.value.slice(0, 300),
                      }))
                    }
                    maxLength={300}
                    rows={3}
                    placeholder={dict.journal.tradingPlan.whatToImprovePlaceholder}
                    className="input text-xs w-full"
                  />
                </div>

                <div>
                  <label className="text-xs text-mu block font-semibold mb-1">
                    {dict.journal.tradingPlan.lessonLabel}
                  </label>
                  <textarea
                    value={reviewState.lesson || ""}
                    onChange={(e) =>
                      handleUpdateReview((prev) => ({
                        ...prev,
                        lesson: e.target.value.slice(0, 300),
                      }))
                    }
                    maxLength={300}
                    rows={3}
                    placeholder={dict.journal.tradingPlan.lessonPlaceholder}
                    className="input text-xs w-full"
                  />
                </div>
              </div>

              {/* Complete Day Button */}
              <div className="flex justify-end pt-2">
                <button
                  onClick={onComplete}
                  className="btn-primary py-2 px-5 text-xs font-semibold flex items-center gap-1.5"
                >
                  <Check size={15} />
                  <span>{dict.journal.tradingPlan.completeDayBtn}</span>
                </button>
              </div>
            </details>
  );
}
