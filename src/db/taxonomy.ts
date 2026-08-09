// ─── KARIXO SERVICE TAXONOMY ───────────────────────────────────────────────
// SINGLE SOURCE OF TRUTH for service categories, subcategories, specialties
// and their search metadata. Every page, form, API route and filter in the
// project derives from this file — no page may define its own list.
//
// Extensibility contract: adding a category / subcategory / specialty here
// automatically propagates to search, filters, pickers, sitemap and SEO
// pages without touching any component code.

export interface Specialty {
  /** Stable identifier, referenced by specialist profiles. */
  slug: string;
  /** Persian display name. */
  name: string;
  /** Optional English name (SEO / future i18n). */
  nameEn?: string;
  /** Extra search terms: colloquial names, common misspellings, synonyms. */
  keywords?: string[];
}

export interface Subcategory {
  slug: string;
  name: string;
  nameEn?: string;
  keywords?: string[];
  specialties: Specialty[];
}

export interface Category {
  slug: string;
  name: string;
  nameEn?: string;
  icon: string;
  /** Synonyms for the whole category (e.g. "تاسیسات" ← "تأسیسات"). */
  keywords?: string[];
  subcategories: Subcategory[];
}

/** Compact helper so the dataset below stays readable. */
const sp = (slug: string, name: string, keywords?: string[], nameEn?: string): Specialty => ({
  slug,
  name,
  keywords,
  nameEn,
});

