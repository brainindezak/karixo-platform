# راهنمای تحویل و راه‌اندازی کاریکسو روی Gerdoo Cloud

**تفکیک پذیرش:** سازوکار پرداخت و KYC در fixture آزموده می‌شود؛ پروژه، DNS/TLS، DB/S3، restore و پذیرش Merchant روی گردو هنوز بر عهدهٔ مالک است. [گزارش](GERDOO-REPOSITORY-AUDIT-FA.md).

این سند معیار **استقرارپذیری نرم‌افزار** است، نه مجوز استقرار واقعی، انتقال داده، استعلام یا تأیید Production. Netlify معیار تحویل نیست؛ برای Gerdoo اجرا و زمان‌بندی مستقل است. [نمونهٔ محیط تک‌نقشی](../deploy/gerdoo/runtime.env.example)، [Compose مرجع](../deploy/gerdoo/compose.yaml) و [.env.example عمومی‌تر](../.env.example) فقط الگو هستند؛ مقادیر واقعی فقط در Secret Store و بین processهای مجاز.

## ۱. منابعی که مالک در پنل انتخاب می‌کند

| منبع | الزام عملیاتی |
|---|---|
| Web | کانتینر مستقل، CPU/RAM مطابق بار، پورت داخلی 8080 روی Ingress HTTPS، `GET /api/live` برای liveness، `GET /api/health` برای readiness، restart بعد خروج و حداقل ۴۵ ثانیه مهلت SIGTERM، `init` در صورت پشتیبانی. health وابسته به DB را liveness نکنید. |
| Worker | کانتینر مستقل و خصوصی، بدون Ingress/Port/Secret درگاه یا OTP، restart و ۴۵ ثانیه مهلت توقف؛ شواهد heartbeat/queue را خارج از process پایش کنید. شروع با یک replica؛ قفل و dedupe برای rolling overlap است. |
| PostgreSQL | شبکهٔ خصوصی، TLS با گواهی منطبق با DNS، CA معتبر، چهار login متمایز Web/Worker/Migration/Backup و marker مستقل. ظرفیت pool: `Web replicas × DATABASE_POOL_MAX + Worker replicas × 1 + slots عملیات و مانیتورینگ` و headroom. jobهای Release، backup و maintenance برای قفل/snapshot به اتصال مستقیم PostgreSQL نیاز دارند، نه transaction pooler. |
| Object Storage و اسکن | اگر S3 سازگار Gerdoo تمام آزمون‌های SigV4، PUT checksum، HEAD، Range/GET امضاشده و CORS محدود را قبول کرد، `STORAGE_PROVIDER=s3`؛ در غیر این صورت S3 سازگارِ مستقل. `PROFILE`، `PORTFOLIO`، `REQUESTS`، `CHAT`، `VERIFICATION` با bucket و کلید جدا، همه private؛ ثبت عمومی صرفاً از routeهای مجاز، مدارک هرگز عمومی. clamd خصوصی با امضاهای به‌روز، timeout و حد حجم منطبق؛ پورت clamd عمومی نشود. اقلام قدیمی در backend قدیمی باقی بمانند تا manifest و restore تأیید شوند. |
| Release/Backup | job تک‌اجرایی خصوصی بدون ingress؛ در نبود Job/Cron پنل، runner خصوصی با شبکهٔ مجاز را با همین image به کار بگیرید. Registry digest، mount فقط‌خواندنی برای CA/rclone، فضای scratch خصوصی رمز‌شده و destination پشتیبان مستقل. |
| وابستگی‌های پنلیِ تأییدنشده | پشتیبانی پنل از Compose، private network/DNS، policy خروجی ثابت، job/cron، health probe جدا، mount، signal grace، PostgreSQL TLS CA، S3 checksum و scheduler retention. اگر پنل تنها single-container ارائه می‌دهد، Web و Worker را به‌عنوان دو سرویس separate تعریف کنید؛ برای Release و Backup از private runner استفاده کنید. |

## ۲. Build، استقرار افزایشی و برگشت

