# ممیزی وضعیت موجود: ثبت‌نام، خدمات، احراز و بازار متخصصان

تاریخ ممیزی: ۲۰۲۶-۱۲-۰۳. این سند وضعیت کد موجود در شاخهٔ کاری هنگام شروع مأموریت را ثبت می‌کند؛ گزارش‌های تاریخی دیگر به‌تنهایی مدرک رفتار فعلی نیستند.

## یافته‌های اصلی

### ثبت‌نام و ورود

- نقش عمومی متخصص در دیتابیس `specialist` است؛ نقش UI مشتری در کد `client` نام دارد (معادل «customer» در درخواست).
- ثبت‌نام عمومی در `src/app/register/page.tsx` با OTP اجرا می‌شود. `POST /api/auth/otp/verify` پس از تأیید OTP ردیف متخصص را از طریق RPC امضاشدهٔ `createSpecialistProfileForUser` می‌سازد.
- پاسخ مقصد از سرور می‌آید. `resolveAuthRedirectPath` در `src/app/api/_lib/auth-redirect.ts` از `resolveSpecialistOnboardingComplete` استفاده می‌کند؛ مقصد ثبت‌نام متخصص فعلاً `/specialist/services?onboarding=1` است. OTP، بازیابی حساب و ورود passkey (در صورت فعال بودن) از همان resolver استفاده می‌کنند؛ ورود سازمانی کارکنان جدا و محدود به نقش‌های staff است.
- نشست معتبر در جدول `sessions` و کوکی HttpOnly است. `localStorage.karixo_user` فقط mirror رابط است و منبع مجوز یا مقصد ورود نیست.

### مرحله‌بندی و دسترسی متخصص

- `specialist_private_profiles.onboarding_state` و `src/core/specialist/onboardingState.ts` وضعیت UX قابل ادامه را نگه می‌دارند. این ستون صریحاً مجوزدهی نمی‌کند. نردبان به `services → identity → documents → complete` تغییر کرده و از واقعیت claim/تأیید هویت برای داده‌های قدیمی استنتاج می‌شود؛ state ذخیره‌شده به تنهایی مجوز یا تکمیل مراحل محسوب نمی‌شود.
- `src/core/specialist/capabilities/{registry,context,resolveCapabilities}.ts` و `src/app/api/_lib/capability.ts` موتور مشترک توانمندی‌اند. مواردی از قبیل پیشنهاد، کار، رزرو و پرداخت بر اساس وضعیت احراز/صلاحیت محدود می‌شوند، اما تعدادی capability پایه (از جمله گفتگو، فرصت‌ها، درآمد، پروفایل و مدارک) برای متخصص تازه‌ثبت‌نام‌شده فعال‌اند. صفحهٔ `/specialist` در `src/app/specialist/layout.tsx` فعلاً فقط نقش‌های specialist/admin/super_admin را می‌پذیرد؛ گارد سراسریِ «فقط صفحات ادامهٔ onboarding برای متخصص ناقص» وجود ندارد.
- وضعیت هویت مرکزی در `specialist_profiles.verification_status` است (`approved` و legacy `verified` هر دو پذیرفته می‌شوند؛ `src/core/trust/identityStatus.ts`). صلاحیت هر خدمت جداگانه در `specialist_service_qualifications` است و سیاست ریسک از `src/db/catalog.ts`/`src/db/service-risk.ts` می‌آید. سطوح `base/medium/sensitive` با همین نام در منطق فعلی یافت نشد؛ کد از LOW/MEDIUM/HIGH/CRITICAL و capability/tier نردبان رزرو استفاده می‌کند. `src/core/identity/domain.ts` برای پایلوت از levelهای 1/2/3 استفاده می‌کند، نه این نام‌ها. این تفاوت باید در محصول و گزارش صریح بماند.

### خدمات و کاتالوگ

- `categories` یک درخت self-reference است (دستهٔ اصلی → زیردسته → group اختیاری) و `services.category_id` خدمت را به زیردسته یا group وصل می‌کند. رابطهٔ انتخاب متخصص در `specialist_services`، پیکربندی ارائه در `service_booking_configs` و وضعیت مجوز هر خدمت در `specialist_service_qualifications` نگهداری می‌شود.
- runtime کاتالوگ انتخاب از دیتابیس می‌آید: `fetchCatalogTree` در `src/db/catalog.ts`، `/api/catalog/active` و GET `service-booking-configs`. گزینه فقط وقتی زنجیرهٔ فعال باشد ارائه می‌شود. `src/db/taxonomy.ts` هنوز منبع seed و fallback طبقه‌بندی ریسک برای خدمات seedشده است؛ نباید لیست runtime موازی شود.
- `/specialist/services` در حال حاضر picker مرحله‌ای دسته/زیردسته/خدمت دارد. `specialist_services` ستون/جدول مستقلی برای tagهای انتخابی ندارد. `services.attributes.keywords` و `categories.attributes.keywords` کلیدواژهٔ جستجو/نمایش‌اند، نه tagهای تأییدشدهٔ متخصص؛ استفادهٔ مجدد از آن‌ها به‌عنوان tag انتخابی بدون قرارداد داده، اشتباه معنایی است.

