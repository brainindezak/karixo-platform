// ─── KARIXO SEO COPY GENERATOR (Persian) ────────────────────────────────────
// Produces UNIQUE, truthful Persian metadata + on-page copy for service and
// service×location pages, derived entirely from real taxonomy + real supply
// data. No fabricated stats, no keyword-stuffing, no filler. Every sentence is
// grounded in an actual entity (service name, category, province) or an actual
// KARIXO mechanism (escrow, verification, qualification) that exists in the DB.

import type { FlatSpecialty } from "@/db/taxonomy";
import { getServiceRiskProfile, riskLabelFa } from "@/db/service-risk";

/** Persian digits for user-facing counts (Latin stays in URLs/slugs). */
export function faNum(n: number): string {
  return n.toLocaleString("fa-IR");
}

/** A short, natural list of the service's colloquial search terms. */
export function serviceAliases(s: FlatSpecialty): string[] {
  const set = new Set<string>();
  for (const k of s.keywords ?? []) set.add(k);
  for (const k of s.synonyms ?? []) set.add(k);
  return [...set].slice(0, 6);
}

// ── TITLES ───────────────────────────────────────────────────────────────────
export function serviceTitle(s: FlatSpecialty): string {
  return `${s.name} | سفارش آنلاین با پرداخت امن کاریکسو`;
}
export function serviceLocationTitle(s: FlatSpecialty, provinceName: string): string {
  return `${s.name} در ${provinceName} | متخصص تأیید‌شده کاریکسو`;
}
export function serviceCityTitle(s: FlatSpecialty, cityName: string): string {
  // Natural Persian location phrasing: «سرویس X در شهر Y», not «سرویس X شهر Y».
  return `${s.name} در ${cityName} | بهترین متخصص تأیید‌شده کاریکسو`;
}

// ── META DESCRIPTIONS (≤ ~160 chars, unique, truthful) ───────────────────────
export function serviceDescription(s: FlatSpecialty, supplyCount: number): string {
  const supply =
    supplyCount > 0
      ? `${faNum(supplyCount)} متخصص تأیید‌شده`
      : "متخصصان تأیید‌شده";
  return `سفارش ${s.name} در کاریکسو — دسترسی به ${supply} در ${s.categoryName}، با پرداخت امن (نگه‌داری وجه تا پایان کار)، قرارداد شفاف و امکان انتخاب متخصص بر اساس تجربه و امتیاز.`;
}
export function serviceLocationDescription(
  s: FlatSpecialty,
  provinceName: string,
  count: number
): string {
  return `${s.name} در ${provinceName}: ${faNum(count)} متخصص تأیید‌شده و فعال کاریکسو آماده ارائه خدمت هستند. ثبت رایگان درخواست، پرداخت امن و پیگیری کامل سفارش تا تحویل.`;
}
export function serviceCityDescription(
  s: FlatSpecialty,
  cityName: string,
  count: number
): string {
  return `${s.name} در ${cityName} با کاریکسو: ${faNum(count)} متخصص تأیید‌شدهٔ محلی آمادهٔ ارائهٔ خدمت در ${cityName} هستند. درخواست رایگان ثبت کنید، پیشنهاد قیمت بگیرید و با پرداخت امن سفارش دهید.`;
}

// ── ON-PAGE H1 / intro ───────────────────────────────────────────────────────
export function serviceH1(s: FlatSpecialty): string {
  return s.name;
}
export function serviceLocationH1(s: FlatSpecialty, provinceName: string): string {
  return `${s.name} در ${provinceName}`;
}
export function serviceCityH1(s: FlatSpecialty, cityName: string): string {
  return `${s.name} در ${cityName}`;
}

