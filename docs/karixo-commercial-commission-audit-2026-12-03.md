# ممیزی سیاست پرداخت و کمیسیون Karixo

تاریخ: ۲۰۲۶-۱۲-۰۳

وضعیت تصمیم: **NO-GO برای انتشار/فعال‌سازی سیاست تجاری جدید**.

دامنهٔ اجرا: بررسی کد و migrationهای checkout؛ هیچ عملیات مالی واقعی، استعلام درگاه، دسترسی به DB زنده، تغییر env، استقرار، commit یا push انجام نشد.

## ۱. سلامت شاخه و تغییرات قبلی

- شاخهٔ فعال: `arena/132204cb-karixo-platform`
- `HEAD` و مبنای branch هر دو: `bbe5496b8694205fef96e98369d8b263cd1edd26`
- هنگام شروع این مأموریت working tree شامل تغییرات ذخیره‌شدهٔ ممیزی onboarding قبلی بود. آن فایل‌ها، migration `0113` و تغییرات تست دست‌نخورده حفظ شدند؛ reset، checkout یا پاک‌سازی انجام نشد.
- در این مأموریت فقط همین گزارش افزوده شد. عمداً نرخ یا مسیر پرداخت فعال را به‌صورت نیمه‌کاره تغییر ندادم: pipeline موجود پول مشتری را وارد مسیر escrow/payable می‌کند و راه مستقل وصول کمیسیون از متخصص ندارد؛ تغییر rate به‌تنهایی می‌توانست به برداشت نادرست یا ثبت بدهی غیرقابل وصول منجر شود.

## ۲. معماری مالی واقعی موجود

