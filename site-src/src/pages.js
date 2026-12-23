const APK_ARM64 = 'https://github.com/wwwamramr9112000-hash/wisla-api/releases/download/v0.3.0-phase3/wisla-arm64-debug.apk';
const APK_ARM7 = 'https://github.com/wwwamramr9112000-hash/wisla-api/releases/download/v0.3.0-phase3/wisla-armv7-debug.apk';
const REPO = 'https://github.com/wwwamramr9112000-hash/wisla-api';
const CONTACT = 'www.amramr9112000@gmail.com';
const UPDATED = '23 ديسمبر 2026';

const CSS = `
:root{--bg:#0d1016;--bg2:#121722;--card:#161c28;--line:#232b3a;--text:#e9edf4;--muted:#93a0b4;--accent:#5b8cff;--accent2:#8b5cf6;--ok:#3ecf8e}
*{box-sizing:border-box}
html,body{margin:0;padding:0}
body{background:var(--bg);color:var(--text);font-family:system-ui,-apple-system,'Segoe UI',Tahoma,sans-serif;line-height:1.75;-webkit-font-smoothing:antialiased}
a{color:var(--accent);text-decoration:none}
.wrap{max-width:720px;margin:0 auto;padding:0 20px}
header{position:sticky;top:0;z-index:10;background:rgba(13,16,22,.88);backdrop-filter:blur(12px);border-bottom:1px solid var(--line)}
.nav{display:flex;align-items:center;gap:14px;height:62px}
.logo{display:flex;align-items:center;gap:9px;font-weight:800;font-size:19px;letter-spacing:-.3px;color:var(--text)}
.mark{width:30px;height:30px;border-radius:9px;background:linear-gradient(135deg,var(--accent),var(--accent2));display:grid;place-items:center;font-size:15px;color:#fff;font-weight:800}
.nav .links{margin-inline-start:auto;display:flex;gap:16px;font-size:14px;color:var(--muted)}
.nav .links a{color:var(--muted)}
.hero{padding:54px 0 34px;background:radial-gradient(900px 380px at 50% -90px,rgba(91,140,255,.20),transparent 70%)}
.eyebrow{display:inline-flex;align-items:center;gap:8px;font-size:12.5px;color:#b9c6dc;background:#171e2b;border:1px solid var(--line);padding:5px 12px;border-radius:999px}
h1{font-size:36px;line-height:1.3;margin:16px 0 10px;letter-spacing:-.6px}
h1 span{background:linear-gradient(120deg,var(--accent),var(--accent2));-webkit-background-clip:text;background-clip:text;color:transparent}
.lead{color:var(--muted);font-size:16.5px;margin:0 0 24px;max-width:560px}
.cta{display:flex;flex-wrap:wrap;gap:12px;align-items:center}
.btn{display:inline-flex;align-items:center;gap:9px;padding:13px 22px;border-radius:13px;font-weight:700;font-size:15px;border:1px solid transparent}
.btn-primary{background:linear-gradient(135deg,var(--accent),var(--accent2));color:#fff}
.btn-ghost{background:#151b26;border-color:var(--line);color:var(--text)}
.badges{display:flex;flex-wrap:wrap;gap:8px;margin-top:22px}
.badge{font-size:12.5px;color:#b9c6dc;background:#151b26;border:1px solid var(--line);padding:5px 11px;border-radius:999px}
section{padding:34px 0}
h2{font-size:22px;margin:0 0 6px;letter-spacing:-.3px}
.sub{color:var(--muted);font-size:14.5px;margin:0 0 20px}
.grid{display:grid;grid-template-columns:1fr;gap:12px}
.card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:16px 18px}
.card h3{margin:0 0 6px;font-size:15.5px}
.card p{margin:0;color:var(--muted);font-size:14px;line-height:1.65}
.ico{width:34px;height:34px;border-radius:10px;display:grid;place-items:center;background:#1c2434;margin-bottom:10px;font-size:17px}
.dl{background:linear-gradient(160deg,#141a26,#0f1420);border:1px solid var(--line);border-radius:18px;padding:20px}
.dl .row{display:flex;flex-wrap:wrap;gap:10px;margin-top:14px}
.note{font-size:13px;color:var(--muted);margin-top:12px}
.safety{background:#141b26;border:1px solid #223047;border-radius:18px;padding:18px}
.safety ul{margin:10px 0 0;padding-inline-start:18px;color:var(--muted);font-size:14.5px}
.safety li{margin-bottom:6px}
footer{border-top:1px solid var(--line);margin-top:20px;padding:26px 0 40px;color:var(--muted);font-size:13.5px}
.fnav{display:flex;flex-wrap:wrap;gap:14px;margin-bottom:14px}
.fnav a{color:var(--muted)}
.doc{padding:30px 0 50px}
.doc h1{font-size:27px}
.doc h2{font-size:18px;margin:26px 0 8px}
.doc p,.doc li{color:#c3ccdb;font-size:15px}
.doc ul{padding-inline-start:20px}
.doc .meta{color:var(--muted);font-size:13px;margin-bottom:22px}
form.deletion{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:18px;margin-top:18px}
form.deletion label{display:block;font-size:13.5px;color:var(--muted);margin:12px 0 6px}
form.deletion input,form.deletion textarea{width:100%;padding:12px;border-radius:11px;border:1px solid #2a3444;background:#0f141d;color:var(--text);font-size:15px;font-family:inherit}
form.deletion button{margin-top:16px;width:100%;padding:13px;border:0;border-radius:12px;background:#e5484d;color:#fff;font-size:15px;font-weight:700;font-family:inherit}
.hp{position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden}
.msg{background:#1b2430;border:1px solid #26324a;border-radius:12px;padding:12px 14px;margin-bottom:16px;font-size:14.5px}
@media(min-width:640px){.grid{grid-template-columns:1fr 1fr}h1{font-size:42px}}
`;