همهٔ targetها باید از **یک build context و origin همان محیط** ساخته شوند. Dockerfile چندمرحله‌ای عمداً مشترک است اما artefact و entrypoint چهار نقش مستقل‌اند. اگر `RELEASE_SHA` به‌عنوان Build Argument ارسال شود، باید commit واقعی ۴۰ کاراکتری lowercase hex باشد و برای تمام targetهای همان release یکسان بماند. اگر پنل این آرگومان را ارائه نکند یا خالی بگذارد، Dockerfile به‌صورت خودکار یک fingerprint قطعی ۴۰ کاراکتری از محتوای build context می‌سازد؛ Web و Worker همان شناسه را از فایل داخل image می‌خوانند. این fingerprint شناسهٔ محتواست و نباید به‌عنوان Git commit گزارش شود. Build به DSN، توکن واقعی، migration و Netlify نیاز ندارد. برای builderهایی که target انتخاب نمی‌کنند، آخرین stage با نام `default` از `web` مشتق شده است؛ بنابراین build معمولی، سرویس Web با پورت 8080 را تولید می‌کند. `NEXT_PUBLIC_SITE_URL` در صورت عدم ارسال، به `https://karixo.ir` محدود می‌شود؛ برای Staging حتماً origin واقعی همان محیط را به‌عنوان Build Argument بدهید. تنظیم Runtime به‌تنهایی مقدار build-time کلاینت و canonical را عوض نمی‌کند. از registry خصوصی با digest و tag غیرقابل تغییر استفاده کنید.

```sh
SHA=$(git rev-parse HEAD)
for target in web worker release backup; do
  docker build --target "$target" --build-arg RELEASE_SHA="$SHA" \
    --build-arg NEXT_PUBLIC_SITE_URL=https://staging.example.invalid \
    -t "karixo-$target:$SHA" .
done
```

1. در مقصد خالی یا clone مجاز، نقش‌ها و `karixo_ops.managed_target` را طبق [طرح migration](production-migration-plan-fa.md) و [راهنمای پذیرش گردو](gerdoo-staging-acceptance-fa.md) آماده کنید. marker و endpoint مستقل از DSN و خارج از dump انتخاب شوند. قبل از اجرا snapshot و بازیابی fixture را ثبت کنید.
2. Release image و اتصال verify-full: `sh deploy/gerdoo/release.sh plan` با URL نقش بررسی مجاز؛ سپس `... apply` فقط با `MIGRATION_DATABASE_URL` و `KARIXO_ALLOW_RELEASE_MIGRATION=YES`. build و بوت Web هیچ DDL انجام نمی‌دهند. advisory lock runner، نشانگر migration ناقص و checksum را دور نزنید. journal به‌ترتیب `0051`، `0052`، `0055`، `0056` و `0057` دارد؛ `0055` فقط queue موجود و heartbeat را گسترش می‌دهد. `0056_bound_step_up` را پیش از Web جدید اعمال و verify کنید؛ برای این تغییر همزمان Web قدیمی و جدید سرو نکنید. رکورد و چالش قبلی به نشست قابل انتساب نیست و کاربران باید مجدد احراز کنند. `0043_platform_schema_health` یک patch خارج از journal با `CREATE INDEX CONCURRENTLY` است؛ طبق runbook DBA، فایل را با psql و **بدون `--single-transaction`** بعد از plan مصوب روی هدف تأییدشده اجرا کنید. KIV `0050` و Identity `0053/0054` migrationهای صریح جدا هستند؛ آن‌ها را از web startup یا مهاجرت DB عادی فعال نکنید.
3. `server-rls.sql` برای نقش Web، `worker-grants.sql` برای گروه `karixo_worker NOLOGIN NOBYPASSRLS` و login اختصاصی Worker اعمال شوند. Web از heartbeat فقط SELECT می‌گیرد؛ هیچ مجوز صف و هیچ نقش worker به کاربران authenticated/anon ندهید. پیش از تکرار هر فایل grant/policy وضعیت موجود را بازبینی کنید. `sh deploy/gerdoo/release.sh verify` را با URL نقش Web و envهای origin/احراز اجرا کنید (read-only). نگهداری audit با DR و سیاست سازمانی هماهنگ شود.
4. Worker و Web را با `KARIXO_DEPLOYMENT_ENV=staging`، marker مقصد و secretهای **متفاوت** بالا بیاورید؛ تست readyness/secure cookie/role/API/S3 را فقط با fixture، سپس protected dependency probe و heartbeat را ببینید. برای Production، پروژه و منابع جدا و `KARIXO_DEPLOYMENT_ENV=production`؛ test auth و provider mock و identity pilot خاموش.
5. **حفاظ برداشت:** `0057_withdrawal_identity_snapshot` را هم قبل از Web جدید اعمال کنید. در Gerdoo درخواست، تأیید و ثبت تکمیل برداشت بدون شاهد معتبر هویت و نسخهٔ حساب مقصد مسدود است. نسخهٔ مقصد هنگام تغییر فیلدهای امنیتی افزایشی است؛ برگرداندن مقدار قبلی شاهد را احیا نمی‌کند. درخواست‌های قدیمی شاهد ندارند؛ backfill یا ثبت دستی «پرداخت شد» انجام ندهید. pending قبلی فقط پس از بررسی تیم مالی قابل رد/بازگشت وجه است؛ مورد درحال‌پردازش قدیمی را خارج از این مسیر با صورتحساب بانکی تطبیق دهید و تا تعیین تکلیف انتقال تازه انجام ندهید. `IDENTITY_ENFORCE_STAGING_SETTLEMENT` فقط برای staging ثبت‌شده است و راه فعال‌سازی برداشت واقعی در Production نیست. سایر مسیرهای پرداخت و callback تغییری نکرده‌اند.
6. **برگشت نسخه:** Web/Worker/Release SHA را ثبت کنید. ابتدا deploy یا Worker جدید را متوقف کنید؛ Web قبلی با schema افزایشی از نظر DDL سازگار است، ولی بازگشت به Web پیش از `0056` حفاظت جدید MFA و برداشت را حذف می‌کند. اگر ناچار به برگشت هستید، مسیرهای حساس متکی به step-up (از جمله بررسی هویت و اقدامات staff مالی/مدیریتی) را از ingress مسدود یا Web را در maintenance نگه دارید تا نسخهٔ دارای کنترل دوباره فعال شود. down کردن `0056` یا `0057` با Web جدید مجاز نیست. برای برگشت به Worker قبل از `0055`، آن Worker انواع maintenance را نمی‌شناسد. توقف schedulers، snapshot، مجوز DBA و دستور ایزولهٔ زیر قبل از روشن کردن Worker قدیم لازم است؛ receiptها و history حذف نمی‌شوند. schema جدید را به‌صورت عادی نگه دارید؛ down الزامی نیست و مقصد واقعی را درجا restore نکنید. نگه داشتن UI قدیمی با queue جدید، دلیل برای برگرداندن دیتابیس نیست.