| حوزه | مسیر/مدل موجود | رفتار اثبات‌شده از کد |
|---|---|---|
| بازارگاه و قرارداد | `requests`, `offers`, `POST /api/offers/[id]/accept`, `src/services/finance/contract-service.ts`, `service_contracts` | پذیرش پیشنهاد در transaction، پیشنهادهای دیگر رد و قرارداد مالی در همان مسیر ساخته می‌شود. `service_contracts.request_id` یکتا است، ولی FK آن در migration `0020` با `ON DELETE CASCADE` ساخته شده؛ بنابراین خود قرارداد در صورت حذف request می‌تواند حذف شود (مسیر مجاز و عملیاتی حذف request در این ممیزی پیدا نشد، اما تضمین حفظ سابقه فقط از این FK تأمین نمی‌شود). مبلغ snapshot از `offer.price` می‌آید؛ فیلدهای `total_amount`, `amount_minor`, feeها، `fee_policy_id/version` و `payment_terms` دارد. قرارداد مستقیم به `bookings` وصل نیست. |
| تکمیل بازارگاه | `POST /api/workflows/request-transition`, `src/core/workflows/requestStateMachine.ts` | متخصص وضعیت خدمت را تکمیل می‌کند و شاهد/یادداشت ثبت می‌شود؛ وضعیت escrow همگام می‌شود. مسیر موجود تأیید دوطرفهٔ مبلغ نهایی، قفل اختلاف مبلغ یا بازنویسی قرارداد با amendment ندارد. |
| رزرو مستقیم | `POST /api/bookings`, `bookings`, `GET /api/bookings/[id]/payment-preview` | رزرو جدول و lifecycle خودش را دارد. endpoint پرداخت فقط preview بدون side effect می‌سازد و full payment را می‌پذیرد؛ مسیر create/verify مستقل و یکپارچه با `service_contracts` یا invoice کمیسیون پیدا نشد. مبلغ رزرو هم قرارداد نهاییِ دارای approval دوطرفه نیست. |
| سیاست کارمزد | `fee_policies`, `payment_policies`, `src/core/finance/feeEngine.ts`, `src/services/finance/contract-service.ts` | مدل فعلی `customerFee` و `specialistFee` را دارد؛ resolver در `contract-service.ts` ترتیب service سپس category سپس global دارد، specialist scope و priority ندارد و به قواعد ثابت legacy fallback می‌کند. اعتبار زمانی در policy موجود است اما دلیل تغییر/مدیریت کامل آن پیاده نشده است. |
| موتور legacy | `src/core/finance/commissionEngine.ts`, `src/core/finance/platformRates.ts`, `src/db/seed.ts` | نرخ seed عمومی ۱۰٪ است. `DEFAULT_COMMISSION_RULES` قواعد ۸٪ category facilities، ۱۲٪ digital و fee ثابت ۱٬۰۰۰٬۰۰۰ برای مبلغ‌های بالاتر از ۵۰٬۰۰۰٬۰۰۰ دارد. این قواعد در fallback قراردادهای جدید قابل اعمال‌اند. در این ممیزی حذف/ویرایششان انجام نشد تا اثر تاریخی/تجاری‌شان بدون تصمیم و تطبیق داده تغییر نکند. |
| quote API | `/api/payments/commission`, `/api/payments/rules`, `/api/payments/quote` | commission endpoint خروجی محاسباتی است، invoice نیست؛ از `amount`, `categoryId`, `specialistId` درخواست برای quote استفاده می‌کند. endpoint rules مقدار ثابت مبتنی بر تنظیم seed را برمی‌گرداند. preview intent نیز فقط خروجی JSON است، نه جدول/intent پایدار. |
| پرداخت بازارگاه | `/api/payments/create`, `/api/payments/verify`, `/api/payments/callback`, `/api/payments/webhook`, `src/app/api/_lib/payments.ts` | `payments` همان رکورد پرداخت مشتریِ یک request است. server مبلغ را از قرارداد/پیشنهاد می‌گیرد، سپس callback فقط شناسهٔ candidate است و سرور از provider استعلام می‌کند. برای ثبت موفق، `transactions` و `escrows` ساخته و `walletService.recordCapture` فراخوانی می‌شود؛ بنابراین این مسیر مدل «مشتری مستقیم به متخصص / Karixo پول را نگه نمی‌دارد» نیست. کارمزد در snapshot از سهم پرداختی متخصص کسر می‌شود، نه invoice مستقل متخصص. |
| PaymentIntent/Attempt | `payments`, `payment_attempts`, `src/core/finance/payment-intent-preview.ts` | جدول مستقلی به نام `payment_intents` وجود ندارد. `payment_intent_preview` صرفاً preview است. `payment_attempts` در schema و migration وجود دارد اما در مسیر اپلیکیشن جست‌وجو‌شده insert نمی‌شود؛ تلاش‌های قدیمی داخل row پرداخت نگه‌داری می‌شوند. idempotency/open-attempt حفاظت‌هایی برای پرداخت مشتری دارند، نه invoice کارمزد متخصص. |
| provider و callback | `src/services/payment/payment-service.ts`, `zibal-provider.ts`, `zarinpal-provider.ts` | `LIVE_PROVIDER_CONTRACTS_VERIFIED = false` است؛ adapterهای واقعی در مسیر production fail-closed باقی می‌مانند. refund adapterها نیز قرارداد واقعی refund را پیاده‌شده اعلام نمی‌کنند. mock برای تست مجاز است، نه اثبات وصول واقعی. Callback/webhook پیام موفق مرورگر را به‌تنهایی معتبر نمی‌داند و مسیر فعلی را با user مشتری اجرا می‌کند؛ برای پرداخت متخصص باید dispatch، ownership و RLS جداگانه طراحی شود. |
| ledger و escrow | `transactions`, `escrows`, `wallets`, `settlements`, `ledger_entries`, `src/services/wallet/wallet-service.ts`, `src/services/finance/ledger-service.ts` | این ساختار قدیمی و فعال، escrow، specialist payable، release، withdrawal و journal ثبت می‌کند. migrationهای `0068` تا `0073` writeها را با RLS/trigger/proof محدود می‌کنند. این‌ها شواهد معماری custody فعلی هستند و جای invoice بدهی کمیسیون را نمی‌گیرند. |
| refund و dispute | `refunds`, `disputes`, `/api/refunds/*`, `/api/tickets/*`, `/api/finance/escrows/*` | refund به پرداخت/escrow مشتری متصل است؛ مسیر provider در شرایط فعلی fail-closed است و partial refund عملیاتی عمومی نیست. اختلاف از مسیر ticket/dispute و state escrow کنترل می‌شود؛ برای بدهی invoice متخصص یا بخش مورد اختلاف قرارداد مدل مشترک ندارد. |
| مدیریت مالی | `/api/admin/finance`, `/api/admin/finance/fee-policies`, `/api/admin/finance/payment-policies`, `/admin/finance`, `/admin/settings` | خواندن گزارش مالی و POST versioned policy endpoint وجود دارد. fee-policy POST دسترسی staff `admin.finance.manage` و step-up می‌خواهد، اما body فعلی دلیل واقعی، specialist scope، اولویت و بازهٔ زمانی قابل تعیین ندارد؛ `writeFinancialAudit` هم جدا از درج policy است و خطای audit را swallow می‌کند. پنل `/admin/settings` نرخ ۱۰٪ را در state محلی نگه می‌دارد و دکمهٔ ذخیره فقط toast زمان‌دار نشان می‌دهد؛ آن نرخ به DB/API ذخیره نمی‌شود. صفحهٔ قابل استفاده برای ایجاد/دیدن تاریخچهٔ fee policy در پنل مالی پیدا نشد. |
| RLS و audit | `drizzle/0062_realtime_runtime_roles.sql`, `0068`–`0073`, `0088`–`0093`, `financial_audit_logs` | payments/transactions/escrows/refunds/ledger مسیرهای guard‌شدهٔ RLS/trigger دارند. `fee_policies` و `service_contracts` در allowlist دسترسی جدول runtime دیده می‌شوند، اما در migrationهای بررسی‌شده policy RLS هم‌ارز آن محدودیت‌ها برای این دو جدول یافت نشد. این یک مرز مهم برای نشر policy و snapshot است. |

