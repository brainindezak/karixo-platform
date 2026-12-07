# تصمیم و گزارش اجرایی مخزن فایل کاریکسو — ۷ دسامبر ۲۰۲۶

## ۱. خلاصهٔ مدیریتی

مخزن فایل تولیدی کاریکسو تا امروز پیکربندی نشده بود؛ به همین دلیل مسیر آپلود در تولید با دو گیت پشت‌سرهم شکست می‌خورد:

1. گیت اسکن بدافزار: بدون `KARIXO_CLAMD_HOST` و با سیاست پیش‌فرض `require`، پاسخ `503 UPLOAD_SCAN_UNAVAILABLE` است.
2. گیت ذخیره‌سازی: بدون `STORAGE_PROVIDER` و کلیدهای S3، `FailClosedStorageProvider` پاسخ `503 UPLOAD_UNAVAILABLE` می‌دهد.

پس از بررسی گزینه‌ها، **ArvanCloud Object Storage با پلن رایگان** انتخاب شد: اقامت دادهٔ داخلی، ۵ گیگابایت فضا و ۲۰ گیگابایت ترافیک رایگان، سازگاری S3، پنج صندوقچهٔ مستقل و سیاست دسترسی دانه‌ریز (از جمله منع `DeleteObject`). این انتخاب با قرارداد فعلی کد (`STORAGE_PROVIDER=arvan` و `ARVAN_S3_*`) کاملاً هم‌راستاست.

**هیچ Secret جدیدی ساخته، ذخیره یا نمایش داده نشد.** ایجاد حساب آروان، صندوقچه‌ها و کلیدهای دسترسی در مرز مالک متوقف شده است. آپلودها تا ایجاد این کلیدها و روشن‌شدن اسکنر، عمداً fail-closed می‌مانند.

**هشدار فوری مالی:** موجودی کیف پول Runflare در ۷ دسامبر ۲۰۲۶ برابر ۷۵٬۳۳۶ تومان و هزینهٔ فعلی پروژه ۹۲۶ تومان در ساعت است؛ یعنی تقریباً **۸۱ ساعت (۳٫۴ روز)** تا اتمام موجودی. افزودن فضای ابری Runflare با حداقل ۲۴۰٬۰۰۰ تومان در ماه، این زمان را به حدود ۶۰ ساعت کاهش می‌داد. به همین دلیل فضای ابری Runflare ساخته نشد. تمدید کیف پول یا تصمیم برای جابه‌جایی میزبانی، فوری‌ترین اقدام مالک است.

---

## ۲. تصمیم معماری و دلیل آن

| گزینه | هزینه/محدودیت | اقامت داده | حکم |
|---|---|---|---|
| **ArvanCloud Object Storage (پلن پایه)** | ۵ گیگابایت فضا + ۲۰ گیگابایت ترافیک رایگان؛ مازاد PAYG؛ ۵۰ صندوقچهٔ پیش‌فرض | داخلی (ایران) | **انتخاب شد** |
| Runflare Object Storage | حداقل ۲۴۰٬۰۰۰ تومان/ماه (۱۰GB + ۱۰۰GB دانلود + ۱۰۰GB آپلود)؛ کیف پول ۷۵٬۳۳۶ تومان | داخلی | رد شد (هزینه و ریسک تعلیق) |
| Cloudflare R2 | ۱۰GB + ۱M/۱۰M عملیات رایگان؛ خروجی رایگان | خارج از ایران | رد شد (اقامت داده و نبود مجوز no-delete دانه‌ریز) |
| Supabase Storage | پلن/منطقه در دسترس نبود؛ کلید سرویس وجود ندارد | خارجی | رد شد |
| Mock/دیسک موقت | غیرپایدار | — | رد شد (قبلاً هم ممنوع شده بود) |

### شواهد ArvanCloud