```sql
-- فقط نقش عملیات مجاز، هدف مستقل تأییدشده و پس از توقف Worker:
BEGIN;
SELECT pg_advisory_xact_lock(hashtext('karixo_managed_migrate'));
UPDATE public.release_jobs
SET status='dead', completed_at=clock_timestamp(), last_error_code='OPERATOR_WORKER_ROLLBACK'
WHERE status='pending' AND kind<>'release_probe';
COMMIT;
```

## ۳. Worker، پایش و سلامت

Worker شش کار موجود را انجام می‌دهد: تأیید خودکار booking پس از safety window (فقط تغییر وضعیت، **بدون** انتقال پول)، پاک‌سازی OTP منقضی و slot هر ساعت، انقضای درخواست و retention معمول/سنگین هر روز. در همان DB، UTC bucket، کلید dedupe، `SKIP LOCKED`، قفل مشترک migration، commit اثر/receipt/audit، حداکثر پنج تلاش با backoff و dead state اجرا می‌شوند. فقط پنجرهٔ جاری بعد از قطعی ساخته می‌شود و گذارهای قدیمیِ هنوز واجد شرط در اجرای بعدی بررسی می‌شوند. از اجرای همزمان cron قدیمی maintenance و loop جدید در یک مقصد خودداری کنید. هیچ handler زیبال، payout، ملی‌پیامک یا API.ir وارد این صف نشده است؛ عملیات خارجی نیمه‌تمام باید reconcile شود، نه retry کور.

- `/api/live` فقط پاسخ process. `/api/health` اتصال و خواندن schema پایه. `/api/health/dependencies` با Bearer خصوصی و 404 برای دیگران: S3 HEAD چهار bucket، heartbeat همان SHA، تأخیر صف بیش از ۱۰ دقیقه، dead اخیر ۲۴ ساعت و شمار socketهای pool. مانیتور باید 503، نبود heartbeat و backlog را هشدار دهد، نه restart بی‌دلیل Web.
- `KARIXO_API_LOGGING=true` ثبت ساختاریافتهٔ خانوادهٔ API، method/status/latency و request ID تولیدشدهٔ سرور را فعال می‌کند؛ پیش‌فرض نمونه‌برداری ۱۰۰۰ از ۱۰٬۰۰۰ پاسخ و همهٔ 5xx است. تنظیم Ingress/log drain، Sentry و metric store مستقل با مالک است؛ cookie، body، سند، شبا، موبایل، token و URL امضاشده را حذف کنید. current request ID را با `x-request-id` و `x-correlation-id` حمل کنید. در Worker JSON محدود و `scheduled_runs` منبع اثر موفق و `release_jobs` منبع شکست است. `429`های quota، انتظار pool، p95، lag، backup کهنه و Sentry بدون PII را گیت کنید.

## ۴. Backup، فایل، Restore و retention