const head = (title, desc, lang = 'ar') => `<!doctype html><html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title><meta name="description" content="${desc}">
<meta name="theme-color" content="#0d1016"><meta property="og:title" content="${title}"><meta property="og:description" content="${desc}">
<style>${CSS}</style></head><body>`;

const nav = () => `<header><div class="wrap nav">
<a class="logo" href="/"><span class="mark">و</span> وصلة</a>
<div class="links"><a href="/#features">المميزات</a><a href="/privacy">الخصوصية</a><a href="/terms">الشروط</a><a href="/contact">تواصل</a></div>
</div></header>`;

const footer = () => `<footer><div class="wrap">
<div class="fnav"><a href="/privacy">سياسة الخصوصية</a><a href="/terms">شروط الاستخدام</a><a href="/delete-account">حذف الحساب</a><a href="/contact">تواصل معنا</a><a href="/child-safety">سلامة الأطفال</a><a href="/en">English</a></div>
<div>وصلة — تطبيق تواصل اجتماعي عربي. نسخة تجريبية (بيتا) لأندرويد. © 2026</div>
</div></footer></body></html>`;

export function home() {
  const feats = [
    ['👤', 'بروفايل واهتمامات', 'عرّف نفسك باختصار، وحدد اهتماماتك عشان تلاقي ناس قريبين منك.'],
    ['🔎', 'اكتشاف ناس', 'ابحث بالاسم أو بالاهتمام أو باللغة، وتابع اللي يعجبك.'],
    ['💬', 'محادثات', 'رسايل نصية وصور داخل التطبيق، من غير ما تطلع رقمك.'],
    ['📹', 'مكالمات فيديو', 'مكالمة مباشرة من البروفايل أو مطابقة عشوائية، بموافقة الطرفين.'],
    ['🔔', 'إشعارات', 'تنبيه لما توصلك رسالة أو متابع جديد أو مكالمة، وتقدر تقفلها من الإعدادات.'],
    ['🛡️', 'إبلاغ وحظر', 'زرار إبلاغ وحظر في أي محادثة، والبلاغات بتتراجع من الإشراف.'],
  ];
  return head('وصلة — تطبيق تواصل اجتماعي عربي', 'وصلة: تطبيق أندرويد عربي للتعارف والدردشة ومكالمات الفيديو. ١٨+، مع إبلاغ وحظر وإشراف.') + nav() + `
<main>
<div class="hero"><div class="wrap">
<span class="eyebrow">نسخة تجريبية · أندرويد · ١٨+</span>
<h1>تعرّف على ناس <span>قريبين منك</span></h1>
<p class="lead">وصلة تطبيق تواصل اجتماعي عربي: بروفايل واهتمامات، اكتشاف ناس، محادثات، ومكالمات فيديو — بواجهة عربية بالكامل.</p>
<div class="cta">
<a class="btn btn-primary" href="${APK_ARM64}">تحميل التطبيق (APK)</a>
<a class="btn btn-ghost" href="#features">اعرف أكتر</a>
</div>
<div class="badges"><span class="badge">مجاني</span><span class="badge">أندرويد ٧+</span><span class="badge">واجهة عربية RTL</span><span class="badge">١٨ سنة أو أكثر</span></div>
</div></div>

<section id="features"><div class="wrap">
<h2>إيه اللي في التطبيق</h2>
<p class="sub">كل اللي تحت ده شغال فعليًا في النسخة الحالية، مش وعود.</p>
<div class="grid">${feats.map(([i, t, d]) => `<div class="card"><div class="ico">${i}</div><h3>${t}</h3><p>${d}</p></div>`).join('')}</div>
</div></section>

<section><div class="wrap">
<h2>الأمان والإشراف</h2>
<p class="sub">التطبيق للبالغين، وفيه أدوات تحكم في إيدك.</p>
<div class="safety"><ul>
<li>المحتوى مخصص لسن <strong>١٨ سنة أو أكثر</strong>.</li>
<li>ممنوع أي محتوى غير قانوني أو مسيء أو تحرش — والحسابات المخالفة بتتحظر.</li>
<li>في أي محادثة: زرار <strong>إبلاغ</strong> وزرار <strong>حظر</strong>. المحظور مش هيقدر يبعتلك رسالة ولا يكلمك.</li>
<li>البلاغات بتتجمّع وبيتراجعها الإشراف، ويقدروا يحذفوا المحتوى ويوقفوا الحساب.</li>
<li>مافيش إعلانات، ومافيش بيع لبياناتك.</li>
</ul></div>
</div></section>

<section><div class="wrap">
<h2>تحميل التطبيق</h2>
<p class="sub">النسخة الحالية للتجربة (بيتا) — التحميل مباشر، والتطبيق لسه مش على Google Play.</p>
<div class="dl">
<strong>وصلة للأندرويد</strong>
<div class="note">الإصدار: 0.1.0-phase1-debug · أندرويد ٧.٠ أو أحدث · حجم حوالي ٣٠ ميجا</div>
<div class="row">
<a class="btn btn-primary" href="${APK_ARM64}">تحميل (معظم الموبايلات)</a>
<a class="btn btn-ghost" href="${APK_ARM7}">تحميل (أجهزة ٣٢ بت)</a>
</div>
<div class="note">لو التليفون رفض التثبيت، اسمح بـ«تثبيت من مصادر غير معروفة» للتطبيق ده. المصدر الرسمي الوحيد للتحميل هو صفحة <a href="${REPO}/releases">الإصدارات</a>.</div>
</div>
</div></section>

<section><div class="wrap">
<h2>أسئلة سريعة</h2>
<div class="grid">
<div class="card"><h3>هل التطبيق مجاني؟</h3><p>أيوه، التحميل والاستخدام مجاني.</p></div>
<div class="card"><h3>إزاي أحذف حسابي؟</h3><p>من داخل التطبيق، أو من <a href="/delete-account">صفحة حذف الحساب</a>.</p></div>
<div class="card"><h3>بياناتي بتتخزن فين؟</h3><p>على خدمات سحابية (Cloudflare وFirebase للإشعارات). التفاصيل في <a href="/privacy">سياسة الخصوصية</a>.</p></div>
<div class="card"><h3>التطبيق بيشتغل على آيفون؟</h3><p>لأ، النسخة الحالية لأندرويد بس.</p></div>
</div>
</div></section>
</main>` + footer();
}

