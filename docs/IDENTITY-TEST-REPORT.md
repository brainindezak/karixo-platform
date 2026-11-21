# گزارش آزمون Identity Pilot — دادهٔ مصنوعی، بدون استعلام واقعی

## روش و نتیجه

| حوزه | نتیجه |
|---|---|
| دامنه و قرارداد Provider | **۲۳ از ۲۳** `src/tests/identity-pilot.test.ts`. Transport کاملاً مصنوعی است؛ هیچ اتصال به `s.api.ir`. fixture مثبت می‌تواند decoder را بسنجد ولی به level یا پروفایل Verified تبدیل نمی‌شود. |
| DB + کنترل HTTP | **۱۱ از ۱۱** زیرآزمون `scripts/tests/identity-pg.ts` روی PostgreSQL 18.4 تازه و Unix socket بدون TCP، پس از migration عادی. شامل فراخوانی مستقیم handlerهای Next؛ داده/نشست و step-up فقط fixture. |
| مرورگر | Chromium روی preview build آفلاین در عرض‌های **۳۹۰ و ۱۲۸۰**: RTL، یک h1، بدون overflow، بازیابی وضعیت پس از refresh، نبود فرم PII وقتی Provider غیرفعال است، 404 برای مهمان/مشتری در مسیر غیرمجاز و noindex. این آزمون دستگاه واقعی، ویدئو، Provider یا staging حساب مالک را پوشش نمی‌دهد. |
| رگرسیون سراسری | **۷۳ از ۷۳** مجموعه در candidate محلی با DB مصنوعی، شامل آزمون جدید؛ build hosted آفلاین، TypeScript، ESLint و بررسی whitespace جداگانه. اجرای CI پس از push مستقل است. |

```sh
B="$PWD/node_modules/@embedded-postgres/linux-x64/native"
LD_LIBRARY_PATH="$B/lib" bash scripts/tests/run-local-identity.sh "$B/bin"
bash scripts/tests/run-local-acceptance.sh "$B/bin" candidate
CONTEXT=deploy-preview NEXT_PUBLIC_SITE_URL=https://fixture.invalid npm run build:hosted
# گزینهٔ مرورگر، پس از build آفلاین و نصب Chromium برای Playwright:
LD_LIBRARY_PATH="$B/lib" bash scripts/tests/run-local-identity.sh "$B/bin" --browser
```

## پوشش سناریوها و محدودیت اعتبار گزارش

| سناریوهای درخواستی | سطح آزمون و نتیجه |
|---|---|
| Shahkar مثبت/منفی/عدم تطابق تلفن | fixture HTTP برای سه حالت، شرط `success:true`، نوع boolean و شمارهٔ سمت سرور؛ هیچ نتیجهٔ mock به پروفایل ارتقا نمی‌دهد. |
| مشخصات نامنطبق/فوت/ناقص | validator PersonInfo برای کد ملی، نام، نام پدر، فوت، gender ناقص/ناشناخته و تاریخ شمسی. Provider واقعی و semantics تاریخ تولد هنوز آزمایش نشده. |
| خطای موقت/timeout/قطع ارتباط | HTTP `401/403/429/503`، abort timeout، قطع stream، JSON نامعتبر و سقف پاسخ؛ بدون retry، بدون تبدیل به mismatch. |
| تکرار و همزمانی | same key، different key concurrent، reuse key با ورودی متفاوت، lease فعال؛ یک dispatch. unique واقعی PostgreSQL برای fingerprint (fixture SQL فقط برای transition). |
| تغییر شماره و کد ملی | هر دو درخواست تغییر سطح را freeze می‌کنند؛ اکانت عوض نمی‌شود. تغییر legacy و رجوع شماره proof را احیا نمی‌کند. بازتأیید بعد از تکمیل اصلاح هنوز ساخته نشده. |
| موفقیت ویدئو/زنده‌سنجی/چهره/گفتار/اندازه | فقط validator و fixture برای verdictهای مثبت/منفی، score و Base64 oversize. هیچ capture، phrase session یا استعلام ویدئو اجرا نشده. |
| پروانه منقضی/دارندهٔ غلط | parser License با fixture؛ وضعیت تداوم اعتبار/دامنه به صورت manual review. MedicalLicense live یا تأیید صلاحیت نهایی وجود ندارد. |
| شرکت غیرفعال/فقدان حق امضا | parser CompanyInfo/CompanySignatories با fixture؛ عضو یا سهامدار/مدیر بودن به عنوان اختیار تلقی نمی‌شود. |
| شبای اشتباه/دارندهٔ غلط | checksum پیش از فراخوانی مصنوعی، پاسخ منفی و نبود retry؛ live و برداشت/تسویه به مسیر وصل نشده. |
| staff غیرمجاز/سطح جعلی | session نقش ناسازگار، عدم allowlist، step-up، بدنهٔ اضافه و Origin متفاوت؛ عدم اعطا، ثبت دسترسی صف. مسیر رضایت تولید یا دور زدن gate واقعی بازار با این پایلوت آزمایش نشده چون به آن وصل نیست. |
| ازسرگیری/مهاجرت غیرمخرب | سرویس تازه progress قبلی را می‌خواند، وضعیت در مرورگر قابل بازیابی؛ دادهٔ خام فرم ذخیره نمی‌شود. up/down با تطابق snapshot جدول کاربر/نشست، soft-delete آزمایشی و نبود backfill. |

**۰ درخواست live، ۰ درخواست پولی، ۰ پروندهٔ واقعی.** این نتایج مجوز استفادهٔ عملیاتی نیستند. هنوز برای تولید: entitlement، هزینه و IP/TLS، آزمون Provider مجاز، امنیت و نگهداری عملیاتی، اجرای کامل متوسط و قوی، کنترل دو نفره و گردش اصلاح، اتصال به سیاست و تسویه، بازیابی و پاک‌سازی backup.
