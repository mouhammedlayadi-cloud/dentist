'use strict';

const express = require('express');
const crypto = require('crypto');
const { ENV, ICON_NAMES, SECTION_KEYS, SUPPORTED_LANGS, FONTS } = require('../config');
const { sanitizeTheme } = require('../theme');
const { normalizeSiteConfig, getDefaultSiteConfig } = require('../defaults');
const { createPreviewToken } = require('../security');
const {
  cleanText,
  cleanMultiline,
  sanitizeUrl,
  toSafeEmbedVideoUrl,
  sanitizeSlug,
  sanitizeSvg,
  normalizeAndValidatePhone,
} = require('../validation');

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml', 'image/x-icon', 'image/vnd.microsoft.icon']);
const ALLOWED_VIDEO_MIMES = new Set(['video/mp4', 'video/webm']);
const ALLOWED_USAGES = new Set(['gallery', 'doctor', 'logo', 'favicon', 'video', 'general']);

function extFromMime(mime) {
  switch (mime) {
    case 'image/webp': return 'webp';
    case 'image/png': return 'png';
    case 'image/jpeg': return 'jpg';
    case 'image/svg+xml': return 'svg';
    case 'image/x-icon':
    case 'image/vnd.microsoft.icon': return 'ico';
    case 'video/mp4': return 'mp4';
    case 'video/webm': return 'webm';
    default: return 'bin';
  }
}

function validLatLng(latRaw, lngRaw) {
  const lat = Number(latRaw);
  const lng = Number(lngRaw);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  if (lat === 0 && lng === 0) return null;
  return { lat: String(Number(lat.toFixed(6))), lng: String(Number(lng.toFixed(6))) };
}