export function english() {
  return head('Wisla — Arabic social app', 'Wisla is an Arabic social app for adults (18+) with profiles, discovery, chat and video calls.', 'en') + nav() + `
<main><div class="hero"><div class="wrap" dir="ltr">
<span class="eyebrow">Beta · Android · 18+</span>
<h1>Meet people <span>near your interests</span></h1>
<p class="lead">Wisla is an Arabic-first social app: profile and interests, people discovery, chat, and video calls. The interface is Arabic; this page is a short English summary.</p>
<div class="cta"><a class="btn btn-primary" href="${APK_ARM64}">Download the Android app</a></div>
<div class="badges"><span class="badge">Free</span><span class="badge">Android 7+</span><span class="badge">18+ only</span><span class="badge">Report &amp; block</span></div>
</div></div>
<section><div class="wrap" dir="ltr">
<h2>What it does</h2>
<div class="grid">
<div class="card"><h3>Profiles</h3><p>Name, bio and interests, in Arabic.</p></div>
<div class="card"><h3>Discovery</h3><p>Search by name, interest or language, then follow.</p></div>
<div class="card"><h3>Chat</h3><p>Text and images inside the app; your phone number stays private.</p></div>
<div class="card"><h3>Video calls</h3><p>Direct calls and random matching, with explicit camera and mic permission.</p></div>
<div class="card"><h3>Notifications</h3><p>Messages, new followers and incoming calls; can be turned off in settings.</p></div>
<div class="card"><h3>Safety</h3><p>Report and block in every chat, with human moderation of reports.</p></div>
</div>
<h2 style="margin-top:30px">Documents</h2>
<p><a href="/privacy">Privacy policy</a> · <a href="/terms">Terms of use</a> · <a href="/delete-account">Delete your account</a> · <a href="/contact">Contact</a></p>
<p style="color:var(--muted);font-size:14px">This is a beta build for testing. Adults only (18+). No illegal or abusive content is allowed.</p>
</div></section></main>` + footer();
}

