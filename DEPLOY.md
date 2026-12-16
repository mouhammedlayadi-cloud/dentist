# دليل الإعداد والنشر — الفصل الكامل بين الموقع العام ولوحة التحكم (Netlify + Supabase)

لحماية الموقع من الاختراق وتقليل سطح الهجوم، تم تجهيز المشروع بـ **وضعين منفصلين تماماً** (يشتركان فقط في قاعدة بيانات **Supabase**):

| التطبيق | الملف القابل للتحميل | الرابط | الملفات والمفاتيح الموجودة فيه |
|---|---|---|---|
| **1. الموقع العام** (`APP_MODE=public`) | `dr-zouaoui-public-site.zip` | نطاقك العام (مثلاً `dr-zouaoui.netlify.app`) | الموقع العام ونموذج الحجز فقط — **لا يحتوي على أي ملف أو مسار للوحة التحكم** (`/admin` يعطي `404`) و**لا يحتوي على `SUPABASE_SERVICE_ROLE_KEY`**! |
| **2. لوحة التحكم الخاصة** (`APP_MODE=admin`) | `dr-zouaoui-admin-panel.zip` | رابط خاص مستقل (مثلاً `zouaoui-panel-x8k2.netlify.app` أو `admin.domain.dz`) | لوحة التحكم CMS + معاينة المسودات الخاصة — **ممنوعة من الأرشفة في Google** (`robots.txt` + `noindex`) وتستخدم `service_role` + Supabase Auth + RLS |

---

## الخطوة 1: إعداد Supabase (مرة واحدة)

1. افتح مشروعك في [Supabase Dashboard](https://supabase.com/dashboard).
2. افتح **SQL Editor** ← **New query**، انسخ كامل محتوى **`supabase/schema.sql`** واضغط **Run**.
   - ينشئ الجداول، سياسات **RLS**، الدوال الآمنة (`get_published_site_config`, `increment_page_view`, `submit_appointment_request`, `log_email_notification`) التي تسمح للموقع العام بالعمل **بمفتاح `anon` فقط**، ومخزن **`media`**.
3. افتح **Authentication** ← **Users** ← **Add user** وأنشئ حساب المدير ببريدك الإلكتروني وكلمة مرور قوية (فعّل **Auto Confirm User**).
4. في **SQL Editor** امنحه صلاحية المدير:
   ```sql
   insert into public.admin_profiles (id, email, full_name, role)
   select id, email, 'مدير العيادة', 'admin'
   from auth.users
   where email = 'mouhammedlayadi@gmail.com'
   on conflict (id) do update set role = 'admin';
   ```

---

## الخطوة 2: نشر لوحة التحكم الخاصة (الموقع الأول على Netlify — افتحه أولاً لتهيئة البيانات)

1. أنشئ موقعاً جديداً على Netlify من **`dr-zouaoui-admin-panel.zip`** (أو مستودع GitHub خاص به) واختر له اسماً/رابطاً خاصاً يصعب تخمينه.
2. في **Site configuration ← Environment variables** أضف:
   - `NODE_ENV` = `production`
   - `APP_MODE` = `admin`
   - `STRICT_FRAME_PROTECTION` = `true`
   - `SESSION_SECRET` = نص عشوائي طويل (32+ حرفاً — مستقل عن الموقع العام)
   - `SUPABASE_URL` = رابط مشروع Supabase
   - `SUPABASE_ANON_KEY` = المفتاح العام `anon`
   - `SUPABASE_SERVICE_ROLE_KEY` = المفتاح السري `service_role` *(هنا فقط — لا تضعه في الموقع العام!)*
   - `SUPABASE_STORAGE_BUCKET` = `media`
   - `PUBLIC_SITE_URL` = رابط الموقع العام (مثلاً `https://dr-zouaoui.netlify.app` — يمكنك إضافته بعد الخطوة 3)
3. انشر الموقع وافتح رابطه الخاص ← سجّل الدخول بالبريد وكلمة المرور اللذين أنشأتهما في Supabase Auth. *(عند أول فتح يتم ملء محتوى العيادة الافتراضي تلقائياً).*

---

## الخطوة 3: نشر الموقع العام للزوار (الموقع الثاني على Netlify)

1. أنشئ موقعاً ثانياً على Netlify من **`dr-zouaoui-public-site.zip`** (أو مستودع GitHub خاص به) واربطه بنطاقك العام.
2. في **Site configuration ← Environment variables** أضف *(لاحظ عدم وجود `SUPABASE_SERVICE_ROLE_KEY`)*:
   - `NODE_ENV` = `production`
   - `APP_MODE` = `public`
   - `STRICT_FRAME_PROTECTION` = `true`
   - `SITE_URL` = رابط الموقع العام (مثلاً `https://dr-zouaoui.netlify.app`)
   - `SESSION_SECRET` = نص عشوائي طويل مختلف (32+ حرفاً — خاص برمز التحقق الحسابي في نموذج الحجز فقط)
   - `SUPABASE_URL` = رابط مشروع Supabase
   - `SUPABASE_ANON_KEY` = المفتاح العام `anon` فقط
   - `SMTP_HOST` = `smtp.gmail.com`
   - `SMTP_PORT` = `587`
   - `SMTP_SECURE` = `false`
   - `SMTP_USER` = `mouhammedlayadi@gmail.com`
   - `SMTP_PASS` = كلمة مرور التطبيق من Google (16 حرفاً)
   - `SMTP_FROM` = `"عيادة د. محمد زواوي <mouhammedlayadi@gmail.com>"`
   - `NOTIFY_EMAIL` = `mouhammedlayadi@gmail.com`
   - `ADMIN_URL` = *(اختياري — اتركه فارغاً إذا كنت لا تريد وضع رابط لوحة التحكم داخل رسائل البريد)*
3. انشر الموقع!
4. جرّب فتح `https://your-site.netlify.app/admin` ← سيعود بـ **`404 Not Found`** لأن لوحة التحكم غير موجودة إطلاقاً فيه.

---

## التشغيل المحلي المنفصل (اختياري)

من نفس المجلد الكامل يمكنك تشغيلهما في نافذتين منفصلتين على قاعدة `data/clinic.db` نفسها:
```bash
npm run start:public   # الموقع العام على http://localhost:3000
npm run start:admin    # لوحة التحكم على http://localhost:3001
```
*(أو `npm start` لتشغيلهما معاً في وضع `APP_MODE=both`، ولا توجد أي كلمة مرور افتراضية في الكود — عند أول تشغيل على قاعدة فارغة افتح لوحة التحكم لإنشاء حساب المدير لمرة واحدة).*
