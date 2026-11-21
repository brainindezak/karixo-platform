# چک‌لیست مالک — فقط محیط آزمایشی جداگانه

**وضعیت: Production NO-GO.** این راهنما دستور اجرا در تولید نیست. این تغییر با secret واقعی و endpointهای پولی آزمایش نشده است. تا وقتی API.ir دادهٔ مصنوعی مجاز برای این دو endpoint فراهم نکرده، پنل روشن نشود و هیچ دادهٔ واقعی جایگزین نشود.

1. **دسترسی کتبی:** از داشبورد و پشتیبانی API.ir مجوز Shahkar و PersonInfo را جداگانه تأیید کنید: Trust Level، صلاحیت ارسال دادهٔ آزمون، مستند کدهای gender در PersonInfo، کدهای خطا، نرخ، قیمت/حالت خطا، هزینه و سقف هر تست، SLA و نگهداری payload. Business Level 2 را به تنهایی ملاک قرار ندهید. approval، هزینه، IP خروجی و سقف آزمون را بدون ارسال credential ثبت کنید.
2. **محیط:** پروژهٔ preview خصوصی با DB کاملاً مستقل بدون اطلاعات واقعی، نقش runtime کم‌اختیار، TLS verify-full به DB، Secret Store سرور، limiter پایدار (`RATE_LIMIT_BACKEND=postgres`)، و پیامک آزمون تحت مجوز. از Vercel/Netlify با DSN یا secret تولید مشترک استفاده نکنید. روی کلید API.ir فقط IPهای ثابت محیط آزمون را مجاز کنید و تأیید TLS را فعال نگه دارید. از CI یا ISP متغیر با allowlist باز تماس نزنید. proxy/APM را برای عدم ثبت body و headerهای احراز بررسی کنید.
3. **Migration:** DBA هدف را خارج از برنامه کنترل کند؛ `drizzle/pending/0053_identity_pilot.sql` خارج از journal است و خودش تراکنش دارد. فقط روی همان DB خالی و پس از baseline عادی، با migration role و توقف روی اولین خطا یک‌بار اعمال کنید. اجرای SQL از داخل همین Agent روی محیط مالک انجام نشده. قبل/بعد از نصب، کاربران/session و schema قبلی را مقایسه کنید. rollback صرفاً `0053_identity_pilot.down.sql`، پس از خاموش کردن پایلوت؛ جداول پایلوت به‌عمد پاک می‌شوند و دادهٔ قبلی محفوظ می‌ماند.
4. **پیکربندی و secretها** (مقادیر secret را نه در چت، نه در `.env` داخل repo و نه در PR وارد کنید):

| متغیر | کاربرد |
|---|---|
| `KARIXO_IDENTITY_PILOT=isolated-staging` | پیش‌فرض unset؛ فقط همراه `CONTEXT=deploy-preview`، نه host تولید یا Gerdoo. |
| `IDENTITY_HMAC_KEY` | **Secret**، دقیقاً ۳۲ بایت تصادفی در نمایش ۶۴ رقم هگز، مستقل از auth/OTP/هر کلید دیگر. |
| `IDENTITY_STAGING_USER_IDS` | فهرست comma-separated شناسه‌های ثابت اکانت‌های تست مشتری/متخصص. هیچ شماره یا کد ملی وارد این فهرست نکنید. |
| `IDENTITY_STAGING_REVIEWER_IDS` | فهرست محدود شناسهٔ staff مجاز در محیط تست؛ RBAC و step-up همچنان الزامی‌اند. |
| `APIIR_TOKEN` | **Secret**، توکن اختصاصی این محیط. هرگز `NEXT_PUBLIC_*` نباشد؛ خارج از آزمایش revoke شود. |
| `APIIR_LIVE_CONFIRMATION=owner-approved-staging-only` | **فقط پس از مجوز صریح مالک برای فراخوانی واقعی با fixture رسمی و بودجهٔ اعلام‌شده** تنظیم شود. نبود آن یعنی هیچ تماس live. |
| `APIIR_STAGING_SERVICES=Shahkar,PersonInfo` | تنها پس از تأیید مجوز هر دو. `IbanMatch` یا ویدئو با افزودن به متغیر فعال نمی‌شوند. |
| `APIIR_PERSONINFO_GENDER_CODES` | فهرست کدهای عددی comma-separated که API.ir برای **PersonInfo** تأیید کرده است؛ مقدار پیش‌فرض ندارد. |
| `OTP_PROVIDER=melipayamak` | مسیر فعلی پیامک، credentialهای فعلی اما جدا از تولید و فقط برای مقصد مصنوعی مجاز. `ALLOW_TEST_AUTH`، `E2E_ALLOW_TEST_AUTH` و mock flags نباید فعال باشند. |

5. **آزمون مرحله‌ای:** ابتدا بدون `APIIR_LIVE_CONFIRMATION`، 404/عدم دسترسی، OTP، noindex/no-store، گزارش صف، log redaction، حفاظت DB و rollback را تست کنید. فقط با مجوز مرحلهٔ ۱–۴ کیس‌های provider-approved را اجرا و نتیجه را جداگانه با سطح `live staging` و بدون محتوا ثبت کنید؛ هیچ تماس تستی در این تحویل انجام نشده است. بررسی کنید که egress/TLS، scope و billing درست‌اند و timestamp و موفقیت واقعی از fixture گواهی شده‌اند.
6. **پس از آزمون:** متغیر فعال‌سازی را unset کنید، کلید آزمایشی را revoke، حساب/DB/backup را طبق مصوبه پاک کنید و شمار درخواست/هزینه و نتیجهٔ آزمون بدون PII را ثبت کنید. rollout برای کاربران واقعی، DNS، مالی و release نیازمند تصمیم مستقل و رفع همهٔ موانع گزارش است.
