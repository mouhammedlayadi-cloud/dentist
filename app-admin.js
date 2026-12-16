'use strict';

/**
 * Standalone PRIVATE Admin Dashboard CMS app (deployed on its own private URL).
 * Serves admin shell at /, /admin, /admin/*, API at /api/admin/*,
 * and signed same-origin draft preview at /preview, /preview/p/:slug, /theme.css.
 * Blocked from search engines (robots.txt Disallow: / + X-Robots-Tag: noindex).
 */
const fs = require('fs');
const path = require('path');
const { verifyPreviewToken } = require('./security');
const { buildThemeCss } = require('./theme');
const { sanitizeSlug } = require('./validation');
const { resolveLang } = require('./i18n');
const { renderHomePage, renderCustomPage } = require('./renderer');
const { createAdminRouter } = require('./routes/admin');
const { getStore } = require('./store');
const { VIEWS_DIR, getBaseUrl, createBaseApp, persistLangCookie, attachErrorHandlers } = require('./app-core');

function loadAdminHtml() {
  return fs.readFileSync(path.join(VIEWS_DIR, 'admin.html'), 'utf8');
}

function mountAdminRoutes(app, store, { standalone = false } = {}) {
  app.use('/api/admin', createAdminRouter(store));

  if (standalone) {
    app.get('/robots.txt', (_req, res) => {
      res.type('text/plain; charset=utf-8').send('User-agent: *\nDisallow: /\n');
    });

    // Private same-origin draft preview (requires valid signed preview token)
    app.get('/theme.css', async (req, res, next) => {
      try {
        const tok = typeof req.query.preview === 'string' && verifyPreviewToken(req.query.preview) ? req.query.preview : '';
        if (!tok) return res.status(403).type('text/plain; charset=utf-8').send('Forbidden');
        const bundle = await store.getPublicBundle({ preview: true });
        const lang = resolveLang(req.query.lang || req.cookies?.clinic_lang, bundle.config.languages.enabled);
        res.setHeader('Cache-Control', 'no-store');
        return res.type('text/css; charset=utf-8').send(buildThemeCss(bundle.config.theme, lang));
      } catch (err) { return next(err); }
    });

    app.get('/preview', async (req, res, next) => {
      try {
        const tok = typeof req.query.preview === 'string' && verifyPreviewToken(req.query.preview) ? req.query.preview : '';
        if (!tok) return res.redirect(302, '/');
        const bundle = await store.getPublicBundle({ preview: true });
        const lang = persistLangCookie(req, res, bundle);
        const html = renderHomePage({ bundle, rawLang: lang, baseUrl: getBaseUrl(req), previewToken: tok });
        res.setHeader('Cache-Control', 'no-store');
        return res.type('text/html; charset=utf-8').send(html);
      } catch (err) { return next(err); }
    });

    app.get('/preview/p/:slug', async (req, res, next) => {
      try {
        const tok = typeof req.query.preview === 'string' && verifyPreviewToken(req.query.preview) ? req.query.preview : '';
        if (!tok) return res.redirect(302, '/');
        const slug = sanitizeSlug(req.params.slug);
        if (!slug) return res.redirect(302, `/preview?preview=${encodeURIComponent(tok)}`);
        const page = await store.getPageBySlug(slug, { preview: true });
        if (!page) return res.redirect(302, `/preview?preview=${encodeURIComponent(tok)}`);
        const bundle = await store.getPublicBundle({ preview: true });
        const lang = persistLangCookie(req, res, bundle);
        const html = renderCustomPage({ bundle, page, rawLang: lang, baseUrl: getBaseUrl(req), previewToken: tok });
        res.setHeader('Cache-Control', 'no-store');
        return res.type('text/html; charset=utf-8').send(html);
      } catch (err) { return next(err); }
    });

    app.get(['/', '/index.html', /^\/admin(\/.*)?$/, '/admin.html'], (_req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
      res.type('text/html; charset=utf-8').send(loadAdminHtml());
    });
  } else {
    app.get([/^\/admin(\/.*)?$/, '/admin.html'], (_req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
      res.type('text/html; charset=utf-8').send(loadAdminHtml());
    });
  }
}

function createAdminApp() {
  const store = getStore('admin');
  const app = createBaseApp({ mode: 'admin' });
  mountAdminRoutes(app, store, { standalone: true });
  attachErrorHandlers(app, { mode: 'admin' });
  return { app, store };
}

module.exports = { createAdminApp, mountAdminRoutes };