export function privacy() {
  return head('سياسة الخصوصية — وصلة', 'سياسة خصوصية تطبيق وصلة: إيه البيانات اللي بنجمعها، وليه، ومين بيشوفها، وإزاي تحذفها.') + nav() + `
<main class="doc"><div class="wrap">
<h1>سياسة الخصوصية</h1>
<div class="meta">آخر تحديث: ${UPDATED}</div>
<p>وصلة تطبيق تواصل اجتماعي للأشخاص ١٨ سنة أو أكبر. الصفحة دي بتوضح إيه البيانات اللي بنجمعها، وليه، ومين بيشوفها، وإزاي تقدر تحذفها.</p>

<h2>١) البيانات اللي بنجمعها</h2>
<ul>
<li><strong>بيانات الحساب:</strong> الاسم، البريد الإلكتروني، كلمة السر (مشفّرة)، سنة الميلاد، اللغة، والاهتمامات اللي بتكتبها.</li>
<li><strong>بيانات البروفايل:</strong> النبذة والصورة لو رفعتها.</li>
<li><strong>المحتوى:</strong> الرسايل والصور اللي بتبعتلها جوه التطبيق.</li>
<li><strong>الإشعارات:</strong> معرّف الجهاز الخاص بالإشعارات (FCM token) لو فعّلت الإشعارات.</li>
<li><strong>بيانات تقنية أساسية:</strong> سجلات الأخطاء والاستخدام اللازمة لتشغيل الخدمة وحمايتها (مثل عنوان IP ووقت الطلب).</li>
</ul>
<p>مش بنجمع جهات الاتصال، ولا الرسايل القصيرة، ولا الموقع الجغرافي، ولا بنسجّل المكالمات.</p>

<h2>٢) بنستخدم البيانات ليه</h2>
<ul>
<li>تشغيل الحساب والبروفايل والاكتشاف والمحادثات والمكالمات.</li>
<li>إرسال إشعارات ليك (رسالة، متابع، مكالمة) — وتقدر تقفلها من الإعدادات.</li>
<li>مراجعة البلاغات وحظر الحسابات المخالفة.</li>
<li>حماية الخدمة من إساءة الاستخدام.</li>
</ul>

<h2>٣) مين بيشوف بياناتك</h2>
<ul>
<li><strong>مستخدمين تانيين:</strong> اسمك، نبذتك، اهتماماتك (لو مسموح)، وصورتك — حسب إعداداتك. الرسايل بتوصل للطرف اللي بتراسله بس.</li>
<li><strong>الإشراف:</strong> فريق الإشراف بيشوف البلاغات والمحتوى المبلَّغ عنه، وممكن يشوف الحسابات المخالفة.</li>
<li><strong>مقدّمو الخدمة:</strong> بنستخدم Cloudflare (استضافة وقاعدة بيانات) وGoogle Firebase (إرسال الإشعارات) وGoogle Sign-In (لو دخلت بجوجل).</li>
</ul>
<p>مافيش بيع للبيانات، ومافيش إعلانات، ومافيش مشاركة مع أطراف تالتة لأغراض تسويقية.</p>

<h2>٤) المكالمات</h2>
<p>المكالمات صوت وفيديو مباشرة بين الجهازين (WebRTC). مش بنسجّل المكالمات ولا بنخزّن محتواها. الكاميرا والمايك بيشتغلوا بس بعد موافقتك الصريحة، وتقدر تقفلهم في أي وقت.</p>

<h2>٥) مدة الاحتفاظ</h2>
<p>بنحتفظ ببياناتك طول ما الحساب موجود. لما تحذف الحساب، بنمسح البروفايل والصور والرسايل اللي بعتها والبلاغات المرتبطة بيك، ومعرّفات الإشعارات.</p>

<h2>٦) حقوقك</h2>
<ul>
<li>تعديل بياناتك من داخل التطبيق في أي وقت.</li>
<li>حذف حسابك من التطبيق أو من <a href="/delete-account">صفحة حذف الحساب</a>.</li>
<li>طلب نسخة من بياناتك أو الاعتراض على معالجة معينة عن طريق <a href="/contact">التواصل معنا</a>.</li>
</ul>

<h2>٧) الأطفال</h2>
<p>التطبيق مخصص لسن ١٨ سنة أو أكبر. لو عرفنا إن حساب لشخص أقل من السن، بنوقفه ونحذفه.</p>

<h2>٨) الأمان</h2>
<p>كلمات السر متخزنة مشفّرة، والاتصال بين التطبيق والسيرفر مشفّر (HTTPS). رغم كده، مفيش نظام آمن ١٠٠٪، فاستخدم كلمة سر قوية ومتشاركهاش.</p>

<h2>٩) التغييرات</h2>
<p>لو غيّرنا السياسة، بنحدّث التاريخ فوق. التغييرات المهمة بنبلّغ عنها جوه التطبيق.</p>

<h2>١٠) التواصل</h2>
<p>لأي سؤال عن الخصوصية أو طلب يخص بياناتك، استخدم <a href="/contact">صفحة التواصل</a> — الرسايل بتوصل لفريق التطبيق.</p>
</div></main>` + footer();
}

