# API.ir — قرارداد عمومی، دسترسی حساب و حالت اجرا

## نتیجهٔ بررسی

- منابع: [OpenAPI JSON 3.1.1 / v1.0.0](https://s.api.ir/openapi/v1.json) (نشانی کوتاه [JSON](https://s.api.ir/json))، [Scalar / مثال‌های رسمی](https://s.api.ir/code)، [SDK رسمی TypeScript در commit `90e0fa4`](https://github.com/api-ir/typescript-sdk/tree/90e0fa4c008b059c31d1529fd9be5a7c903d9349)، [کاتالوگ](https://api.ir)، [پنل](https://p.api.ir) و [صفحهٔ وضعیت](https://status.api.ir/status/api-ir). دسترسی به [Postman معرفی‌شده](https://documenter.getpostman.com/view/40733477/2sAYJ7gJsi) در این بررسی ناموفق بود؛ محتوایش مبنا قرار نگرفت. فایل کامل JSON از shell قابل دریافت نبود؛ ماتریس با قرارداد/Scalar وب و کد `src/services` در SDK تطبیق داده شد.
- **Confirmed usable: هیچ سرویس.** برای هر ۱۹ endpoint زیر وضعیت حساب مالک **Unverified Access** است. Business Level 2 گزارش مالک است و حق دسترسی به Trust Level یا سرویس خاص را ثابت نمی‌کند. PersonInfo صریحاً Trust Level می‌خواهد. PersonData صریحاً فقط برای سازمان/شرکت با مجوزهای لازم عرضه می‌شود؛ جزئیات مدارک/قرارداد روشن نیست. برای سایر ردیف‌ها نوع مجوز افزوده، SLA موردی، ظرفیت، قیمت، سقف و کسر هزینه در حالت خطا تا تأیید پنل/پشتیبانی نامعلوم است. برای افزودن خودکار نام کسب‌وکار به SmsOTP، مستند سطح ۱ با اینماد یا تیکت را ذکر می‌کند؛ این شرط را به ارسال پایه تعمیم نمی‌دهیم.
- مدل عمومی SDK پرداخت بر اساس مصرف است؛ تفاوت قیمت Lite در مستند ذکر شده اما عدد قراردادی نداریم. وضعیت سبز عمومی اثبات سلامت همهٔ سرویس‌ها، مجوز حساب، یا SLA آینده نیست. Echo یک قرارداد جداگانه برای sandbox است و هویت/entitlement را تأیید نمی‌کند. **هیچ POST به Provider، از جمله Echo، انجام نشده است.**

## ماتریس قرارداد

همهٔ ردیف‌ها: `POST https://s.api.ir/api/sw1/<endpoint>` با Bearer سرور و JSON. فیلدهای درخواست `string` و الزامی‌اند مگر خلاف آن درج شده باشد. `birthDate` شمسی با نمونهٔ `1370/1/1`، `mobile` شکل `09xxxxxxxxx`، `iban` شامل `IR` و ۲۴ رقم است. کد ملی رشته می‌ماند تا صفرهای ابتدایی از بین نرود. زمان جدول مقدار پیش‌فرض **SDK به ثانیه** است، نه تضمین/سقف Provider. پاسخ‌های ساختاری ممکن است null یا ناقص باشند؛ نمونه‌ها جایگزین validation نیستند.

| endpoint | درخواست | `data` و تفسیر لازم | SDK | مسیر Karixo |
|---|---|---|---:|---|
| Shahkar | `nationalCode,mobile,isCompany` (boolean اجباری در OpenAPI؛ SDK پیش‌فرض `false`) | boolean؛ `true` فقط همراه HTTP صحیح و `success:true` | 30 | adapter آزمایشی، خاموش؛ `isCompany:false` |
| ShahkarLite | `nationalCode,mobile` | boolean؛ تفاوت قیمت/روش استعلام در مستند، نه fallback خودکار | 30 | فقط بررسی قرارداد |
| ShahkarPro | `nationalCode,mobile,isCompany` (boolean اجباری؛ SDK پیش‌فرض `false`) | boolean؛ باز هم شرط صریح پاسخ مثبت | 30 | فقط بررسی قرارداد |
| PersonInfo | `nationalCode,birthDate` | `nationalCode,firstName,lastName,fatherName` رشته/nullable؛ `alive` boolean/nullable؛ `gender` int32/رشتهٔ عددی/nullable؛ تاریخ تولد در پاسخ تکرار نمی‌شود | 30 | adapter آزمایشی، خاموش؛ مشروط به Trust Level |
| PersonData | `nationalCode,birthDate` | موارد بالا + `imageBase64` nullable؛ OpenAPI برای این endpoint کد `1/2` را توضیح می‌دهد؛ برای PersonInfo mapping را تأیید کنید | 60 | فقط بررسی قرارداد؛ مجوز اضافه، بدون دریافت عکس |
| VideoVerifySpeechText | `{}` | string nullable؛ متن معتبر باید سمت سرور به کیس/جلسه، رضایت و انقضا bind شود | 30 | فقط بررسی قرارداد |
| VideoVerify | `nationalCode,birthDate,serialNumber` (حداقل ۵)، `speechText` (حداقل ۱۰)، `videoBase64`؛ اختیاری `matchingThreshold,livenessThreshold,speechThreshold` عدد صحیح/رشتهٔ عددی با پیش‌فرض ۸۰/۸۰/۵۰ | `isPassed,isMatch,isLiveness,isSpeechMatched` boolean + `matchingScore,livenessScore,speechScore`؛ تمام verdictها و score معتبر لازم‌اند | 120 | validator و آزمون مصنوعی؛ capture و فراخوانی غیرفعال |
| License | `trackingCode` | `title,trackingCode,isuuer` (املای قرارداد)، `fullName,fatherName,nationalCode,phone,issueDate,expireDate,province,city,address,postalCode` رشته/nullable؛ بدون پرچم صریح revoked/active؛ تاریخ و دارنده شرط لازم، نه کافی | 30 | parser تصمیم آزمایشی `MANUAL_REVIEW` برای وضعیت فعال/دامنهٔ نامشخص |
| MedicalLicense | `medicalCode` | `firstName,lastName,medicalCode,degree,city,membershipType` و `licenses[]` با `licenseType,licenseCity,relatedDegree,expireDate,isActive`؛ کد ملی دارنده در مدل عمومی نیست | 60 | فقط بررسی قرارداد؛ عضویت/تشابه نام معادل صلاحیت نیست |
| CompanyInfo | `nationalID` | `nationalID` در پاسخ عدد (OpenAPI int64 یا رشتهٔ عددی)، `active` بولی، نام/نوع/ثبت/نشانی/پایان؛ شناسهٔ دقیق + فعال لازم، نه کافی | 30 | parser آزمایشی؛ بدون فراخوانی |
| CompanyMembers | `nationalID` | `boardMembers[]` با شناسه و سمت و `shareHolders[]` با شناسه و سهم؛ هیچ‌یک به تنهایی حق امضا یا نمایندگی نیست | 30 | فقط بررسی قرارداد |
| CompanyNewspapers | `nationalID` | آرایهٔ آگهی/nullable، از جمله `newsID,nationalID,publicationDate,description,letterNumber`؛ ترتیب و تغییرات بعدی باید بررسی شوند | 60 | فقط بررسی قرارداد |
| CompanySignatories | `nationalID` | `signholders` گروه‌های الزامی، عادی و هر دو؛ `personID`، `allowedTopics`, `signatureFullText`، تاریخ آگهی و سمت‌های مدت‌دار؛ حضور در فهرست ≠ اختیار منفرد/موضوعی | 60 | parser آزمایشی؛ بدون فراخوانی |
| CardMatch | `nationalCode,birthDate,cardNumber` | boolean؛ کارت جایگزین مالکیت حساب تسویه نیست | 30 | فقط بررسی قرارداد |
| CardMobileMatch | `mobile,cardNumber` | boolean؛ تطبیق موبایل با کارت، نه تطبیق کد ملی با شبا | 30 | فقط بررسی قرارداد |
| IbanMatch | `nationalCode,birthDate,iban` | boolean تطبیق دارنده؛ checksum باید قبل از آن انجام شود | 30 | adapter مصنوعی؛ live حتی با اضافه‌شدن به allowlist رد می‌شود |
| IbanMatchPro | `nationalCode,iban` | boolean؛ بدون تاریخ تولد؛ بدون fallback خودکار | 30 | فقط بررسی قرارداد |
| IbanInfo | `iban` | `name,bankName` nullable و `active` boolean؛ نام یا فعال بودن جایگزین تطبیق مالکیت نیست | 30 | فقط بررسی قرارداد |
| SmsOTP | `code,mobile` و `template` اختیاری (int32 یا رشتهٔ عددی؛ پیش‌فرض ۱) | boolean ارسال؛ کد باید توسط کاریکسو تولید، محدود، مصرف و تأیید شود | 30 | فقط بررسی قرارداد؛ OTP کاریکسو همچنان Melipayamak |

## سخت‌گیری Transport

SDK رسمی مسیر و نوع‌ها را روشن می‌کند، اما `data` را cast می‌کند، به جای کنترل مستقیم وضعیت HTTP فقط envelope می‌خواند، پیام خام را برمی‌گرداند و گزینهٔ خاموش کردن بررسی SSL دارد. مسیر جدید از SDK به عنوان مرجع استفاده می‌کند نه مرجع اعتبارسنجی؛ host ثابت، بدون redirect، timeout واقعی ۳۰ ثانیه برای هر فراخوانی فعلی و سقف پاسخ ۶۴ KiB دارد. سقف شکل درخواست ویدئو در validator برابر **۵٬۰۰۰٬۰۰۰ بایت Base64** است (محافظه‌کارانه نسبت به «۵ مگابایت» مستند؛ واحد دقیق، codec، مدت، نوع سریال و محدودیت درگاه باید با Provider تأیید شود). ویدئو ارسال نمی‌شود.

- HTTP دقیقاً ۲۰۰ + `success` بولی + `data` معتبر شرط است. `success:false` حتی همراه `data:true` → `PROVIDER_REJECTED`. `data:false` فقط با envelope موفق در عمل تطبیقی → `MISMATCH`. فیلد ناقص یا پاسخ غیرقابل‌تفسیر → `INCOMPLETE`.
- `401/403/429/5xx`، قطع ارتباط یا timeout → `PROVIDER_UNAVAILABLE`، نه عدم تطابق. سایر HTTP غیر ۲۰۰ → `PROVIDER_REJECTED`، نه رد هویت. کد عددی و متن خام به دلیل نامشخص بودن mapping و امکان echo کردن ورودی، ذخیره/نمایش نمی‌شوند. هیچ retry خودکار، fallback پولی یا فرض idempotency سمت Provider وجود ندارد.
- API.ir را قبل از فعال‌سازی دربارهٔ نمونه‌های مصنوعی رسمی، semantics پاسخ و کد خطا، قیمت هر سرویس/خطا، daily/second quotas، timeouts، مدت نگهداری و لاگ پنل، محدودیت IP و SLA بپرسید. هیچ مقدار فعلی از این موارد برای حساب تأیید نشده است.
