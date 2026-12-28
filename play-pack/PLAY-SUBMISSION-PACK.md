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

## 9) حساب مراجعة جوجل (Play review account)
- الإيميل: review@wisla.app
- الباسورد: Wisla-Review-2026!
- الحساب جاهز ومفعّل (وافق على الشروط)، وفيه بروفايل باسم «حساب المراجعة».
- ملاحظة: الحساب ده مخصص لمراجعي Google Play فقط، ومفيهوش أي بيانات شخصية.

## 10) الأصول النهائية
- `play/assets/icon-512.png` — ٥١٢×٥١٢، PNG 32-bit بقناة ألفا.
- `play/assets/feature-1024x500-ar.png` — ١٠٢٤×٥٠٠، بدون شفافية، عربي، ومفيش أي إشارة لخدمة الموقع.

## 11) الوصف القصير والكامل

### عربي — قصير (٨٠ حرف)
غرف صوتية، مكالمات فيديو، وألعاب جماعية مع أصحابك في مكان واحد.

### عربي — كامل
وِصلة تطبيق تواصل اجتماعي عربي للبالغين (١٨+): تتكلم، تلعب، وتتعرف على ناس جديدة.

• غرف صوتية: افتح غرفتك، اقعد على المايك مع لحد ٦ أشخاص، ارفع إيدك، ابعت شات، وابعت هدايا.
• مكالمات فيديو فردية: بدعوة وقبول أو رفض، مع زرار تبديل الكاميرا وإعادة اتصال تلقائية.
• غرف فيديو: كاميرات لـ٢–٤ مشاركين في نفس الغرفة.
• ألعاب جماعية أونلاين: إكس-أو، السلم والثعبان، لودو، ودومينو — كلها بغرف وأكواد تنافسية بين أصحابك.
• تحديات PK بين غرفتين بنقاط الهدايا.
• محادثات نصية وصور، إبلاغ وحظر، وتحكم في مين يقدر يراسلك.
• بروفايل ونبذة واهتمامات، ومتابعة وإشعارات.

الخصوصية والسلامة: التطبيق للبالغين ١٨+، وفيه إبلاغ فوري، وحظر، وإشراف على المحتوى، وصفحة معايير سلامة أطفال منشورة. تقدر تحذف حسابك وبياناتك في أي وقت من داخل التطبيق.

### English — short (80 chars)
Voice rooms, video calls, and group games with your friends in one app.

### English — full
Wisla is an Arabic social app for adults (18+): talk, play, and meet new people.

• Voice rooms: host your own room, take a mic with up to 6 speakers, raise your hand, chat, and send gifts.
• 1:1 video calls with invite/accept/decline, camera switch and automatic reconnect.
• Video rooms with 2–4 cameras in the same room.
• Online group games: Tic-tac-toe, Snakes & Ladders, Ludo and Domino, played with friends by room code.
• Room-vs-room PK battles scored by gifts.
• Text and photo messaging, reporting, blocking, and controls over who can message you.
• Profile with bio and interests, following and notifications.

Safety and privacy: 18+ only, in-app reporting, blocking, moderation, and a published child safety standards page. You can delete your account and data at any time from inside the app.