export function terms() {
  return head('شروط الاستخدام — وصلة', 'شروط استخدام تطبيق وصلة: قواعد الاستخدام، المحتوى الممنوع، الإشراف، والحظر.') + nav() + `
<main class="doc"><div class="wrap">
<h1>شروط الاستخدام</h1>
<div class="meta">آخر تحديث: ${UPDATED}</div>
<p>باستخدامك تطبيق وصلة، إنت بتوافق على الشروط دي. لو مش موافق عليها، من فضلك متستخدمش التطبيق.</p>

<h2>١) السن</h2>
<p>التطبيق للأشخاص <strong>١٨ سنة أو أكثر</strong>. لو إنت أقل من كده، ممنوع تستخدمه.</p>

<h2>٢) حسابك</h2>
<ul>
<li>إنت مسؤول عن بيانات حسابك وعن سرية كلمة السر.</li>
<li>ممنوع تعمل حساب باسم شخص تاني أو بصورته.</li>
<li>حساب واحد لكل شخص. الحسابات المكررة أو الوهمية بتتقفل.</li>
</ul>

<h2>٣) المحتوى الممنوع</h2>
<p>ممنوع تمامًا استخدام التطبيق في أي حاجة من دي:</p>
<ul>
<li>محتوى غير قانوني أو تحريض على مخالفة القانون.</li>
<li>محتوى جنسي، أو إباحي، أو استغلال لأي شخص، أو أي محتوى يخص قاصرين.</li>
<li>تحرش، تهديد، سب، كراهية، أو تنمّر.</li>
<li>انتحال شخصية، أو نشر بيانات شخص تاني من غير موافقته.</li>
<li>سبام، إعلانات، عمليات نصب أو احتيال.</li>
<li>اختراق، أو محاولة تعطيل الخدمة أو الوصول لبيانات مستخدمين تانيين.</li>
</ul>

<h2>٤) الإبلاغ والحظر والإشراف</h2>
<ul>
<li>في كل محادثة زرار <strong>إبلاغ</strong> وزرار <strong>حظر</strong>. الحظر بيمنع الطرف التاني من مراسلتك أو مكالمتك.</li>
<li>البلاغات بتتراجع من الإشراف، وبيحق لنا حذف المحتوى أو إيقاف الحساب أو حذفه نهائيًا في حالة المخالفة.</li>
<li>إساءة استخدام زرار الإبلاغ ممكن تؤدي لإيقاف حسابك.</li>
</ul>

<h2>٥) المحتوى اللي بتنشره</h2>
<p>إنت بتحتفظ بملكية المحتوى اللي بتنشره، وبتمنحنا ترخيص محدود لتخزينه وعرضه بالقدر اللازم لتشغيل الخدمة. إنت مسؤول عن إن المحتوى ده مش مخالف للقانون.</p>

<h2>٦) المكالمات</h2>
<p>مكالمات الفيديو بتتم بين الطرفين بموافقة صريحة، وممنوع تسجيل أو نشر أي مكالمة من غير موافقة الطرف التاني.</p>

<h2>٧) وقف الخدمة</h2>
<p>الخدمة في مرحلة تجريبية (بيتا)، وممكن تتغير أو تتوقف جزئيًا أو كليًا. بنحاول نبلغ قبل أي تغيير مؤثر، بس مش مضمون إشعار مسبق في كل الحالات.</p>

<h2>٨) إخلاء المسؤولية</h2>
<p>الخدمة بتقدم «كما هي» من غير ضمانات. إحنا مش مسؤولين عن سلوك المستخدمين التانيين، لكن بنوفر أدوات الإبلاغ والحظر والإشراف للحد من الإساءة.</p>

<h2>٩) حذف الحساب</h2>
<p>تقدر تحذف حسابك في أي وقت من داخل التطبيق أو من <a href="/delete-account">صفحة حذف الحساب</a>.</p>

<h2>١٠) التواصل</h2>
<p>لأي استفسار عن الشروط، استخدم <a href="/contact">صفحة التواصل</a>.</p>
</div></main>` + footer();
}

