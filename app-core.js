'use strict';

const path = require('path');
const express = require('express');
const compression = require('compression');
const cookieParser = require('cookie-parser');
const { ENV, getSupabaseOrigin } = require('./config');
const { isSecureRequest } = require('./security');
const { resolveLang } = require('./i18n');

const ROOT_DIR = path.join(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const VIEWS_DIR = path.join(ROOT_DIR, 'views');

function getBaseUrl(req) {
  if (ENV.siteUrl) return ENV.siteUrl;
  const host = req.headers['x-forwarded-host']
    ? String(req.headers['x-forwarded-host']).split(',')[0].trim()
    : req.get('host') || `localhost:${ENV.port}`;
  let proto = req.headers['x-forwarded-proto']
    ? String(req.headers['x-forwarded-proto']).split(',')[0].trim()
    : req.protocol || 'http';
  if (proto === 'http' && /\.(e2b\.app|netlify\.app)(?::\d+)?$/i.test(host)) {
    proto = 'https';
  }
  return `${proto}://${host}`;
}

function createBaseApp({ mode }) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  if (!ENV.isServerless) {
    app.use(compression());
  }

  app.use((req, res, next) => {
    if (mode !== 'public' && (req.path === '/api/admin/cms/media/upload' || req.path === '/api/admin/cms/site/draft')) {
      return next();
    }
    return express.json({ limit: '128kb' })(req, res, next);
  });
  app.use(cookieParser());

  // Strict security headers & CSP
  const supabaseOrigin = getSupabaseOrigin();
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), interest-cohort=()');

    if (mode === 'admin') {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    }

    const imgSrc = ["'self'", 'data:', 'blob:', 'https:'];
    const mediaSrc = ["'self'", 'blob:', 'https:'];
    const connectSrc = ["'self'"];
    if (mode !== 'public' && supabaseOrigin) connectSrc.push(supabaseOrigin);

    const cspDirectives = [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self'",
      "font-src 'self'",
      `img-src ${imgSrc.join(' ')}`,
      `media-src ${mediaSrc.join(' ')}`,
      `connect-src ${connectSrc.join(' ')}`,
      "frame-src 'self' https://maps.google.com https://www.google.com https://www.youtube-nocookie.com https://player.vimeo.com",
      "base-uri 'self'",
      "form-action 'self'",
      "object-src 'none'",
    ];

    if (ENV.strictFrameProtection) {
      cspDirectives.push("frame-ancestors 'self'");
      res.setHeader('X-Frame-Options', 'SAMEORIGIN');
      res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    }

    res.setHeader('Content-Security-Policy', cspDirectives.join('; '));
    next();
  });

  // In public-only mode, block any stray admin static files if present
  if (mode === 'public') {
    app.use((req, res, next) => {
      if (
        /^\/(js|css)\/admin([-.].*)?$/i.test(req.path) ||
        req.path === '/admin' ||
        req.path === '/admin.html' ||
        req.path.startsWith('/admin/') ||
        req.path.startsWith('/api/admin')
      ) {
        return res.status(404).type('text/plain; charset=utf-8').send('Not Found');
      }
      return next();
    });
  }

  // Static files (on Netlify CDN serves public/ directly)
  app.use('/fonts', express.static(path.join(PUBLIC_DIR, 'fonts'), { maxAge: '1y', immutable: true }));
  app.use('/images', express.static(path.join(PUBLIC_DIR, 'images'), { maxAge: '7d', dotfiles: 'deny' }));
  app.use('/uploads', express.static(path.join(PUBLIC_DIR, 'uploads'), { maxAge: '7d', dotfiles: 'deny' }));
  app.use(
    express.static(PUBLIC_DIR, {
      maxAge: '1h',
      dotfiles: 'deny',
      index: false,
      setHeaders: (res, filePath) => {
        if (
          filePath.endsWith(`${path.sep}admin.js`) ||
          filePath.endsWith(`${path.sep}admin-cms.js`) ||
          filePath.endsWith(`${path.sep}admin.css`)
        ) {
          res.setHeader('Cache-Control', 'no-store');
        }
      },
    })
  );

  return app;
}

function persistLangCookie(req, res, bundle) {
  const requested = typeof req.query.lang === 'string' ? req.query.lang : '';
  if (requested) {
    const resolved = resolveLang(requested, bundle.config.languages.enabled);
    res.cookie('clinic_lang', resolved, {
      httpOnly: false,
      sameSite: !ENV.strictFrameProtection && isSecureRequest(req) ? 'none' : 'lax',
      secure: isSecureRequest(req),
      maxAge: 180 * 24 * 60 * 60 * 1000,
      path: '/',
    });
    return resolved;
  }
  return resolveLang(req.cookies?.clinic_lang, bundle.config.languages.enabled);
}

function attachErrorHandlers(app, { mode }) {
  app.use((req, res) => {
    if (req.path.startsWith('/api/')) {
      return res.status(404).json({ error: 'المسار المطلوب غير موجود.' });
    }
    if (mode === 'admin') {
      return res.status(404).redirect(302, '/');
    }
    return res.redirect(302, '/');
  });

  app.use((err, req, res, _next) => {
    if (err && err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'صيغة البيانات المرسلة غير صالحة.' });
    }
    if (err && err.type === 'entity.too.large') {
      return res.status(413).json({ error: 'حجم البيانات المرسلة كبير جداً.' });
    }
    console.error('[SERVER ERROR]', err && err.message ? err.message : err);
    if (req.path.startsWith('/api/')) {
      return res.status(500).json({ error: 'حدث خطأ غير متوقع في الخادم. يرجى المحاولة لاحقاً.' });
    }
    return res.status(500).type('text/plain; charset=utf-8').send('حدث خطأ غير متوقع. يرجى المحاولة لاحقاً.');
  });
}

module.exports = {
  ROOT_DIR,
  PUBLIC_DIR,
  VIEWS_DIR,
  getBaseUrl,
  createBaseApp,
  persistLangCookie,
  attachErrorHandlers,
};