export const CATEGORIES: Category[] = [
  // ─────────────────────────────────────────────────────────────────────
  {
    slug: "facilities",
    name: "تاسیسات",
    nameEn: "Facilities & HVAC",
    icon: "🔧",
    keywords: ["تأسیسات", "تاسیسات ساختمان", "سرمایش", "گرمایش", "HVAC"],
    subcategories: [
      {
        slug: "cooling-heating",
        name: "سرمایش و گرمایش",
        keywords: ["کولر", "بخاری", "پکیج", "شوفاژ"],
        specialties: [
          sp("ac-repair", "تعمیر کولر گازی", ["اسپلیت", "کولر گازی", "سرویس کولر"]),
          sp("ac-install", "نصب کولر گازی", ["نصب اسپلیت"]),
          sp("ac-gas-charge", "شارژ گاز کولر", ["گاز کولر", "شارژ گاز"]),
          sp("evap-cooler", "تعمیر کولر آبی", ["کولر آبی", "سرویس کولر آبی", "پوشال"]),
          sp("package-repair", "تعمیر پکیج", ["پکیج شوفاژ", "پکیج دیواری"]),
          sp("radiator", "نصب و تعمیر شوفاژ", ["رادیاتور", "شوفاژ"]),
          sp("boiler-room", "سرویس موتورخانه", ["موتورخانه", "دیگ بخار"]),
          sp("water-heater", "تعمیر آبگرمکن", ["آبگرمکن", "آبگرمکن دیواری"]),
          sp("floor-heating", "گرمایش از کف", ["کف گرم"]),
          sp("chiller", "تعمیر چیلر", ["چیلر", "فن کویل"]),
        ],
      },
      {
        slug: "plumbing",
        name: "لوله‌کشی و فاضلاب",
        keywords: ["لوله کشی", "لوله‌کش", "فاضلاب"],
        specialties: [
          sp("water-plumbing", "لوله‌کشی آب", ["لوله کشی آب سرد و گرم"]),
          sp("sewage-plumbing", "لوله‌کشی فاضلاب", ["فاضلاب"]),
          sp("gas-plumbing", "لوله‌کشی گاز", ["گازکشی", "لوله گاز"]),
          sp("drain-unblock", "رفع گرفتگی لوله", ["لوله بازکنی", "گرفتگی چاه", "تخلیه چاه"]),
          sp("leak-detection", "نشت‌یابی لوله", ["نشت یابی", "ترکیدگی لوله"]),
          sp("pump-repair", "نصب و تعمیر پمپ آب", ["پمپ آب", "کف کش"]),
          sp("faucet-repair", "تعمیر شیرآلات", ["شیر آب", "شیرآلات بهداشتی"]),
          sp("water-tank", "نصب منبع و تانکر آب", ["منبع آب", "تانکر"]),
        ],
      },
      {
        slug: "ventilation",
        name: "تهویه",
        keywords: ["تهویه مطبوع", "هواکش"],
        specialties: [
          sp("hvac-duct", "کانال‌کشی تهویه", ["کانال کولر", "داکت"]),
          sp("exhaust-fan", "نصب هواکش", ["هواکش", "فن"]),
          sp("hood-repair", "تعمیر هود آشپزخانه", ["هود"]),
        ],
      },
    ],
  },

  // ─────────────────────────────────────────────────────────────────────
  {
    slug: "building-repair",
    name: "تعمیرات و بازسازی ساختمان",
    nameEn: "Building & Renovation",
    icon: "🏗️",
    keywords: ["ساختمان", "بازسازی", "نوسازی", "بنا"],
    subcategories: [
      {
        slug: "masonry",
        name: "بنایی و سفت‌کاری",
        keywords: ["بنا", "بنایی"],
        specialties: [
          sp("bricklaying", "بنایی و دیوارچینی", ["دیوار چینی", "آجرچینی"]),
          sp("concrete", "بتن‌ریزی", ["بتن", "فونداسیون"]),
          sp("demolition", "تخریب ساختمان", ["تخریب", "خرابکاری"]),
          sp("rebar", "آرماتوربندی", ["میلگرد", "آرماتور"]),
        ],
      },
      {
        slug: "finishing",
        name: "نازک‌کاری",
        keywords: ["نازک کاری", "تکمیل"],
        specialties: [
          sp("plastering", "گچ‌کاری و گچ‌بری", ["گچ کار", "سفیدکاری", "گچبری"]),
          sp("tiling", "کاشی‌کاری و سرامیک", ["کاشی کار", "سرامیک کاری"]),
          sp("painting", "نقاشی ساختمان", ["نقاش ساختمان", "رنگ آمیزی", "رنگ کاری"]),
          sp("drywall", "کناف و سقف کاذب", ["کناف کار", "سقف کاذب"]),
          sp("stonework", "سنگ‌کاری", ["سنگ کار", "سنگ نما"]),
          sp("flooring", "کف‌سازی و پارکت", ["پارکت", "لمینت", "کفپوش"]),
        ],
      },
      {
        slug: "waterproofing",
        name: "عایق‌کاری و ایزولاسیون",
        keywords: ["عایق", "ایزوگام", "نم"],
        specialties: [
          sp("isogam", "ایزوگام پشت‌بام", ["ایزوگام", "قیرگونی"]),
          sp("nano-coating", "نانو عایق و آب‌بندی", ["آب بندی", "نانو"]),
          sp("thermal-insulation", "عایق حرارتی و صوتی", ["عایق صدا", "عایق حرارت"]),
        ],
      },
      {
        slug: "facade",
        name: "نما و محوطه",
        keywords: ["نما", "نماکار"],
        specialties: [
          sp("facade-work", "نماسازی ساختمان", ["نماکاری", "نما رومی"]),
          sp("facade-wash", "نماشویی", ["شستشوی نما"]),
          sp("roof-repair", "تعمیر سقف و آبچکان", ["ناودان", "آبچکان"]),
        ],
      },
      {
        slug: "renovation",
        name: "بازسازی",
        keywords: ["بازسازی", "نوسازی"],
        specialties: [
          sp("full-renovation", "بازسازی کامل ساختمان", ["بازسازی منزل", "نوسازی"]),
          sp("kitchen-renovation", "بازسازی آشپزخانه", ["اپن", "بازسازی آشپزخانه"]),
          sp("bathroom-renovation", "بازسازی سرویس بهداشتی", ["حمام", "دستشویی"]),
        ],
      },
    ],
  },

  // ─────────────────────────────────────────────────────────────────────
  {
    slug: "home-electronics",
    name: "برق و لوازم خانگی",
    nameEn: "Electrical & Home Appliances",
    icon: "🔌",
    keywords: ["برق", "برقکار", "لوازم خانگی"],
    subcategories: [
      {
        slug: "electrical",
        name: "برق‌کاری ساختمان",
        keywords: ["برقکار", "سیم کشی"],
        specialties: [
          sp("house-wiring", "سیم‌کشی ساختمان", ["سیم کشی برق", "برق کشی"]),
          sp("switch-socket", "نصب کلید و پریز", ["پریز", "کلید برق"]),
          sp("lighting-install", "نصب لوستر و روشنایی", ["لوستر", "چراغ", "هالوژن"]),
          sp("electrical-fault", "رفع اتصالی برق", ["اتصالی", "قطعی برق"]),
          sp("elevator-repair", "تعمیر آسانسور", ["آسانسور"]),
          sp("intercom", "نصب آیفون تصویری", ["آیفون", "دربازکن"]),
        ],
      },
      {
        slug: "appliance-repair",
        name: "تعمیر لوازم خانگی",
        keywords: ["تعمیرکار لوازم خانگی"],
        specialties: [
          sp("fridge-repair", "تعمیر یخچال و فریزر", ["یخچال", "فریزر", "ساید بای ساید"]),
          sp("washer-repair", "تعمیر ماشین لباسشویی", ["لباسشویی"]),
          sp("dishwasher-repair", "تعمیر ماشین ظرفشویی", ["ظرفشویی"]),
          sp("tv-repair", "تعمیر تلویزیون", ["تلویزیون", "ال سی دی", "ال ای دی"]),
          sp("microwave-repair", "تعمیر مایکروویو و اجاق گاز", ["مایکروفر", "اجاق گاز", "فر"]),
          sp("vacuum-repair", "تعمیر جاروبرقی", ["جاروبرقی"]),
          sp("small-appliance", "تعمیر لوازم برقی کوچک", ["چرخ گوشت", "آبمیوه گیری", "توستر"]),
        ],
      },
    ],
  },

  // ─────────────────────────────────────────────────────────────────────
  {
    slug: "cleaning",
    name: "نظافت و خدمات منزل",
    nameEn: "Cleaning & Housekeeping",
    icon: "🧹",
    keywords: ["نظافت", "نظافتچی", "خدمتکار", "تمیزکاری"],
    subcategories: [
      {
        slug: "general-cleaning",
        name: "نظافت عمومی",
        keywords: ["نظافت منزل", "نظافت"],
        specialties: [
          sp("home-cleaning", "نظافت منزل", ["نظافت خانه", "نظافتچی منزل"]),
          sp("office-cleaning", "نظافت اداری و شرکتی", ["نظافت شرکت", "نظافت اداره"]),
          sp("stairwell-cleaning", "نظافت راه‌پله و مشاعات", ["راه پله", "مشاعات"]),
          sp("post-construction", "نظافت پس از ساخت‌وساز", ["نظافت بعد بنایی"]),
          sp("window-cleaning", "شیشه‌شویی", ["شیشه شور", "نظافت شیشه"]),
        ],
      },
      {
        slug: "deep-cleaning",
        name: "شستشوی تخصصی",
        keywords: ["قالیشویی", "مبل شویی"],
        specialties: [
          sp("carpet-wash", "قالیشویی و موکت‌شویی", ["قالی شویی", "فرش شویی", "موکت شویی"]),
          sp("sofa-wash", "مبل‌شویی", ["مبل شویی", "شستشوی مبل"]),
          sp("dry-cleaning", "خشکشویی", ["خشکشویی لباس"]),
          sp("mattress-wash", "شستشوی تشک", ["تشک شویی"]),
          sp("curtain-wash", "شستشوی پرده", ["پرده شویی"]),
        ],
      },
      {
        slug: "pest-control",
        name: "سمپاشی و ضدعفونی",
        keywords: ["سمپاشی", "حشرات", "ضدعفونی"],
        specialties: [
          sp("pest-spray", "سمپاشی حشرات", ["سوسک", "مورچه", "ساس", "سمپاشی"]),
          sp("rodent-control", "دفع موش و جوندگان", ["موش", "جوندگان"]),
          sp("disinfection", "ضدعفونی و گندزدایی", ["ضد عفونی", "گندزدایی"]),
        ],
      },
      {
        slug: "household-staff",
        name: "نیروی خدماتی",
        keywords: ["خدمتکار", "پذیرایی"],
        specialties: [
          sp("housekeeper", "خدمتکار منزل", ["خدمتکار", "کارگر منزل"]),
          sp("catering-staff", "نیروی پذیرایی", ["گارسون", "پذیرایی"]),
          sp("building-caretaker", "سرایدار ساختمان", ["سرایدار"]),
        ],
      },
    ],
  },

  // ─────────────────────────────────────────────────────────────────────
  {
    slug: "transport",
    name: "حمل و نقل و باربری",
    nameEn: "Moving & Logistics",
    icon: "🚚",
    keywords: ["باربری", "اتوبار", "حمل بار", "اسباب کشی"],
    subcategories: [
      {
        slug: "moving",
        name: "اسباب‌کشی",
        keywords: ["اسباب کشی", "جابجایی"],
        specialties: [
          sp("home-moving", "اسباب‌کشی منزل", ["اسباب کشی", "حمل اثاثیه"]),
          sp("office-moving", "جابجایی لوازم اداری", ["اسباب کشی اداری"]),
          sp("packing", "بسته‌بندی اثاثیه", ["بسته بندی", "کارتن"]),
          sp("heavy-moving", "حمل لوازم سنگین", ["پیانو", "گاوصندوق"]),
        ],
      },
      {
        slug: "freight",
        name: "حمل بار",
        keywords: ["حمل بار", "بار"],
        specialties: [
          sp("pickup-truck", "وانت‌بار", ["وانت", "نیسان"]),
          sp("intercity-freight", "باربری بین‌شهری", ["باربری شهرستان", "تریلی"]),
          sp("courier", "پیک موتوری", ["پیک", "موتور", "ارسال فوری"]),
          sp("debris-removal", "حمل نخاله ساختمانی", ["نخاله", "خاور"]),
        ],
      },
    ],
  },

  // ─────────────────────────────────────────────────────────────────────
  {
    slug: "auto",
    name: "خودرو و موتورسیکلت",
    nameEn: "Automotive",
    icon: "🚗",
    keywords: ["ماشین", "خودرو", "مکانیکی", "اتومبیل"],
    subcategories: [
      {
        slug: "mechanical",
        name: "مکانیکی",
        keywords: ["مکانیک"],
        specialties: [
          sp("mobile-mechanic", "مکانیک سیار", ["مکانیک سیار", "امداد مکانیکی"]),
          sp("engine-repair", "تعمیر موتور خودرو", ["موتور", "تعمیرات موتور"]),
          sp("gearbox", "تعمیر گیربکس", ["گیربکس", "دنده"]),
          sp("suspension", "جلوبندی و تنظیم فرمان", ["جلوبندی", "میزان فرمان"]),
          sp("oil-change", "تعویض روغن و فیلتر", ["تعویض روغن", "فیلتر"]),
          sp("diagnostics", "دیاگ و عیب‌یابی", ["دیاگ", "عیب یابی"]),
        ],
      },
      {
        slug: "body-paint",
        name: "صافکاری و رنگ",
        keywords: ["صافکاری", "نقاشی خودرو"],
        specialties: [
          sp("dent-repair", "صافکاری", ["صافکار", "بدنه"]),
          sp("car-painting", "نقاشی خودرو", ["رنگ خودرو", "رنگ کاری ماشین"]),
          sp("pdr", "صافکاری بدون رنگ (PDR)", ["پی دی آر", "مکش"]),
        ],
      },
      {
        slug: "auto-electrical",
        name: "برق و باتری",
        keywords: ["برق خودرو", "باتری"],
        specialties: [
          sp("auto-electric", "برق‌کاری خودرو", ["برقکار خودرو", "سیم کشی خودرو"]),
          sp("battery-service", "باتری‌سازی و امداد باتری", ["باتری", "باطری"]),
          sp("car-audio", "نصب سیستم صوتی خودرو", ["ضبط", "باند", "سیستم صوتی"]),
        ],
      },
      {
        slug: "auto-services",
        name: "خدمات جانبی خودرو",
        keywords: ["کارواش", "لاستیک"],
        specialties: [
          sp("car-wash", "کارواش سیار", ["کارواش", "شستشوی خودرو"]),
          sp("tire-service", "تعویض و بالانس لاستیک", ["لاستیک", "پنچرگیری", "بالانس"]),
          sp("towing", "امداد خودرو و یدک‌کش", ["یدک کش", "امداد خودرو", "خودروبر"]),
          sp("car-detailing", "پولیش و صفرشویی", ["پولیش", "دیتیلینگ", "سرامیک بدنه"]),
        ],
      },
      {
        slug: "motorcycle",
        name: "موتورسیکلت",
        keywords: ["موتور", "موتورسیکلت"],
        specialties: [
          sp("motorcycle-repair", "تعمیر موتورسیکلت", ["تعمیر موتور", "مکانیک موتور"]),
        ],
      },
    ],
  },

  // ─────────────────────────────────────────────────────────────────────
  {
    slug: "digital",
    name: "دیجیتال و فناوری اطلاعات",
    nameEn: "Digital & IT",
    icon: "💻",
    keywords: ["کامپیوتر", "آی تی", "IT", "نرم افزار"],
    subcategories: [
      {
        slug: "device-repair",
        name: "تعمیر دستگاه",
        keywords: ["تعمیر موبایل", "تعمیر لپ تاپ"],
        specialties: [
          sp("mobile-repair", "تعمیر موبایل و تبلت", ["تعمیر موبایل", "تعمیر گوشی", "تبلت"]),
          sp("laptop-repair", "تعمیر لپ‌تاپ و کامپیوتر", ["تعمیر لپ تاپ", "تعمیر کامپیوتر", "پی سی"]),
          sp("printer-repair", "تعمیر پرینتر و اسکنر", ["پرینتر", "چاپگر", "اسکنر"]),
          sp("data-recovery", "بازیابی اطلاعات", ["ریکاوری", "بازیابی هارد"]),
          sp("console-repair", "تعمیر کنسول بازی", ["پلی استیشن", "ایکس باکس"]),
        ],
      },
      {
        slug: "software-dev",
        name: "توسعه نرم‌افزار",
        keywords: ["برنامه نویسی", "توسعه"],
        specialties: [
          sp("web-design", "طراحی سایت", ["طراحی وب", "وردپرس", "سایت"]),
          sp("app-dev", "برنامه‌نویسی اپلیکیشن", ["اپلیکیشن", "اندروید", "iOS"]),
          sp("backend-dev", "برنامه‌نویسی بک‌اند", ["بک اند", "API"]),
          sp("ui-ux", "طراحی رابط کاربری UI/UX", ["یو آی", "یو ایکس", "فیگما"]),
          sp("bot-dev", "ساخت ربات تلگرام و واتساپ", ["ربات", "بات"]),
        ],
      },
      {
        slug: "digital-marketing",
        name: "دیجیتال مارکتینگ",
        keywords: ["مارکتینگ", "تبلیغات آنلاین"],
        specialties: [
          sp("seo", "سئو و بهینه‌سازی", ["سئو", "SEO", "بهینه سازی گوگل"]),
          sp("content-creation", "تولید محتوا", ["محتوا", "کپی رایتینگ"]),
          sp("social-media", "مدیریت شبکه‌های اجتماعی", ["اینستاگرام", "ادمین پیج"]),
          sp("google-ads", "تبلیغات گوگل و آنلاین", ["گوگل ادز", "تبلیغات کلیکی"]),
        ],
      },
      {
        slug: "it-support",
        name: "پشتیبانی شبکه",
        keywords: ["شبکه", "سرور"],
        specialties: [
          sp("network-setup", "راه‌اندازی شبکه", ["شبکه", "پسیو", "اکتیو"]),
          sp("server-admin", "مدیریت سرور و هاست", ["سرور", "هاست", "لینوکس"]),
          sp("os-install", "نصب ویندوز و نرم‌افزار", ["نصب ویندوز", "نرم افزار"]),
          sp("smart-home", "نصب خانه هوشمند", ["خانه هوشمند", "هوشمند سازی"]),
        ],
      },
    ],
  },

  // ─────────────────────────────────────────────────────────────────────
  {
    slug: "beauty",
    name: "زیبایی و آرایش",
    nameEn: "Beauty & Grooming",
    icon: "✨",
    keywords: ["آرایشگاه", "سالن زیبایی", "زیبایی"],
    subcategories: [
      {
        slug: "hair",
        name: "خدمات مو",
        keywords: ["مو", "آرایشگر"],
        specialties: [
          sp("womens-hair", "آرایشگری زنانه", ["آرایشگر زنانه", "سالن زنانه"]),
          sp("mens-barber", "پیرایش مردانه", ["آرایشگر مردانه", "سلمانی", "پیرایشگر"]),
          sp("hair-color", "رنگ و مش مو", ["رنگ مو", "مش", "لایت", "بالیاژ", "آمبره"]),
          sp("keratin", "کراتینه و احیای مو", ["کراتین", "بوتاکس مو", "پروتئین تراپی"]),
          sp("hair-extension", "اکستنشن مو", ["اکستنشن"]),
          sp("bridal-hair", "شینیون عروس", ["شینیون", "بافت مو"]),
        ],
      },
      {
        slug: "skin",
        name: "پوست و مراقبت",
        keywords: ["پوست", "فیشیال"],
        specialties: [
          sp("facial", "پاکسازی و فیشیال پوست", ["پاکسازی پوست", "فیشیال", "میکرودرم"]),
          sp("laser-hair", "لیزر موهای زائد", ["لیزر", "موهای زائد"]),
          sp("epilation", "اپیلاسیون و وکس", ["اپیلاسیون", "وکس", "موم"]),
          sp("skin-rejuvenation", "جوانسازی پوست", ["مزوتراپی", "هایفو", "جوانسازی"]),
        ],
      },
      {
        slug: "makeup-nails",
        name: "میکاپ و ناخن",
        keywords: ["میکاپ", "ناخن"],
        specialties: [
          sp("bridal-makeup", "میکاپ عروس", ["میکاپ عروس", "گریم عروس"]),
          sp("party-makeup", "میکاپ مجلسی", ["میکاپ", "گریم"]),
          sp("nail-art", "کاشت و طراحی ناخن", ["کاشت ناخن", "ناخن کار", "ژلیش", "مانیکور"]),
          sp("lash-brow", "کاشت مژه و ابرو", ["کاشت مژه", "لیفت مژه", "میکروبلیدینگ", "تاتو ابرو"]),
        ],
      },
      {
        slug: "massage",
        name: "ماساژ",
        keywords: ["ماساژ", "ماساژور"],
        specialties: [
          sp("relax-massage", "ماساژ ریلکسی", ["ماساژ ریلکسی", "ماساژ سوئدی"]),
          sp("therapeutic-massage", "ماساژ درمانی", ["ماساژ درمانی", "ماساژ تخصصی"]),
        ],
      },
    ],
  },

  // ─────────────────────────────────────────────────────────────────────
  {
    slug: "education",
    name: "آموزش و تدریس",
    nameEn: "Education & Tutoring",
    icon: "📚",
    keywords: ["معلم", "مدرس", "تدریس", "کلاس", "آموزشگاه"],
    subcategories: [
      {
        slug: "academic",
        name: "دروس مدرسه و کنکور",
        keywords: ["کنکور", "مدرسه"],
        specialties: [
          sp("math-tutor", "تدریس ریاضی", ["ریاضی", "حسابان", "هندسه"]),
          sp("physics-tutor", "تدریس فیزیک", ["فیزیک"]),
          sp("chemistry-tutor", "تدریس شیمی", ["شیمی"]),
          sp("biology-tutor", "تدریس زیست‌شناسی", ["زیست", "زیست شناسی"]),
          sp("literature-tutor", "تدریس ادبیات و عربی", ["ادبیات", "عربی", "دینی"]),
          sp("elementary-tutor", "معلم خصوصی ابتدایی", ["ابتدایی", "دبستان"]),
          sp("konkur-counseling", "مشاوره کنکور و انتخاب رشته", ["مشاوره کنکور", "انتخاب رشته"]),
        ],
      },
      {
        slug: "languages",
        name: "زبان‌های خارجی",
        keywords: ["زبان", "مکالمه"],
        specialties: [
          sp("english-tutor", "تدریس زبان انگلیسی", ["انگلیسی", "مکالمه انگلیسی"]),
          sp("ielts-toefl", "آمادگی آیلتس و تافل", ["آیلتس", "تافل", "IELTS", "TOEFL"]),
          sp("german-tutor", "تدریس زبان آلمانی", ["آلمانی"]),
          sp("french-tutor", "تدریس زبان فرانسه", ["فرانسه", "فرانسوی"]),
          sp("turkish-tutor", "تدریس زبان ترکی استانبولی", ["ترکی", "استانبولی"]),
          sp("arabic-tutor", "تدریس زبان عربی", ["عربی مکالمه"]),
        ],
      },
      {
        slug: "arts-skills",
        name: "هنر و مهارت",
        keywords: ["هنر", "مهارت"],
        specialties: [
          sp("music-tutor", "آموزش موسیقی", ["پیانو", "گیتار", "ویولن", "سنتور", "تار", "سه تار", "دف"]),
          sp("painting-tutor", "آموزش نقاشی و طراحی", ["نقاشی", "طراحی", "خوشنویسی"]),
          sp("cooking-class", "آموزش آشپزی و شیرینی‌پزی", ["آشپزی", "شیرینی پزی", "قنادی"]),
          sp("sewing-class", "آموزش خیاطی", ["خیاطی", "طراحی لباس"]),
          sp("driving-instructor", "آموزش رانندگی", ["رانندگی", "آموزشگاه رانندگی"]),
        ],
      },
      {
        slug: "professional-training",
        name: "آموزش تخصصی و شغلی",
        keywords: ["آموزش حرفه ای"],
        specialties: [
          sp("programming-class", "آموزش برنامه‌نویسی", ["پایتون", "جاوا", "برنامه نویسی"]),
          sp("graphic-class", "آموزش نرم‌افزارهای گرافیک", ["فتوشاپ", "ایلاستریتور", "پریمیر"]),
          sp("accounting-class", "آموزش حسابداری", ["حسابداری", "سپیدار", "هلو", "اکسل"]),
          sp("business-class", "آموزش بورس و بازارهای مالی", ["بورس", "فارکس", "ارز دیجیتال"]),
        ],
      },
    ],
  },

  // ─────────────────────────────────────────────────────────────────────
  {
    slug: "health-care",
    name: "سلامت و مراقبت",
    nameEn: "Health & Care",
    icon: "🩺",
    keywords: ["پرستار", "درمان", "سلامت", "پزشکی"],
    subcategories: [
      {
        slug: "home-nursing",
        name: "پرستاری در منزل",
        keywords: ["پرستار", "مراقب"],
        specialties: [
          sp("elderly-care", "پرستاری سالمند", ["پرستار سالمند", "مراقب سالمند", "نگهداری سالمند"]),
          sp("patient-care", "پرستاری بیمار", ["پرستار بیمار", "همراه بیمار"]),
          sp("child-care", "نگهداری کودک", ["پرستار کودک", "پرستار بچه", "نگهداری بچه"]),
          sp("newborn-care", "مراقبت از نوزاد", ["پرستار نوزاد", "مادریار"]),
        ],
      },
      {
        slug: "medical-home",
        name: "خدمات پزشکی در منزل",
        keywords: ["پزشک در منزل", "ویزیت"],
        specialties: [
          sp("home-doctor", "ویزیت پزشک در منزل", ["پزشک در منزل", "دکتر در منزل"]),
          sp("injection", "تزریقات و سرم‌تراپی", ["تزریقات", "سرم", "آمپول"]),
          sp("wound-care", "پانسمان و مراقبت زخم", ["پانسمان", "زخم بستر"]),
          sp("home-sampling", "نمونه‌گیری آزمایش در منزل", ["آزمایش در منزل", "نمونه گیری"]),
        ],
      },
      {
        slug: "rehabilitation",
        name: "توانبخشی",
        keywords: ["توانبخشی", "درمان"],
        specialties: [
          sp("physiotherapy", "فیزیوتراپی در منزل", ["فیزیوتراپی", "فیزیوتراپ"]),
          sp("speech-therapy", "گفتاردرمانی", ["گفتار درمانی"]),
          sp("occupational-therapy", "کاردرمانی", ["کار درمانی"]),
        ],
      },
    ],
  },

  // ─────────────────────────────────────────────────────────────────────
  {
    slug: "professional-services",
    name: "خدمات تخصصی و مشاوره",
    nameEn: "Professional Services",
    icon: "⚖️",
    keywords: ["مشاوره", "وکیل", "حسابدار", "خدمات حرفه ای"],
    subcategories: [
      {
        slug: "legal",
        name: "حقوقی و وکالت",
        keywords: ["وکیل", "حقوقی", "دادگستری"],
        specialties: [
          sp("family-lawyer", "وکیل خانواده", ["طلاق", "مهریه", "حضانت", "نفقه"]),
          sp("property-lawyer", "وکیل ملکی", ["ملکی", "خلع ید", "سرقفلی"]),
          sp("criminal-lawyer", "وکیل کیفری", ["کیفری", "چک برگشتی", "کلاهبرداری"]),
          sp("labor-lawyer", "وکیل اداره کار", ["اداره کار", "بیمه بیکاری"]),
          sp("contract-drafting", "تنظیم قرارداد", ["قرارداد", "مبایعه نامه", "اجاره نامه"]),
        ],
      },
      {
        slug: "financial",
        name: "مالی و حسابداری",
        keywords: ["حسابدار", "مالیات"],
        specialties: [
          sp("accounting", "خدمات حسابداری", ["حسابدار", "دفترداری"]),
          sp("tax-consulting", "مشاوره مالیاتی", ["مالیات", "اظهارنامه مالیاتی"]),
          sp("company-registration", "ثبت شرکت و برند", ["ثبت شرکت", "ثبت برند", "علامت تجاری"]),
          sp("audit", "حسابرسی", ["حسابرس", "حسابرسی مالی"]),
        ],
      },
      {
        slug: "business",
        name: "کسب‌وکار و بازاریابی",
        keywords: ["کسب و کار", "بیزینس"],
        specialties: [
          sp("business-plan", "تدوین طرح کسب‌وکار", ["بیزینس پلن", "طرح توجیهی"]),
          sp("marketing-consulting", "مشاوره بازاریابی و برندینگ", ["بازاریابی", "برندینگ"]),
          sp("startup-consulting", "مشاوره استارتاپ", ["استارتاپ"]),
        ],
      },
      {
        slug: "insurance-realestate",
        name: "بیمه و املاک",
        keywords: ["بیمه", "املاک"],
        specialties: [
          sp("insurance-agent", "مشاوره و صدور بیمه", ["بیمه شخص ثالث", "بیمه عمر", "بیمه تکمیلی"]),
          sp("real-estate-agent", "مشاوره املاک", ["املاک", "خرید و فروش ملک", "رهن و اجاره"]),
          sp("property-appraisal", "کارشناسی و ارزیابی ملک", ["ارزیابی ملک", "کارشناس رسمی"]),
        ],
      },
      {
        slug: "translation-admin",
        name: "ترجمه و امور اداری",
        keywords: ["ترجمه", "اداری"],
        specialties: [
          sp("official-translation", "ترجمه رسمی مدارک", ["دارالترجمه", "ترجمه رسمی"]),
          sp("text-translation", "ترجمه متون تخصصی", ["مترجم", "ترجمه مقاله"]),
          sp("immigration-consulting", "مشاوره مهاجرت", ["مهاجرت", "ویزا", "اقامت"]),
          sp("typing-service", "تایپ و صفحه‌آرایی", ["تایپیست", "تایپ", "صفحه آرایی"]),
        ],
      },
    ],
  },

  // ─────────────────────────────────────────────────────────────────────
  {
    slug: "events",
    name: "مجالس و تشریفات",
    nameEn: "Events & Catering",
    icon: "🎉",
    keywords: ["مجلس", "مراسم", "جشن", "عروسی", "تشریفات"],
    subcategories: [
      {
        slug: "event-planning",
        name: "برگزاری مراسم",
        keywords: ["تشریفات", "برگزاری"],
        specialties: [
          sp("wedding-planner", "تشریفات عروسی", ["تشریفات", "مجری عروسی"]),
          sp("birthday-decor", "تزیین تولد", ["تولد", "بادکنک آرایی", "تم تولد"]),
          sp("flower-decor", "گل‌آرایی مراسم", ["گل آرایی", "گل فروشی", "ماشین عروس"]),
          sp("event-rental", "اجاره تجهیزات مراسم", ["اجاره ظروف", "میز و صندلی", "چادر"]),
        ],
      },
      {
        slug: "catering",
        name: "پذیرایی و غذا",
        keywords: ["کترینگ", "غذا", "پذیرایی"],
        specialties: [
          sp("catering-service", "کترینگ مراسم", ["کترینگ", "غذای مجلسی"]),
          sp("private-chef", "آشپز در منزل", ["آشپز", "سرآشپز"]),
          sp("cake-design", "کیک و شیرینی سفارشی", ["کیک تولد", "شیرینی", "فینگر فود"]),
          sp("barista-service", "باریستا و کافی‌بار", ["باریستا", "کافی بار", "قهوه"]),
        ],
      },
      {
        slug: "entertainment",
        name: "موسیقی و سرگرمی",
        keywords: ["موسیقی", "دی جی"],
        specialties: [
          sp("live-music", "گروه موسیقی زنده", ["موسیقی زنده", "نوازنده", "بند"]),
          sp("dj-service", "دی‌جی مراسم", ["دی جی", "DJ"]),
          sp("sound-lighting", "صدابرداری و نورپردازی", ["نورپردازی", "سیستم صوتی", "باند"]),
        ],
      },
    ],
  },

  // ─────────────────────────────────────────────────────────────────────
  {
    slug: "photography",
    name: "عکاسی و فیلمبرداری",
    nameEn: "Photography & Video",
    icon: "📸",
    keywords: ["عکاس", "فیلمبردار", "آتلیه", "تصویربرداری"],
    subcategories: [
      {
        slug: "event-photography",
        name: "عکاسی مراسم",
        keywords: ["عکاسی مراسم"],
        specialties: [
          sp("wedding-photography", "عکاسی عروسی", ["عکاس عروسی", "آتلیه عروس"]),
          sp("event-videography", "فیلمبرداری مراسم", ["فیلمبردار", "فیلمبرداری عروسی"]),
          sp("birthday-photography", "عکاسی تولد و جشن", ["عکاسی تولد"]),
        ],
      },
      {
        slug: "studio-photography",
        name: "عکاسی استودیویی",
        keywords: ["آتلیه", "استودیو"],
        specialties: [
          sp("portrait-photography", "عکاسی پرتره", ["پرتره", "عکس پروفایل"]),
          sp("child-photography", "عکاسی کودک و نوزاد", ["عکاسی کودک", "نوزاد", "بارداری"]),
          sp("studio-rental", "اجاره آتلیه", ["اجاره استودیو"]),
        ],
      },
      {
        slug: "commercial-photography",
        name: "عکاسی تجاری",
        keywords: ["تبلیغاتی", "صنعتی"],
        specialties: [
          sp("product-photography", "عکاسی محصول", ["عکاسی محصول", "عکس کاتالوگ"]),
          sp("industrial-photography", "عکاسی صنعتی", ["عکاسی صنعتی", "کارخانه"]),
          sp("aerial-photography", "عکاسی هوایی با پهپاد", ["هلی شات", "پهپاد", "درون"]),
          sp("video-editing", "تدوین فیلم و کلیپ", ["تدوین", "میکس", "کلیپ"]),
        ],
      },
    ],
  },

  // ─────────────────────────────────────────────────────────────────────
  {
    slug: "carpentry",
    name: "نجاری و دکوراسیون",
    nameEn: "Carpentry & Interior",
    icon: "🪚",
    keywords: ["نجار", "چوب", "دکوراسیون", "کابینت"],
    subcategories: [
      {
        slug: "woodwork",
        name: "نجاری",
        keywords: ["نجار", "درودگر"],
        specialties: [
          sp("cabinet-making", "ساخت کابینت آشپزخانه", ["کابینت", "کابینت ساز", "ام دی اف"]),
          sp("wardrobe", "ساخت کمد دیواری", ["کمد دیواری", "کمد لباس"]),
          sp("furniture-repair", "تعمیر مبلمان چوبی", ["تعمیر مبل", "مبل چوبی"]),
          sp("custom-furniture", "ساخت مبلمان سفارشی", ["میز", "صندلی", "سفارشی"]),
          sp("wooden-door", "ساخت درب چوبی", ["درب چوبی", "در ضد سرقت"]),
        ],
      },
      {
        slug: "interior-decor",
        name: "دکوراسیون داخلی",
        keywords: ["دکوراسیون", "طراحی داخلی"],
        specialties: [
          sp("interior-design", "طراحی دکوراسیون داخلی", ["طراح داخلی", "دکوراسیون داخلی"]),
          sp("wallpaper", "نصب کاغذ دیواری", ["کاغذ دیواری", "پوستر دیواری"]),
          sp("curtain-install", "پرده‌دوزی و نصب پرده", ["پرده", "پرده دوزی", "پرده سرا"]),
          sp("lighting-design", "طراحی نورپردازی داخلی", ["نورپردازی", "نور مخفی"]),
        ],
      },
      {
        slug: "metalwork",
        name: "فلزکاری و جوشکاری",
        keywords: ["جوشکار", "آهنگر", "فلز"],
        specialties: [
          sp("welding", "جوشکاری", ["جوشکار", "جوش"]),
          sp("metal-door", "ساخت درب و پنجره فلزی", ["درب فلزی", "پنجره آهنی"]),
          sp("railing", "ساخت نرده و حفاظ", ["نرده", "حفاظ", "فنس"]),
          sp("upvc-window", "نصب درب و پنجره دوجداره", ["دوجداره", "یو پی وی سی", "UPVC"]),
        ],
      },
    ],
  },

  // ─────────────────────────────────────────────────────────────────────
  {
    slug: "gardening",
    name: "باغبانی و فضای سبز",
    nameEn: "Gardening & Landscaping",
    icon: "🌳",
    keywords: ["باغبان", "فضای سبز", "باغ", "گیاه"],
    subcategories: [
      {
        slug: "landscaping",
        name: "طراحی و اجرای فضای سبز",
        keywords: ["محوطه سازی"],
        specialties: [
          sp("garden-design", "طراحی فضای سبز", ["طراحی باغ", "لنداسکیپ"]),
          sp("roof-garden", "روف گاردن و تراس سبز", ["روف گاردن", "بام سبز", "دیوار سبز"]),
          sp("lawn-service", "چمن‌کاری و نگهداری چمن", ["چمن", "چمن زنی", "چمن مصنوعی"]),
          sp("irrigation", "آبیاری قطره‌ای و اتوماتیک", ["آبیاری قطره ای", "سیستم آبیاری"]),
        ],
      },
      {
        slug: "plant-care",
        name: "نگهداری گیاهان",
        keywords: ["نگهداری گیاه"],
        specialties: [
          sp("tree-pruning", "هرس درختان", ["هرس", "قطع درخت"]),
          sp("plant-planting", "کاشت گل و درخت", ["کاشت گل", "نهال", "درختکاری"]),
          sp("garden-maintenance", "نگهداری باغ و ویلا", ["باغبان ویلا", "نگهداری باغ"]),
          sp("plant-spraying", "سمپاشی گیاهان", ["سمپاشی درخت", "آفت گیاه"]),
        ],
      },
    ],
  },

  // ─────────────────────────────────────────────────────────────────────
  {
    slug: "security",
    name: "امنیت و حفاظت",
    nameEn: "Security & Safety",
    icon: "🛡️",
    keywords: ["امنیت", "حفاظت", "دوربین", "نگهبان"],
    subcategories: [
      {
        slug: "surveillance",
        name: "نظارت تصویری",
        keywords: ["دوربین مداربسته"],
        specialties: [
          sp("cctv-install", "نصب دوربین مداربسته", ["دوربین مداربسته", "دوربین امنیتی", "CCTV"]),
          sp("alarm-system", "نصب دزدگیر اماکن", ["دزدگیر", "سیستم اعلام سرقت"]),
          sp("access-control", "کنترل تردد و اکسس کنترل", ["اکسس کنترل", "کارتخوان تردد"]),
        ],
      },
      {
        slug: "locksmith",
        name: "قفل و کلید",
        keywords: ["قفل ساز", "کلیدساز"],
        specialties: [
          sp("locksmith-service", "کلیدسازی و قفل‌سازی سیار", ["کلیدساز", "قفل ساز", "بازکردن قفل"]),
          sp("safe-service", "نصب و بازگشایی گاوصندوق", ["گاوصندوق", "صندوق امانات"]),
        ],
      },
      {
        slug: "guard",
        name: "نگهبانی",
        keywords: ["نگهبان", "حراست"],
        specialties: [
          sp("security-guard", "خدمات نگهبانی و حراست", ["نگهبان", "حراست", "بادیگارد"]),
        ],
      },
    ],
  },

  // ─────────────────────────────────────────────────────────────────────
  {
    slug: "design-art",
    name: "طراحی و هنرهای تجسمی",
    nameEn: "Design & Visual Arts",
    icon: "🎨",
    keywords: ["گرافیک", "طراحی", "هنر", "تبلیغات"],
    subcategories: [
      {
        slug: "graphic-design",
        name: "طراحی گرافیک",
        keywords: ["گرافیست"],
        specialties: [
          sp("logo-design", "طراحی لوگو و هویت بصری", ["لوگو", "برندبوک", "هویت بصری"]),
          sp("print-design", "طراحی بنر و کاتالوگ", ["بنر", "کاتالوگ", "بروشور", "کارت ویزیت"]),
          sp("packaging-design", "طراحی بسته‌بندی", ["بسته بندی", "پکیجینگ"]),
          sp("motion-graphic", "موشن گرافیک و تیزر", ["موشن گرافیک", "تیزر تبلیغاتی"]),
        ],
      },
      {
        slug: "fine-arts",
        name: "هنرهای دستی",
        keywords: ["هنر دستی"],
        specialties: [
          sp("painting-art", "نقاشی و تابلوسازی", ["نقاش", "تابلو", "نقاشی دیواری"]),
          sp("calligraphy", "خوشنویسی", ["خطاطی", "خوشنویس"]),
          sp("handicraft", "صنایع دستی", ["صنایع دستی", "دست سازه"]),
        ],
      },
      {
        slug: "3d-arch",
        name: "طراحی سه‌بعدی و معماری",
        keywords: ["سه بعدی", "معماری"],
        specialties: [
          sp("3d-modeling", "مدل‌سازی و رندر سه‌بعدی", ["رندر", "تری دی مکس", "3D"]),
          sp("architectural-design", "طراحی معماری و نقشه‌کشی", ["نقشه کشی", "معمار", "اتوکد"]),
        ],
      },
    ],
  },

  // ─────────────────────────────────────────────────────────────────────
  {
    slug: "fitness",
    name: "ورزش و تناسب اندام",
    nameEn: "Sports & Fitness",
    icon: "💪",
    keywords: ["ورزش", "مربی", "باشگاه", "تناسب اندام"],
    subcategories: [
      {
        slug: "personal-training",
        name: "مربی شخصی",
        keywords: ["مربی خصوصی"],
        specialties: [
          sp("bodybuilding-coach", "مربی بدنسازی", ["بدنسازی", "فیتنس", "پرورش اندام"]),
          sp("yoga-instructor", "مربی یوگا و پیلاتس", ["یوگا", "پیلاتس"]),
          sp("swim-instructor", "مربی شنا", ["شنا", "آموزش شنا"]),
          sp("martial-arts", "مربی هنرهای رزمی", ["رزمی", "بوکس", "تکواندو", "کاراته", "دفاع شخصی"]),
        ],
      },
      {
        slug: "nutrition",
        name: "تغذیه ورزشی",
        keywords: ["رژیم", "تغذیه"],
        specialties: [
          sp("diet-planning", "برنامه رژیم غذایی", ["رژیم لاغری", "برنامه غذایی", "کارشناس تغذیه"]),
        ],
      },
    ],
  },

  // ─────────────────────────────────────────────────────────────────────
  {
    slug: "pet-care",
    name: "حیوانات خانگی",
    nameEn: "Pet Care",
    icon: "🐾",
    keywords: ["حیوان خانگی", "سگ", "گربه", "پت"],
    subcategories: [
      {
        slug: "veterinary",
        name: "دامپزشکی",
        keywords: ["دامپزشک"],
        specialties: [
          sp("home-vet", "ویزیت دامپزشک در منزل", ["دامپزشک", "دامپزشکی"]),
          sp("pet-vaccination", "واکسیناسیون حیوانات", ["واکسن سگ", "واکسن گربه"]),
        ],
      },
      {
        slug: "pet-services",
        name: "خدمات نگهداری",
        keywords: ["نگهداری حیوان"],
        specialties: [
          sp("pet-grooming", "آرایش و شستشوی حیوانات", ["گرومینگ", "آرایش سگ", "حمام گربه"]),
          sp("pet-boarding", "پانسیون حیوانات خانگی", ["پانسیون سگ", "پت هتل"]),
          sp("pet-training", "تربیت و آموزش سگ", ["تربیت سگ", "مربی سگ"]),
        ],
      },
    ],
  },

  // ─────────────────────────────────────────────────────────────────────
  {
    slug: "tailoring",
    name: "خیاطی و پوشاک",
    nameEn: "Tailoring & Apparel",
    icon: "🧵",
    keywords: ["خیاط", "دوخت", "لباس"],
    subcategories: [
      {
        slug: "clothing",
        name: "دوخت و تعمیر لباس",
        keywords: ["خیاطی"],
        specialties: [
          sp("custom-tailoring", "دوخت لباس سفارشی", ["خیاط", "دوخت لباس", "مزون"]),
          sp("clothing-alteration", "تعمیر و تنگ‌کردن لباس", ["تعمیر لباس", "کوتاه کردن شلوار"]),
          sp("bridal-dress", "دوخت لباس عروس", ["لباس عروس", "لباس شب"]),
        ],
      },
      {
        slug: "home-textile",
        name: "منسوجات خانگی",
        keywords: ["رومبلی", "پرده دوزی"],
        specialties: [
          sp("upholstery", "رویه‌کوبی و رومبلی مبل", ["رومبلی", "رویه کوبی", "تعویض پارچه مبل"]),
          sp("embroidery", "گلدوزی و منجوق‌دوزی", ["گلدوزی", "منجوق دوزی"]),
        ],
      },
    ],
  },

  // ─────────────────────────────────────────────────────────────────────
  {
    slug: "industrial",
    name: "صنعتی و کشاورزی",
    nameEn: "Industrial & Agriculture",
    icon: "⚙️",
    keywords: ["صنعتی", "کارگاه", "کشاورزی"],
    subcategories: [
      {
        slug: "industrial-services",
        name: "خدمات صنعتی",
        keywords: ["صنعت"],
        specialties: [
          sp("machining", "تراشکاری و قطعه‌سازی", ["تراشکار", "تراشکاری", "CNC"]),
          sp("industrial-repair", "تعمیر ماشین‌آلات صنعتی", ["تعمیرات صنعتی", "ماشین آلات"]),
          sp("steel-structure", "ساخت سازه فلزی", ["سازه فلزی", "اسکلت فلزی"]),
          sp("industrial-painting", "رنگ کوره‌ای و گالوانیزه", ["رنگ کوره ای", "گالوانیزه"]),
        ],
      },
      {
        slug: "agriculture",
        name: "کشاورزی و دامداری",
        keywords: ["کشاورز", "دامدار"],
        specialties: [
          sp("agri-consulting", "مشاوره کشاورزی", ["مشاور کشاورزی", "زراعت"]),
          sp("greenhouse", "احداث و نگهداری گلخانه", ["گلخانه"]),
          sp("livestock", "خدمات دامپروری", ["دامداری", "دامپروری"]),
          sp("farm-spraying", "سمپاشی مزارع و باغات", ["سمپاشی باغ", "سمپاشی مزرعه"]),
        ],
      },
    ],
  },
];