/** Lead paragraph — grounded in category + aliases, no filler. */
export function serviceIntro(s: FlatSpecialty): string {
  const aliases = serviceAliases(s);
  const aliasClause =
    aliases.length > 0 ? ` (${aliases.slice(0, 3).join("، ")})` : "";
  return `${s.name}${aliasClause} یکی از خدمات دستهٔ «${s.categoryName}» در کاریکسو است. در این صفحه می‌توانید متخصصان تأیید‌شدهٔ این خدمت را ببینید، سفارش خود را ثبت کنید و با پرداخت امن کاریکسو، هزینه تا پایان و تأیید کار نزد پلتفرم نگه‌داری می‌شود.`;
}
export function serviceLocationIntro(
  s: FlatSpecialty,
  provinceName: string,
  count: number
): string {
  return `برای دریافت خدمت «${s.name}» در استان ${provinceName}، هم‌اکنون ${faNum(
    count
  )} متخصص تأیید‌شدهٔ کاریکسو در این استان فعال هستند. کافیست درخواست خود را رایگان ثبت کنید تا متخصصان پیشنهاد قیمت بدهند؛ پرداخت شما تا پایان کار به‌صورت امن نگه‌داری می‌شود.`;
}
export function serviceCityIntro(
  s: FlatSpecialty,
  cityName: string,
  count: number
): string {
  const aliases = serviceAliases(s);
  const aliasClause =
    aliases.length > 0 ? ` اگر دنبال ${aliases.slice(0, 2).join(" یا ")} در ${cityName} هستید،` : "";
  return `${s.name} در ${cityName}؟${aliasClause} در کاریکسو ${faNum(
    count
  )} متخصص تأیید‌شدهٔ فعال در ${cityName} آمادهٔ ارائهٔ خدمت هستند. درخواست خود را رایگان ثبت کنید تا متخصصان محلی پیشنهاد قیمت بدهند؛ هزینه تا پایان و تأیید کار نزد کاریکسو به‌صورت امن نگه‌داری می‌شود.`;
}

// ── "How KARIXO works" — same real 4 steps everywhere (truthful mechanism) ───
export const HOW_IT_WORKS: { title: string; body: string }[] = [
  {
    title: "۱. ثبت رایگان درخواست",
    body: "خدمت مورد نیاز و جزئیات آن را توضیح می‌دهید. ثبت درخواست کاملاً رایگان است.",
  },
  {
    title: "۲. دریافت پیشنهاد از متخصصان",
    body: "متخصصان تأیید‌شده پیشنهاد قیمت و زمان ارسال می‌کنند؛ بر اساس تجربه، امتیاز و نمونه‌کار انتخاب می‌کنید.",
  },
  {
    title: "۳. پرداخت امن (نگه‌داری وجه)",
    body: "هزینه نزد کاریکسو نگه‌داری می‌شود و تا تأیید نهایی کار، به متخصص پرداخت نمی‌شود.",
  },
  {
    title: "۴. تحویل و تأیید کار",
    body: "پس از انجام و تأیید شما، وجه برای متخصص آزاد می‌شود. در صورت اختلاف، فرایند داوری کاریکسو در دسترس است.",
  },
];

// ── Trust signals — real KARIXO mechanisms (with per-service risk context) ────
export function serviceTrustSignals(s: FlatSpecialty): string[] {
  const risk = getServiceRiskProfile(s.slug);
  const signals = [
    "احراز هویت متخصصان پیش از فعالیت",
    "پرداخت امن؛ نگه‌داری وجه تا پایان و تأیید کار",
    "قرارداد شفاف و پیگیری کامل سفارش",
    "امکان ثبت نظر و امتیاز پس از انجام واقعی کار",
    "فرایند داوری و رسیدگی به اختلاف",
  ];
  if (risk) {
    signals.splice(
      1,
      0,
      `سطح حساسیت این خدمت: ${riskLabelFa(risk.risk)} — احراز صلاحیت تخصصی متناسب با ریسک خدمت`
    );
  }
  return signals;
}

// ── FAQ — generated from REAL entity facts (only where it adds value) ────────
export interface FaqItem {
  q: string;
  a: string;
}