export function deletePage(message = '') {
  return head('حذف الحساب — وصلة', 'صفحة حذف حساب وصلة نهائيًا.') + nav() + `
<main class="doc"><div class="wrap">
<h1>حذف الحساب</h1>
<div class="meta">الحذف نهائي ومش ممكن الرجوع فيه.</div>
${message ? `<div class="msg">${message}</div>` : ''}
<p>اكتب إيميل حسابك وكلمة السر. لما تتأكد، بنمسح البروفايل والصور والرسايل اللي بعتها، والبلاغات المرتبطة بحسابك، ومعرّفات الإشعارات.</p>
<form class="deletion" method="post" action="https://wisla-api.amramr9112000.workers.dev/delete-account">
<label>البريد الإلكتروني</label><input name="email" type="email" required autocomplete="email">
<label>كلمة السر</label><input name="password" type="password" required autocomplete="current-password">
<button type="submit">احذف حسابي نهائيًا</button>
</form>
<p style="margin-top:16px;color:var(--muted);font-size:14px">لو مش فاكر كلمة السر، أو عايز تحذف الحساب المرتبط بحساب Google، راسلنا من <a href="/contact">صفحة التواصل</a>.</p>
</div></main>` + footer();
}

export function contact(message = '') {
  return head('تواصل معنا — وصلة', 'صفحة التواصل مع فريق تطبيق وصلة.') + nav() + `
<main class="doc"><div class="wrap">
<h1>تواصل معنا</h1>
<p>اكتب رسالتك وهتوصل لفريق التطبيق. مناسب للاستفسارات، مشاكل الحساب، البلاغات، وطلبات الخصوصية.</p>
${message ? `<div class="msg">${message}</div>` : ''}
<form class="deletion" method="post" action="/contact">
<label>الاسم</label><input name="name" type="text" required maxlength="60" autocomplete="name">
<label>البريد الإلكتروني</label><input name="email" type="email" required maxlength="120" autocomplete="email">
<label>الرسالة</label><textarea name="message" required maxlength="2000" rows="6"></textarea>
<div class="hp" aria-hidden="true"><label>موقعك</label><input name="website" type="text" tabindex="-1" autocomplete="off"></div>
<button type="submit">إرسال الرسالة</button>
</form>
<div class="card" style="margin-top:16px"><h3>البلاغات جوه التطبيق أسرع</h3><p>للإبلاغ عن مستخدم أو محتوى، استخدم زرار «إبلاغ» جوه المحادثة — البلاغات دي بتوصل للإشراف مباشرة.</p></div>
<div class="card" style="margin-top:12px"><h3>حذف الحساب</h3><p>من <a href="/delete-account">صفحة حذف الحساب</a> أو من إعدادات التطبيق.</p></div>
<p style="margin-top:18px;color:var(--muted);font-size:14px">بنرد عادة في خلال ٢-٣ أيام عمل.</p>
</div></main>` + footer();
}


