import * as pages from './pages.js';

const html = (body, status = 200) => new Response(body, {
  status,
  headers: {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'public, max-age=300',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
  },
});

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';

    if (request.method === 'POST' && path === '/delete-account') {
      const form = await request.text();
      let ok = false;
      try {
        const res = await fetch(pages.API_BASE + '/delete-account', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: form,
        });
        ok = res.ok;
      } catch (e) {
        ok = false;
      }
      return html(
        pages.deletePage(ok
          ? 'تم حذف الحساب وكل البيانات المرتبطة بيه.'
          : 'الإيميل أو الباسورد غلط، أو حصل خطأ مؤقت. جرّب تاني أو راسلنا من صفحة التواصل.'),
        ok ? 200 : 400
      );
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return html(pages.notFound(), 405);
    }

    switch (path) {
      case '/': return html(pages.home());
      case '/en': return html(pages.english());
      case '/privacy': return html(pages.privacy());
      case '/terms': return html(pages.terms());
      case '/delete-account': return html(pages.deletePage());
      case '/contact': return html(pages.contact());
      case '/robots.txt':
        return new Response('User-agent: *\nAllow: /\nSitemap: ' + url.origin + '/sitemap.xml\n', {
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        });
      case '/sitemap.xml':
        return new Response(
          '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
          ['/', '/en', '/privacy', '/terms', '/delete-account', '/contact']
            .map((p) => '<url><loc>' + url.origin + p + '</loc></url>').join('') +
          '</urlset>',
          { headers: { 'Content-Type': 'application/xml; charset=utf-8' } }
        );
      default: return html(pages.notFound(), 404);
    }
  },
};
