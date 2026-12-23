// ─── JALALI (SHAMSI) CALENDAR MATH — built on date-fns-jalali ───────────────
// The Shamsi birth-date picker must agree with the server EXACTLY:
// `canonicalBirthDate` (src/core/identity/domain.ts) validates a Jalali date
// by round-tripping it through date-fns-jalali's `newDate` + component
// getters. This module uses the same library the same way, so a date the
// picker offers is a date the server accepts — and a date the picker refuses
// (e.g. Esfand 30 in a non-leap year) is one the server would reject too.
//
// Jalali→Gregorian conversion is exact integer calendar math inside
// date-fns-jalali: construction (`newDate`) and reading back the LOCAL
// Gregorian components always describe the same calendar day in every
// timezone, so no day/month/year can shift between picker, client, server
// and api.ir. The test suite pins known Nowruz/leap boundaries and sweeps
// the full 1200–1600 range the server accepts.

import {
  getDate as jalaliGetDate,
  getDaysInMonth as jalaliGetDaysInMonth,
  getMonth as jalaliGetMonth,
  getYear as jalaliGetYear,
  newDate as jalaliNewDate,
} from "date-fns-jalali";

export interface JalaliDateParts {
  year: number;
  month: number; // 1–12
  day: number; // 1–31
}

export const JALALI_MONTH_NAMES_FA = [
  "فروردین",
  "اردیبهشت",
  "خرداد",
  "تیر",
  "مرداد",
  "شهریور",
  "مهر",
  "آبان",
  "آذر",
  "دی",
  "بهمن",
  "اسفند",
] as const;

/** Saturday-first short weekday labels for the picker grid header (ش تا ج). */
export const JALALI_WEEKDAY_SHORT_FA = ["ش", "ی", "د", "س", "چ", "پ", "ج"] as const;

function jalaliDate(jy: number, jm: number, jd: number): Date {
  // date-fns-jalali's newDate takes a 0-based month and interprets the whole
  // triple as a Jalali calendar date.
  return jalaliNewDate(jy, jm - 1, jd);
}

/** True when the Jalali triple is a real calendar date (month lengths honored). */
export function isValidJalaliDate(jy: number, jm: number, jd: number): boolean {
  if (!Number.isInteger(jy) || !Number.isInteger(jm) || !Number.isInteger(jd)) return false;
  if (jm < 1 || jm > 12 || jd < 1 || jd > 31) return false;
  const date = jalaliDate(jy, jm, jd);
  return (
    jalaliGetYear(date) === jy &&
    jalaliGetMonth(date) === jm - 1 &&
    jalaliGetDate(date) === jd
  );
}

/** Number of days in a Jalali month: 31 × 6, 30 × 5, Esfand 29 (30 in leap years). */
export function jalaliMonthLength(jy: number, jm: number): number {
  if (!Number.isInteger(jm) || jm < 1 || jm > 12) return 0;
  return jalaliGetDaysInMonth(jalaliDate(jy, jm, 1));
}

/** True when the Jalali year is a leap year (Esfand has 30 days). */
export function isJalaliLeapYear(jy: number): boolean {
  return jalaliMonthLength(jy, 12) === 30;
}

/** Exact Jalali→Gregorian conversion (same calendar day, every timezone). */
export function jalaliToGregorian(
  jy: number,
  jm: number,
  jd: number
): { year: number; month: number; day: number } {
  const date = jalaliDate(jy, jm, jd);
  return { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() };
}

/** Exact Gregorian→Jalali conversion (same calendar day, every timezone). */
export function gregorianToJalali(gy: number, gm: number, gd: number): JalaliDateParts {
  const date = new Date(gy, gm - 1, gd);
  return {
    year: jalaliGetYear(date),
    month: jalaliGetMonth(date) + 1,
    day: jalaliGetDate(date),
  };
}

/**
 * Weekday of a Jalali date, Saturday-first: 0 = Saturday … 6 = Friday.
 * `Date.getDay()` is Sunday-first (0 = Sunday); shifting by one puts
 * Saturday at index 0, matching the Persian week layout.
 */
export function jalaliWeekday(jy: number, jm: number, jd: number): number {
  return (jalaliDate(jy, jm, jd).getDay() + 1) % 7;
}

/** Signed comparison: -1 when a < b, 0 when equal, 1 when a > b. */
export function compareJalaliDate(a: JalaliDateParts, b: JalaliDateParts): number {
  if (a.year !== b.year) return a.year < b.year ? -1 : 1;
  if (a.month !== b.month) return a.month < b.month ? -1 : 1;
  if (a.day !== b.day) return a.day < b.day ? -1 : 1;
  return 0;
}

/** Shift a Jalali year/month by whole months (picker navigation). */
export function addJalaliMonths(
  jy: number,
  jm: number,
  delta: number
): { year: number; month: number } {
  const total = jy * 12 + (jm - 1) + delta;
  const year = Math.floor(total / 12);
  return { year, month: total - year * 12 + 1 };
}

/**
 * Today's Jalali date from the LOCAL calendar date of `now`. Used only to
 * disable future days in the picker; the server re-validates "not future"
 * against its own clock (canonicalBirthDate), so a disagreement can only
 * ever make the picker stricter for a few hours, never wrong.
 */
export function currentJalaliDate(now: Date = new Date()): JalaliDateParts {
  return gregorianToJalali(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export interface JalaliMonthCell {
  day: number;
  isToday: boolean;
  isFuture: boolean;
  isSelected: boolean;
}

export interface JalaliMonthGrid {
  year: number;
  month: number;
  daysInMonth: number;
  /** Leading blank cells before day 1 (Saturday-first). */
  firstWeekday: number;
  cells: JalaliMonthCell[];
}

/** Build one picker month: pure calendar facts the component only renders. */
export function buildJalaliMonthGrid(
  jy: number,
  jm: number,
  options: {
    today: JalaliDateParts;
    selected: JalaliDateParts | null;
  }
): JalaliMonthGrid {
  const daysInMonth = jalaliMonthLength(jy, jm);
  const cells: JalaliMonthCell[] = [];
  for (let day = 1; day <= daysInMonth; day += 1) {
    const current: JalaliDateParts = { year: jy, month: jm, day };
    const cmp = compareJalaliDate(current, options.today);
    cells.push({
      day,
      isToday: cmp === 0,
      isFuture: cmp > 0,
      isSelected:
        options.selected !== null && compareJalaliDate(current, options.selected) === 0,
    });
  }
  return {
    year: jy,
    month: jm,
    daysInMonth,
    firstWeekday: jalaliWeekday(jy, jm, 1),
    cells,
  };
}

/**
 * The exact string sent to api.ir (and re-validated server-side by
 * `canonicalBirthDate`): Jalali `year/month/day`, unpadded — api.ir's
 * PersonInfo contract expects the Jalali birth date, so the selected
 * Shamsi date converts with no Gregorian round-trip and no day can shift.
 * The server canonicalizes whatever arrives back to this same shape, so
 * picker value, wire value and stored value are byte-identical.
 */
export function formatJalaliForApiIr(date: JalaliDateParts): string {
  return `${date.year}/${date.month}/${date.day}`;
}