### بازار و جستجو

- `/specialists` صفحهٔ directory با فیلتر خدمت، منطقه، امتیاز، تجربه، قیمت و availability است. `GET /api/specialists` در حال حاضر بدون auth قابل فراخوانی است؛ `search` بر نام، نام‌خانوادگی، bio و `skills` اثر می‌گذارد. فیلتر خدمت از claim فعال + خدمت فعال + qualification تأییدشده استفاده می‌کند.
- `GET /api/explore/specialists` و `searchSpecialistsDb` هم مسیرهای عمومی/SEO یا جستجوی سراسری‌اند. `karixo_marketplace_specialist_accounts` در migration 0107 عمداً فقط نام و آواتارِ متخصصان public-listed را بدون افشای سایر ستون‌های users عرضه می‌کند. صفحه/منوی `/specialists` در وضعیت فعلی عمومی است و SEO دارد؛ محدودکردن directory به مشتری، تغییر عمدی رفتار مهمان و SEO خواهد بود، ولی باید از specialist و سایر نقش‌ها در سرور/API هم محافظت شود.
- فیلتر و بازار باید وضعیت فعلی `PUBLIC_SPECIALIST_CONDITIONS`, active claims, active catalog chain و qualification را حفظ کند؛ «انتخاب خدمت» به‌تنهایی مجوز انتشار یا صلاحیت نیست.

### احراز هویت، سرویس خارجی و حریم خصوصی

- فرم موجود `/specialist/verification` فایل‌های مدارک را با `verification_documents` و سیاست ریسک خدمت مدیریت می‌کند. بررسی انسانی از مسیرهای staff دارای مجوز انجام می‌شود؛ تغییر مستقیم `verification_status` برای متخصص مجاز نیست.
- `POST /api/files/upload` از `MAX_UPLOAD_BYTES=5 MiB`، تشخیص MIME بر پایهٔ magic bytes، اعتبارسنجی ساختار و ClamAV fail-closed در production استفاده می‌کند. فایل‌های `verification` خصوصی‌اند. در مقابل، آواتار فعلی از پوشهٔ public `avatars` بارگذاری و مستقیم در `users.avatar_url` منتشر می‌شود؛ صف تأیید انتشارِ آواتار وجود ندارد.
- adapter API.ir در `src/services/identity/apiir.ts` مسیر ثابت `https://s.api.ir/api/sw1/`، Bearer token سمت سرور، HTTP 200 + envelope صریح، timeout، پاسخ JSON محدودحجم و decoderهای Shahkar/PersonInfo دارد. درخواست Shahkar شامل `nationalCode/mobile/isCompany:false` است؛ PersonInfo شامل `nationalCode/birthDate` با تاریخ شمسی است.
- این adapter عمداً provider-safe و fail-closed است: live dispatch به محیط staging attested، مجوز صریح مالک، fixture HMAC مجاز و allowlist محدود است. `apiIrForStaging()` درخواست BASIC را از web رد می‌کند و فقط مسیر billing worker می‌تواند آن را انجام دهد؛ `POST /api/identity/me` نیز verify را با `PROVIDER_UNAVAILABLE` می‌بندد. migrations `0053/0054` زیر `drizzle/pending/` هستند و در journal فعال نیستند.
- اسناد checked-in `docs/APIIR-INTEGRATION.md`, `docs/IDENTITY-TEST-REPORT.md`, `docs/OWNER-STAGING-SETUP.md` می‌گویند دسترسی حساب برای Shahkar و PersonInfo تأییدشده نیست و PersonInfo به Trust Level نیاز دارد؛ مستندات همچنین قیمت، رفتار کسر هزینه و SLA را نامعلوم می‌دانند. محدودیت شبکهٔ این محیط اجازهٔ واکشی مستقیم از `api.ir` یا `s.api.ir` را نمی‌دهد؛ قرارداد فقط با اسناد checked-in و کد موجود قابل تطبیق بود. هیچ استعلام واقعی نباید اجرا شود یا موفقیت فرضی نمایش داده شود.
- بنابراین خواستهٔ «فراخوانی live از Web و بدون Worker» با مرز امنیتی فعلی کد تعارض دارد. تا مجوز کتبی/Trust Level و معماری مجاز مالک مشخص نشده، امن‌ترین رفتار حفظ fail-closed است؛ پیاده‌سازی UI یا transport نباید این gate را دور بزند. تست‌ها فقط mock می‌توانند باشند.