### نکته دربارهٔ تاریخچه

`fee_policies` در migration `0020_financial_architecture.sql` با row پیش‌فرض ۱۰٪ ایجاد شده؛ `service_contracts` هم snapshot fee دارد. از آن‌جا که هیچ DB عملیاتی خوانده نشده، تعداد/محتوای policyهای منتشرشده و قراردادهای زنده قابل تأیید نیست. هیچ row تاریخی تغییر، حذف یا backfill نشد. هر rollout باید ابتدا تعداد versionها، هم‌پوشانی بازه‌ها، قراردادهای دارای fee snapshot و پرداخت/ledgerهای متناظر را در یک برنامهٔ read-only روی DB مالک بررسی کند.

## ۳. شکاف‌های مسدودکننده در برابر سیاست قطعی

1. **تعارض settlement:** مسیر پرداخت مشتری فعلی پول را به gateway پلتفرم می‌فرستد، در escrow ثبت می‌کند و payable متخصص را از ledger/wallet آزاد می‌کند. این با پرداخت مستقیم مشتری به متخصص و عدم custody Karixo تعارض دارد.
2. **وصول مستقل کمیسیون وجود ندارد:** هیچ commission invoice، due/overdue/grace lifecycle، specialist billing endpoint یا پرداخت invoice جدا از پرداخت مشتری پیدا نشد. `/api/payments/commission` صرفاً calculator است.
3. **تأیید مبلغ نهایی وجود ندارد:** قرارداد در پذیرش offer از `offer.price` ساخته می‌شود؛ workflow پایان خدمت، فرم نهایی مبلغ و تأیید مشتری + متخصص، amendment تغییر مبلغ یا قفل اختلاف را اجرا نمی‌کند.
4. **قیمت‌گذاری نامشخص مدل نشده است:** قرارداد fixed/inspection/hourly/variable، unit rate، formula، scope، budget cap، inspection fee جدا، milestone final و مبلغ پرداخت‌شده را به‌عنوان snapshotهای سازگار نگه نمی‌دارد. direct booking هم قرارداد مشترک ندارد.
5. **resolver سیاست authoritative نیست:** هیچ specialist exception یا اولویت specialist > service > category > global در resolver فعلی نیست. قواعد legacy 8/12/fixed می‌توانند از مسیر fallback وارد quote جدید شوند، حتی اگر global policy دیگری ثبت شده باشد. concurrency نشر version نیز با قفل/قید global حل نشده است.
6. **عدد پایه و پنل گمراه‌کننده است:** seed و fee row پیش‌فرض ۱۰٪ هستند؛ صفحهٔ تنظیمات ۱۰٪ را نشان می‌دهد اما ذخیره نمی‌کند. API versioned policy هم همهٔ فیلدهای تجاری موردنیاز را ندارد.
7. **قرارداد پرداخت موجود برای invoice قابل reuse مستقیم نیست:** `confirmPaymentForRequest`، RLS، triggerهای پرداخت و transaction insertion فرض می‌کنند user پرداخت‌کننده مشتری است و capture وارد escrow می‌شود. callback هم این route را با role مشتری فراخوانی می‌کند. درج payment به نام specialist، بدون purpose discriminator و تغییر هماهنگ RLS/trigger/verification، باید fail شود.
8. **DB boundary برای سیاست کافی نیست:** fee policy و contract row دسترسی runtime دارند و policyهای DB محدودکنندهٔ متناظر در migrations بررسی‌شده پیدا نشدند. مرحلهٔ حساس تنها با route guard کافی نیست؛ باید نوشتن policy و immutable snapshot در DB هم enforce شود.
9. **رزرو مستقیم همچنان نیمه‌جداست:** preview دارد، اما payment/contract lifecycle مشترک و persisted برای commission نهایی ندارد.
10. **درگاه real آمادهٔ انتشار نیست:** کد به‌صراحت verify/refund live را fail-closed می‌کند. نبود قرارداد verified برای initiation، inquiry/status reconciliation، idempotency تراکنش تخصصی و refund، مانع پذیرش وصول production است.

## ۴. چرا در این نوبت سیاست ۵٪ یا مسیر وصول فعال نشد

تغییر صرف seed/fee row یا `commissionEngine` به ۵٪ باعث می‌شد مسیر فعلی همان ۵٪ را از settlement/payable متخصص کسر کند، درحالی‌که سیاست قطعی دریافت یک invoice جداگانه از متخصص پس از تأیید نهایی است. تغییر rate بدون تغییر اتمیک contract completion، purpose پرداخت، callback dispatch، دفترکل، RLS و UI می‌توانست هم‌زمان برداشت اشتباه، بدهی گم‌شده یا موفقیت کاذب نشان دهد.