- صفحهٔ محصول و پلن رایگان: `https://www.arvancloud.ir/fa/products/cloud-storage` — «۵ گیگابایت فضای ذخیره‌سازی رایگان، ۲۰ گیگابایت ترافیک رایگان».
- محدودیت‌ها: `https://docs.arvancloud.ir/fa/object-storage/limits/` — ۵۰ صندوقچهٔ پیش‌فرض، نام ۳ تا ۶۳ کاراکتر، الزام HTTPS، پشتیبانی از Virtual Host برای CDN.
- سیاست صندوقچه: `https://docs.arvancloud.ir/fa/object-storage/bucket-policy/` — مجوزهای مستقل `GetObject`، `PutObject`، `DeleteObject`، `ListBucket` و غیره؛ امکان تعریف Deny برای حذف.
- مدیریت دسترسی: `https://docs.arvancloud.ir/fa/object-storage/dashboard/` — Access Key، Secret Key و Endpoint در بخش «مدیریت دسترسی» پنل.
- Endpoint و Region مستندشده: `https://s3.ir-thr-at1.arvanstorage.ir` و `ir-thr-at1`.
- آزمون زندهٔ بدون اعتبارنامه (۷ دسامبر ۲۰۲۶):
  - `GET https://s3.ir-thr-at1.arvanstorage.ir/` → `200` با `ListAllMyBucketsResult` (سرور ArvanCloud).
  - `GET .../karixo-probe-does-not-exist/` → `404 NoSuchBucket` بدون ریدایرکت؛ یعنی مسیر path-style در لبهٔ S3 پذیرفته می‌شود.
- این آزمون فقط سرویس و مسیر را ثابت می‌کند؛ **آپلود/امضای واقعی و مجوزها هنوز آزمون نشده‌اند.**

### قرارداد فعلی کد (بدون تغییر ساختاری)

- `STORAGE_PROVIDER=arvan` → `ArvanS3Provider` با پیشوند `ARVAN_S3_*` و namespace کلید `.../arvan/v1/...`.
- پنج bucket مستقل و اجباری: `PROFILE`، `PORTFOLIO`، `REQUESTS`، `CHAT`، `VERIFICATION`. استفادهٔ دوباره از یک bucket بین two usage رد می‌شود.
- هر bucket کلید Access/Secret جدا می‌خواهد؛ endpoint باید HTTPS، بدون port/path/query و با میزبان عمومی باشد؛ region با الگوی `[a-z0-9-]{1,40}`.
- حداکثر فایل ۵ مگابایت؛ MIME مجاز: JPEG/PNG/WebP/GIF/PDF؛ امضای فایل برای تصاویر بررسی می‌شود.
- URL دانلود خصوصی با TTL حداکثر ۶۰ ثانیه؛ `getPublicUrl` برای S3 عمداً `null` است و دسترسی عمومی آواتار/نمونه‌کار از مسیر `/api/files/[id]` با ریدایرکت امضاشده انجام می‌شود.
- `delete` در provider S3 عمداً `permission_denied` است و هیچ route برنامه آن را صدا نمی‌زند؛ حذف در سطح برنامه وجود ندارد.

### تغییر کوچک اعمال‌شده

`ArvanS3Provider.ready()` قبلاً فقط چهار bucket را HEAD می‌کرد و `VERIFICATION` را نادیده می‌گرفت؛ یعنی سلامت storage می‌توانست سبز باشد ولی آپلود مدارک احراز هویت شکست بخورد. اکنون هر پنج bucket بررسی می‌شوند. این تغییر با پیکربندی درست، سلامت را دقیق‌تر می‌کند.

---

## ۳. وضعیت اقلام

