# گزارش نهایی پذیرش Karixo — انتشار روی Runflare

**تاریخ:** ۲۰۲۶-۱۲-۰۲ · **شاخه:** `arena/d011a715-karixo-platform` · **HEAD:** `264c7d5a1131819aa4c36830e1680ddb4c2f9a09`
کار مبنا: گزارش قبلی (CI شش job سبز، contract 112/112، هویت 41/41، disposable 76/76، migration `0097`) نقطه شروع بود؛ این گزارش وضعیت واقعی پس از اجرای مستقل، پاک‌سازی و — برخلاف گزارش قبلی — **CI سبز واقعی روی همین SHA** را ثبت می‌کند.

## ۱. حکم نهایی: **NO-GO برای انتشار عمومی Production** ⚠️ مشروط

این شاخه اکنون یک حالت خودسازگار، تست‌شده و متمرکز بر **Runflare** دارد؛ اما GO فقط با شواهد زیر مجاز است که هنوز در دسترس نیستند:

1. staging واقعی روی Runflare (DB/secrets/DNS/TLS) و پذیرش مالک.
2. مانور backup/restore واقعی روی مقصد مستقل + اندازه‌گیری RPO/RTO (مکانیزم آن در CI سبز است؛ محیط staging/مقصد مستقل اجرا نشده).
3. اثبات ظرفیت/SLA در staging (ارقام localhost ≠ SLA تولید).
4. تصمیم RLS در سطح برنامه (کلید `DATABASE_RLS_CONTEXT_*` در هیچ محیطی provision نشده؛ جداسازی چند-کاربرهٔ کل برنامه ادعا نمی‌شود).
5. merge با تأیید مالک (CI این SHA سبز است؛ merge خودکار انجام نشده).

تا آن زمان: **NO-GO**. هیچ‌یک از این موارد را نمی‌توان با تست مصنوعی جایگزین کرد و نتیجهٔ سبزِ دروغین پذیرفتنی نیست.