از سوی دیگر، فعال‌کردن fee policy جدید در همین ساختار باعث می‌شد قراردادهای جدید snapshot ۵٪ بگیرند ولی سیستم نتواند آن را پس از انجام خدمت به مطالبه‌ای جدا تبدیل کند. برای همین legacy ruleها و مسیرهای مالی فعال دست‌نخورده ماندند. سیاست هدف در این branch **پیاده‌سازی‌شده/قابل وصول تلقی نمی‌شود**.

## ۵. آزمون‌های همین نوبت

| فرمان/آزمون | نتیجه واقعی |
|---|---|
| `npm run typecheck` | موفق |
| `npm run lint` | موفق |
| `git diff --check` | موفق |
| `npm run test:disposable` | **88/88 suite موفق** روی PostgreSQL disposable؛ migration/seed ایزوله، بدون DB عملیاتی |
| `scripts/tests/run-local-acceptance.sh … rls` | **۲/۲ تست RLS موفق**؛ HTTP/RLS service-booking و isolation نیز موفق |
| `CONTEXT=deploy-preview npm run build:hosted` | موفق؛ compile، TypeScript و تولید همهٔ ۱۳۳ صفحه |
| سناریوهای جدید ۲۴گانهٔ mandate (invoice کمیسیون، مبلغ نهایی دوطرفه، payment_unknown specialist، pricing/inspection/milestone) | **تست/قابلیت موجود نیست؛ اجرا نشده**. سبز بودن 88 suite ادعای پوشش آن‌ها نیست. |
| Browser E2E | در مأموریت مالی دوباره اجرا نشد. آخرین تلاش runner مرورگری با Chromium نصب‌نشده مواجه شد؛ نتیجهٔ قبلی در گزارش onboarding ثبت شده است. |
| Gateway واقعی، refund واقعی، عملیات مالی یا DB production | اجرا نشد و ممنوع ماند. |

## ۶. موارد لازم پیش از GO

1. تصمیم تجاری/حقوقی مکتوب دربارهٔ اثبات پرداخت مستقیم مشتری به متخصص، لغو/chargeback، مسئولیت نگهداری شواهد و اینکه آیا Karixo هرگز پول خدمت را در gateway خود دریافت می‌کند.
2. قرارداد فنی verified برای provider وصول **صورتحساب کمیسیون متخصص**: ایجاد، استعلام وضعیت در `payment_unknown`، مبلغ/واحد، پذیرنده، idempotency و callback/webhook؛ درگاه‌های فعلی نباید به‌عنوان verified فرض شوند.
3. تعریف grace period و سیاست محدودسازی؛ مقدار grace در درخواست تعیین نشده است. همچنین تصمیم دربارهٔ صورتحساب مورد اختلاف، نرخ commission روی هزینهٔ کارشناسی، rounding و تعهدات اصلاحی/مالیاتی لازم است.
4. مدل additive قرارداد: direct booking link، pricing mode، estimate/cap/unit/formula، fee visit جدا، final amount با دو actor/time، dispute hold، amendments و milestone cumulative commission basis.
5. مهاجرت نسخه‌دار fee policy با specialist scope، service/category/global precedence، effective windows، priority، reason، creator, due=48h و grace. قبل از هر transition باید roll-forward روی snapshotهای DB واقعی فقط با مجوز مالک برنامه‌ریزی شود؛ migration اجرا نشد.
6. اتصال DB-authoritative policy resolver به **تمام** quote، قرارداد، invoice و direct-booking paths؛ ممنوعیت commission از client-entered amount و جلوگیری از retroactive snapshot update.
7. گسترش `payments`/attempt/callback/transactions/RLS/DB guards برای purpose مستقل کمیسیون، بدون عبور از legacy escrow. یا، اگر ساختار موجود واقعاً قابل توسعه نیست، تصمیم مستند برای استثنای محدود از ممنوعیت سیستم موازی.
8. panel واقعی Super Admin برای policy history، بدهی‌ها، invoices، attempts/unknown، اختلاف و adjustment؛ حذف کنترل محلیِ fake-save از مسیر تنظیمات مالی.
9. migration/constraint/RLS تست disposable و آزمون‌های ۲۴گانهٔ درخواست‌شده، شامل آزمون concurrent/idempotency و تضمین عدم اختلال قرارداد جاری.

## ۷. تصمیم نهایی

# NO-GO

کد فعلی دارای قرارداد snapshot، fee policies، payment rows, gateways, RLS، escrow و immutable ledger است، اما این‌ها **مدل دیگری** را اجرا می‌کنند: پرداخت مشتری به gateway پلتفرم → escrow → specialist payable، با commission کاهشی. شرط پذیرش این مأموریت ــ ۵٪ از مبلغ نهاییِ مورد تأیید دوطرفه، invoice جداگانه از متخصص، verify و inquiry سمت سرور، و عدم custody ــ در مسیرهای بازارگاه و رزرو مستقیم اثبات نشده و کامل نیست.

