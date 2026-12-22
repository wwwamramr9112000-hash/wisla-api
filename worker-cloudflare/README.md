# Wisla API على Cloudflare Workers + D1 (النسخة المنشورة)

هذه هي النسخة الشغالة على `https://wisla-api.amramr9112000.workers.dev` — نفس مسارات نسخة Node،
بس على بيئة Workers مع قاعدة D1 (SQLite مُدارة).

- الكود: `src/index.js` (fetch handler واحد، صفر تبعيات).
- الجدول: `schema.sql`.
- الأسرار: `WISLA_JWT_SECRET` متغير سري على الـWorker (مش في الكود).
- ربط القاعدة: `DB` (D1).

## إعادة النشر

```bash
export CLOUDFLARE_API_TOKEN=...
npx wrangler d1 execute wisla --remote --file=./schema.sql   # أول مرة بس
npx wrangler deploy
```

## فروق عن نسخة Node (مقصودة في المرحلة ١)
- الباسورد بـPBKDF2 (Web Crypto) بدل scrypt، لأن Workers ما بيدعمش scrypt.
- الصور بتتخزن داخل D1 بحد ٩٠٠ كيلوبايت للصورة الواحدة، والفيديو متوقف لحد المرحلة ٢ (R2 مش مفعّل على الحساب).
- Rate limiting في الذاكرة لكل isolate (أفضل جهد، مش دقيق زي نسخة Node).
