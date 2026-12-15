# إعداد الإرسال التلقائي عبر واتساب للأعمال

يرسل النظام بعد هذا الإعداد رسالة التأكيد لكل عميل تلقائياً مساء اليوم السابق للتوصيل، ويرسل تذكيراً واحداً إن لم يرد العميل، ويُظهر في البوابة حالة كل رسالة (أُرسلت ✓، وصلت ✓✓، قُرئت، لم تصل) وردود العملاء المكتوبة.

يتم الإرسال من خادم Supabase (دالتا `whatsapp-send` و`whatsapp-webhook` في `supabase/functions`) عبر **WhatsApp Business Cloud API** من Meta مباشرة. لا تُحفظ أي مفاتيح في الكود ولا في Vercel؛ كلها في أسرار دوال Supabase.

> قبل الإعداد يبقى زر **"رسائل واتساب"** (الإرسال اليدوي بضغطة لكل عميل) يعمل كما هو.

## 1. حساب واتساب للأعمال (Meta)

1. أنشئ حساباً في [Meta Business](https://business.facebook.com) ثم تطبيقاً من نوع **Business** في [developers.facebook.com](https://developers.facebook.com/apps) وأضف له منتج **WhatsApp**.
2. من **WhatsApp ← API Setup** أضف رقم جوال الشركة (رقم غير مستخدم في تطبيق واتساب العادي) ووثّقه. انسخ **Phone number ID**.
3. وثّق النشاط التجاري في Meta Business (مطلوب لرفع حد الرسائل اليومي).
4. مفتاح دائم: **Business Settings ← Users ← System users** ← أضف مستخدم نظام بصلاحية Admin ← **Generate token** للتطبيق مع الصلاحيتين `whatsapp_business_messaging` و`whatsapp_business_management`. انسخ المفتاح (يظهر مرة واحدة).
5. من **App settings ← Basic** انسخ **App secret**.

## 2. قالب الرسالة

الرسائل التي تبدأها الشركة يجب أن تكون بقالب معتمد من Meta. من **WhatsApp Manager ← Message templates ← Create template**:

- الفئة: **Utility**
- الاسم: `delivery_confirm` (أو أي اسم، ثم اكتبه في إعدادات البوابة)
- اللغة: **Arabic** (`ar`)
- النص (المتغيرات بالترتيب نفسه):

```
مرحباً {{1}}، معك {{2}}.
شحنتك {{3}} ستصلك {{4}}.
فضلاً أكّد عنوانك واختر الوقت المناسب لاستلامها من الرابط:
{{5}}
```

أمثلة للمراجعة: `سارة` ، `شركة النقل` ، `SHP-10541` ، `غداً الأربعاء 16 ديسمبر` ، `https://logix-omega-one.vercel.app/c/abc`. تتم الموافقة عادة خلال دقائق إلى ساعات.

## 3. قاعدة البيانات

شغّل `supabase/upgrade.sql` في **SQL Editor** (يضيف `011_whatsapp.sql`: إعدادات الإرسال وسجل الرسائل). تشغيله مرة أخرى آمن.

## 4. نشر الدوال على Supabase

الطريقة الأسهل عبر GitHub (مرة واحدة):

1. في Supabase: **Account ← Access Tokens ← Generate new token**.
2. في GitHub: المستودع ← **Settings ← Secrets and variables ← Actions ← New repository secret** باسم `SUPABASE_ACCESS_TOKEN` والصق المفتاح هناك (وليس في المحادثة).
3. من تبويب **Actions** شغّل **Deploy Supabase Edge Functions** (‏Run workflow). بعدها تُنشر الدوال تلقائياً عند كل تعديل عليها في `main`.

أو من جهازك بـ Supabase CLI:

```bash
supabase functions deploy whatsapp-send whatsapp-webhook --project-ref uqbehyltueygiwmrwjvb --use-api
```

## 5. الجدولة (كل 15 دقيقة)

1. من **Database ← Extensions** فعّل `pg_cron` و`pg_net`.
2. شغّل `supabase/whatsapp_cron.sql` في **SQL Editor**. آخر سطر يعرض قيمة `cron_secret`؛ انسخها للخطوة التالية.

## 6. أسرار الدوال

في Supabase: **Edge Functions ← Secrets** أضف:

| الاسم | القيمة |
|---|---|
| `WHATSAPP_TOKEN` | المفتاح الدائم من الخطوة 1.4 |
| `WHATSAPP_PHONE_NUMBER_ID` | Phone number ID من الخطوة 1.2 |
| `WHATSAPP_APP_SECRET` | App secret من الخطوة 1.5 |
| `WHATSAPP_VERIFY_TOKEN` | نص عشوائي تختاره أنت (يُستخدم في الخطوة 7) |
| `APP_URL` | `https://logix-omega-one.vercel.app` |
| `CRON_SECRET` | قيمة `cron_secret` من الخطوة 5 |

`SUPABASE_URL` و`SUPABASE_SERVICE_ROLE_KEY` يوفرهما Supabase للدوال تلقائياً؛ لا تضفهما ولا تضعهما في أي مكان آخر.

## 7. استقبال حالة الرسائل والردود (Webhook)

في تطبيق Meta: **WhatsApp ← Configuration ← Webhook ← Edit**:

- Callback URL: `https://uqbehyltueygiwmrwjvb.supabase.co/functions/v1/whatsapp-webhook`
- Verify token: نفس قيمة `WHATSAPP_VERIFY_TOKEN`
- بعد الحفظ اضغط **Manage** واشترك في الحقل `messages`.

تتحقق الدالة من توقيع Meta (`X-Hub-Signature-256`) لكل طلب، وترفض أي طلب غير موقّع.

## 8. التشغيل من البوابة

بحساب المدير: **التوصيل للعملاء ← الرحلات ← تأكيدات العملاء ← الإرسال التلقائي ← الإعدادات**:

- فعّل **"إرسال تلقائي كل مساء لشحنات اليوم التالي"** واختر وقت الإرسال (الافتراضي 6 مساءً).
- التذكير عند عدم الرد (الافتراضي بعد 3 ساعات، مرة واحدة).
- اسم القالب ولغته كما اعتمدتهما في Meta.

يجب أن تظهر الحالة **"متصل بواتساب للأعمال"**. زر **"إرسال الآن"** يرسل فوراً لشحنات اليوم المختار التي لم تصلها رسالة.

## قواعد الإرسال

- رسالة واحدة لكل شحنة، وتذكير واحد على الأكثر؛ لا رسائل بين 9 مساءً و9 صباحاً بتوقيت الرياض.
- الدفعة المسائية تشمل شحنات الغد والشحنات المنتظرة للتخطيط دون يوم محدد، ولكل منها رابط تأكيد شخصي.
- الأرقام السعودية (05… أو 5…) تتحول تلقائياً إلى الصيغة الدولية 9665…؛ الرقم غير الصالح يظهر في "الردود والمشكلات".
- Meta تحتسب رسوماً لكل رسالة قالب من فئة Utility؛ راجع أسعار Meta للمملكة.
