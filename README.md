# Wisla API — Phase 1

خلفية تطبيق «وِصلة»: حساب ودخول، بروفايل واهتمامات وخصوصية، اكتشاف وبحث وفلترة،
متابعة/إلغاء متابعة، ومحادثة ١:١ نص + صور/فيديو قصير، وبلاغات وحظر وحذف حساب.

**بلا أي تبعيات خارجية**: `node:http` + `node:sqlite` + `node:crypto` فقط.
مفيش `npm install`، مفيش قاعدة بيانات خارجية، مفيش مفاتيح مدفوعة.

## التشغيل

```bash
# محتاج Node 22.5 أو أحدث (بيستخدم node:sqlite)
node -v

export WISLA_JWT_SECRET="$(openssl rand -hex 48)"   # إلزامي في الإنتاج
npm start            # http://localhost:8787
npm run seed         # (اختياري) ٣ حسابات تجريبية للاختبار
```

الحسابات التجريبية بعد `npm run seed`: `demo.sara@wisla.local` / `demo.omar@wisla.local` /
`demo.nour@wisla.local` والباسورد `WislaDemo123!`.

البيانات بتتخزن في `./data` (قاعدة `wisla.db` + مجلد `media/`). غيّر المكان بـ `WISLA_DATA_DIR`.

## المسارات

| الطريقة | المسار | الوصف |
|---|---|---|
| POST | `/api/auth/register` | تسجيل: `{name,email,password,birthYear,interests?}` — يرفض أقل من ١٨ سنة |
| POST | `/api/auth/login` | دخول: `{email,password}` |
| GET | `/api/me` | بياناتي + إعدادات الخصوصية |
| PATCH | `/api/me` | تعديل الاسم/النبذة/اللغة/الاهتمامات/الصورة/الخصوصية |
| DELETE | `/api/me` | حذف الحساب وكل بياناته |
| GET | `/api/users?q=&interest=&language=&limit=&offset=` | اكتشاف وبحث وفلترة |
| GET | `/api/users/:id` | بروفايل مستخدم |
| POST/DELETE | `/api/users/:id/follow` | متابعة / إلغاء متابعة |
| GET | `/api/me/following` | قائمة المتابَعين |
| POST | `/api/media` | رفع صورة/فيديو (body خام، `Content-Type` مناسب، حد ٨ميجا صورة / ٢٥ميجا فيديو) |
| GET | `/media/:id` | تحميل الملف (بتصريح، ومحدود على المشاركين في المحادثة أو صاحب الصورة) |
| GET | `/api/conversations` | محادثاتي + آخر رسالة |
| POST | `/api/conversations` | فتح محادثة مع مستخدم: `{peerId}` |
| GET | `/api/conversations/:id/messages?limit=&before=` | الرسايل |
| POST | `/api/conversations/:id/messages` | إرسال: `{text?, mediaId?}` |
| POST | `/api/reports` | بلاغ: `{targetType:"user"\|"message",targetId,reason,details?}` |
| POST/DELETE | `/api/blocks/:id` | حظر / رفع حظر |
| GET | `/delete-account` | صفحة ويب لحذف الحساب (مطلوبة في جوجل بلاي) |

كل المسارات ما عدا التسجيل/الدخول/الصفحة محتاجة `Authorization: Bearer <token>`.

## الأمان المطبّق

- الباسورد بـ `scrypt` (salt عشوائي لكل مستخدم) — مش متخزن نص.
- توكن موقّع HMAC-SHA256 بصلاحية ٣٠ يوم، والسر من متغير بيئة.
- تحقق من نوع الملف عن طريق بصمة البايتات (magic bytes) مش عن طريق الاسم.
- الملفات بتتقدّم بصلاحية: المشاركين في المحادثة أو صاحب الصورة بس.
- Rate limiting على التسجيل/الدخول/الرفع/الرسايل.
- رفض التسجيل لأقل من ١٨ سنة، وإعداد «مين يقدر يبعتلي رسايل» (الكل/المتابَعين).
- استعلامات كلها parameterized (مفيش SQL injection).

## اللي لسه ناقص في المرحلة ١ (مقصود)

- رفع الصور بيتم من التطبيق مباشرة على الـAPI — الإنتاج محتاج كمان CDN/object storage (المرحلة ٢).
- الإشعارات Push (FCM) — المرحلة ٢.
- لوحة إشراف ويب لمعالجة البلاغات — المرحلة ٤ (البلاغات بتتخزن دلوقتي).
- تشفير قاعدة البيانات على القرص — الإنتاج محتاج تشفير القرص على السيرفر.

## النسخة المنشورة (Cloudflare Workers + D1)

`worker-cloudflare/` فيه نفس الـAPI على Cloudflare Workers مع قاعدة D1، وهو اللي شغال على
`https://wisla-api.amramr9112000.workers.dev`. نسخة `src/` (Node + SQLite) تفضل للتشغيل المحلي
والاختبار. الفروق مكتوبة في `worker-cloudflare/README.md`.
