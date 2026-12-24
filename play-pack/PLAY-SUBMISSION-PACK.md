# وِصلة — حزمة النشر على Google Play

آخر تحديث: 24 ديسمبر 2026 · الحزمة: `wisla-1.0.0-release.aab` · package: `com.wisla.app`

## 1) ما التطبيق بيجمعه فعليًا (من الكود، مش من الذاكرة)
| البيانات | ليه | فين |
|---|---|---|
| الاسم، الإيميل، كلمة سر مشفّرة (salt+hash) | إنشاء الحساب والدخول | جدول users |
| تاريخ الميلاد (سنة) | التأكد إن المستخدم ١٨+ | users.birth_year |
| الصورة الشخصية، النبذة، الاهتمامات، اللغة | البروفايل والاكتشاف | users + media |
| الرسايل النصية والصور | المحادثات | messages + media |
| معرّف الإشعارات (FCM) | إشعارات الرسايل والمتابعة والمكالمات | push_tokens |
| بيانات المكالمة (طرفين، وقت، حالة) وإشارات WebRTC | توصيل المكالمة | calls + call_signals |
| البلاغات والحظر | السلامة والإشراف | reports + blocks |
| عنوان IP | حد السبام فقط، مش مخزّن كسجل دائم | rate limit |

الأذونات في المانيفست: CAMERA، RECORD_AUDIO، POST_NOTIFICATIONS، INTERNET، MODIFY_AUDIO_SETTINGS. مفيش وصول للموقع أو جهات الاتصال أو الملفات.

## 2) استمارة Data Safety (الإجابات الجاهزة)
- هل التطبيق بيجمع أو بيشارك بيانات؟ **بيجمع** (مش بيبيع ولا بيشارك مع أطراف تالتة للدعاية).
- أنواع البيانات المجمّعة: Personal info (name, email, user IDs), Photos (avatar + chat images), Messages (in-app messages), Audio/Voice (voice during calls), App activity (reports/blocks), Device or other IDs (FCM token).
- كلها **مشفّرة أثناء النقل (HTTPS/WSS)**.
- المستخدم يقدر يطلب حذف بياناته: **أيوة** — من التطبيق ومن https://wisla-site.amramr9112000.workers.dev/delete-account
- مشاركة مع أطراف تالتة: مزوّد استضافة (Cloudflare) ومزوّد إشعارات (Google FCM) ومزوّد relay (Metered TURN) — كلهم بغرض التشغيل فقط.
- محتوى المستخدم بيتشاف من الإشراف عند البلاغات فقط.

## 3) تصنيف المحتوى (Content rating)
- الاستبيان: تطبيق تواصل اجتماعي فيه محادثات ومكالمات فيديو ومحتوى من المستخدمين.
- بيسمح بمحتوى من المستخدمين: **أيوة** (مع إبلاغ وحظر وإشراف).
- الموقع بيقول ١٨+: **أيوة** (بند صريح في الشروط وسياسة سلامة الأطفال).
- النتيجة المتوقعة: تصنيف **Mature 17+ / 18+** بسبب محتوى المستخدمين والمحادثات. التصنيف النهائي بيتحدد من إجابات الاستبيان في الكونسول.

## 4) الوصف (عربي)
وِصلة — تواصل اجتماعي عربي للبالغين: غرف صوتية، مكالمات فيديو، محادثات، وهدايا.
- غرف صوتية: مايك حتى ٦ مشاركين، رفع يد، شات مباشر، هدايا، وأدوات للمضيف.
- فيديو: مكالمة فردية بدعوة أو قبول، وغرف فيها كاميرات لـ٢–٤ مشاركين.
- PK: تحدي بين غرفتين بنقاط الهدايا.
- محادثات: نص وصور، إبلاغ وحظر، وخصوصية في التحكم مين يقدر يراسلك.
- للبالغين ١٨+ فقط. ممنوع أي محتوى غير قانوني أو استغلال أطفال، وفيه إبلاغ فوري وإشراف.

## 5) الوصف (English)
Wisla is an Arabic social app for adults: voice rooms, video calls, chats and gifts.
- Voice rooms with up to 6 speakers, hand raise, live chat, gifts and host controls.
- 1:1 video calls and 2–4 camera rooms.
- Room-vs-room PK battles powered by gift points.
- Text and photo messaging with reporting, blocking and privacy controls.
- 18+ only. No illegal content or child exploitation; in-app reporting and moderation.

## 6) الأصول
- الأيقونة: `play/assets/icon-512.png` (٥١٢×٥١٢)
- صورة الغلاف: `play/assets/feature-1024x500.png`
- لقطات الشاشة: **ناقصة** — مطلوب ٤–٨ لقطات حقيقية من الموبايل (هاتف) بمقاس ١٠٨٠×١٩٢٠ على الأقل.

## 7) الوثائق المنشورة
- الخصوصية: https://wisla-site.amramr9112000.workers.dev/privacy
- الشروط: https://wisla-site.amramr9112000.workers.dev/terms
- حذف الحساب: https://wisla-site.amramr9112000.workers.dev/delete-account
- سلامة الأطفال: https://wisla-site.amramr9112000.workers.dev/child-safety

## 8) اللي مستني عمرو
1. حساب Play Console (٢٥ دولار + تحقق هوية) — بكارتِه وبطاقته.
2. لقطات شاشة حقيقية من التطبيق.
3. إيميلات الـ١٢ تيستر (اختياري لو هنستخدم Internal/Closed testing).
4. موافقة نهائية قبل أي رفع.