| قلم | وضعیت | توضیح |
|---|---|---|
| انتخاب provider و معماری | **DONE** | ArvanCloud پلن رایگان؛ دلیل هزینه/اقامت داده در بخش ۲ |
| بررسی قرارداد پنج‌bucket و env | **DONE** | از کد و docs؛ dry-run اسکریپت با مقادیر Arvan قبول شد |
| آزمون زندهٔ endpoint و path-style | **DONE** | ۲۰۰ و ۴۰۴ بدون ریدایرکت؛ بدون اعتبارنامه |
| حساب آروان و فعال‌سازی پلن رایگان | **BLOCKED** | نیاز به ورود/ثبت‌نام مالک؛ عامل نمی‌تواند حساب یا credential بسازد |
| ساخت پنج bucket خصوصی | **BLOCKED** | وابسته به حساب مالک |
| ساخت machine user و کلیدهای هر bucket | **BLOCKED** | Secret؛ فقط مالک باید بسازد و در پنل وارد کند |
| اتصال env در Runflare | **BLOCKED** | تا وجود کلیدها؛ نام‌ها و مقادیر غیرSecret در بخش ۴ آماده است |
| آپلود واقعی end-to-end | **BLOCKED** | هم کلید و bucket لازم است، هم اسکنر؛ اسکن فعلاً ۵۰۳ می‌دهد |
| دانلود/URL امضاشدهٔ واقعی | **BLOCKED** | وابسته به آپلود و کلید |
| آزمون منع حذف | **BLOCKED** | اسکریپت آماده است؛ نیاز به کلید و policy |
| آزمون دسترسی غیرمجاز | **NOT VERIFIED (storage)** | رفتار فعلی ۴۰۱/۳۰۷ برنامه قبلاً دیده شده؛ برای object واقعی آزمون نشده |
| محدودیت ۵MB | **DONE (code) / NOT VERIFIED (live)** | در `file-limits.ts` و مسیر آپلود اعمال می‌شود؛ آزمون واقعی وابسته به کلید/اسکنر |
| اسکن بدافزار (سیاست) | **DONE (policy)** | سه تست سیاست قبلاً سبز؛ `require` پیش‌فرض و fail-closed |
| استقرار ClamAV | **BLOCKED** | پاد وب ۵۱۲MB/۰٫۱CPU؛ clamd به حدود ۱GB+ RAM نیاز دارد؛ هزینه/منبع تأیید نشده |
| پایداری پس از restart | **NOT VERIFIED** | نیاز به آپلود واقعی و restart پاد |
| Runflare Object Storage | **NOT APPLICABLE** | به دلیل هزینه/کیف پول انتخاب نشد |
| Cloudflare R2 | **NOT APPLICABLE** | اقامت دادهٔ خارجی و نبود no-delete دانه‌ریز؛ انتخاب نشد |
| Supabase Storage | **NOT APPLICABLE** | منطقه/دسترسی در این محیط فراهم نشد |
| حذف از طریق برنامه | **NOT APPLICABLE** | هیچ route حذف وجود ندارد؛ provider S3 حذف را عمداً رد می‌کند |
| به‌روزبودن امنیت تولید | **DONE (مشاهده)** | `/api/health` ۲۰۰، `security.txt` ۲۰۰، CSP موجود؛ مستقل از storage |

---

## ۴. متغیرهای محیطی

### ۴.۱. مقادیر غیرSecret (مالک در پنل Runflare وارد کند)

| متغیر | مقدار پیشنهادی |
|---|---|
| `STORAGE_PROVIDER` | `arvan` |
| `ARVAN_S3_ENDPOINT` | `https://s3.ir-thr-at1.arvanstorage.ir` |
| `ARVAN_S3_REGION` | `ir-thr-at1` |
| `ARVAN_S3_PROFILE_BUCKET` | `karixo-profile` |
| `ARVAN_S3_PORTFOLIO_BUCKET` | `karixo-portfolio` |
| `ARVAN_S3_REQUESTS_BUCKET` | `karixo-requests` |
| `ARVAN_S3_CHAT_BUCKET` | `karixo-chat` |
| `ARVAN_S3_VERIFICATION_BUCKET` | `karixo-verification` |
| `KARIXO_UPLOAD_SCAN_POLICY` | `require` (تا استقرار اسکنر تغییر نکند) |
| `KARIXO_CLAMD_PORT` | `3310` (پس از استقرار اسکنر) |
| `KARIXO_S3_DIRECT_UPLOAD_ENABLED` / `ARVAN_DIRECT_UPLOAD_ENABLED` | `false` یا unset |
| `NEXT_PUBLIC_KARIXO_S3_DIRECT_ORIGIN` | لازم نیست (direct upload خاموش) |

