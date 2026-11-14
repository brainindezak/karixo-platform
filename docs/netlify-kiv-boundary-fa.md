# مرز Netlify و KIV

## وابستگی شبکه‌ای Build

در Build محلی با Netlify CLI، `@netlify/plugin-nextjs` ابتدا Next.js را build و Functionها را package می‌کند، سپس برای Edge Middleware به `@netlify/edge-bundler` می‌رسد. در نسخهٔ فعلی Edge Bundler، اگر Deno CLI سازگار در PATH یا cache موجود نباشد، این URLها را درخواست می‌کند:

- `https://dl.deno.land/release-latest.txt` برای انتخاب نسخهٔ Deno؛
- `https://dl.deno.land/release/v<version>/deno-<platform>.zip` برای دریافت binary.

نسخهٔ مورد انتظار فعلی در Edge Bundler برابر `^2.4.2` است. Netlify Build نیز فهرست به‌روز pluginها را از `https://list-v2--netlify-plugins.netlify.app/plugins.json` می‌گیرد؛ در خطای شبکه از فهرست داخلی fallback می‌کند، پس این درخواست به‌تنهایی fatal نیست. Source-map upload در Sentry به `SENTRY_AUTH_TOKEN` وابسته و اختیاری است.

Sandbox این بررسی به `dl.deno.land` و دامنه‌های Netlify دسترسی ندارد. برای جداکردن مشکل دانلود Deno، آزمون نهایی یک Deno `2.9.6` از distribution رسمی npm (`@deno/linux-x64-glibc`) را موقتاً در `PATH` گذاشت و `netlify build --offline` را با `@netlify/plugin-nextjs@5.16.6` اجرا کرد. نتیجه: Next build و بسته‌بندی چهار Node Function موفق شد؛ Edge Bundler نیز ESZIP و manifest با ۱۱ الگوی middleware تولید کرد و CLI با exit code صفر تمام شد. بااین‌حال، در همان اجرای موفق، دریافت `https://edge.netlify.com/bootstrap/globals/types.ts` با TLS handshake شکست خورد و پیام خطای غیرمسدودکننده چاپ شد؛ فهرست pluginها هم به‌علت شبکه از fallback استفاده کرد. پس بسته‌های محلی تولید شدند، اما آزمونِ دریافت کامل type/config از Edge و Build واقعی روی Netlify در این sandbox تأیید نشده است. در محیطی که Deno از پیش نصب نیست، egress به `dl.deno.land` برای نصب لازم است؛ محدودیت sandbox به‌تنهایی نقص deploy Production را ثابت نمی‌کند.

## سازگاری routeها

- آزمون نهایی، هر چهار KIV route (`/api/specialists/me/identity-cases` و سه route زیرشاخهٔ `[caseId]`, `challenge`, `artifacts`) را در manifest مربوط به Next server handler یافت؛ این routeها `runtime = "nodejs"` دارند. در Edge manifest فقط routeهای middleware برنامه بودند و KIV APIها به آن منتقل نشدند.
- در Netlify runtime، `validateKivDatabaseEnvironment()` وجود `NETLIFY` را تشخیص می‌دهد؛ مدیریت پرونده/صدور challenge فعال نمی‌شود. Storage نیز Netlify/serverless را رد می‌کند. این مسیرها عمداً unavailable می‌مانند، نه اینکه فایل را به Supabase یا سرویس دیگری بفرستند.
- مدیریت فعال پرونده و هر capture، artifact storage/read، inference/model execution، صف/retention worker و PostgreSQL خصوصی KIV باید روی Node.js خودمیزبان با volume پایدار و دسترسی شبکهٔ خصوصی اجرا شوند. Artifact read/reviewer API هنوز پیاده‌سازی نشده و از Netlify هم نباید فعال شود.
- Netlify می‌تواند باقی پلتفرم و Node Functions زمان‌بندی‌شده را میزبانی کند، مشروط به موفقیت Edge bundling و خاموش ماندن KIV؛ این به معنی آمادگی Production یا تأیید deployment نیست.
