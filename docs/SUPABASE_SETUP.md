# ربط Supabase (قاعدة البيانات وتسجيل الدخول)

بدون هذه الخطوات يعمل الموقع في **وضع العرض (Demo)**: البيانات محفوظة في المتصفح وحسابات تجريبية.

## 1. إنشاء المشروع
1. ادخل [supabase.com](https://supabase.com) ← **New project** (الخطة المجانية تكفي).
2. اختر اسماً وكلمة مرور لقاعدة البيانات ومنطقة قريبة (مثلاً Frankfurt أو Mumbai).

## 2. إنشاء الجداول والصلاحيات
1. من القائمة: **SQL Editor** ← **New query**.
2. انسخ محتوى `supabase/schema.sql` والصقه ← **Run**.
3. استعلام جديد: انسخ `supabase/seed.sql` ← **Run** (بيانات تجريبية؛ اختياري).

## 3. إنشاء المستخدمين
1. **Authentication** ← **Users** ← **Add user** ← **Create new user** (بريد + كلمة مرور، فعّل Auto Confirm).
2. انسخ الـ **User UID** لكل مستخدم، ثم في SQL Editor:

```sql
-- مدير
insert into profiles (id, full_name, role) values ('UID-هنا', 'اسم المدير', 'admin');
-- موزّع
insert into profiles (id, full_name, role) values ('UID-هنا', 'اسم الموزع', 'dispatcher');
-- عميل (مرتبط بعميل موجود في جدول customers)
insert into profiles (id, full_name, role, customer_id) values ('UID-هنا', 'اسم العميل', 'customer', 'CUS-003');
```

## 4. ربط Vercel
1. في Supabase: **Project Settings** ← **API**: انسخ **Project URL** و **anon public key**.
2. في Vercel: المشروع ← **Settings** ← **Environment Variables** وأضف:
   - `VITE_SUPABASE_URL` = Project URL
   - `VITE_SUPABASE_ANON_KEY` = anon key
3. **Deployments** ← آخر نشر ← **Redeploy** (المتغيرات تُقرأ وقت البناء).

مفتاح anon مصمم ليكون في المتصفح؛ الحماية تأتي من سياسات RLS في `schema.sql`.
**لا تضع أبداً مفتاح `service_role` في Vercel أو في الكود.**

## من يرى ماذا (RLS)
| | Admin | Dispatcher | Customer |
|---|---|---|---|
| الشحنات | الكل | الكل | شحناته فقط؛ حجز جديد وتعديل وهي Pending |
| الأسطول والمستودعات | الكل | قراءة + تحديث الشاحنات | لا |
| العملاء | الكل + تعديل | قراءة | نفسه فقط |
| الفواتير | الكل + إدارة | لا | فواتيره فقط (قراءة) |
| الأسعار | تعديل | قراءة | قراءة |