## ۲. هش‌ها، CI و وضعیت worktree
- Commitهای این تحویل: `cf752e1` (پاک‌سازی) → `16d3f06` (fix مسیر بوت web: نقش fixture، RLS opt-in، تزریق KARIXO_RELEASE_SHA) → `264c7d5` (fix اتصال HOSTNAME) + این commit (گزارش). Base: `699b951` (merge PR #46).
- **CI روی `264c7d5`: هر ۶ job سبز** (Release candidate، run 46865871236 پس از rerun): Runflare image build and boot guard · Isolated database and recovery · Contracts and offline hosted build · Browser chromium/firefox/webkit (هر کدام ۳۹ passed).
- Chromium در یک run با `ECONNRESET` گذرا شکست و در rerun سبز شد؛ این flakiness در ریسک‌ها ثبت می‌شود و نباید نادیده گرفته شود.
- `git status` پس از commitها: **تمیز**. Build artifacts و `scripts/.build/` git-ignore هستند.
- Pushed: `origin/arena/d011a715-karixo-platform`.

## ۳. اصلاحات کلیدی این تحویل (Netlify/Gerdoo → Runflare)
**حذف کامل Netlify:** `netlify.toml`، `netlify/functions/*` (background worker و schedulerهای hourly/daily)، وابستگی `@netlify/plugin-nextjs` (۲ پکیج از lockfile)، مسیر standalone بسته‌بندی (`NEXT_PRIVATE_STANDALONE`/`NEXT_DEPLOYMENT_ID`)، `frame-src https://app.netlify.com` از CSP، و `KARIXO_MAINTENANCE_SECRET`/endpoint HTTP نگهداری. نگهداری حالا فقط Docker worker (`scripts/run-worker.mjs` + `maintenance-handler.ts`) است؛ gating با نقش PG کم‌اختیار + قفل advisory + صف، نه shared secret.
**حذف کامل Gerdoo:** `deploy/gerdoo/` حذف؛ محتوایش به `deploy/backup/` (publish/capture-object) و `deploy/runflare/` (web-start.sh، worker-grants.sql، server-rls.sql، identity-billing-grants.sql، postgres-roles.sql) منتقل و مسیرها در کد/تست/Dockerfile/CI به‌روز شد. `migrate:gerdoo*`/`check:auth:gerdoo` → `migrate:managed*`/`check:auth:managed`؛ `gerdoo-maintenance-handler.ts` → `maintenance-handler.ts`.
**کاهش سطح حمله/هک محیطی:** تشخیص محیط production اکنون fail-closed است: `isProductionRuntime()` فقط با `NODE_ENV=production` و عدم `CONTEXT=deploy-preview|branch-deploy` سبز است؛ هیچ `NETLIFY`/`VERCEL`/`VERCEL_ENV` در src/scripts/تست‌ها باقی نیست.
**CI:** job `Gerdoo image build and boot guard` → `Runflare image build and boot guard` (ساخت ۴ target، default=web روی 8080، EXPOSE 8080/3000، تست boot refusalها، fixture کانتینر). Step ساخت hosted: `test -f .next/BUILD_ID` (نه standalone). هیچ credential نتلیفای در build منتقل نمی‌شود (تست must-not-leak).
**Docker:** `web` و `runflare-web` (PORT=3000) با entrypoint Runflare؛ `release` با `node scripts/release-runflare.mjs` (migrate --remote → reference data → workflow mirror) و bundle build‌شده؛ `backup` با `deploy/backup/*`. `.dockerignore` بدون Netlify.
**docs:** ۶ سند Gerdoo/Netlify-only حذف؛ `FINAL-PRODUCTION-HANDOFF-FA.md` بازنویسی کامل برای Runflare؛ گزارش‌های فاز تاریخی با banner «سند تاریخی» علامت‌خوردند؛ README/.env.example/RUNFLARE-DEPLOY-FA.md/backup docs اصلاح؛ inventory دسترسی users بازتولید شد (تنها ۴ تغییر line number، صفر تغییر access site).

## ۴. احراز هویت، نشست و isolation
- شناسهٔ محیط و gateها (`devMode.ts`) fail-closed بازنویسی شد؛ تست ۱۵/۱۵ سبز (`src/tests/dev-mode-security.test.ts`) از جمله: production بدون marker، preview روی production، و رد مطلق test-auth در preview.
- تست‌های isolation بیرونی/truthfulness/pilot/KIV با markerهای جدید به‌روز شدند؛ همه سبز.
- هویت/staged-identity semantics تغییر نکرد (فقط rename)؛ نتیجهٔ امروز 76/76 suiteها این را تأیید می‌کند. اینکه قبلاً ۱۸ تست هویت شکست می‌خوردند مربوط به fixture/harness پیش از این شاخه بود؛ این تحویل فقط یکپارچگی env را حفظ کرد و هیچ semantic هویت را تضعیف نکرد.
- **ادعای جداسازی چند-کاربرهٔ کل اپ پشتیبانی نمی‌شود:** RLS سراسری فعال نیست؛ کلید HMAC transaction-bound (`DATABASE_RLS_CONTEXT_SECRET`) provision نشده؛ سرویس‌های payment/چت slices خاص RLS دارند. جدول `users` دارای policyهای RLS گزینشی است؛ ادعای «users کاملاً ایزوله است» نداریم — Grantهای 0062/0067/0077 و transaction-bound identity لزوماً مسیر را می‌پوشانند ولی rollout عملیاتی انجام نشده.
- مسیرهای pre-auth (OTP request/verify، recovery) در برابر enumeration و oracle سخت‌شده‌اند (تست‌های موجود سبز). RBAC tamper/step-up/نشست سبز.

## ۵. پایگاه داده، migration و 0097
- ۸۸ migration در journal (آخرین: `0097_booking_payment_race_recheck`).
- **`0097` بازدید عمیق شد:** تابع `karixo_rls_booking_payment_dirty` — `STABLE` + `SECURITY DEFINER` با `search_path` سنجاق‌شده، `REVOKE ALL FROM PUBLIC,authenticated` و `GRANT EXECUTE` فقط به `karixo_runtime` (و `karixo_backend_api` اگر وجود داشته باشد)؛ روی booking ناموجود `true` (fail-closed).
- **لاک و ترتیب:** CAS روی `(id,status,is_deposit_required,deposit_amount)` قفل سطر می‌گیرد؛ پرداخت همزمان یا (الف) قبلاً commit شده → re-read مقدار `dirty=true` → rollback کامل (status + event + stats) → `409 BOOKING_PAYMENT_REVIEW_REQUIRED`؛ یا (ب) منتظر قفل است → بعد از rollback ما commit می‌کند و پرداخت با CAS خودش وضعیت `cancelled` را می‌بیند. شکاف cancel-then-pay از سمت cancel بسته شد؛ سمت payment با gateهای 0068/0062 محافظت می‌شود.
- **اثبات اجرایی واقعی:** suite disposable `booking-payment-preview` (در اجرای امروز OK) مسابقه را با `pg_stat_activity` (انتظار روی Lock) می‌سازد و ثابت می‌کند: cancel به 409 برمی‌گردد، سطر `confirmed` باقی می‌ماند، `is_paid=true` ثبت می‌شود؛ cancel بدون پرداخت ۲۰۰ است. هر دو ترتیب مرتب و rollback کامل تأیید شدند.
- **idempotency/duplicate:** شکست `BookingPaymentRaceError` پیش از insert event رخ می‌دهد → هیچ event/transaction دوباره نمی‌نویسد؛ تست دقیقاً ۰→۱ event را می‌سنجد.
- نکتهٔ طراحی: وجود `request_id`/`offer_id` هم `dirty` تلقی می‌شود؛ یعنی رزروهای marketplace لینک‌شده از مسیر generic قابل cancel نیستند (نیازمند بازبینی مالی) — آزمون‌شده و در جهت امن بسته شد.
- Migration fixtureها از production grants استفاده نمی‌کنند (فایل‌های ایزوله `deploy/runflare/*-grants.sql` فقط در DB یک‌بارمصرف اعمال می‌شوند).

## ۶. نتایج واقعی تست‌ها (همان‌طور که اجرا شدند، نه همان‌طور که آرزو می‌کنیم)
| اجرا | نتیجه |
|---|---|
| `npx tsc --noEmit` | ✅ ۰ خطا |
| `npm run lint` | ✅ ۰ خطا |
| focused non-disposable (`scripts/tests`) | ✅ **112/113** (۱ skip عمدی) |
| disposable (`run-local-acceptance.sh disposable`) | ✅ **13/13** top-level suite (همه subtestها سبز؛ شامل race تست ۹۰۹۷ و worker least-privilege) |
| `src/tests/run-all.ts` (`active`) | ✅ **76/76 suite — ۲۳۲۹ بررسی سبز، ۰ شکست** |
| hosted preview build (`CONTEXT=deploy-preview`) | ✅ exit 0 — **228/228 صفحه**، `BUILD_ID` موجود |
| SEO/GEO HTTP smoke (build واقعی) | ✅ ۷۵ مسیر، ۴۴ صفحهٔ ایندکس‌پذیر |
| `run-local-hosted-check.sh` (TLS/target/backup-refusal) | ✅ هر دو gate سبز |
| inventory `users`-access | ✅ بازتولید و committed (فقط line-number drift؛ دوباره پس از fixهای آخر اعمال شد) |
| Docker build ۴ image + boot guard | ✅ **CI سبز**: `Runflare image build and boot guard` — ساخت `web`/`worker`/`release`/`backup`، default=web با EXPOSE 8080، refusalهای boot، fixture کامل کانتینر روی PG ایزولهٔ verified-TLS (liveness/readiness/worker effects/restart/graceful stop) |
| Backup fixture بومی (encrypted capture + isolated logical restore) | ✅ **CI سبز** (هر دو job؛ native fixture) |
| Playwright chromium/firefox/webkit | ✅ **CI سبز** (۳۹ passed هر کدام + reviewer MFA/evidence؛ یک ECONNRESET گذرا در chromium که در rerun سبزش است) |
| Restore drill روی staging/مقصد مستقل | ❌ **اجرا نشد** (نیازمند محیط staging واقعی) |
| Backup end-to-end روی دادهٔ واقعی | ❌ **اجرا نشد** (نیازمند مقصد مستقل و pg_dump/age/rclone محیط واقعی) |
| `npm test` بدون DB | اجرا نشد برای DB-backed suites (دیتابیس محلی ماندگار وجود ندارد) |

## ۷. وضعیت cleanup و بهداشت کد
- حذف: netlify.toml، functions، plugin، کامل `deploy/gerdoo/`، ۴ سند Gerdoo/Netlify-only (runbook/audit/procurement/acceptance + kiv boundary)، `.netlify/` ignore، dead exports مربوط به Netlify.
- هیچ capability بدون review حذف نشد: migration checksum/marker (`managed-migration-state`) نگه داشته شد (دوباره استورد شد)؛ `sync-workflow-mirror`، `workflow-profile-source`، `managed-target` همه حفظ و تست‌شده‌اند.
- تست‌های موقت/diagnostic هیچ باقی نمانده؛ تست‌های دائمی حفظ شدند.
- تست inventory قبل از fail (deepEqual روی JSON چک‌این‌شده) پس از drift خط شماره بازتولید شد — این رفتار عمدیِ تست است، نه تضعیف آن.
- هیچ debug/temp file باقی نماند؛ `.next` و `worker-build` ignore هستند.

## ۸. مهاجرت Netlify/Gerdoo → Runflare: وضعیت حذف
- هیچ وابستگی اجرایی/بیلد/CI به Netlify یا Gerdoo باقی نمانده (grep کامل: فقط banner تاریخی گزارش‌ها، قاعدهٔ guard روی `netlify.toml`، و `@sentry/vercel-edge` به‌عنوان peer optional ترانزیتی Sentry — مستقیم نیست و قابل حذف نیست).
- `package.json`: هیچ `@netlify/*`؛ اسکریپت‌ها با نام managed.
- CI branch `arena/**` روی `264c7d5` **سبز است**؛ merge همچنان نیازمند تأیید مالک است و این SHA بدون آن release نهایی نیست.
- نکتهٔ مهم: CI دو باگ واقعی در مسیر بوت وب پیدا کرد که هیچ تست محلی‌ای نمی‌گرفت: (۱) fixture نقش web را مثل production (`karixo_runtime`) نمی‌ساخت → preflight هرگز بالغ نمی‌شد؛ (۲) `web-start.sh` مقدار `HOSTNAME` تزریق‌شده توسط docker را مبنای bind می‌گرفت → وب بالا می‌آمد ولی روی ‎127.0.0.1 شنیده نمی‌شد (local sim آن مسیر را دور می‌زد؛ CI آن را گرفت). هر دو اصلاح و ثبت شد.

## ۹. آمادگی Runflare
- `Dockerfile` (Node 22 bookworm-slim، ۴ target)، `deploy/runflare/web-start.sh` (preflight `startup-check.mjs` → `next start` روی 0.0.0.0:$PORT)، healthcheck `/api/live`، SIGTERM، `USER node/postgres`، `.dockerignore` صحیح.
- Deploy command: `node scripts/release-runflare.mjs` (fail-closed بودن بدون `DATABASE_URL`/`MIGRATION_DATABASE_URL`، رد `deploy-preview/branch-deploy`، مهاجرت فقط از اینجا نه از start).
- نقش‌ها: `deploy/runflare/postgres-roles.sql` (fresh) و `scripts/adopt-runflare-postgres.mjs` (موجود؛ ownership با lock_timeout، پل ACL legacy). TLS `verify-full` اجباری؛ Web بدون DDL/ownership؛ Worker کم‌اختیار.
- **نیازمند تأیید مالک:** آیا Runflare پلن شما Dockerfile path/target را می‌پذیرد؟ — هر دو حالت پوشش داده شده (`runflare-web` روی 3000 / default روی 8080)؛ target نباید `release`/`backup` باشد.
- Worker بدون ingress؛ در صورت رد سرویس بدون پورت، cron خصوصی با همان SHA و env جایگزین شود (مستند در RUNFLARE-DEPLOY-FA.md).

## ۱۰. بکاپ/بازیابی، ظرفیت و پایداری
- **بکاپ:** `capture-postgres-backup.mjs` (snapshot repeatable-read RO → `pg_dump --format=custom` → `pg_restore --list` + decode کامل به /dev/null → age+rclone publish با `--immutable` و SHA read-back) از نظر gateها در `run-local-hosted-check.sh` تأیید شد؛ مانور end-to-end (decrypt + restore به DB تازه + بازشمارش rows/ACL) در **fixture native CI سبز است** (encrypted capture + isolated logical restore). **هیچ شاهدی روی محیط واقعی/مقصد مستقل وجود ندارد. RPO≤۵min/RTO≤۱h هنوز با اجرای واقعی اندازه‌گیری نشده‌اند.**
- **ظرفیت:** آخرین ارقام تاریخی محلی (۵۰ session، ۱۵۰ req، P95≈۵۷۵–۶۲۷ms؛ chat history ۲۴ هم‌زمان P95>۱s؛ pool=10 پایدارتر از 16) — محلی و تاریخی‌اند، نه SLA تولید.
- **پایداری:** SIGTERM/restart، worker heartbeat، retry/dead-letter صف در تست‌های ایزوله سبز؛ هیچ load test staging انجام نشده.

## ۱۱. محدودیت‌های واقعی این محیط (آنچه من نمی‌توانم اثبات کنم)
1. Docker daemon در دسترس نبود → imageها **محلی** ساخته نشدند؛ ساخت و boot guardها در CI انجام و سبز شدند. هیچ‌کدام به‌عنوان اثبات staging/تولید تلقی نمی‌شوند.
2. Playwright browsers محلی نصب نبود → آزمون‌های UI فقط در CI اجرا شد (۳ مرورگر × ۳۹ سناریو، سبز؛ یک ECONNRESET گذرا).
3. ابزارهای backup و محیط مقصد وجود نداشتند → مانور end-to-end فقط روی fixture ایزولهٔ CI؛ روی دادهٔ واقعی هیچ backup/restore اجرا نشد.
4. هیچ دسترسی به Runflare/PG تولید، secrets، DNS یا S3 وجود نداشت/استفاده نشد.
5. LLM/PSP sandbox/OTP واقعی فراخوانی نشد (همه fixture/test-double).

## ۱۲. ریسک‌های باقی‌مانده
- **بالا:** عدم restore drill روی staging → ممکن است خرابی داده فقط در بازیابی واقعی کشف شود؛ RLS سراسری اثبات‌نشده؛ merge هنوز با تأیید مالک انجام نشده؛ flakiness CI مرورگر (ECONNRESET یکباره) — با retry سبز شد ولی ریشه‌یابی نشده.
- **متوسط:** P95 چت > آستانهٔ ۵۰۰ms؛ 0097 cancel برای bookings لینک‌شده ۴۰۹ می‌دهد (در جهت امن) ولی جریان مالی برای آن‌ها باید عملیاتی باشد؛ `drizzle/pending` (0043...) خارج journal است؛ drift شاخص‌ها طبق reportهای قبلی.
- **پایین:** bannerهای تاریخی در اسناد؛ آمار تاریخی در READMEها.

## ۱۳. آنچه برای GO لازم است (به ترتیب)
1. تأیید و merge توسط مالک (CI روی `264c7d5` سبز است) طبق فرآیند PR.
2. staging Runflare: سرویس release با `release-runflare.mjs --check` → migrate؛ web/worker بالا؛ smoke روی `/api/live` و یک مسیر read-only (boot path و readiness روی CI و شبیه‌سازی محلی verified شده).
3. restore drill واقعی: backup از staging → restore به DB جدا → verify ledger/ACL/آخرین تراکنش → ثبت RPO/RTO اندازه‌گیری‌شده.
4. load test staging با چند حساب مستقل؛ هدف P95<۵۰۰ms یا ثبت رسمی ریسک.
5. تصمیم مالک دربارهٔ فعال‌سازی RLS سراسری (provision کلید + FORCE + پوشش جدول‌ها) یا سند ریسک امضاشده.
6. تأیید TLS/DNS/CDN/WAF و monitoring بیرونی؛ فقط پس از آن cutover طبق `docs/FINAL-PRODUCTION-HANDOFF-FA.md` §۱۳.

## ۱۴. جمع‌بندی
آنچه این تحویل ثابت کرد: انسجام مخزن، typecheck/lint/تست‌های محلی (۲۳۲۹ بررسی + build واقعی + SEO) سبز است؛ رقابت payment/cancel با شواهد واقعی بسته شد؛ وابستگی Netlify/Gerdoo کاملاً حذف و مسیر Runflare یکپارچه شد؛ **و CI هر ۶ job روی این SHA سبزه** — از جمله build چهار image، boot guard واقعی روی PG ایزولهٔ TLS، fixture backup/restore بومی، و سه مرورگر. آنچه هنوز ثابت نشده: staging واقعی، restore روی دادهٔ واقعی، SLA، RLS سراسری، و merge با تأیید مالک. تا تکمیل §۱۳، **NO-GO** است و هیچ ادعای readiness تولیدی پذیرفتنی نیست.