// ─── DERIVED LOOKUPS ────────────────────────────────────────────────────────
// Built once at module load; consumers never re-derive these.

export interface FlatSpecialty extends Specialty {
  categorySlug: string;
  categoryName: string;
  categoryIcon: string;
  subcategorySlug: string;
  subcategoryName: string;
}

/** Every specialty in the taxonomy, flattened with its parent context. */
export const ALL_SPECIALTIES: FlatSpecialty[] = CATEGORIES.flatMap((category) =>
  category.subcategories.flatMap((subcategory) =>
    subcategory.specialties.map((specialty) => ({
      ...specialty,
      categorySlug: category.slug,
      categoryName: category.name,
      categoryIcon: category.icon,
      subcategorySlug: subcategory.slug,
      subcategoryName: subcategory.name,
    }))
  )
);

export const CATEGORY_BY_SLUG = new Map(CATEGORIES.map((c) => [c.slug, c]));
export const SPECIALTY_BY_SLUG = new Map(ALL_SPECIALTIES.map((s) => [s.slug, s]));

/** All subcategories flattened, with parent category context. */
export const ALL_SUBCATEGORIES = CATEGORIES.flatMap((category) =>
  category.subcategories.map((subcategory) => ({
    ...subcategory,
    categorySlug: category.slug,
    categoryName: category.name,
    categoryIcon: category.icon,
  }))
);