- DB: image `backup` با CA، نقش read-only، `KARIXO_ALLOW_BACKUP_CAPTURE=YES` و مقصد مستقل؛ `scripts/capture-postgres-backup.mjs` از PostgreSQL با `verify-full` و target pin dump گرفته، age رمز می‌کند و hash ciphertext را پس از بازخوانی کامل کنترل می‌کند. کلید decrypt در Job نیست. WAL/PITR سرویسِ مدیریت‌شده را جداگانه روشن و مانور کنید؛ یک dump جایگزین آن نیست.
- فایل: در همان image با `--entrypoint bash` و آرگومان `deploy/gerdoo/capture-object-backup.sh`. aliasهای rclone جدا: `source-objects` فقط list/get همان bucket/prefix؛ `independent-backup` فقط put/get، بدون delete، در حساب یا زیرساخت مستقل. برای $N$ bucket یا backend قدیمی، capture جدا با prefix مقصد مجزا. ابزار object key، checksum محتوا و ساختار را حفظ می‌کند و با تغییر هم‌زمان source مقایسهٔ کامل رد می‌شود. زوج DB/files به‌طور اتمی snapshot نمی‌شود؛ از توقف کنترل‌شدهٔ نویسنده یا فهرست نسخه‌های immutable و یک UTC cut مشترک استفاده کنید. scratch برای هم‌زمانی فایل‌های خام، tar و ciphertext جا داشته باشد (حداقل سه برابر payload با حاشیه). خروجی را بعد از replication مستقل authoritative بدانید.
- Restore: checksum ciphertext را با نام ثبت‌شده و inventory مستقل مقایسه؛ در محیط آفلاین با age decrypt، `pg_restore --exit-on-error --no-owner --no-acl` روی DB خالی، و `tar --no-same-owner --no-same-permissions -xf` در scratch خالی + `sha256sum -c SHA256SUMS` برای فایل. فایل‌ها به bucket بازیابیِ جدا `rclone copy --immutable`، سپس شمار/manifest/کلیدهای قدیمی، ACL، docs خصوصی و signed read مرور شوند. نقش‌ها، marker جدید، TLS و grant دوباره؛ هرگز به مقصد اصلی restore نکنید. [DR تفصیلی](backup-and-disaster-recovery-fa.md).
- پیشنهاد شروع برای مالک: daily ۱۴ روز، weekly ۸ نسخه، monthly ۱۲ نسخه طبق قانون/تهدید؛ lifecycle در **حساب مقصد مستقل** اعمال شود نه با Web. فقط quarantine/staging prefix کوتاه‌عمر (پس از پنجرهٔ upload) خودکار حذف شود؛ روی مسیرهای durable یا legacy lifecycle حذف نگذارید تا inventory/hold/retention کتبی تصویب شود. مانور restore ماهانه، checksum، زمان بازیابی و RPO/RTO ثبت شوند.

## ۵. اتصال‌های مالک و آزمون پس از استقرار

- ملی‌پیامک و زیبال reimplementation نشده‌اند. Secretهای جدا، origin، دامنهٔ callback `/api/payments/callback` و webhook موجود، الگوی OTP، IP خروجی/محدودیت provider و عدم اشتراک credential Production؛ هیچ تراکنش واقعی برای smoke. نتیجهٔ OTP، Callback/Verify و idempotency را در sandbox مجاز یا با fixture بسنجید.
- Identity مرحلهٔ مجزا: DB مستقل با بخش `staging` در نام و marker `IDENTITY_GERDOO_TARGET_ID` برابر marker ثبت‌شده، TLS verify-full، و attestation زندهٔ DB قبل از egress؛ `0053` سپس `0054` در schema کنترل‌شده و پس از تأیید مالک. `[IDENTITY_GERDOO_TARGET_ID]` به‌تنهایی هیچ دسترسی API.ir نمی‌دهد. فهرست fixture/بودجه و [چک‌لیست احراز](OWNER-STAGING-SETUP.md) لازم‌اند. شرکت worker job خصوصی جداست؛ command در Release image: `npm run identity:worker -- deliver` و `-- cleanup` با runtime production، نه داخل web. KIV فقط روی DB/volume/model مجازِ جدا فعال شود؛ pilot نتیجهٔ مصنوعی را به grant KIV یا payout تبدیل نمی‌کند.
- بعد از بالا آمدن: لایونس/ریدینس، probe توکن‌دار، TLS/هدر و عدم cache دادهٔ خصوصی، session و role، یک فایل مصنوعی private و خواندن مجاز/رد کاربر دیگر، استعلام و پرداخت بدون egress واقعی، restart Worker و دیده شدن فقط یک receipt، گزارش backup و بازیابی نوبت بعدی. DNS و Production خارج از این تحویل‌اند.