export function serviceFaq(
  s: FlatSpecialty,
  supplyCount: number,
  locationCount: number
): FaqItem[] {
  const faq: FaqItem[] = [];
  faq.push({
    q: `چطور در کاریکسو ${s.name} سفارش دهم؟`,
    a: `درخواست خود را به‌صورت رایگان ثبت کنید؛ متخصصان تأیید‌شدهٔ «${s.name}» پیشنهاد قیمت می‌دهند و شما بهترین گزینه را انتخاب می‌کنید. پرداخت تا پایان کار نزد کاریکسو نگه‌داری می‌شود.`,
  });
  if (supplyCount > 0) {
    faq.push({
      q: `چند متخصص ${s.name} در کاریکسو فعال هستند؟`,
      a: `هم‌اکنون ${faNum(
        supplyCount
      )} متخصص تأیید‌شده برای «${s.name}» در کاریکسو فعال‌اند و آمادهٔ ارائهٔ پیشنهاد برای درخواست شما هستند.`,
    });
  }
  faq.push({
    q: `آیا پرداخت برای ${s.name} امن است؟`,
    a: `بله. هزینه از طریق درگاه امن پرداخت و نزد کاریکسو نگه‌داری می‌شود و تنها پس از تأیید نهایی کار به متخصص پرداخت می‌گردد. در صورت بروز اختلاف، فرایند داوری کاریکسو رسیدگی می‌کند.`,
  });
  if (locationCount > 1) {
    faq.push({
      q: `${s.name} در چه شهرها و استان‌هایی ارائه می‌شود؟`,
      a: `این خدمت در ${faNum(
        locationCount
      )} استان با متخصص فعال ارائه می‌شود؛ در بخش «استان‌های دارای متخصص» همین صفحه می‌توانید استان خود را انتخاب کنید.`,
    });
  }
  return faq;
}

export function serviceCityFaq(
  s: FlatSpecialty,
  cityName: string,
  count: number
): FaqItem[] {
  return [
    {
      q: `چطور ${s.name} در ${cityName} پیدا کنم؟`,
      a: `در کاریکسو درخواست رایگان ثبت کنید؛ از میان ${faNum(
        count
      )} متخصص تأیید‌شدهٔ فعال در ${cityName}، پیشنهادها را دریافت و بر اساس تجربه، امتیاز و قیمت بهترین گزینه را انتخاب می‌کنید.`,
    },
    {
      q: `هزینهٔ ${s.name} در ${cityName} چقدر است؟`,
      a: `قیمت نهایی «${s.name}» در ${cityName} به جزئیات کار بستگی دارد و از طریق پیشنهاد متخصصان به شما اعلام می‌شود. کاریکسو قیمت ثابت اعلام نمی‌کند؛ شما بین پیشنهادها انتخاب می‌کنید و پرداخت تا پایان کار امن نگه‌داری می‌شود.`,
    },
    {
      q: `آیا متخصصان ${s.name} در ${cityName} تأیید‌شده‌اند؟`,
      a: `بله. همهٔ متخصصان فعال «${s.name}» در ${cityName} پیش از فعالیت در کاریکسو احراز هویت می‌شوند و متناسب با حساسیت خدمت، احراز صلاحیت تخصصی انجام می‌گیرد.`,
    },
  ];
}

export function serviceLocationFaq(
  s: FlatSpecialty,
  provinceName: string,
  count: number
): FaqItem[] {
  return [
    {
      q: `چطور ${s.name} در ${provinceName} سفارش دهم؟`,
      a: `درخواست رایگان ثبت کنید؛ از میان ${faNum(
        count
      )} متخصص تأیید‌شدهٔ فعال در ${provinceName}، پیشنهادها را دریافت و بهترین گزینه را انتخاب می‌کنید.`,
    },
    {
      q: `چند متخصص ${s.name} در ${provinceName} فعال هستند؟`,
      a: `در حال حاضر ${faNum(
        count
      )} متخصص تأیید‌شدهٔ کاریکسو برای «${s.name}» در استان ${provinceName} فعال هستند.`,
    },
    {
      q: `آیا هزینهٔ ${s.name} در ${provinceName} از قبل مشخص است؟`,
      a: `قیمت نهایی پس از بررسی درخواست شما توسط متخصصان، از طریق پیشنهادهای آن‌ها مشخص می‌شود. پرداخت تا پایان کار نزد کاریکسو نگه‌داری می‌شود تا با اطمینان کامل سفارش دهید.`,
    },
  ];
}
