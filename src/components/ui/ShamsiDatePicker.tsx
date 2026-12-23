"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { toPersianNumber } from "@/core/utils/validation";
import {
  JALALI_MONTH_NAMES_FA,
  JALALI_WEEKDAY_SHORT_FA,
  addJalaliMonths,
  buildJalaliMonthGrid,
  compareJalaliDate,
  currentJalaliDate,
  formatJalaliForApiIr,
  type JalaliDateParts,
} from "@/core/utils/jalali-calendar";

/**
 * Real Shamsi (Jalali) calendar date picker — the ONLY birth-date entry
 * surface in the identity flow. The specialist picks a day on a genuine
 * Jalali month grid (correct month lengths, leap-year Esfand, Saturday-first
 * weeks); free-text dates are deliberately impossible, so a Gregorian date
 * typed by habit can never be silently reinterpreted as Jalali.
 *
 * The selected value is a Jalali {year, month, day} triple. Parents convert
 * it with `formatJalaliForApiIr` — byte-identical to what the server's
 * `canonicalBirthDate` accepts and returns, and to the Jalali string api.ir
 * expects. Future days are disabled; the server re-validates regardless.
 */
export interface ShamsiDatePickerProps {
  value: JalaliDateParts | null;
  onChange: (next: JalaliDateParts | null) => void;
  label?: string;
  disabled?: boolean;
  error?: string;
  hint?: string;
  /** Oldest selectable Jalali year (inclusive). Defaults to 1300. */
  minYear?: number;
  /** Newest selectable Jalali year (inclusive). Defaults to the current Jalali year. */
  maxYear?: number;
  id?: string;
}

function formatDisplay(date: JalaliDateParts): string {
  return `${toPersianNumber(date.day)} ${JALALI_MONTH_NAMES_FA[date.month - 1]} ${toPersianNumber(date.year)}`;
}