نام صندوقچه‌ها در آروان یکتا هستند؛ اگر نامی قبلاً گرفته شده بود، پسوند یکتا بگذارید و همان را در env استفاده کنید. نام‌ها فقط حروف کوچک، عدد و خط تیره باشند (کد نقطه را نمی‌پذیرد).

### ۴.۲. Secretها (فقط مالک می‌سازد؛ در چت/گزارش قرار ندهد)

برای هر پنج usage، یک جفت کلید مجزا:

- `ARVAN_S3_PROFILE_ACCESS_KEY` / `ARVAN_S3_PROFILE_SECRET_KEY`
- `ARVAN_S3_PORTFOLIO_ACCESS_KEY` / `ARVAN_S3_PORTFOLIO_SECRET_KEY`
- `ARVAN_S3_REQUESTS_ACCESS_KEY` / `ARVAN_S3_REQUESTS_SECRET_KEY`
- `ARVAN_S3_CHAT_ACCESS_KEY` / `ARVAN_S3_CHAT_SECRET_KEY`
- `ARVAN_S3_VERIFICATION_ACCESS_KEY` / `ARVAN_S3_VERIFICATION_SECRET_KEY`

جمعاً ۱۰ مقدار Secret. هیچ‌کدام نباید در مخزن، پیام، لاگ یا اسکرین‌شات قرار گیرد. مقادیر را مستقیماً در بخش Environment سرویس وب Runflare وارد کنید.

> اگر به‌جای namespace بومی آروان از `STORAGE_PROVIDER=s3` استفاده شد، همین مقادیر با پیشوند `KARIXO_S3_*` و namespace کلید `s3` لازم است؛ پیشنهاد ما `arvan` است تا با قرارداد فعلی کد و مستندات هم‌خوان باشد.

---

## ۵. اقدامات مالک به ترتیب

1. **کیف پول Runflare را فوری تمدید کنید** یا تصمیم جابه‌جایی میزبانی بگیرید. با ۷۵٬۳۳۶ تومان و نرخ ۹۲۶ تومان/ساعت، حدود ۳٫۴ روز باقی است. بدون این کار، سایت مستقل از storage تعلیق می‌شود.
2. در آروان حساب بسازید یا وارد شوید: `https://accounts.arvancloud.ir/register?lang=fa` یا `https://accounts.arvancloud.ir/login`.
3. پلن پایه (رایگان) فضای ابری را فعال کنید: `https://panel.arvancloud.ir/storage/plans` — ۵GB فضا و ۲۰GB ترافیک. برای مازاد، PAYG.
4. در پنل → Storage → Buckets پنج صندوقچهٔ خصوصی در منطقهٔ `ir-thr-at1` بسازید (نام‌های بخش ۴.۱). گزینهٔ «دسترسی نمایش عمومی» را خاموش نگه دارید.
5. برای هر صندوقچه یک machine user/کلید مجزا بسازید با حداقل مجوز:
   - `ListBucket` (برای اینکه probe سلامت برنامه سبز شود؛ فقط نام کلیدها را می‌بیند)
   - `GetObject`
   - `PutObject`
   - **بدون** `DeleteObject`، `DeleteObjectVersion`، `DeleteBucket`، `PutBucketPolicy` و دسترسی مدیریتی.
   اگر پنل فقط کلید سطح حساب می‌دهد، یک bucket policy با `Deny` برای `DeleteObject`/`DeleteObjectVersion` روی همان کاربر اضافه کنید و با اسکریپت بخش ۶ آزمون بگیرید.