export function childSafety() {
  return head('معايير سلامة الأطفال — وصلة', 'معايير سلامة الأطفال في تطبيق وصلة: منع استغلال الأطفال، الإبلاغ، ونقطة تواصل.') + nav() + `
<main class="doc"><div class="wrap">
<h1>معايير سلامة الأطفال</h1>
<div class="meta">آخر تحديث: ${UPDATED} · بتنطبق على تطبيق وصلة وموقعه</div>

<p>وصلة تطبيق للبالغين فقط (١٨ سنة أو أكثر). إحنا مش بنسمح بأي محتوى أو سلوك بيستغل أو بيضر الأطفال، وأي حساب بيتثبت إنه لمستخدم تحت ١٨ سنة بيتقفل نهائيًا.</p>

<h2>ممنوع تمامًا</h2>
<ul>
<li>أي محتوى جنسي بيظهر فيه أطفال أو قاصرين، أو أي محتوى بيلمّح ليهم (CSAM).</li>
<li>محاولة التواصل مع قاصر بغرض جنسي، أو إغراء، أو استدراج (grooming).</li>
<li>مشاركة صور أو فيديوهات أو روابط ليها علاقة باستغلال الأطفال.</li>
<li>التحايل على شرط السن ببيانات مزيفة.</li>
</ul>
<p>المحتوى ده ممنوع حتى لو اتبعت في رسالة خاصة أو في غرفة مغلقة. أي حساب بيتورط في كده بيتحظر نهائيًا، وبنحتفظ بالأدلة ونبلّغ الجهات المختصة.</p>

<h2>إزاي تبلّغ</h2>
<ul>
<li>جوه التطبيق: زرار «إبلاغ» في المحادثة أو في الغرفة أو في صفحة المستخدم.</li>
<li>زرار «حظر» بيمنع الطرف التاني من مراسلتك أو الظهور ليك فورًا.</li>
<li>عن طريق الموقع: <a href="/contact">صفحة التواصل</a>.</li>
<li>لبلاغات استغلال الأطفال تحديدًا: <a href="mailto:${CONTACT}">${CONTACT}</a> — وبنراجعها بأولوية قصوى.</li>
</ul>
<p>لو فيه خطر مباشر على طفل، بلّغ السلطات المحلية أو الخط الساخن الوطني فورًا، وبعدين بلّغنا.</p>

<h2>اللي بنعمله لما يوصلنا بلاغ</h2>
<ul>
<li>بنراجع البلاغ بأولوية قصوى، وبنجمّد الحساب أثناء المراجعة لو لازم.</li>
<li>بنشيل المحتوى، وبنقفل الحساب نهائيًا في حالات الاستغلال.</li>
<li>بنحفظ سجلات الإجراءات، وبنبلّغ الجهات المختصة في الحالات اللي القانون بيلزمنا بيها، وبنتعاون معها في التحقيقات.</li>
<li>بنوفّر أدوات إشراف بتسجّل كل إجراء (حظر، شيل محتوى، إغلاق حساب).</li>
</ul>

<h2>نقطة التواصل المسؤولة</h2>
<p>للبلاغات والاستفسارات المتعلقة بسلامة الأطفال: <a href="mailto:${CONTACT}">${CONTACT}</a><br>
بنتعامل مع بلاغات CSAM كأولوية، وبنتعاون مع المنظمات المتخصصة والجهات القانونية.</p>

<h2>حدود المحتوى والسن</h2>
<p>التسجيل بيتطلب تأكيد إنك ١٨ سنة أو أكثر، وبنراجع أي إشارة إن الحساب بيستخدمه قاصر. مفيش أي محتوى للبالغين مسموح بيه في التطبيق، ولا في الرسائل الخاصة.</p>

<p style="margin-top:22px;color:var(--muted);font-size:13.5px">الصفحة دي بتتوافق مع متطلبات Google Play لمعايير سلامة الأطفال، وبنحدّثها لو السياسة أو الأدوات اتغيرت.</p>
</div></main>` + footer();
}

export function notFound() {
  return head('الصفحة مش موجودة — وصلة', 'الصفحة غير موجودة') + nav() + `
<main class="doc"><div class="wrap"><h1>الصفحة مش موجودة</h1><p>يمكن اللينك قديم أو مكتوب غلط. <a href="/">ارجع للصفحة الرئيسية</a>.</p></div></main>` + footer();
}

export const API_BASE = 'https://wisla-api.amramr9112000.workers.dev';
