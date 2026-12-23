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

const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function ipHash(request) {
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('wisla-contact:' + ip));
  return [...new Uint8Array(buf)].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function handleContact(request, env) {
  const form = new URLSearchParams(await request.text());
  const honey = (form.get('website') || '').trim();
  if (honey) return html(pages.contact('تم إرسال رسالتك، شكرًا.'));

  const name = (form.get('name') || '').trim().slice(0, 60);
  const email = (form.get('email') || '').trim().slice(0, 120);
  const message = (form.get('message') || '').trim().slice(0, 2000);

  if (name.length < 2 || message.length < 5 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return html(pages.contact('راجع الاسم والإيميل والرسالة وجرّب تاني.'), 400);
  }

  const hash = await ipHash(request);
  try {
    const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const recent = await env.DB.prepare('SELECT COUNT(*) AS c FROM contact_messages WHERE ip_hash = ? AND created_at > ?').bind(hash, since).first();
    if ((recent && recent.c) >= 5) {
      return html(pages.contact('وصلتنا رسايل كتير من نفس الاتصال. جرّب تاني بعد شوية.'), 429);
    }
    await env.DB.prepare('INSERT INTO contact_messages (id, name, email, body, ip_hash, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(crypto.randomUUID(), name, email, message, hash, 'new', new Date().toISOString()).run();
  } catch (e) {
    return html(pages.contact('حصل خطأ مؤقت في الإرسال. جرّب تاني بعد شوية.'), 500);
  }
  return html(pages.contact('تم إرسال رسالتك، وهنرد عليك في أقرب وقت.'));
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';

    if (request.method === 'POST' && path === '/contact') {
      try {
        return await handleContact(request, env);
      } catch (e) {
        return html(pages.contact('حصل خطأ مؤقت في الإرسال. جرّب تاني بعد شوية.'), 500);
      }
    }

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
      case '/child-safety': return html(pages.childSafety());
      case '/robots.txt':
        return new Response('User-agent: *\nAllow: /\nSitemap: ' + url.origin + '/sitemap.xml\n', {
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        });
      case '/sitemap.xml':
        return new Response(
          '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
          ['/', '/en', '/privacy', '/terms', '/delete-account', '/contact', '/child-safety']
            .map((p) => '<url><loc>' + url.origin + p + '</loc></url>').join('') +
          '</urlset>',
          { headers: { 'Content-Type': 'application/xml; charset=utf-8' } }
        );
      default: return html(pages.notFound(), 404);
    }
  },
};