6. ده Secret و مقادیر غیرSecret بخش ۴ را در Environment سرویس وب Runflare وارد کنید. `STORAGE_PROVIDER=arvan` را فراموش نکنید. `KARIXO_UPLOAD_SCAN_POLICY` را روی `require` نگه دارید.
7. سرویس را با مسیر امن (آرشیو LF-verified و `git -c core.autocrlf=false archive`) دوباره مستقر کنید؛ سپس `/api/health` و `/api/health/dependencies` را بررسی کنید. تغییر `ready()` شامل `VERIFICATION` باید در نسخهٔ مستقرشده باشد.
8. روی ماشین مطمئن با env همان سرویس اجرا کنید:
   ```bash
   npm ci
   npm run verify:storage
   ```
   انتظار: برای هر پنج bucket، `HEAD`، `PUT` شرطی، `GET` امضاشدهٔ ۶۰ ثانیه‌ای، منع دسترسی ناشناس و منع `DELETE` سبز باشد. اگر `PUT` شرطی (`If-None-Match`) شکست خورد، **آپلود را فعال نکنید**؛ ابتدا سازگاری provider را حل کنید.
9. اسکنر ClamAV را روی یک سرویس خصوصی داخلی با حداقل ۱GB RAM و حدود ۱GB دیسک (به‌روزرسانی امضا) مستقر کنید؛ فقط از شبکهٔ خصوصی وب روی پورت ۳۳۱۰ در دسترس باشد. سپس `KARIXO_CLAMD_HOST` را تنظیم کنید و تست clean/infected/outage بگیرید. تا آن زمان `require` بماند.
   - بازارچهٔ «برنامه‌های آماده» Runflare در ۷ دسامبر ۲۰۲۶ گزینهٔ ClamAV/آنتی‌ویروس نداشت؛ استقرار باید custom و با تأیید هزینه/منبع باشد.
   - گزینهٔ جایگزین فقط با تأیید کتبی مالک: `KARIXO_UPLOAD_SCAN_POLICY=allow-unscanned` (فقط وقتی هیچ اسکنری enroll نشده باشد؛ اسکنر خراب همچنان fail-closed است). این گزینه ریسک امنیتی است و توصیه نمی‌شود.
10. آزمون‌های end-to-end با حساب تست: آپلود PNG/PDF در هر پنج مسیر، دانلود، انقضای ۶۰ ثانیه، ۴۰۱/۴۰۳ غیرمجاز، رد فایل >۵MB، رد نمونهٔ infected، و دانلود مجدد پس از restart پاد.
11. نظافت: ردیف تکراری `DATABASE_POOL_MAX=25` را از پنل حذف کنید؛ رکورد DMARC را اضافه کنید؛ مصرف ۵GB/۲۰GB آروان و کیف پول Runflare را پایش کنید.

---

## ۶. اسکریپت تأیید

فایل `scripts/verify-object-storage.mjs` اضافه شده و با `npm run verify:storage` اجرا می‌شود.

- `--dry-run`: فقط اعتبارسنجی env؛ بدون شبکه و بدون Secret.
- حالت عادی: برای هر پنج usage، `HEAD` bucket، `PUT` شرطی، `GET` امضاشدهٔ ۶۰ ثانیه‌ای، `GET` ناشناس (باید ۴۰۳/۴۰۴) و `DELETE` (باید ۴۰۳) را می‌سنجد.
- هرگز Access/Secret یا URL امضاشده را چاپ نمی‌کند.
- پنج شیء آزمایشی کوچک می‌نویسد. اگر `DELETE` درست منع شده باشد، پاک‌شدن ممکن نیست؛ با کلید مدیریتی می‌توانید آن‌ها را پاک کنید.
- اگر `HEAD` با ۴۰۳ برگردد، یعنی کلید `ListBucket` ندارد و probe سلامت برنامه قرمز می‌شود.
- اگر `PUT` شرطی پشتیبانی نشود، اسکریپت `FAIL` می‌دهد و آپلود را نباید فعال کرد.

آزمون dry-run محلی با مقادیر Arvan و کلیدهای ساختگی انجام شد: هر پنج bucket پذیرفته شدند و پیکربندی تکراری درست رد شد. این آزمون فقط اعتبارسنجی قرارداد است، نه اثبات آپلود واقعی.