### کنترل نقش، RLS و migration

- `proxy.ts` فقط وجود کوکی را بررسی می‌کند؛ نقش واقعی را page guard و API session resolver می‌سنجند. APIها JSON guard خودشان را دارند.
- `specialist_private_profiles` و `specialist_profiles` در migration 0080 مرز RLS/column grants دارند؛ view `karixo_marketplace_specialist_accounts` در migration 0107 برای نمایش عمومی حداقل داده طراحی شده است. هر ستون/جدول جدید باید RLS، least-privilege grants و تست disposable داشته باشد.
- migrationهای جدید در journal Drizzle باید append-only باشند؛ تغییر داده‌های قبلی یا فعال‌کردن کورکورانهٔ migrationهای `pending/0053-0054` پذیرفته نیست.

### نشانهٔ مشکل image ارائه‌شده

- در checkout فعلی `scripts/hash-password.mjs` موجود و tracked است و package script آن نیز تعریف شده است.
- `Dockerfile` در stage `runtime` فقط فهرست صریحی از فایل‌های `scripts/` را کپی می‌کند و `scripts/hash-password.mjs` در آن فهرست نیست. در نتیجه `node scripts/hash-password.mjs` در image وب می‌تواند «file missing» بدهد. این مورد مستقل از گردش متخصص است و یک اصلاح محدودِ Dockerfile دارد؛ هیچ secret یا build environment لازم نیست.

## محدودهٔ امن پیاده‌سازی پس از ممیزی

1. یک resolver سرورمحور برای مرحلهٔ بعد متخصص بر پایهٔ واقعیت DB؛ استفادهٔ مشترک در مقصد OTP/recovery/passkey و گارد صفحه، بدون اعتماد به localStorage یا state قابل‌نوشتن کلاینت.
2. تغییر picker به جستجوی خدمت واحد بر کاتالوگ active DB. هیچ tag اختراعی اضافه نمی‌شود؛ tag فقط در صورت داشتن قرارداد authoritative در metadata/DB مجاز است و برای ذخیرهٔ tag متخصص به migration/RLS additive نیاز است.
3. بازار `/specialists` و APIهای discovery محدود به نقش `client`؛ query متن فقط روی نام خدمت/کلیدواژهٔ کاتالوگ و claim واجد شرایط باشد، نه اسم متخصص.
4. محدودکردن مسیرهای عملیاتی specialist ناقص در page/server/API، با whitelist مراحل onboarding و حفظ مسیرهای خروج، امنیت، پشتیبانی و staff/admin.
5. عکس احراز در مسیر خصوصی verification با اسکن موجود؛ انتشار آواتار جدا از تکمیل احراز و فقط پس از review انسانی.
6. API.ir در حالت فاقد entitlement/config فقط وضعیت `unavailable` نشان دهد؛ endpointهای موجود و policy فعلی تغییر داده نمی‌شوند مگر اینکه راه مجاز و صریح برای Web از سوی مالک فراهم شود.
7. اصلاح Dockerfile برای قرارگرفتن script هش در image runtime و افزودن contract تست image contents.

## تغییرات انجام‌شده در این شاخه

- مقصد OTP، بازیابی و passkey اکنون برای متخصص ناقص قبل از `next` دلخواه مسیر مرحلهٔ اول ناقص را برمی‌گرداند: خدمت فعال از کاتالوگ، سپس تأیید هویت. پاسخ route و helperهای authorization وضعیت `onboarding_state` ذخیره‌شده را برای کامل‌بودن نمی‌پذیرند؛ فقط claim خدمت فعال و وضعیت تأییدشدهٔ هویت مرجع‌اند. ترتیب rail نیز خدمت را قبل از هویت می‌آورد.
- page guard سروری برای متخصص ناقص فقط خدمات، verification (بعد از خدمت)، پشتیبانی و اعلان‌ها را اجازه می‌دهد؛ APIهایی که `requireCapability` دارند، قابلیت‌های غیر onboarding را تا تکمیل وضعیت DB با `ONBOARDING_REQUIRED` رد می‌کنند. staff/admin از این محدودیت مستثنا هستند.
- `/specialists` و زیرمسیرهایش با layout server-only به نقش `client` محدود شده‌اند و noindex هستند. جستجوی directory، پروفایل عمومی، availability و جستجوی agent هم همین role check را در سرور انجام می‌دهند. جستجوی عمومی کاتالوگ/جغرافیا برقرار می‌ماند، ولی پیشنهاد نام متخصص فقط برای مشتری authenticated می‌آید.
- شرط مشترک انتشار متخصص در جستجو/پروفایل اکنون وجود حداقل یک claim فعال، خدمت فعال، qualification تأیید و منقضی‌نشده، و زنجیرهٔ فعال دسته را لازم می‌داند. متن جستجوی متخصص از نام افراد، bio و skills آزاد حذف شده و فقط نام/slug/کلیدواژهٔ خدمتِ واجد شرایط را تطبیق می‌دهد؛ مهارت‌های نمایشی نیز از همان خدمات واجد شرایط ساخته می‌شوند.
- picker ساختاریافتهٔ خدمت در همهٔ دسته‌ها و زیردسته‌ها، با keywords موجود در attributes همان خدمت جستجوی یکپارچه می‌دهد و breadcrumb دسته/زیردسته را نشان می‌دهد. هیچ tag ذخیره‌شونده یا taxonomy جدید ساخته نشده است، چون قرارداد/جدول authoritative برای tagهای متخصص در DB موجود نیست.
- فایل موجود `scripts/hash-password.mjs` به فهرست صریح کپی stage runtime در `Dockerfile` افزوده شد؛ build image هنوز اجرا نشده است.
- migration additive شمارهٔ `0113_specialist_avatar_publication_boundary.sql` به journal افزوده شد. تابع کمکی RLS و policyهای restrictive فقط خواندن/ثبت آواتار عمومی متعلق به حساب specialist را تا ایجاد مسیر انتشار تأییدشده می‌بندند؛ داده‌ها و ردیف‌های تاریخی حذف یا بازنویسی نمی‌شوند. نام policyهای `karixo_backend_api` از policyهای `karixo_runtime` جداست تا برخورد نام در PostgreSQL رخ ندهد. اجرای migration و RLS با roleهای `karixo_runtime` و `karixo_backend_api` در پایگاه disposable تأیید شد.