هیچ invoice یا payment موفق جدیدی در کد/DB ثبت نشد. وضعیت نرخ در خط مبنای گزارش مطابق زمان ممیزی بوده است. GO فقط پس از تکمیل بندهای ۱ تا ۹، تست‌های واقعی disposable و تأیید صریح مالک/حقوقی/درگاه قابل بررسی مجدد است.

## ۸. به‌روزرسانی مرحلهٔ پیاده‌سازی (همان روز، بعد از خط مبنای ممیزی)

این بخش نتیجهٔ کار کدنویسی پس از ثبت یافته‌های خط مبناست؛ گزارش بخش‌های ۲ تا ۷ وضعیت اولیه را توصیف می‌کنند و باید همراه این delta خوانده شوند.

### انجام‌شده در کد، هنوز غیرقابل‌فعال‌سازی تجاری

- resolver pure و تست‌شده با تقدم `specialist > service > category > global`، سپس `priority/version` و بازهٔ زمانی half-open اضافه شد.
- migration افزایشی `drizzle/0114_versioned_commission_policy_scopes.sql` برای specialist scope، علت، priority، مهلت ۴۸ ساعتهٔ invoice، grace اختیاری و مشمول‌بودن هزینهٔ کارشناسی ساخته شد؛ یک سیاست عمومی ۵٪ به‌عنوان نسخهٔ تازه اضافه می‌کند، بدون update/delete/backfill ردیف تاریخی.
- دسترسی RLS برای catalog سیاست و INSERT مالی، و برای snapshot قرارداد SELECT/INSERT شرکت‌کنندگان تعریف شد. هیچ UPDATE/DELETE مجاز runtime برای fee policy یا contract snapshot افزوده نشد. FKهای fee scope به‌صورت `RESTRICT` تنظیم شدند تا حذف هدف، دامنه را ناخواسته global نکند؛ FKهای request/offer قرارداد نیز از cascade/set-null به restrict تغییر می‌کنند تا cleanup سابقهٔ مالی را پاک نکند.
- پنل `/admin/finance/fee-policies` و API آن برای تاریخچه و انتشار append-only ساخته شد؛ POST فقط Super Admin، step-up، reason، اعتبار/دامنهٔ معتبر و customer fee صفر را می‌پذیرد. لینک تنظیمات محلی/غیرمتصل به DB با مسیر مدیریت نسخه‌دار جایگزین شد.
- `/api/payments/commission` فقط از offer پایدار quote نمایشی می‌گیرد، مالکیت client/specialist و RLS هویت را اعمال می‌کند و صریحاً `chargeAuthorized: false` برمی‌گرداند؛ invoice یا charge نمی‌سازد.
- `/api/payments/rules` سیاست عمومی نسخه‌دار را می‌خواند و برای fixed fee، نرخ درصدیِ ساختگی برنمی‌گرداند. fallback کد برای قرارداد جدید ۵٪ است؛ seed تاریخی ۱۰٪ و snapshotهای موجود دست‌نخورده‌اند.

### اعتبارسنجی واقعی پس از این تغییرات

| آزمون | نتیجه |
|---|---|
| `npm run lint` | موفق |
| `npm run typecheck` | موفق |
| `git diff --check` | موفق |
| `src/tests/financial-architecture.test.ts` | 45/45 موفق |
| `src/tests/financial-payment-hardening.test.ts` | 15/15 موفق |
| `src/tests/api-authorization.test.ts` | 22/22 موفق |
| `npm run test:disposable` | 88/88 suite موفق روی PostgreSQL کاملاً disposable؛ migrationهای جاری و آزمون RLS نسخه‌دار اجرا شدند |
| `node --env-file-if-exists=.env.local --import tsx src/tests/run-all.ts` | بدون `DATABASE_URL` ناموفق/غیرقابل‌اجرا؛ این اجرا به‌عنوان موفق گزارش نمی‌شود. اجرای disposable بعداً کل suite را سبز کرد. |

### NO-GO همچنان پابرجاست

migration `0114` روی DB زنده اجرا نشده و سیاست ۵٪ در DB زنده منتشر نشده است. این فاز نه مبلغ نهایی را با تأیید دوطرفه ثبت می‌کند، نه amendment/اختلاف را حل می‌کند و نه invoice کمیسیون، idempotency وصول، inquiry درگاه یا `payment_unknown` متخصص را پیاده کرده است. مسیر پرداخت بازارگاه/رزرو مستقیم هنوز «پرداخت مستقیم مشتری به متخصص» را اثبات نمی‌کند. عملیات واقعی، credential، Production، deployment، commit یا push انجام نشده است.

کار بعدی مستقل: مدل additive مبلغ نهایی و approval دوطرفه، سپس invoice append-only متخصص با idempotency، status-unknown/inquiry fail-closed، lifecycle اختلاف/بدهی و تست‌های concurrent/RLS؛ تا آن زمان تصمیم نهایی همچنان **NO-GO** است.