/** Every searchable term for a category (name + keywords + all descendants). */
export function getCategorySearchTerms(category: Category): string[] {
  const terms: string[] = [category.name, ...(category.keywords ?? [])];
  if (category.nameEn) terms.push(category.nameEn);
  category.subcategories.forEach((sub) => {
    terms.push(sub.name, ...(sub.keywords ?? []));
    sub.specialties.forEach((specialty) => {
      terms.push(specialty.name, ...(specialty.keywords ?? []));
    });
  });
  return terms;
}

/** Every searchable term for a single specialty. */
export function getSpecialtySearchTerms(specialty: Specialty): string[] {
  const terms = [specialty.name, ...(specialty.keywords ?? [])];
  if (specialty.nameEn) terms.push(specialty.nameEn);
  return terms;
}

export function getSpecialtiesByCategory(categorySlug: string): FlatSpecialty[] {
  return ALL_SPECIALTIES.filter((s) => s.categorySlug === categorySlug);
}

export function getSubcategoriesByCategory(categorySlug: string) {
  return CATEGORY_BY_SLUG.get(categorySlug)?.subcategories ?? [];
}

/** Total counts, useful for dashboards / SEO copy. */
export const TAXONOMY_STATS = {
  categories: CATEGORIES.length,
  subcategories: ALL_SUBCATEGORIES.length,
  specialties: ALL_SPECIALTIES.length,
};