## باقی‌مانده و موانع صریح

- هیچ احراز live با API.ir متصل نشده است. قرارداد provider، دسترسی/تعرفه، Shahkar در مقابل ShahkarLite و entitlement/Trust Level برای PersonInfo از منبع رسمی بیرونی قابل تأیید نبودند؛ وضعیت checked-in همچنان Unverified Access است. اجرای paid call، تغییر allowlist یا دورزدن مرز Worker ممنوع/نامشخص است. پس این شاخه اتصال واقعی را گزارش نمی‌کند و موفقیت احراز live ندارد.
- selfie/national-card کلاسیک همچنان از upload خصوصی verification، ClamAV و review انسانی موجود استفاده می‌کنند. برای fail-closed بودن، آپلود `avatars` برای specialist و ثبت هر avatar جدید در PATCH پروفایل رد می‌شود؛ حذف avatar قبلی همچنان مجاز است. انتشار avatar پس از approval هنوز پیاده نشده و نیازمند طراحی migration/storage/approval اختصاصی و بررسی مسیر reviewer است.
- در DB tagهای متخصصِ متعلق به همان خدمت وجود ندارند؛ فعلاً جستجو از keywords موجود در `services.attributes` استفاده می‌کند و آن‌ها را tag تأییدشده نمی‌نامد.
- در پایان، `npm run typecheck` و `npm run lint` سبز شدند؛ `git diff --check` نیز موفق بود. runner کامل روی PostgreSQL disposable، با migration و seedهای ایزوله، همهٔ **88/88 suite** را سبز کرد. مسیر RLS جداگانه نیز شامل migration 0113، تست‌های RLS/least-privilege و HTTP service-booking با `karixo_runtime` موفق شد. هیچ دیتابیس یا env عملیاتی استفاده نشد.
- `CONTEXT=deploy-preview npm run build:hosted` از مسیر ایزولهٔ رسمی build موفق شد: compile، TypeScript و تولید همهٔ ۱۳۳ صفحه کامل شدند؛ این wrapper هیچ DSN یا secret عملیاتی را به build نمی‌دهد. اجرای مستقیم `npm run build` بدون تنظیم معتبر TLS/DB به‌علت guard پیکربندی دیتابیس متوقف شد و به‌عنوان build مستقیم موفق گزارش نمی‌شود. image Docker ساخته نشده است.
- تلاش برای browser acceptance از runner ایزوله به‌دلیل نصب‌نبودن Chromium قابل تکمیل نبود: ۴ تست گذشتند، ۳۵ تست پیش از اجرا/در launch به نبود executable مرورگر برخورد کردند (۲ مورد skip و ۲ مورد اجرا‌نشده). این‌ها شکست assertion محصول نیستند؛ مرورگر Playwright در محیط موجود نیست و دانلود آن در این محیط مجاز/در دسترس نبود. هیچ استقرار یا فراخوانی API.ir انجام نشده است.

- دسترسی UI نیز محدود شده است: لینک فهرست در Navbar/صفحات عمومی حذف یا برای نقش client شرطی شده، فهرست از robots و sitemap عمومی خارج است و صفحهٔ server layout آن را در برابر هر role دیگر می‌بندد.