## ۹. Delta پیاده‌سازی قرارداد و invoice (ادامهٔ ۲۰۲۶-۱۲-۰۳)

### کد افزوده‌شده

- migration افزایشی `0115_contract_amount_versions_commission_invoices` دو جدول جدید برای نسخه‌های مبلغ قرارداد و invoice کمیسیون می‌سازد؛ version terms پس از ثبت immutable هستند، یک نسخهٔ pending در هر قرارداد وجود دارد، transitionهای approve/reject/dispute/supersede در trigger محدود شده‌اند و تأیید نهایی نیازمند timestamp مستقل هر دو طرف است. برای invoice، یکتایی قرارداد/نسخه/شماره/idempotency و snapshot سیاست/مبلغ با trigger دیتابیس بررسی می‌شود. RLS و indexهای FK هم اضافه شده‌اند. migration فقط روی PostgreSQL disposable اجرا شده؛ **روی DB زنده اجرا نشده است**.
- `src/core/finance/contract-amounts.ts` قیمت fixed/estimate/variable/hourly/milestone/inspection، cap، visit fee و eligibility مبلغ نهایی را اعتبارسنجی می‌کند؛ مبلغ تخمینی، لغوشده یا مورد اختلاف invoice نمی‌گیرد. مبنای هزینهٔ بازدید تابع صریح تنظیم visit-fee در policy snapshot است.
- `src/services/finance/commission-invoice-service.ts` با RLS هویت کاربر و advisory transaction lock، مبلغ نهایی مورد تأیید دوطرفه را با fee policy frozen قرارداد تطبیق می‌دهد و صدور invoice را idempotent نگه می‌دارد.
- APIها: تاریخچه/پیشنهاد نسخه مبلغ در `/api/contracts/[contractId]/amount-versions`؛ تصمیم مستقل approve/reject/dispute در `/api/contracts/[contractId]/amount-versions/[versionId]/decision`؛ درخواست/فهرست invoice متخصص در `/api/specialists/me/commission-invoices`؛ فهرست فقط‌خواندنی مالی در `/api/admin/finance/commission-invoices`.
- migration افزایشی `0116_direct_booking_contract_link` قرارداد را به‌صورت mutually-exclusive به یک request بازارگاه یا booking مستقیم متصل می‌کند. رزروهای مستقیم قیمت‌دار در همان transaction ثبت booking، قرارداد snapshot و version اولیهٔ **estimate/pending** می‌گیرند؛ هیچ charge تازه‌ای ساخته نمی‌شود. قیمت نمایش‌داده‌شدهٔ رزرو در این intakeها تومان است؛ اگر policy ارز دیگری داشته باشد contract quote رد می‌شود تا عدد با ارز اشتباه برچسب نخورد.
- `ContractAmountPanel` به صفحهٔ request مشتری، پروژه متخصص و هر دو فهرست رزرو مستقیم افزوده شد؛ تاریخچه و جزئیات قیمت، تصمیم مستقل طرفین، اعلام اختلاف و اقدام صدور/replay idempotent invoice را نمایش می‌دهد. قراردادهایی با پیشنهاد تازهٔ pending یا disputed invoice نمی‌گیرند.
- رابط‌های invoice متخصص و مدیریت نیز فعال‌اند (`/specialist/earnings` و `/admin/finance/commission-invoices`). نرخ/نوع policy در `payment_terms` قراردادهای تازه snapshot می‌شود؛ نسخه‌ها و snapshotهای تاریخی بازنویسی نمی‌شوند.
- `src/tests/contract-amounts.test.ts` پوشش unit برای approval، اختلاف/estimate/cancelled، محاسبهٔ visit fee، fixed percentage quote، cap، hourly و breakdownهای line-item دارد و در runner جامع خودکار کشف می‌شود.
- guard دیتابیس علاوه بر approval دوطرفه بررسی می‌کند وضعیت workflow مربوط (request یا booking) واقعاً تکمیل‌شده باشد تا مبلغ final پیش از ثبت تکمیل خدمت تأیید و invoice نشود؛ حالت لغو هم فقط با request/booking لغوشده پذیرفته می‌شود.

### شواهد آزمون این delta