---

## ۷. اسکنر: وضعیت و طرح

- وضعیت فعلی: `KARIXO_CLAMD_HOST` تنظیم نشده؛ `KARIXO_UPLOAD_SCAN_POLICY` پیش‌فرض `require` است. در تولید، آپلود قبل از رسیدن به storage با `503 UPLOAD_SCAN_UNAVAILABLE` رد می‌شود.
- پاد وب: ۰٫۱ هسته و ۵۱۲MB RAM. clamd با پایگاه امضای کامل در این منابع جا نمی‌شود؛ اجرای کنار وب توصیه نمی‌شود.
- طرح: سرویس خصوصی ClamAV (حداقل ۱GB RAM، ۱ vCPU، دیسک کافی، به‌روزرسانی امضا) با دسترسی فقط از وب روی `KARIXO_CLAMD_HOST:3310`. تست سه‌حالته: clean، infected، outage.
- گزینهٔ کاهش ریسک بدون اسکنر، فقط با تأیید صریح مالک و پذیرش ریسک: `allow-unscanned`. این گزینه امنیت را پایین می‌آورد و در این گزارش توصیه نمی‌شود.

---

## ۸. ریسک‌ها و محدودیت‌های باقی‌مانده

1. **هیچ آپلود/دانلود واقعی در این جلسه آزمون نشد**؛ نه کلید بود و نه اسکنر. همهٔ ادعاهای storage از نوع قرارداد/مستند/آزمون بدون اعتبارنامه است.
2. سازگاری `If-None-Match`، presign، path-style با اعتبارنامه و رفتار ACL اشیا روی آروان باید با اسکریپت و آزمون end-to-end اثبات شود.
3. «صندوقچهٔ خصوصی» در آروان به‌تنهایی دسترسی شیء را خصوصی نمی‌کند؛ برنامه بدون ACL عمومی آپلود می‌کند، اما آزمون `GET` ناشناس در اسکریپت الزامی است.
4. منع حذف به policy/machine user وابسته است؛ کلید سطح حساب با دسترسی کامل، شرط no-delete را نقض می‌کند.
5. پلن رایگان ۵GB/۲۰GB محدود است؛ مصرف و مازاد PAYG را پایش کنید.
6. کیف پول Runflare تا حدود ۳٫۴ روز دیگر تمام می‌شود؛ این ریسک از storage جدا و فوری‌تر است.
7. استقرار خودکار GitHub برای برخی commitها فعال نشده بود؛ استقرار دستی باید با آرشیو LF و بررسی health انجام شود.
8. اقامت داده: Arvan داخلی است؛ R2 به‌دلیل خارجی‌بودن برای مدارک KYC انتخاب نشد. اگر مالک بعداً R2 را برای فایل‌های غیرحساس ترجیح داد، باید سیاست اقامت داده و no-delete را دوباره ارزیابی کند.

---

## ۹. ارجاعات کد

- `src/services/storage/arvan-s3.ts` — قرارداد `ARVAN_S3_*`، پنج usage، presign ۶۰ ثانیه، `delete` ممنوع، `ready()` شامل `VERIFICATION`.
- `src/services/storage/storage-service.ts` — انتخاب provider و fail-closed.
- `src/services/storage/upload-scan.ts` — سیاست `require` / `allow-unscanned`.
- `src/app/api/files/upload/route.ts` — ترتیب auth → اعتبارسنجی → اسکن → storage.
- `src/app/api/files/direct/route.ts` — آپلود مستقیم اختیاری (پیش‌فرض خاموش).
- `src/app/api/files/[id]/route.ts` — دانلود امضاشده/عمومی با TTL ۶۰ ثانیه.
- `src/app/api/_lib/files.ts` — نگاشت پوشه به bucket، ثبت متادیتا، مجوزدهی.
- `src/app/api/health/dependencies/route.ts` و `src/app/api/system/status/route.ts` — probe سلامت storage.
- `scripts/verify-object-storage.mjs` — ابزار تأیید.
