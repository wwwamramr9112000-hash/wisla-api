# الخطوة الجاية: فيديو الغرف (mesh ٢–٤) و PK داخل التطبيق

الحالة الحالية: الغرف الصوتية شغالة في التطبيق (لستة، إنشاء، مقاعد، شات، رفع يد، هدايا، أدوات مضيف)
على نفس Worker الغرف: `https://wisla-rooms.amramr9112000.workers.dev`.

## ما هو موجود وقابل لإعادة الاستخدام
- `call/WebRtcCall.kt`: تهيئة `PeerConnectionFactory`, اختيار الكاميرا الأمامية, `SurfaceViewRenderer` للمحلي والبعيد,
  بناء `IceServer` من `/api/ice` (STUN + TURN اختياري).
- `vm/RoomsViewModel.kt`: WebSocket على `/ws?room=&name=&owner=` مع أوامر `chat`/`mic`/`hand`/`gift`/`mute`/`kick`/`invite`/`lock`
  وأحداث `welcome`/`peer-join`/`peer-leave`/`chat`/`mic`/`gift`/`error`.
- بروتوكول الإشارات موجود على السيرفر: رسالة `{t:'signal', to, data}` بتتنقل للطرف التاني كما هي.

## خطة التنفيذ
1. `rooms/RoomMesh.kt`: كلاس بيمسك `PeerConnection` لكل مشارك على المايك (حد أقصى ٤ كاميرات).
   - `factory` واحد مشترك + `capturer` واحد، والمحلي بيتعرض في `localRenderer`.
   - لكل مشارك: `createPeerConnection(config, observer)` + إضافة `VideoTrack` المحلي + `onTrack` يربط `SurfaceViewRenderer` بتاعه.
   - المضيف/أي حد شغّل الكاميرا هو اللي يبعت `offer` (نفس منطق الويب: اللي دخل بعد يبعت offer).
2. `RoomsViewModel`: إضافة `videoOn` و`remotes: Map<String, SurfaceViewRenderer>`، وتمرير `signal` من/إلى `RoomMesh`.
3. `RoomScreen`: صف فيديو فوق المقاعد — مربع لكل كاميرا (محلي + بعيد) بـ`AndroidView` حول `SurfaceViewRenderer`.
   زرار «📹 شغّل الكاميرا» جنب زرار المايك.
4. PK: شريط نتيجتين + عدّاد وقت من رسالة `{t:'pk'}` (السيرفر جاهز: `pk_start`/`pk_invite`/`pk_score`)،
   وزرار للمضيف يفتح لستة الغرف ويبعت `{t:'pk_start', opp, oppName, seconds}`.
5. بعد كل مرحلة: `gradle :app:assembleDebug --offline` ثم رفع APK على GitHub Release جديد.

## قيود معروفة
- STUN بس حاليًا (TURN محتاج تفعيل مدفوع على Cloudflare → موافقة المستخدم أولًا).
- Mesh مناسب لـ٢–٤ مشاركين؛ أكثر من كده محتاج SFU (LiveKit) وده قرار تكلفة.