| فرمان | نتیجه |
|---|---|
| `npm run test:disposable` | **90/90 suite موفق**؛ migrationهای 0115 و 0116 روی PostgreSQL disposable نصب شدند. خطای syntax در PL/pgSQL trigger طی تکرارهای آزمون پیدا و پیش از اجرای نهایی رفع شد. |
| `bash scripts/tests/run-local-acceptance.sh … rls` | **3/3 RLS suites** و HTTP/RLS integration روی `karixo_runtime` موفق؛ direct booking → قرارداد/estimate → رد final پیش از completion → approval مستقل دوطرفه → دو صدور همزمان invoice با یک نتیجه؛ مبلغ snapshot ۵٪، یعنی ۵٬۰۰۰ از مبنای ۱۰۰٬۰۰۰، تأیید شد. قفل DB برای جلوگیری از amendment پس از صدور و RLS جداسازی invoice از مشتری/متخصص نامرتبط نیز آزموده شدند. ایجاد قرارداد برای غیرشرکت‌کننده رد شد. همه در PostgreSQL disposable. |
| `node --env-file-if-exists=.env.local --import tsx src/tests/contract-amounts.test.ts` | **17 assertion موفق** |
| `node --env-file-if-exists=.env.local --import tsx src/tests/direct-booking-contract.test.ts` | **10 assertion موفق** |
| `npm run typecheck` | موفق؛ آخرین اجرای قبل از پاک‌سازی نهایی |
| `npm run lint` | موفق؛ آخرین اجرای قبل از پاک‌سازی نهایی |
| `git diff --check` | موفق |
| `CONTEXT=deploy-preview npm run build:hosted` | موفق پس از اضافه‌شدن migration، UI رزرو مستقیم و guardهای amendment؛ ۱۳۵ صفحهٔ static generation تکمیل شد. |

این شواهد آزمون concurrent **approval**، آزمون HTTP endpoint توافق تحت دو user، dispute/refund invoice یا callback درگاه را **جایگزین نمی‌کنند**. آزمون RLS جدید مستقیماً سرویس قرارداد و invoice را با هویت runtime واقعی اجرا می‌کند؛ آزمون پرداخت gateway ندارد.

### وضعیت دقیق چرخه‌ها

1. **قرارداد/توافق مبلغ:** version/API به UI request/project و رزرو مستقیم متصل است؛ ثبت proposal و approval دوطرفه و مخالفت/اختلاف کار می‌کند و guard تکمیل خدمت/ارز را enforce می‌کند. تست HTTP کامل چرخهٔ marketplace هنوز نیست؛ لغو، اصلاح پس از invoice و بعضی قواعد حقوقی/قیمت‌گذاری عملیاتی کامل نیست.
2. **Invoice متخصص:** سرویس، API، UI و فهرست مدیریت ساخته‌اند؛ RLS disposable صدور دو invoice همزمان را به یک رکورد و مبلغ درست ۵٪ snapshot محدود کرد. amendment/adjustment/refund invoice و آزمون race روی DB عملیاتی وجود ندارد.
3. **پرداخت invoice کمیسیون:** purpose مستقل، attempt، callback، inquiry وضعیت `payment_unknown`، reconciliation و ثبت پرداخت هنوز ساخته نشده؛ provider واقعی همچنان fail-closed است.
4. **رزرو مستقیم:** booking قیمت‌دار در یک transaction به contract و estimate متصل است؛ UI دو طرف، تکمیل/تأیید نهایی و صدور invoice در DB disposable آزموده شدند. پرداخت و escrow رزرو از legacy مسیر جدا نشده‌اند و reconcile/عدم‌تکرار اثرهای تاریخی در کل lifecycle هنوز اثبات نشده است.

پس GO مجاز نیست: هر چهار چرخه مستقل همچنان **NO-GO** هستند.

## ۱۰. طرح معافیت اولین قرارداد متخصص (ادامهٔ همان روز)

### پیاده‌سازی افزایشی

- migration جدید `drizzle/0117_first_contract_commission_benefit.sql`، تنظیم کمپین append-only و نسخه‌دار با زمان اثر و دلیل را اضافه می‌کند. نسخهٔ اولیه هنگام اعمال migration فعال است؛ نسخه‌های بعدی فقط با INSERT جدید قابل انتشارند. Super Admin در API با `admin.finance.manage` و step-up احراز می‌شود و trigger/RLS دیتابیس نیز نقش Super Admin و ترتیب نسخه را مستقل کنترل می‌کنند.
- پس از INSERT قرارداد Marketplace یا Direct Booking، trigger دیتابیس snapshot تغییرناپذیر می‌سازد: نسخهٔ کمپین مؤثر، وضعیت واجدشرایط‌بودن همان لحظه، دلیل و specialist. اگر quota قبلاً مصرف شده باشد، قرارداد تازه snapshot غیرواجدشرایط می‌گیرد. تغییر نسخهٔ کمپین، قراردادها و snapshotهای قبلی را بازنویسی نمی‌کند.
- در تأیید آخرین مبلغ final توسط طرف دوم، trigger مشترک DB فقط وقتی claim می‌کند که outcome تکمیل/جزئی، مبلغ مثبت، timestamp تکمیل و وضعیت workflow معتبر وجود داشته باشد. برای Marketplace وضعیت open dispute در `disputes` بررسی می‌شود؛ برای Direct Booking وضعیت disputed/نامعتبر پذیرفته نمی‌شود. claim به advisory lock مختص specialist و unique key دیتابیس متکی است؛ در رقابت چند قرارداد واجدشرایط دقیقاً یکی برنده می‌شود.
- اگر اختلاف در زمان approval باز باشد، سهمیه مصرف نمی‌شود. retry سرویس invoice پس از بسته‌شدن اختلاف دوباره همان شرایط authoritative را ارزیابی می‌کند؛ در صورت احراز، claim اتمیک می‌شود و پاسخ `exempt` می‌دهد. برای قرارداد معاف هیچ invoice یا بدهی کمیسیون ساخته نمی‌شود. قرارداد بعدی از fee policy و نرخ snapshot خودش عبور می‌کند؛ نرخ پایهٔ جدید ۵٪ است.
- مسیر invoice غیرمعاف اکنون completion و open dispute را هم در سرویس و هم در trigger DB کنترل می‌کند. ساخت invoice، پرداخت واقعی نیست و هیچ payment/escrow/wallet/ledger جدیدی ساخته نمی‌شود. برای جلوگیری از بازنویسی مبنای معافیت، پس از redemption نسخه‌های مبلغ همان قرارداد قفل می‌شوند؛ مسیر restore/adjustment خودکار عمداً وجود ندارد و سهمیهٔ مصرف‌شده خودکار برگردانده نمی‌شود.
- رابط `/admin/finance/first-contract-benefit` تاریخچهٔ فارسی RTL، دلیل، نسخه و بازهٔ زمانی را نشان می‌دهد و انتشار آینده را فقط با step-up می‌پذیرد. `/specialist/earnings` وضعیت سهمیه و نرخ policy آتی را با caveat دامنهٔ خدمت/دسته‌بندی نشان می‌دهد؛ `ContractAmountPanel` نیز snapshot همان قرارداد را از API نمایش می‌دهد و معافیت را با invoice و پرداخت واقعی یکی نمی‌گیرد.