function extractCoordsFromMapUrl(raw) {
  const input = String(raw || '').trim();
  if (!input) return null;
  const direct = input.match(/^(-?\d{1,2}(?:\.\d+)?)\s*[,،\s]\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (direct) return validLatLng(direct[1], direct[2]);

  let decoded = input;
  try { decoded = decodeURIComponent(input); } catch {}

  // Prefer explicit pin coordinates (!3dLAT!4dLNG), taking the last match (most specific place)
  const pinMatches = [...decoded.matchAll(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/g)];
  if (pinMatches.length) {
    const last = pinMatches[pinMatches.length - 1];
    const ok = validLatLng(last[1], last[2]);
    if (ok) return ok;
  }

  // Query parameters (q, query, ll, destination, center, sll)
  try {
    const u = new URL(input);
    for (const key of ['q', 'query', 'll', 'destination', 'center', 'sll']) {
      const v = u.searchParams.get(key);
      if (!v) continue;
      const m = v.trim().match(/(?:loc:)?(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/i);
      if (m) {
        const ok = validLatLng(m[1], m[2]);
        if (ok) return ok;
      }
    }
  } catch {}

  // Viewport /@lat,lng or /search/lat,lng or /place/lat,lng
  const at = decoded.match(/@(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/);
  if (at) {
    const ok = validLatLng(at[1], at[2]);
    if (ok) return ok;
  }
  const seg = decoded.match(/\/(?:search|place)\/(-?\d{1,2}\.\d+)[,+\s]+(-?\d{1,3}\.\d+)/i);
  if (seg) {
    const ok = validLatLng(seg[1], seg[2]);
    if (ok) return ok;
  }
  return null;
}

function isAllowedGoogleMapsUrl(raw) {
  try {
    const u = new URL(String(raw || '').trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    if (u.username || u.password || u.port) return false;
    const host = u.hostname.toLowerCase();
    if (host === 'maps.app.goo.gl') return true;
    if (host === 'goo.gl' && u.pathname.startsWith('/maps')) return true;
    if (/^(www\.|maps\.)?google\.[a-z]{2,3}(\.[a-z]{2})?$/.test(host)) {
      return host.startsWith('maps.') || u.pathname.startsWith('/maps');
    }
    return false;
  } catch {
    return false;
  }
}

async function resolveGoogleMapsCoords(raw) {
  const input = String(raw || '').trim();
  const immediate = extractCoordsFromMapUrl(input);
  if (immediate) return { ok: true, ...immediate, resolvedUrl: input.startsWith('http') ? input : `https://www.google.com/maps?q=${immediate.lat},${immediate.lng}` };
  if (!isAllowedGoogleMapsUrl(input) || typeof fetch !== 'function') return { ok: false };

  let current = input;
  for (let hop = 0; hop < 5; hop += 1) {
    if (!isAllowedGoogleMapsUrl(current)) return { ok: false };
    let resp;
    try {
      resp = await fetch(current, {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(5000),
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; ClinicMapResolver/1.0)',
          Accept: 'text/html,application/xhtml+xml',
        },
      });
    } catch {
      return { ok: false };
    }

    if (resp.status >= 300 && resp.status < 400) {
      const loc = resp.headers.get('location');
      try { await resp.body?.cancel?.(); } catch {}
      if (!loc) break;
      let nextUrl;
      try { nextUrl = new URL(loc, current).toString(); } catch { break; }
      const found = extractCoordsFromMapUrl(nextUrl);
      if (found) return { ok: true, ...found, resolvedUrl: nextUrl };
      current = nextUrl;
      continue;
    }

    if (resp.ok) {
      try {
        const text = (await resp.text()).slice(0, 180000).replace(/&amp;/g, '&').replace(/\\u0026/g, '&');
        for (const m of text.matchAll(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/g)) {
          const found = validLatLng(m[1], m[2]);
          if (found) return { ok: true, ...found, resolvedUrl: current };
        }
        for (const m of text.matchAll(/center=(-?\d{1,2}\.\d+)(?:,|%2C)(-?\d{1,3}\.\d+)/gi)) {
          const found = validLatLng(m[1], m[2]);
          if (found) return { ok: true, ...found, resolvedUrl: current };
        }
        for (const m of text.matchAll(/https:\/\/(?:www\.|maps\.)google\.[^"'\s<>]+\/maps\/[^"'\s<>]+/g)) {
          const found = extractCoordsFromMapUrl(m[0]);
          if (found) return { ok: true, ...found, resolvedUrl: current };
        }
      } catch {}
    } else {
      try { await resp.body?.cancel?.(); } catch {}
    }
    break;
  }
  return { ok: false, resolvedUrl: current };
}

function cleanLoc(obj, maxLen = 500, multiline = false) {
  const fn = multiline ? cleanMultiline : cleanText;
  const src = obj && typeof obj === 'object' ? obj : {};
  return {
    ar: fn(src.ar || '', maxLen),
    fr: fn(src.fr || '', maxLen),
    en: fn(src.en || '', maxLen),
  };
}

function sanitizeIncomingConfig(raw) {
  const base = normalizeSiteConfig(raw);
  const b = base.brand || {};
  const c = base.contact || {};
  const enabled = Array.isArray(base.languages?.enabled)
    ? base.languages.enabled.filter((l) => SUPPORTED_LANGS.includes(l))
    : ['ar'];
  if (!enabled.includes('ar')) enabled.unshift('ar');

  const approachItems = Array.isArray(base.about?.approach_items)
    ? base.about.approach_items.slice(0, 8).map((it) => cleanLoc(it, 240))
    : getDefaultSiteConfig().about.approach_items;

  const phoneDigits = String(c.phone_raw || '').replace(/[^\d+]/g, '').slice(0, 16) || '0542508534';
  const waDigits = String(c.whatsapp || '').replace(/[^\d]/g, '').slice(0, 16) || '213542508534';
  const closedDay = Number.isInteger(Number(c.closed_day)) ? Number(c.closed_day) : 5;
  const safeTime = (v, fb) => (/^\d{2}:\d{2}$/.test(String(v || '')) ? String(v) : fb);
  const safeCoord = (v, min, max) => {
    const s = String(v ?? '').trim();
    if (!s) return '';
    const n = Number(s);
    return Number.isFinite(n) && n >= min && n <= max ? String(Number(n.toFixed(6))) : '';
  };
  const cleanMapsUrl = sanitizeUrl(c.maps_url) || getDefaultSiteConfig().contact.maps_url;
  let mapsLat = safeCoord(c.maps_lat, -90, 90);
  let mapsLng = safeCoord(c.maps_lng, -180, 180);
  if (!mapsLat || !mapsLng) {
    const extracted = extractCoordsFromMapUrl(cleanMapsUrl);
    if (extracted) {
      mapsLat = extracted.lat;
      mapsLng = extracted.lng;
    } else {
      mapsLat = '';
      mapsLng = '';
    }
  }

  return {
    brand: {
      site_name: cleanLoc(b.site_name, 120),
      short_name: cleanLoc(b.short_name, 80),
      doctor_name: cleanLoc(b.doctor_name, 120),
      specialty: cleanLoc(b.specialty, 100),
      degree: cleanLoc(b.degree, 140),
      experience_years: Math.max(0, Math.min(80, Number(b.experience_years) || 12)),
      experience_label: cleanLoc(b.experience_label, 40),
      logo_url: sanitizeUrl(b.logo_url) || '/logo.svg',
      favicon_url: sanitizeUrl(b.favicon_url) || '/favicon.svg',
      doctor_photo_url: sanitizeUrl(b.doctor_photo_url) ?? '',
    },
    theme: sanitizeTheme(base.theme),
    languages: { default: 'ar', enabled },
    seo: {
      title: cleanLoc(base.seo?.title, 160),
      description: cleanLoc(base.seo?.description, 320),
      og_image_url: sanitizeUrl(base.seo?.og_image_url) || '/logo.svg',
    },
    contact: {
      phone_raw: phoneDigits,
      phone_display: cleanText(c.phone_display || phoneDigits, 30),
      phone_intl: cleanText(c.phone_intl || `+${waDigits}`, 25),
      whatsapp: waDigits,
      email: cleanText(c.email || '', 120),
      address: cleanLoc(c.address, 140),
      city: cleanLoc(c.city, 80),
      region: cleanLoc(c.region, 80),
      country: cleanLoc(c.country, 80),
      maps_url: cleanMapsUrl,
      maps_lat: mapsLat,
      maps_lng: mapsLng,
      facebook_url: sanitizeUrl(c.facebook_url, { allowRelative: false }) || '',
      instagram_url: sanitizeUrl(c.instagram_url, { allowRelative: false }) || '',
      hours_open: safeTime(c.hours_open, '08:30'),
      hours_close: safeTime(c.hours_close, '17:00'),
      closed_day: closedDay >= -1 && closedDay <= 6 ? closedDay : 5,
    },
    hero: {
      eyebrow_loc: cleanLoc(base.hero?.eyebrow_loc, 100),
      eyebrow_addr: cleanLoc(base.hero?.eyebrow_addr, 100),
      desc: cleanLoc(base.hero?.desc, 420),
      cta_primary: cleanLoc(base.hero?.cta_primary, 60),
      cta_secondary: cleanLoc(base.hero?.cta_secondary, 60),
      badge: cleanLoc(base.hero?.badge, 80),
    },
    about: {
      kicker: cleanLoc(base.about?.kicker, 60),
      role: cleanLoc(base.about?.role, 160),
      p1: cleanLoc(base.about?.p1, 900, true),
      p2: cleanLoc(base.about?.p2, 900, true),
      cred1_label: cleanLoc(base.about?.cred1_label, 60),
      cred1_value: cleanLoc(base.about?.cred1_value, 140),
      cred2_label: cleanLoc(base.about?.cred2_label, 60),
      cred2_value: cleanLoc(base.about?.cred2_value, 140),
      approach_heading: cleanLoc(base.about?.approach_heading, 100),
      approach_items: approachItems,
    },
    services_section: {
      kicker: cleanLoc(base.services_section?.kicker, 60),
      title: cleanLoc(base.services_section?.title, 140),
      desc: cleanLoc(base.services_section?.desc, 360),
    },
    gallery_section: {
      kicker: cleanLoc(base.gallery_section?.kicker, 60),
      title: cleanLoc(base.gallery_section?.title, 140),
      desc: cleanLoc(base.gallery_section?.desc, 360),
    },
    videos_section: {
      kicker: cleanLoc(base.videos_section?.kicker, 60),
      title: cleanLoc(base.videos_section?.title, 140),
      desc: cleanLoc(base.videos_section?.desc, 360),
    },
    booking_section: {
      kicker: cleanLoc(base.booking_section?.kicker, 60),
      title: cleanLoc(base.booking_section?.title, 140),
      confirmation_msg: cleanLoc(base.booking_section?.confirmation_msg, 320),
    },
    contact_section: {
      kicker: cleanLoc(base.contact_section?.kicker, 60),
      title: cleanLoc(base.contact_section?.title, 140),
      desc: cleanLoc(base.contact_section?.desc, 360),
    },
    footer: {
      desc: cleanLoc(base.footer?.desc, 400),
      copyright: cleanLoc(base.footer?.copyright, 200),
      disclaimer: cleanLoc(base.footer?.disclaimer, 240),
    },
  };
}

function parseTags(raw) {
  if (Array.isArray(raw)) {
    return raw.map((t) => cleanText(String(t), 40)).filter(Boolean).slice(0, 6);
  }
  if (typeof raw === 'string') {
    return raw.split(/[,،\n]/).map((t) => cleanText(t, 40)).filter(Boolean).slice(0, 6);
  }
  return [];
}

function createCmsRouter(store, requireAuth, requireCsrf) {
  const router = express.Router();
  router.use(requireAuth);

  // Larger JSON body ONLY for authenticated local/small-file base64 upload
  const uploadJson = express.json({ limit: '16mb' });

  // --- Overview / Dashboard Stats ---
  router.get('/overview', async (req, res, next) => {
    try {
      const stats = await store.getOverviewStats();
      stats.recentAppointments = stats.recentAppointments.map((r) => ({
        ...r,
        phone_formatted: normalizeAndValidatePhone(r.phone).formatted || r.phone,
      }));
      res.json({
        driver: store.driver,
        authMode: store.authMode,
        stats,
      });
    } catch (err) { next(err); }
  });

  // --- Site Config & Sections ---
  router.get('/site', async (req, res, next) => {
    try {
      const [cfg, sections] = await Promise.all([store.getSiteConfigRow(), store.listSections()]);
      res.json({
        ...cfg,
        sections,
        defaults: getDefaultSiteConfig(),
        fonts: FONTS,
        icons: ICON_NAMES,
      });
    } catch (err) { next(err); }
  });

  router.put('/site/draft', requireCsrf, express.json({ limit: '512kb' }), async (req, res, next) => {
    try {
      const body = req.body || {};
      const cleanConfig = sanitizeIncomingConfig(body.config);
      let sectionsDraft = null;
      if (Array.isArray(body.sections)) {
        sectionsDraft = body.sections
          .filter((s) => s && SECTION_KEYS.includes(s.key))
          .map((s, idx) => ({ key: s.key, sort_order: idx + 1, is_visible: Boolean(s.is_visible) }));
      }
      const saved = await store.saveSiteDraft(cleanConfig, sectionsDraft);
      const sections = await store.listSections();
      res.json({ ok: true, ...saved, sections });
    } catch (err) { next(err); }
  });

  router.post('/site/publish', requireCsrf, async (req, res, next) => {
    try {
      const body = req.body || {};
      const published = await store.publishSite({
        promoteDraftServices: Boolean(body.promoteDraftServices),
        promoteDraftPages: Boolean(body.promoteDraftPages),
      });
      const sections = await store.listSections();
      res.json({ ok: true, ...published, sections });
    } catch (err) { next(err); }
  });

  router.post('/site/discard', requireCsrf, async (req, res, next) => {
    try {
      const restored = await store.discardSiteDraft();
      const sections = await store.listSections();
      res.json({ ok: true, ...restored, sections });
    } catch (err) { next(err); }
  });

  router.post('/site/preview-token', requireCsrf, (req, res) => {
    const token = createPreviewToken(30 * 60 * 1000);
    const lang = SUPPORTED_LANGS.includes(req.body?.lang) ? req.body.lang : 'ar';
    const basePath = ENV.appMode === 'admin' ? '/preview' : '/';
    res.json({ ok: true, token, basePath, url: `${basePath}?lang=${lang}&preview=${encodeURIComponent(token)}` });
  });

  router.post('/site/resolve-map', requireCsrf, async (req, res) => {
    const raw = String(req.body?.url || '').trim().slice(0, 2000);
    if (!raw) return res.status(400).json({ ok: false, error: 'الرابط فارغ.' });
    const result = await resolveGoogleMapsCoords(raw);
    if (result.ok) {
      return res.json({ ok: true, lat: result.lat, lng: result.lng, resolvedUrl: result.resolvedUrl || raw });
    }
    return res.json({ ok: false });
  });

  // --- Services CRUD ---
  router.get('/services', async (req, res, next) => {
    try { res.json({ services: await store.listServices() }); } catch (err) { next(err); }
  });

  router.post('/services', requireCsrf, async (req, res, next) => {
    try {
      const b = req.body || {};
      const title_ar = cleanText(b.title_ar, 100);
      if (!title_ar) return res.status(400).json({ error: 'يرجى إدخال اسم الخدمة بالعربية.' });
      const rawSlug = sanitizeSlug(b.slug || b.title_en || b.title_fr) || `service-${crypto.randomBytes(3).toString('hex')}`;
      const created = await store.createService({
        slug: rawSlug,
        icon: ICON_NAMES.includes(b.icon) ? b.icon : 'tooth',
        title_ar,
        title_fr: cleanText(b.title_fr, 100) || title_ar,
        title_en: cleanText(b.title_en, 100) || title_ar,
        desc_ar: cleanMultiline(b.desc_ar, 600),
        desc_fr: cleanMultiline(b.desc_fr, 600),
        desc_en: cleanMultiline(b.desc_en, 600),
        tags_ar: parseTags(b.tags_ar),
        tags_fr: parseTags(b.tags_fr),
        tags_en: parseTags(b.tags_en),
        image_url: sanitizeUrl(b.image_url) || '',
        is_visible: b.is_visible !== false,
        status: b.status === 'draft' ? 'draft' : 'published',
      });
      res.status(201).json({ ok: true, service: created });
    } catch (err) {
      if (String(err.message || '').toLowerCase().includes('unique')) {
        return res.status(409).json({ error: 'يوجد خدمة أخرى بنفس المعرّف (slug). جرّب اسماً مختلفاً.' });
      }
      return next(err);
    }
  });

  router.patch('/services/:id', requireCsrf, async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'معرّف غير صالح.' });
      const b = req.body || {};
      const patch = {};
      if (b.slug !== undefined) {
        const s = sanitizeSlug(b.slug);
        if (s) patch.slug = s;
      }
      if (b.icon !== undefined && ICON_NAMES.includes(b.icon)) patch.icon = b.icon;
      if (b.title_ar !== undefined) {
        const t = cleanText(b.title_ar, 100);
        if (!t) return res.status(400).json({ error: 'اسم الخدمة بالعربية مطلوب.' });
        patch.title_ar = t;
      }
      if (b.title_fr !== undefined) patch.title_fr = cleanText(b.title_fr, 100);
      if (b.title_en !== undefined) patch.title_en = cleanText(b.title_en, 100);
      if (b.desc_ar !== undefined) patch.desc_ar = cleanMultiline(b.desc_ar, 600);
      if (b.desc_fr !== undefined) patch.desc_fr = cleanMultiline(b.desc_fr, 600);
      if (b.desc_en !== undefined) patch.desc_en = cleanMultiline(b.desc_en, 600);
      if (b.tags_ar !== undefined) patch.tags_ar = parseTags(b.tags_ar);
      if (b.tags_fr !== undefined) patch.tags_fr = parseTags(b.tags_fr);
      if (b.tags_en !== undefined) patch.tags_en = parseTags(b.tags_en);
      if (b.image_url !== undefined) patch.image_url = sanitizeUrl(b.image_url) || '';
      if (b.is_visible !== undefined) patch.is_visible = Boolean(b.is_visible);
      if (b.status !== undefined) patch.status = b.status === 'draft' ? 'draft' : 'published';
      const updated = await store.updateService(id, patch);
      if (!updated) return res.status(404).json({ error: 'الخدمة غير موجودة.' });
      res.json({ ok: true, service: updated });
    } catch (err) { return next(err); }
  });

  router.delete('/services/:id', requireCsrf, async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'معرّف غير صالح.' });
      const ok = await store.deleteService(id);
      if (!ok) return res.status(404).json({ error: 'الخدمة غير موجودة.' });
      res.json({ ok: true });
    } catch (err) { return next(err); }
  });

  router.post('/services/reorder', requireCsrf, async (req, res, next) => {
    try {
      const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(Number).filter((n) => Number.isInteger(n) && n > 0) : [];
      if (ids.length === 0) return res.status(400).json({ error: 'قائمة الترتيب فارغة.' });
      await store.reorderServices(ids);
      res.json({ ok: true, services: await store.listServices() });
    } catch (err) { return next(err); }
  });

  // --- Media Library ---
  router.get('/media', async (req, res, next) => {
    try {
      res.json({ driver: store.driver, supportsSignedUpload: typeof store.createSignedUpload === 'function', media: await store.listMedia() });
    } catch (err) { next(err); }
  });

  // Supabase signed direct upload (for images & large videos without hitting Netlify's 6 MB payload cap)
  router.post('/media/sign', requireCsrf, async (req, res, next) => {
    try {
      if (typeof store.createSignedUpload !== 'function') {
        return res.status(400).json({ error: 'الرفع المباشر متاح فقط عند تفعيل Supabase.' });
      }
      const b = req.body || {};
      const mime = String(b.mime_type || '').toLowerCase().trim();
      const size = Number(b.size_bytes) || 0;
      const isImg = ALLOWED_IMAGE_MIMES.has(mime);
      const isVid = ALLOWED_VIDEO_MIMES.has(mime);
      if (!isImg && !isVid) return res.status(400).json({ error: 'نوع الملف غير مدعوم. المسموح: JPG, PNG, WebP, SVG, ICO, MP4, WebM.' });
      if (isImg && size > 10 * 1024 * 1024) return res.status(400).json({ error: 'الحد الأقصى للصورة هو 10 ميغابايت.' });
      if (isVid && size > 50 * 1024 * 1024) return res.status(400).json({ error: 'الحد الأقصى للفيديو هو 50 ميغابايت.' });
      if (mime === 'image/svg+xml') {
        return res.status(400).json({ error: 'USE_SERVER_UPLOAD' });
      }
      const ext = extFromMime(mime);
      const base = cleanText(b.file_name || 'media', 60).replace(/[^a-zA-Z0-9_-]/g, '') || 'media';
      const signed = await store.createSignedUpload(`${base}.${ext}`);
      res.json({ ok: true, ...signed });
    } catch (err) { next(err); }
  });

  router.post('/media/confirm', requireCsrf, async (req, res, next) => {
    try {
      const b = req.body || {};
      const url = sanitizeUrl(b.url, { allowRelative: false });
      const mime = String(b.mime_type || 'image/webp').toLowerCase();
      if (!url || (!ALLOWED_IMAGE_MIMES.has(mime) && !ALLOWED_VIDEO_MIMES.has(mime))) {
        return res.status(400).json({ error: 'بيانات الملف غير صالحة.' });
      }
      const kind = ALLOWED_VIDEO_MIMES.has(mime) ? 'video' : 'image';
      const usage = ALLOWED_USAGES.has(b.usage) ? b.usage : kind === 'video' ? 'video' : 'gallery';
      const replaceId = Number(b.replace_id) || 0;
      if (replaceId > 0) {
        const old = await store.getMediaById(replaceId);
        if (old) {
          const updated = await store.updateMedia(replaceId, {
            kind, url, storage_path: String(b.storage_path || ''), mime_type: mime,
            size_bytes: Number(b.size_bytes) || 0, width: Number(b.width) || null, height: Number(b.height) || null,
          });
          if (old.storage_path && old.storage_path !== b.storage_path) {
            await store.deleteStorageFile(old.storage_path);
          }
          await syncBrandUrlOnReplace(store, old.url, url);
          return res.json({ ok: true, media: updated });
        }
      }
      const created = await store.createMedia({
        kind, usage,
        title_ar: cleanText(b.title_ar, 120),
        title_fr: cleanText(b.title_fr, 120),
        title_en: cleanText(b.title_en, 120),
        alt_ar: cleanText(b.alt_ar, 200),
        alt_fr: cleanText(b.alt_fr, 200),
        alt_en: cleanText(b.alt_en, 200),
        url,
        storage_path: String(b.storage_path || ''),
        mime_type: mime,
        size_bytes: Number(b.size_bytes) || 0,
        width: Number(b.width) || null,
        height: Number(b.height) || null,
        is_visible: true,
      });
      res.status(201).json({ ok: true, media: created });
    } catch (err) { next(err); }
  });

  // Server-side upload (base64 data URL — used in local SQLite mode, and for sanitized SVGs/small files)
  router.post('/media/upload', requireCsrf, uploadJson, async (req, res, next) => {
    try {
      const b = req.body || {};
      const dataUrl = typeof b.data_url === 'string' ? b.data_url : '';
      const match = /^data:([a-zA-Z0-9/+.-]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl);
      if (!match) return res.status(400).json({ error: 'صيغة الملف المرفوع غير صالحة.' });
      const mime = match[1].toLowerCase();
      const isImg = ALLOWED_IMAGE_MIMES.has(mime);
      const isVid = ALLOWED_VIDEO_MIMES.has(mime);
      if (!isImg && !isVid) return res.status(400).json({ error: 'نوع الملف غير مدعوم.' });

      let buffer = Buffer.from(match[2], 'base64');
      if (buffer.length === 0 || buffer.length > 12 * 1024 * 1024) {
        return res.status(400).json({ error: 'حجم الملف يتجاوز الحد المسموح (12 ميغابايت).' });
      }
      if (mime === 'image/svg+xml') {
        const clean = sanitizeSvg(buffer.toString('utf8'));
        if (!clean.includes('<svg')) return res.status(400).json({ error: 'ملف SVG غير صالح.' });
        buffer = Buffer.from(clean, 'utf8');
      }

      const ext = extFromMime(mime);
      const base = cleanText(b.file_name || 'media', 50).replace(/[^a-zA-Z0-9_-]/g, '') || 'media';
      const savedFile = await store.saveUploadedFile(buffer, `${base}.${ext}`, mime);
      const kind = isVid ? 'video' : 'image';
      const usage = ALLOWED_USAGES.has(b.usage) ? b.usage : kind === 'video' ? 'video' : 'gallery';

      const replaceId = Number(b.replace_id) || 0;
      if (replaceId > 0) {
        const old = await store.getMediaById(replaceId);
        if (old) {
          const updated = await store.updateMedia(replaceId, {
            kind, url: savedFile.url, storage_path: savedFile.storage_path, mime_type: mime,
            size_bytes: buffer.length, width: Number(b.width) || null, height: Number(b.height) || null,
          });
          if (old.storage_path) await store.deleteStorageFile(old.storage_path);
          await syncBrandUrlOnReplace(store, old.url, savedFile.url);
          return res.json({ ok: true, media: updated });
        }
      }

      const created = await store.createMedia({
        kind, usage,
        title_ar: cleanText(b.title_ar, 120),
        title_fr: cleanText(b.title_fr, 120),
        title_en: cleanText(b.title_en, 120),
        alt_ar: cleanText(b.alt_ar, 200),
        alt_fr: cleanText(b.alt_fr, 200),
        alt_en: cleanText(b.alt_en, 200),
        url: savedFile.url,
        storage_path: savedFile.storage_path,
        mime_type: mime,
        size_bytes: buffer.length,
        width: Number(b.width) || null,
        height: Number(b.height) || null,
        is_visible: true,
      });
      res.status(201).json({ ok: true, media: created });
    } catch (err) { next(err); }
  });

  // Add external video URL (YouTube / Vimeo)
  router.post('/media/video-url', requireCsrf, async (req, res, next) => {
    try {
      const b = req.body || {};
      const embed = toSafeEmbedVideoUrl(b.url);
      if (!embed) return res.status(400).json({ error: 'يرجى إدخال رابط YouTube أو Vimeo صالح.' });
      const created = await store.createMedia({
        kind: 'video',
        usage: 'video',
        title_ar: cleanText(b.title_ar, 120) || 'فيديو العيادة',
        title_fr: cleanText(b.title_fr, 120),
        title_en: cleanText(b.title_en, 120),
        url: embed,
        storage_path: '',
        mime_type: 'text/html',
        size_bytes: 0,
        is_visible: true,
      });
      res.status(201).json({ ok: true, media: created });
    } catch (err) { next(err); }
  });

  router.patch('/media/:id', requireCsrf, async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'معرّف غير صالح.' });
      const b = req.body || {};
      const patch = {};
      if (b.usage !== undefined && ALLOWED_USAGES.has(b.usage)) patch.usage = b.usage;
      if (b.title_ar !== undefined) patch.title_ar = cleanText(b.title_ar, 120);
      if (b.title_fr !== undefined) patch.title_fr = cleanText(b.title_fr, 120);
      if (b.title_en !== undefined) patch.title_en = cleanText(b.title_en, 120);
      if (b.alt_ar !== undefined) patch.alt_ar = cleanText(b.alt_ar, 200);
      if (b.alt_fr !== undefined) patch.alt_fr = cleanText(b.alt_fr, 200);
      if (b.alt_en !== undefined) patch.alt_en = cleanText(b.alt_en, 200);
      if (b.is_visible !== undefined) patch.is_visible = Boolean(b.is_visible);
      if (b.sort_order !== undefined) patch.sort_order = Number(b.sort_order) || 0;
      const updated = await store.updateMedia(id, patch);
      if (!updated) return res.status(404).json({ error: 'الملف غير موجود.' });
      res.json({ ok: true, media: updated });
    } catch (err) { next(err); }
  });

  router.delete('/media/:id', requireCsrf, async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'معرّف غير صالح.' });
      const deleted = await store.deleteMedia(id);
      if (!deleted) return res.status(404).json({ error: 'الملف غير موجود.' });
      // Clear from draft/published brand refs if it was assigned
      await syncBrandUrlOnReplace(store, deleted.url, '');
      res.json({ ok: true });
    } catch (err) { next(err); }
  });

  // --- Pages CRUD ---
  router.get('/pages', async (req, res, next) => {
    try { res.json({ pages: await store.listPages() }); } catch (err) { next(err); }
  });

  router.post('/pages', requireCsrf, async (req, res, next) => {
    try {
      const b = req.body || {};
      const title_ar = cleanText(b.title_ar, 140);
      if (!title_ar) return res.status(400).json({ error: 'يرجى إدخال عنوان الصفحة بالعربية.' });
      const slug = sanitizeSlug(b.slug);
      if (!slug) return res.status(400).json({ error: 'يرجى إدخال رابط (Slug) بحروف إنجليزية وأرقام فقط (مثال: faq أو dental-tips).' });
      const created = await store.createPage({
        slug,
        title_ar,
        title_fr: cleanText(b.title_fr, 140) || title_ar,
        title_en: cleanText(b.title_en, 140) || title_ar,
        excerpt_ar: cleanText(b.excerpt_ar, 300),
        excerpt_fr: cleanText(b.excerpt_fr, 300),
        excerpt_en: cleanText(b.excerpt_en, 300),
        body_ar: cleanMultiline(b.body_ar, 25000),
        body_fr: cleanMultiline(b.body_fr, 25000),
        body_en: cleanMultiline(b.body_en, 25000),
        cover_image_url: sanitizeUrl(b.cover_image_url) || '',
        show_in_nav: Boolean(b.show_in_nav),
        show_in_footer: b.show_in_footer !== false,
        is_published: Boolean(b.is_published),
      });
      res.status(201).json({ ok: true, page: created });
    } catch (err) {
      if (String(err.message || '').toLowerCase().includes('unique')) {
        return res.status(409).json({ error: 'يوجد صفحة أخرى بنفس الرابط (Slug).' });
      }
      return next(err);
    }
  });

  router.patch('/pages/:id', requireCsrf, async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'معرّف غير صالح.' });
      const b = req.body || {};
      const patch = {};
      if (b.slug !== undefined) {
        const s = sanitizeSlug(b.slug);
        if (!s) return res.status(400).json({ error: 'رابط (Slug) غير صالح.' });
        patch.slug = s;
      }
      if (b.title_ar !== undefined) {
        const t = cleanText(b.title_ar, 140);
        if (!t) return res.status(400).json({ error: 'عنوان الصفحة بالعربية مطلوب.' });
        patch.title_ar = t;
      }
      if (b.title_fr !== undefined) patch.title_fr = cleanText(b.title_fr, 140);
      if (b.title_en !== undefined) patch.title_en = cleanText(b.title_en, 140);
      if (b.excerpt_ar !== undefined) patch.excerpt_ar = cleanText(b.excerpt_ar, 300);
      if (b.excerpt_fr !== undefined) patch.excerpt_fr = cleanText(b.excerpt_fr, 300);
      if (b.excerpt_en !== undefined) patch.excerpt_en = cleanText(b.excerpt_en, 300);
      if (b.body_ar !== undefined) patch.body_ar = cleanMultiline(b.body_ar, 25000);
      if (b.body_fr !== undefined) patch.body_fr = cleanMultiline(b.body_fr, 25000);
      if (b.body_en !== undefined) patch.body_en = cleanMultiline(b.body_en, 25000);
      if (b.cover_image_url !== undefined) patch.cover_image_url = sanitizeUrl(b.cover_image_url) || '';
      if (b.show_in_nav !== undefined) patch.show_in_nav = Boolean(b.show_in_nav);
      if (b.show_in_footer !== undefined) patch.show_in_footer = Boolean(b.show_in_footer);
      if (b.is_published !== undefined) patch.is_published = Boolean(b.is_published);
      const updated = await store.updatePage(id, patch);
      if (!updated) return res.status(404).json({ error: 'الصفحة غير موجودة.' });
      res.json({ ok: true, page: updated });
    } catch (err) {
      if (String(err.message || '').toLowerCase().includes('unique')) {
        return res.status(409).json({ error: 'يوجد صفحة أخرى بنفس الرابط (Slug).' });
      }
      return next(err);
    }
  });

  router.delete('/pages/:id', requireCsrf, async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'معرّف غير صالح.' });
      const ok = await store.deletePage(id);
      if (!ok) return res.status(404).json({ error: 'الصفحة غير موجودة.' });
      res.json({ ok: true });
    } catch (err) { return next(err); }
  });

  router.post('/pages/reorder', requireCsrf, async (req, res, next) => {
    try {
      const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(Number).filter((n) => Number.isInteger(n) && n > 0) : [];
      if (ids.length === 0) return res.status(400).json({ error: 'قائمة الترتيب فارغة.' });
      await store.reorderPages(ids);
      res.json({ ok: true, pages: await store.listPages() });
    } catch (err) { return next(err); }
  });

  return router;
}

async function syncBrandUrlOnReplace(store, oldUrl, newUrl) {
  if (!oldUrl) return;
  try {
    const cfg = await store.getSiteConfigRow();
    let changed = false;
    for (const key of ['logo_url', 'favicon_url', 'doctor_photo_url']) {
      if (cfg.draft.brand[key] === oldUrl) {
        cfg.draft.brand[key] = newUrl || (key === 'logo_url' ? '/logo.svg' : key === 'favicon_url' ? '/favicon.svg' : '');
        changed = true;
      }
    }
    if (changed) {
      await store.saveSiteDraft(cfg.draft, null);
    }
  } catch (_) { /* ignore */ }
}

module.exports = { createCmsRouter };