export function ShamsiDatePicker({
  value,
  onChange,
  label,
  disabled = false,
  error,
  hint,
  minYear = 1300,
  maxYear,
  id,
}: ShamsiDatePickerProps) {
  const today = useMemo(() => currentJalaliDate(), []);
  const effectiveMaxYear = maxYear ?? today.year;
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<{ year: number; month: number }>(() => {
    const anchor = value ?? today;
    return { year: anchor.year, month: anchor.month };
  });
  const rootRef = useRef<HTMLDivElement | null>(null);
  const autoId = useId();
  const pickerId = id ?? autoId;

  const grid = useMemo(
    () => buildJalaliMonthGrid(view.year, view.month, { today, selected: value }),
    [view.year, view.month, today, value]
  );

  const years = useMemo(() => {
    const list: number[] = [];
    for (let y = minYear; y <= effectiveMaxYear; y += 1) list.push(y);
    return list;
  }, [minYear, effectiveMaxYear]);

  const atMinMonth = view.year === minYear && view.month === 1;
  const atMaxMonth = view.year === today.year && view.month === today.month;

  // Close on outside click / Escape. (The view is re-anchored to the
  // current selection in the toggle handler below, at open time.)
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const moveMonth = (delta: number) => {
    setView((prev) => {
      const next = addJalaliMonths(prev.year, prev.month, delta);
      if (next.year < minYear) return { year: minYear, month: 1 };
      if (compareJalaliDate({ ...next, day: 1 }, { ...today, day: 1 }) > 0) {
        return { year: today.year, month: today.month };
      }
      return next;
    });
  };

  const pickDay = (day: number) => {
    const next: JalaliDateParts = { year: view.year, month: view.month, day };
    onChange(next);
    setOpen(false);
  };

  const clear = () => {
    onChange(null);
    setOpen(false);
  };

  const goToday = () => setView({ year: today.year, month: today.month });

  return (
    <div className="w-full" ref={rootRef}>
      {label && (
        <label htmlFor={pickerId} className="mb-1.5 block text-sm font-medium text-text-secondary">
          {label}
        </label>
      )}
      <div className="relative">
        <button
          type="button"
          id={pickerId}
          disabled={disabled}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-describedby={error ? `${pickerId}-error` : hint ? `${pickerId}-hint` : undefined}
          onClick={() => {
            if (!open) {
              const anchor = value ?? today;
              setView({ year: anchor.year, month: anchor.month });
            }
            setOpen((v) => !v);
          }}
          className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border bg-surface px-4 py-2.5 text-start text-sm transition-all duration-200 outline-none ${
            error
              ? "border-danger/60"
              : open
                ? "border-accent"
                : "border-border hover:border-accent/50"
          } ${disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"} ${
            value ? "text-text" : "text-text-faint"
          }`}
        >
          <span>{value ? formatDisplay(value) : "انتخاب تاریخ تولد"}</span>
          <span className="text-text-muted" aria-hidden="true">
            <CalendarDays size={16} />
          </span>
        </button>

        {open && !disabled && (
          <div
            role="dialog"
            aria-label="تقویم شمسی"
            className="absolute inset-x-0 top-full z-40 mt-2 w-full min-w-72 max-w-sm rounded-2xl border border-border bg-surface p-3 shadow-xl shadow-black/20"
          >
            {/* Year / month selectors + month navigation */}
            <div className="mb-2 flex items-center gap-1.5">
              <button
                type="button"
                aria-label="ماه قبل"
                disabled={atMinMonth}
                onClick={() => moveMonth(-1)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-text-secondary transition-colors hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-30"
              >
                <ChevronRight size={17} />
              </button>
              <select
                aria-label="سال"
                value={view.year}
                onChange={(event) => {
                  const year = Number(event.target.value);
                  setView((prev) => {
                    const month = Math.min(prev.month, year === today.year ? today.month : 12);
                    return { year, month };
                  });
                }}
                className="min-h-9 flex-1 rounded-lg border border-border bg-surface px-2 text-sm text-text outline-none focus:border-accent"
              >
                {years.map((y) => (
                  <option key={y} value={y}>
                    {toPersianNumber(y)}
                  </option>
                ))}
              </select>
              <select
                aria-label="ماه"
                value={view.month}
                onChange={(event) => {
                  const month = Number(event.target.value);
                  setView((prev) => ({
                    year: prev.year,
                    month: prev.year === today.year ? Math.min(month, today.month) : month,
                  }));
                }}
                className="min-h-9 flex-1 rounded-lg border border-border bg-surface px-2 text-sm text-text outline-none focus:border-accent"
              >
                {JALALI_MONTH_NAMES_FA.map((name, index) => {
                  const month = index + 1;
                  const unavailable = view.year === today.year && month > today.month;
                  return (
                    <option key={name} value={month} disabled={unavailable}>
                      {name}
                    </option>
                  );
                })}
              </select>
              <button
                type="button"
                aria-label="ماه بعد"
                disabled={atMaxMonth}
                onClick={() => moveMonth(1)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-text-secondary transition-colors hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-30"
              >
                <ChevronLeft size={17} />
              </button>
            </div>

            {/* Weekday header (Saturday → Friday) */}
            <div className="grid grid-cols-7 gap-1 px-0.5 pb-1" aria-hidden="true">
              {JALALI_WEEKDAY_SHORT_FA.map((labelFa, index) => (
                <span
                  key={labelFa}
                  className={`text-center text-[11px] font-bold ${
                    index === 6 ? "text-danger/70" : "text-text-faint"
                  }`}
                >
                  {labelFa}
                </span>
              ))}
            </div>

            {/* Day grid */}
            <div className="grid grid-cols-7 gap-1" role="group" aria-label={`${JALALI_MONTH_NAMES_FA[view.month - 1]} ${toPersianNumber(view.year)}`}>
              {Array.from({ length: grid.firstWeekday }).map((_, index) => (
                <span key={`blank-${index}`} aria-hidden="true" />
              ))}
              {grid.cells.map((cell) => {
                const full = formatDisplay({ year: view.year, month: view.month, day: cell.day });
                return (
                  <button
                    key={cell.day}
                    type="button"
                    disabled={cell.isFuture}
                    aria-label={full}
                    aria-pressed={cell.isSelected}
                    onClick={() => pickDay(cell.day)}
                    className={`flex h-10 items-center justify-center rounded-full text-sm transition-colors ${
                      cell.isSelected
                        ? "bg-accent font-bold text-white shadow-md shadow-accent/25"
                        : cell.isFuture
                          ? "cursor-not-allowed text-text-faint/40"
                          : "text-text hover:bg-accent/10"
                    } ${cell.isToday && !cell.isSelected ? "ring-1 ring-accent/60" : ""} ${
                      !cell.isSelected && (grid.firstWeekday + cell.day - 1) % 7 === 6
                        ? "text-danger/80"
                        : ""
                    }`}
                  >
                    {toPersianNumber(cell.day)}
                  </button>
                );
              })}
            </div>

            {/* Footer actions */}
            <div className="mt-3 flex items-center justify-between border-t border-border pt-2.5">
              <button
                type="button"
                onClick={clear}
                className="rounded-lg px-3 py-1.5 text-xs font-bold text-danger transition-colors hover:bg-danger/10"
              >
                پاک‌کردن
              </button>
              <span className="num-tabular text-[11px] text-text-faint" aria-hidden="true">
                {value ? toPersianNumber(formatJalaliForApiIr(value)) : ""}
              </span>
              <button
                type="button"
                onClick={goToday}
                className="rounded-lg px-3 py-1.5 text-xs font-bold text-accent transition-colors hover:bg-accent/10"
              >
                امروز
              </button>
            </div>
          </div>
        )}
      </div>
      {error ? (
        <p id={`${pickerId}-error`} role="alert" className="mt-1.5 text-xs text-danger">
          {error}
        </p>
      ) : hint ? (
        <p id={`${pickerId}-hint`} className="mt-1.5 text-xs text-text-faint">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