### آزمون‌های اجراشدهٔ این delta

| آزمون | نتیجه |
|---|---|
| `bash scripts/tests/run-local-acceptance.sh node_modules/@embedded-postgres/linux-x64/native/bin rls` | موفق: ۳ suite مربوط به RLS/PostgreSQL، به‌علاوهٔ سناریوی HTTP/RLS قبلی روی `karixo_runtime`. سناریوهای جدید در PostgreSQL disposable: snapshot Marketplace و Direct Booking، مبلغ جزئی دقیقاً ۴۲٬۰۰۰، عدم مصرف برای لغو/تأیید یک‌طرفه/رد، توقف invoice و claim تا پس از بستن dispute، رقابت دو قرارداد واجدشرایط با دقیقاً یک redemption، عدم invoice برای برنده و invoice ۵٪ برای قرارداد بعدی، retry، قفل مبلغ، immutability و جداسازی RLS متخصص/مشتری/Super Admin. |
| `npm run test:disposable` | موفق، ۹۰/۹۰ suite روی PostgreSQL disposable؛ شامل regressionهای قبلی و schema/index coverage. |
| `npm run typecheck` | موفق. |
| `npm run lint` | موفق. |
| `git diff --check` | موفق. |
| `CONTEXT=deploy-preview npm run build:hosted` | موفق؛ compile، TypeScript و تولید ۱۳۷ صفحه. |
| HTTP E2E برای endpointهای واقعی completion/confirmation در هر دو workflow، و Browser E2E برای صفحهٔ مدیریت/step-up | اجرا نشده. آزمون incentive-specific از PostgreSQL واقعی disposable، RLS role و serviceهای قرارداد/invoice استفاده کرد، اما وضعیت completion را fixture ادمین در DB تنظیم کرد؛ این اجرا جای آزمون HTTP مالکیت/transition را نمی‌گیرد. |
| migration روی DB واقعی، انتشار نسخه، پرداخت یا refund واقعی | اجرا نشده و طبق محدودیت کاربر انجام نمی‌شود. |

### تصمیم و مرز rollout

# GO برای منطق و آزمون‌های دیتابیس disposable؛ NO-GO برای rollout/فعال‌سازی production.

منطق سهمیه، snapshot، مصرف اتمیک، invoice-exemption، کنترل dispute و RLS در PostgreSQL disposable برای هر دو origin پیاده و آزموده شده‌اند. بااین‌حال، آزمون incentive-specific هنوز endpoint-level HTTP lifecycleِ completion/confirmation برای هر دو مسیر را اجرا نکرده است؛ fixture آزمون وضعیت workflow را با اتصال ادمین تنظیم کرد. صفحهٔ Super Admin و step-up واقعی نیز Browser E2E نشده‌اند. طبق معیار سخت‌گیرانهٔ کاربر، rollout تا اجرای این آزمون‌های endpoint/step-up و تأیید مجاز owner **NO-GO** می‌ماند. Migration `0117` روی DB واقعی اجرا نشده و هیچ invoice پرداخت‌شده یا payment واقعی در این قابلیت وجود ندارد. اعمال migration آغاز کمپین نسخهٔ اولیه را فعال می‌کند؛ rollout باید فقط با مجوز مالک DB و برنامهٔ استقرار خودش انجام شود.
