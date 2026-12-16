'use strict';

const { ENV, buildTimeSlots, SUPPORTED_LANGS } = require('./config');
const { getUi, pickLoc, pickField, getWorkDaysRangeLabel, resolveLang } = require('./i18n');
const { getFontCssPaths, sanitizeTheme } = require('./theme');
const { escapeHtml, renderSafeRichText, toSafeEmbedVideoUrl } = require('./validation');
const { getServiceIcon, WA_PATH, FB_SVG, IG_SVG } = require('./icons');

function safeJsonScript(obj) {
  return JSON.stringify(obj).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
}

function previewPrefix(previewToken) {
  return previewToken && ENV.appMode === 'admin' ? '/preview' : '';
}

function buildLangHref(basePath, targetLang, previewToken) {
  const qs = new URLSearchParams();
  qs.set('lang', targetLang);
  if (previewToken) qs.set('preview', previewToken);
  return `${basePath}?${qs.toString()}`;
}

function buildPageHref(slug, lang, previewToken) {
  const qs = new URLSearchParams();
  if (lang && lang !== 'ar') qs.set('lang', lang);
  if (previewToken) qs.set('preview', previewToken);
  const s = qs.toString();
  return `${previewPrefix(previewToken)}/p/${encodeURIComponent(slug)}${s ? `?${s}` : ''}`;
}

function buildHomeHref(anchor, lang, previewToken, onSubpage) {
  const qs = new URLSearchParams();
  if (lang && lang !== 'ar') qs.set('lang', lang);
  if (previewToken) qs.set('preview', previewToken);
  const s = qs.toString();
  const root = previewPrefix(previewToken) || '/';
  if (onSubpage) return `${root}${s ? `?${s}` : ''}${anchor || ''}`;
  return anchor || `${root}${s ? `?${s}` : ''}`;
}

function renderLangSwitcher(enabledLangs, activeLang, basePath, previewToken, ui, extraClass = '') {
  const langs = (Array.isArray(enabledLangs) && enabledLangs.length > 0 ? enabledLangs : ['ar']).filter((l) =>
    SUPPORTED_LANGS.includes(l)
  );
  if (langs.length <= 1) return '';
  const labels = { ar: 'ع', fr: 'FR', en: 'EN' };
  const names = { ar: 'العربية', fr: 'Français', en: 'English' };
  const items = langs
    .map((l) => {
      const isActive = l === activeLang;
      return `<a href="${escapeHtml(buildLangHref(basePath, l, previewToken))}" class="lang-btn${isActive ? ' is-active' : ''}" lang="${l}" hreflang="${l}" aria-current="${isActive ? 'true' : 'false'}" title="${names[l]}">${labels[l]}</a>`;
    })
    .join('');
  return `<div class="lang-switcher ${extraClass}" role="navigation" aria-label="${escapeHtml(ui.nav.langLabel)}" dir="ltr">${items}</div>`;
}

function renderArrowSvg(dir, size = 15) {
  const pts = dir === 'rtl' ? '<line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/>' : '<line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>';
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${pts}</svg>`;
}

function renderHead({ config, lang, ui, baseUrl, canonicalPath, pageTitle, pageDesc, ogImage, previewToken, version, jsonLd }) {
  const theme = sanitizeTheme(config.theme);
  const fontLinks = getFontCssPaths(theme)
    .map((href) => `  <link rel="stylesheet" href="${escapeHtml(href)}">`)
    .join('\n');
  const favicon = config.brand.favicon_url || '/favicon.svg';
  const themeQs = new URLSearchParams({ lang, v: version });
  if (previewToken) themeQs.set('preview', previewToken);
  const absOg = ogImage && ogImage.startsWith('http') ? ogImage : `${baseUrl}${ogImage || config.brand.logo_url || '/logo.svg'}`;
  const canonicalUrl = `${baseUrl}${canonicalPath}${lang !== 'ar' ? `?lang=${lang}` : ''}`;

  return `<!DOCTYPE html>
<html lang="${lang}" dir="${ui.dir}">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
  <title>${escapeHtml(pageTitle)}</title>
  <meta name="description" content="${escapeHtml(pageDesc)}">
  <meta name="robots" content="${previewToken ? 'noindex, nofollow' : 'index, follow'}">
  <meta name="theme-color" content="${escapeHtml(theme.primary)}">
  <meta name="geo.region" content="DZ-43">
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}">
  <meta property="og:locale" content="${ui.ogLocale}">
  <meta property="og:type" content="website">
  <meta property="og:title" content="${escapeHtml(pageTitle)}">
  <meta property="og:description" content="${escapeHtml(pageDesc)}">
  <meta property="og:url" content="${escapeHtml(canonicalUrl)}">
  <meta property="og:image" content="${escapeHtml(absOg)}">
  <link rel="icon" href="${escapeHtml(favicon)}">
  <link rel="manifest" href="/site.webmanifest">
${fontLinks}
  <link rel="stylesheet" href="/css/main.css?v=10">
  <link rel="stylesheet" href="/theme.css?${escapeHtml(themeQs.toString())}">
  ${jsonLd ? `<script type="application/ld+json">${jsonLd}</script>` : ''}
</head>`;
}

function renderHeader({ config, sections, pages, lang, ui, basePath, previewToken, onSubpage }) {
  const siteName = pickLoc(config.brand.site_name, lang);
  const shortName = pickLoc(config.brand.short_name, lang);
  const specialty = pickLoc(config.brand.specialty, lang);
  const logoUrl = config.brand.logo_url || '/logo.svg';
  const visibleKeys = new Set(sections.filter((s) => s.is_visible).map((s) => s.key));
  const navOrder = sections.filter((s) => s.is_visible && ['about', 'services', 'gallery', 'videos', 'contact'].includes(s.key));
  const navPages = pages.filter((p) => p.show_in_nav);

  const desktopLinks = navOrder
    .map((s) => `<a href="${escapeHtml(buildHomeHref(`#${s.key}`, lang, previewToken, onSubpage))}" data-nav-section="${s.key}">${escapeHtml(ui.nav[s.key])}</a>`)
    .concat(
      navPages.map(
        (p) => `<a href="${escapeHtml(buildPageHref(p.slug, lang, previewToken))}"${basePath === `/p/${p.slug}` ? ' class="is-active"' : ''}>${escapeHtml(pickField(p, 'title', lang))}</a>`
      )
    )
    .join('\n        ');

  const mobileLinks = [
    `<a href="${escapeHtml(buildHomeHref('#home', lang, previewToken, onSubpage))}">${escapeHtml(ui.nav.home)}</a>`,
    ...sections
      .filter((s) => s.is_visible && ['about', 'services', 'gallery', 'videos', 'booking', 'contact'].includes(s.key))
      .map((s) => `<a href="${escapeHtml(buildHomeHref(`#${s.key}`, lang, previewToken, onSubpage))}">${escapeHtml(ui.nav[s.key])}</a>`),
    ...navPages.map((p) => `<a href="${escapeHtml(buildPageHref(p.slug, lang, previewToken))}">${escapeHtml(pickField(p, 'title', lang))}</a>`),
  ].join('\n        ');

  const bookingHref = visibleKeys.has('booking')
    ? buildHomeHref('#booking', lang, previewToken, onSubpage)
    : `tel:${escapeHtml(config.contact.phone_raw)}`;

  let previewBanner = '';
  if (previewToken) {
    const isAdminOnly = ENV.appMode === 'admin';
    const backAdminHref = isAdminOnly ? '/' : '/admin';
    const livePath = basePath.startsWith('/preview') ? (basePath.slice('/preview'.length) || '/') : basePath;
    const liveHref = isAdminOnly
      ? (ENV.publicSiteUrl ? `${ENV.publicSiteUrl}${buildLangHref(livePath, lang, '')}` : '')
      : buildLangHref(livePath, lang, '');
    const extAttrs = isAdminOnly && ENV.publicSiteUrl ? ' target="_blank" rel="noopener noreferrer"' : '';
    previewBanner = `<div class="preview-bar" role="status">
    <div class="container preview-bar-inner">
      <span class="preview-bar-dot" aria-hidden="true"></span>
      <span class="preview-bar-text">${escapeHtml(ui.previewBanner.text)}</span>
      <div class="preview-bar-actions">
        ${liveHref ? `<a href="${escapeHtml(liveHref)}" class="preview-bar-btn"${extAttrs}>${escapeHtml(ui.previewBanner.viewLive)}</a>` : ''}
        <a href="${escapeHtml(backAdminHref)}" class="preview-bar-btn preview-bar-btn-solid">${escapeHtml(ui.previewBanner.backAdmin)}</a>
      </div>
    </div>
  </div>`;
  }

  return `${previewBanner}
  <header class="site-header" id="site-header">
    <div class="container header-inner">
      <a href="${escapeHtml(buildHomeHref('#home', lang, previewToken, onSubpage))}" class="brand" aria-label="${escapeHtml(siteName)}">
        <img src="${escapeHtml(logoUrl)}" alt="${escapeHtml(siteName)}" class="brand-logo" width="42" height="42">
        <span class="brand-text">
          <span class="brand-name">${escapeHtml(shortName)}</span>
          <span class="brand-sub">${escapeHtml(specialty)}</span>
        </span>
      </a>

      <nav class="desktop-nav" id="desktop-nav" aria-label="${escapeHtml(ui.footer.sectionsHeading)}">
        ${desktopLinks}
      </nav>

      <div class="header-actions">
        ${renderLangSwitcher(config.languages.enabled, lang, basePath, previewToken, ui, 'lang-switcher-desktop')}
        <a href="${escapeHtml(bookingHref)}" class="btn btn-primary btn-sm header-cta">
          <span>${escapeHtml(ui.nav.cta)}</span>
          ${renderArrowSvg(ui.dir, 15)}
        </a>
        <button type="button" class="menu-toggle" id="menu-toggle" aria-label="${escapeHtml(ui.nav.openMenu)}" aria-expanded="false" aria-controls="mobile-nav">
          <svg class="icon-menu" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><line x1="4" y1="7" x2="20" y2="7"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="17" x2="20" y2="17"/></svg>
          <svg class="icon-close" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>
        </button>
      </div>
    </div>

    <nav class="mobile-nav" id="mobile-nav" aria-label="${escapeHtml(ui.nav.openMenu)}" hidden>
      <div class="container mobile-nav-inner">
        ${mobileLinks}
        <div class="mobile-nav-lang">
          ${renderLangSwitcher(config.languages.enabled, lang, basePath, previewToken, ui, 'lang-switcher-mobile')}
        </div>
        <div class="mobile-nav-cta">
          <a href="${escapeHtml(bookingHref)}" class="btn btn-primary btn-block">${escapeHtml(ui.nav.ctaMobile)}</a>
        </div>
      </div>
    </nav>
  </header>`;
}

function renderHeroSection({ config, media, lang, ui }) {
  const doctorName = pickLoc(config.brand.doctor_name, lang);
  const degree = pickLoc(config.brand.degree, lang);
  const expLabel = pickLoc(config.brand.experience_label, lang);
  const doctorPhoto = config.brand.doctor_photo_url || media.find((m) => m.usage === 'doctor' && m.kind === 'image')?.url || '';
  const open = config.contact.hours_open || '08:30';
  const close = config.contact.hours_close || '17:00';
  const closedDay = Number(config.contact.closed_day);
  const closedName = closedDay >= 0 && closedDay <= 6 ? ui.weekdays[closedDay] : '';
  const workDaysLabel = getWorkDaysRangeLabel(closedDay, lang);
  const fullAddr = [pickLoc(config.contact.address, lang), pickLoc(config.contact.city, lang), pickLoc(config.contact.region, lang)]
    .filter(Boolean)
    .join(lang === 'ar' ? '، ' : ', ');

  const photoHtml = doctorPhoto
    ? `<div class="showcase-photo">
        <img src="${escapeHtml(doctorPhoto)}" alt="${escapeHtml(doctorName)}" class="photo-real showcase-photo-img" loading="eager" decoding="async">
        <span class="showcase-badge">${escapeHtml(pickLoc(config.hero.badge, lang))}</span>
        <div class="showcase-photo-overlay">
          <p class="showcase-title">${escapeHtml(doctorName)}</p>
          <p class="showcase-sub">${escapeHtml(degree)} · ${escapeHtml(ui.hero.expPrefix)} ${escapeHtml(expLabel)}</p>
        </div>
      </div>`
    : `<div class="showcase-photo showcase-photo-empty" role="img" aria-label="${escapeHtml(doctorName)}">
        <span class="placeholder-icon" aria-hidden="true"><svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="12" cy="8" r="4"/><path d="M5 20a7 7 0 0 1 14 0"/></svg></span>
        <span class="placeholder-title">${escapeHtml(doctorName)}</span>
      </div>`;

  return `
    <section class="hero" id="home" aria-labelledby="hero-title">
      <div class="hero-backdrop" aria-hidden="true"></div>
      <div class="container hero-grid">
        <div class="hero-content">
          <div class="hero-eyebrow">
            <span class="eyebrow-dot" aria-hidden="true"></span>
            <span>${escapeHtml(pickLoc(config.hero.eyebrow_loc, lang))}</span>
            <span class="eyebrow-sep" aria-hidden="true">·</span>
            <span>${escapeHtml(pickLoc(config.hero.eyebrow_addr, lang))}</span>
          </div>

          <h1 class="hero-title" id="hero-title">${escapeHtml(doctorName)}</h1>
          <p class="hero-subtitle">${escapeHtml(degree)}</p>
          <p class="hero-desc">${escapeHtml(pickLoc(config.hero.desc, lang))}</p>

          <div class="clinic-status" id="clinic-status" aria-live="polite">
            <span class="status-dot" aria-hidden="true"></span>
            <span class="status-text">${escapeHtml(workDaysLabel)}: <span dir="ltr">${escapeHtml(open)} - ${escapeHtml(close)}</span>${closedName ? ` · ${escapeHtml(closedName)} ${escapeHtml(ui.hero.closedDay)}` : ''}</span>
          </div>

          <div class="hero-cta">
            <a href="#booking" class="btn btn-primary btn-lg">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="3"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
              <span>${escapeHtml(pickLoc(config.hero.cta_primary, lang))}</span>
            </a>
            <a href="tel:${escapeHtml(config.contact.phone_raw)}" class="btn btn-outline btn-lg">
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
              <span>${escapeHtml(pickLoc(config.hero.cta_secondary, lang))}</span>
              <span class="btn-phone-num" dir="ltr">${escapeHtml(config.contact.phone_display)}</span>
            </a>
          </div>

          <dl class="hero-metrics">
            <div class="hero-metric"><dt>${escapeHtml(ui.hero.metricExp)}</dt><dd>${escapeHtml(expLabel)}</dd></div>
            <div class="hero-metric"><dt>${escapeHtml(ui.hero.metricDays)}</dt><dd>${escapeHtml(workDaysLabel)}</dd></div>
            <div class="hero-metric"><dt>${escapeHtml(ui.hero.metricHours)}</dt><dd dir="ltr">${escapeHtml(open)} – ${escapeHtml(close)}</dd></div>
          </dl>
        </div>

        <aside class="hero-showcase">
          ${photoHtml}
          <div class="showcase-body">
            <div class="showcase-row showcase-row-highlight">
              <div class="showcase-row-info">
                <span class="showcase-row-label">${escapeHtml(ui.hero.nextOpenTitle)}</span>
                <strong class="showcase-row-value" id="next-open-label">${escapeHtml(workDaysLabel)} · ${escapeHtml(open)} – ${escapeHtml(close)}</strong>
              </div>
              <a href="#booking" class="showcase-chip">
                <span>${escapeHtml(ui.hero.bookChip)}</span>
                ${renderArrowSvg(ui.dir, 14)}
              </a>
            </div>
            <div class="showcase-row">
              <div class="showcase-row-info">
                <span class="showcase-row-label">${escapeHtml(ui.hero.directPhone)}</span>
                <a href="tel:${escapeHtml(config.contact.phone_raw)}" class="showcase-row-link" dir="ltr">${escapeHtml(config.contact.phone_display)}</a>
              </div>
              <a href="https://wa.me/${escapeHtml(config.contact.whatsapp)}" target="_blank" rel="noopener noreferrer" class="showcase-wa-btn" aria-label="${escapeHtml(ui.hero.whatsappAria)}">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${WA_PATH}"/></svg>
              </a>
            </div>
            <div class="showcase-row">
              <div class="showcase-row-info">
                <span class="showcase-row-label">${escapeHtml(ui.hero.addressLabel)}</span>
                <span class="showcase-row-value">${escapeHtml(fullAddr)}</span>
              </div>
              <a href="${escapeHtml(config.contact.maps_url)}" target="_blank" rel="noopener noreferrer" class="showcase-map-btn" aria-label="${escapeHtml(ui.footer.mapLink)}">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
              </a>
            </div>
          </div>
        </aside>
      </div>
    </section>`;
}

function renderAboutSection({ config, lang, num, isAlt }) {
  const a = config.about;
  const doctorName = pickLoc(config.brand.doctor_name, lang);
  const items = (Array.isArray(a.approach_items) ? a.approach_items : [])
    .map((item) => pickLoc(item, lang))
    .filter(Boolean)
    .map(
      (txt) => `<li>
                <span class="approach-check" aria-hidden="true"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg></span>
                <span>${escapeHtml(txt)}</span>
              </li>`
    )
    .join('\n');

  return `
    <section class="section${isAlt ? ' section-alt' : ''}" id="about" aria-labelledby="about-title">
      <div class="container about-grid about-grid-compact" data-reveal>
        <div class="about-content">
          <div class="section-kicker"><span class="kicker-num" dir="ltr">${num}</span><span>${escapeHtml(pickLoc(a.kicker, lang))}</span></div>
          <h2 class="section-title" id="about-title">${escapeHtml(doctorName)}</h2>
          <p class="about-role">${escapeHtml(pickLoc(a.role, lang))}</p>
          <p class="about-text">${escapeHtml(pickLoc(a.p1, lang))}</p>
          ${pickLoc(a.p2, lang) ? `<p class="about-text">${escapeHtml(pickLoc(a.p2, lang))}</p>` : ''}
        </div>
        <div class="about-details">
          <div class="credentials-grid">
            <div class="credential-card">
              <span class="credential-icon" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/></svg></span>
              <div><p class="credential-label">${escapeHtml(pickLoc(a.cred1_label, lang))}</p><p class="credential-value">${escapeHtml(pickLoc(a.cred1_value, lang))}</p></div>
            </div>
            <div class="credential-card">
              <span class="credential-icon" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/></svg></span>
              <div><p class="credential-label">${escapeHtml(pickLoc(a.cred2_label, lang))}</p><p class="credential-value">${escapeHtml(pickLoc(a.cred2_value, lang))}</p></div>
            </div>
          </div>
          <div class="approach-box">
            <p class="approach-heading">${escapeHtml(pickLoc(a.approach_heading, lang))}</p>
            <ul class="approach-list">${items}</ul>
          </div>
        </div>
      </div>
    </section>`;
}

function renderServicesSection({ config, services, lang, ui, num, isAlt }) {
  const s = config.services_section;
  const total = services.length;
  const cards = services.length
    ? services
        .map((sv, idx) => {
          const title = pickField(sv, 'title', lang);
          const desc = pickField(sv, 'desc', lang);
          const tags = Array.isArray(sv[`tags_${lang}`]) && sv[`tags_${lang}`].length
            ? sv[`tags_${lang}`]
            : Array.isArray(sv.tags_ar)
            ? sv.tags_ar
            : [];
          const offsetCls =
            total === 5 && idx === 3
              ? ' service-card-offset-start'
              : total === 5 && idx === 4
              ? ' service-card-offset-end'
              : '';
          const idxLabel = String(idx + 1).padStart(2, '0');
          const imgHtml = sv.image_url
            ? `<div class="service-card-media"><img src="${escapeHtml(sv.image_url)}" alt="${escapeHtml(title)}" loading="lazy" decoding="async"></div>`
            : '';
          return `
          <article class="service-card${offsetCls}" data-reveal>
            ${imgHtml}
            <div class="service-card-top">
              <div class="service-icon" aria-hidden="true">${getServiceIcon(sv.icon)}</div>
              <span class="service-num" dir="ltr">${idxLabel}</span>
            </div>
            <h3 class="service-title">${escapeHtml(title)}</h3>
            <p class="service-desc">${escapeHtml(desc)}</p>
            ${tags.length ? `<ul class="service-tags" aria-label="${escapeHtml(ui.services.scopeAria)}">${tags.map((t) => `<li>${escapeHtml(t)}</li>`).join('')}</ul>` : ''}
            <div class="service-card-footer">
              <a href="#booking" class="service-link" data-select-service="${escapeHtml(sv.title_ar)}">
                <span>${escapeHtml(ui.services.requestBtn)}</span>
                ${renderArrowSvg(ui.dir, 16)}
              </a>
            </div>
          </article>`;
        })
        .join('\n')
    : `<p class="section-desc">${escapeHtml(ui.services.empty)}</p>`;

  const gridCls = total === 5 ? 'services-grid' : total === 1 ? 'services-grid services-grid--1' : total === 2 || total === 4 ? 'services-grid services-grid--2' : 'services-grid services-grid--3';

  return `
    <section class="section${isAlt ? ' section-alt' : ''}" id="services" aria-labelledby="services-title">
      <div class="container">
        <div class="section-header" data-reveal>
          <div class="section-kicker section-kicker-center"><span class="kicker-num" dir="ltr">${num}</span><span>${escapeHtml(pickLoc(s.kicker, lang))}</span></div>
          <h2 class="section-title" id="services-title">${escapeHtml(pickLoc(s.title, lang))}</h2>
          <p class="section-desc">${escapeHtml(pickLoc(s.desc, lang))}</p>
        </div>
        <div class="${gridCls}">${cards}</div>
      </div>
    </section>`;
}

function renderGallerySection({ config, media, lang, ui, num, isAlt }) {
  const g = config.gallery_section;
  const photos = media.filter((m) => m.kind === 'image' && m.usage === 'gallery');
  let body;
  if (photos.length > 0) {
    const items = photos
      .map((m, idx) => {
        const title = pickField(m, 'title', lang) || `${ui.nav.gallery} ${idx + 1}`;
        const alt = pickField(m, 'alt', lang) || title;
        return `
          <div class="gallery-item">
            <button type="button" class="gallery-image-btn" data-lightbox-index="${idx}" data-lightbox-src="${escapeHtml(m.url)}" data-lightbox-caption="${escapeHtml(title)}" aria-label="${escapeHtml(ui.gallery.viewAria)}">
              <img src="${escapeHtml(m.url)}" alt="${escapeHtml(alt)}" class="photo-real" loading="lazy" decoding="async">
              <span class="gallery-zoom" aria-hidden="true">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>
                <span>${escapeHtml(ui.gallery.zoom)}</span>
              </span>
              <span class="gallery-caption">
                <span class="gallery-caption-title">${escapeHtml(title)}</span>
                <span class="gallery-caption-index" dir="ltr">${String(idx + 1).padStart(2, '0')} / ${String(photos.length).padStart(2, '0')}</span>
              </span>
            </button>
          </div>`;
      })
      .join('\n');
    const gridCount = Math.min(photos.length, 4);
    body = `<div class="gallery-grid gallery-grid--${gridCount}">${items}</div>`;
  } else {
    body = `<div class="gallery-empty"><p>${escapeHtml(ui.gallery.empty)}</p></div>`;
  }

  return `
    <section class="section${isAlt ? ' section-alt' : ''}" id="gallery" aria-labelledby="gallery-title">
      <div class="container">
        <div class="section-header" data-reveal>
          <div class="section-kicker section-kicker-center"><span class="kicker-num" dir="ltr">${num}</span><span>${escapeHtml(pickLoc(g.kicker, lang))}</span></div>
          <h2 class="section-title" id="gallery-title">${escapeHtml(pickLoc(g.title, lang))}</h2>
          <p class="section-desc">${escapeHtml(pickLoc(g.desc, lang))}</p>
        </div>
        <div data-reveal>${body}</div>
      </div>
    </section>`;
}

function renderVideosSection({ config, media, lang, num, isAlt }) {
  const v = config.videos_section;
  const videos = media.filter((m) => m.kind === 'video');
  if (videos.length === 0) return '';
  const cards = videos
    .map((m) => {
      const title = pickField(m, 'title', lang);
      const embedUrl = toSafeEmbedVideoUrl(m.url);
      const player = embedUrl
        ? `<div class="video-frame"><iframe src="${escapeHtml(embedUrl)}" title="${escapeHtml(title || 'Video')}" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe></div>`
        : `<div class="video-frame"><video controls preload="metadata" playsinline src="${escapeHtml(m.url)}"></video></div>`;
      return `<article class="video-card">${player}${title ? `<h3 class="video-title">${escapeHtml(title)}</h3>` : ''}</article>`;
    })
    .join('\n');

  return `
    <section class="section${isAlt ? ' section-alt' : ''}" id="videos" aria-labelledby="videos-title">
      <div class="container">
        <div class="section-header" data-reveal>
          <div class="section-kicker section-kicker-center"><span class="kicker-num" dir="ltr">${num}</span><span>${escapeHtml(pickLoc(v.kicker, lang))}</span></div>
          <h2 class="section-title" id="videos-title">${escapeHtml(pickLoc(v.title, lang))}</h2>
          <p class="section-desc">${escapeHtml(pickLoc(v.desc, lang))}</p>
        </div>
        <div class="videos-grid" data-reveal>${cards}</div>
      </div>
    </section>`;
}

function renderBookingSection({ config, services, lang, ui, num }) {
  const b = ui.booking;
  const bs = config.booking_section;
  const open = config.contact.hours_open || '08:30';
  const close = config.contact.hours_close || '17:00';
  const slots = buildTimeSlots(open, close);
  const lastSlot = slots[slots.length - 1] || '16:30';
  const closedDay = Number(config.contact.closed_day);
  const closedName = closedDay >= 0 && closedDay <= 6 ? ui.weekdays[closedDay] : '';
  const workDaysLabel = getWorkDaysRangeLabel(closedDay, lang);
  const confirmMsg = pickLoc(bs.confirmation_msg, lang);

  const serviceOptions = services
    .map((sv) => `<option value="${escapeHtml(sv.title_ar)}">${escapeHtml(pickField(sv, 'title', lang))}</option>`)
    .join('\n                        ');
  const timeOptions = slots.map((slot) => `<option value="${slot}" dir="ltr">${slot}</option>`).join('\n                    ');

  return `
    <section class="section section-booking" id="booking" aria-labelledby="booking-title">
      <div class="container">
        <div class="section-header" data-reveal>
          <div class="section-kicker section-kicker-center"><span class="kicker-num" dir="ltr">${num}</span><span>${escapeHtml(pickLoc(bs.kicker, lang))}</span></div>
          <h2 class="section-title" id="booking-title">${escapeHtml(pickLoc(bs.title, lang))}</h2>
          <p class="section-desc">${escapeHtml(workDaysLabel)} (<span dir="ltr">${escapeHtml(open)} - ${escapeHtml(close)}</span>)${closedName ? ` · ${escapeHtml(b.closedHintPrefix)}: ${escapeHtml(closedName)}` : ''}</p>
        </div>

        <div class="booking-studio" data-reveal>
          <div class="booking-card">
            <div class="booking-success" id="booking-success" role="status" aria-live="polite" hidden>
              <div class="success-icon" aria-hidden="true">
                <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline class="check-path" points="20 6 9 17 4 12"/></svg>
              </div>
              <h3 class="success-title" id="success-message">${escapeHtml(confirmMsg)}</h3>
              <p class="success-wa-hint" id="success-wa-hint" hidden>${escapeHtml(b.waHint)}</p>
              <dl class="success-summary" id="success-summary"></dl>
              <div class="success-actions">
                <a href="https://wa.me/${escapeHtml(config.contact.whatsapp)}" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp" id="success-whatsapp-link">
                  <svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${WA_PATH}"/></svg>
                  <span class="btn-label">${escapeHtml(b.sendWaAfter)}</span>
                </a>
                <button type="button" class="btn btn-primary" id="download-ics-btn">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="3"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
                  <span>${escapeHtml(b.addCalendar)}</span>
                </button>
                <button type="button" class="btn btn-secondary" id="copy-wa-btn">${escapeHtml(b.copyWa)}</button>
                <button type="button" class="btn btn-secondary" id="new-booking-btn">${escapeHtml(b.newBooking)}</button>
              </div>
            </div>

            <form class="booking-form" id="booking-form" novalidate>
              <div class="form-alert form-alert-error" id="form-error-banner" role="alert" aria-live="assertive" hidden></div>
              <div class="hp-field" aria-hidden="true"><label for="website">Website</label><input type="text" id="website" name="website" tabindex="-1" autocomplete="off"></div>

              <fieldset class="form-step">
                <legend class="step-legend"><span class="step-badge" dir="ltr">1</span><span>${escapeHtml(b.step1)}</span></legend>
                <div class="form-row">
                  <div class="form-group">
                    <label for="service">${escapeHtml(b.service)} <span class="req" aria-hidden="true">*</span></label>
                    <div class="select-wrap">
                      <select id="service" name="service" required aria-describedby="err-service">
                        <option value="">${escapeHtml(b.servicePlaceholder)}</option>
                        ${serviceOptions}
                      </select>
                      <svg class="select-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>
                    </div>
                    <span class="field-error" id="err-service" role="alert"></span>
                  </div>

                  <div class="form-group">
                    <div class="label-row">
                      <label for="appointment_date_display">${escapeHtml(b.date)} <span class="req" aria-hidden="true">*</span></label>
                      ${closedName ? `<span class="field-hint-inline">${escapeHtml(closedName)} ${escapeHtml(b.closedHintPrefix)}</span>` : ''}
                    </div>
                    <div class="date-field-wrap">
                      <input type="text" id="appointment_date_display" class="date-display-input" inputmode="numeric" dir="ltr" autocomplete="off" maxlength="10" placeholder="DD/MM/YYYY" required aria-label="${escapeHtml(b.dateAria)}" aria-describedby="hint-date err-appointment_date">
                      <span class="date-picker-btn" title="${escapeHtml(b.pickCalendar)}">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="3"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
                        <input type="date" id="appointment_date" name="appointment_date" class="date-native-input" aria-label="${escapeHtml(b.pickCalendar)}">
                      </span>
                    </div>
                    <span class="field-hint" id="hint-date" hidden></span>
                    <span class="field-error" id="err-appointment_date" role="alert"></span>
                  </div>
                </div>

                <div class="quick-days" id="quick-days" role="group"></div>

                <div class="form-group">
                  <div class="label-row time-label-row">
                    <div class="time-label-text">
                      <label for="appointment_time">${escapeHtml(b.time)} <span class="req" aria-hidden="true">*</span></label>
                      <span class="field-hint-inline" id="hint-time" dir="ltr">${escapeHtml(open)} – ${escapeHtml(lastSlot)}</span>
                    </div>
                    <div class="period-tabs" id="period-tabs" role="tablist">
                      <button type="button" class="period-tab" role="tab" data-period="morning" aria-selected="true">${escapeHtml(b.morning)}</button>
                      <button type="button" class="period-tab" role="tab" data-period="afternoon" aria-selected="false">${escapeHtml(b.afternoon)}</button>
                    </div>
                  </div>
                  <div class="time-slots-grid" id="slots-morning" role="tabpanel"></div>
                  <div class="time-slots-grid" id="slots-afternoon" role="tabpanel" hidden></div>
                  <select id="appointment_time" name="appointment_time" class="sr-only-select" required tabindex="-1">
                    <option value="">${escapeHtml(b.timePlaceholder)}</option>
                    ${timeOptions}
                  </select>
                  <span class="field-error" id="err-appointment_time" role="alert"></span>
                </div>
              </fieldset>

              <hr class="step-divider">

              <fieldset class="form-step">
                <legend class="step-legend"><span class="step-badge" dir="ltr">2</span><span>${escapeHtml(b.step2)}</span></legend>
                <div class="form-row">
                  <div class="form-group">
                    <label for="first_name">${escapeHtml(b.firstName)} <span class="req" aria-hidden="true">*</span></label>
                    <input type="text" id="first_name" name="first_name" autocomplete="given-name" maxlength="50" required placeholder="${escapeHtml(b.firstNamePh)}" aria-describedby="err-first_name">
                    <span class="field-error" id="err-first_name" role="alert"></span>
                  </div>
                  <div class="form-group">
                    <label for="last_name">${escapeHtml(b.lastName)} <span class="req" aria-hidden="true">*</span></label>
                    <input type="text" id="last_name" name="last_name" autocomplete="family-name" maxlength="50" required placeholder="${escapeHtml(b.lastNamePh)}" aria-describedby="err-last_name">
                    <span class="field-error" id="err-last_name" role="alert"></span>
                  </div>
                </div>

                <div class="form-group">
                  <label for="phone">${escapeHtml(b.phone)} <span class="req" aria-hidden="true">*</span></label>
                  <input type="tel" id="phone" name="phone" dir="ltr" inputmode="tel" autocomplete="tel" maxlength="20" required placeholder="${escapeHtml(config.contact.phone_display)}" aria-describedby="hint-phone err-phone">
                  <span class="field-hint" id="hint-phone">${escapeHtml(b.phoneHint)}</span>
                  <span class="field-error" id="err-phone" role="alert"></span>
                </div>

                <div class="form-group">
                  <div class="label-row">
                    <label for="note">${escapeHtml(b.note)} <span class="optional">${escapeHtml(b.optional)}</span></label>
                    <span class="char-count" id="note-count" dir="ltr">0 / 500</span>
                  </div>
                  <textarea id="note" name="note" rows="2" maxlength="500" placeholder="${escapeHtml(b.notePh)}" aria-describedby="err-note"></textarea>
                  <span class="field-error" id="err-note" role="alert"></span>
                </div>

                <div class="challenge-box">
                  <div class="challenge-row">
                    <label for="challenge_answer" class="challenge-label">
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
                      <span>${escapeHtml(b.challengePrefix)} <strong id="challenge-question" dir="ltr">...</strong> ${escapeHtml(b.challengeSuffix)}</span>
                    </label>
                    <div class="challenge-controls">
                      <input type="text" id="challenge_answer" name="challenge_answer" inputmode="numeric" dir="ltr" maxlength="3" autocomplete="off" class="challenge-input" placeholder="${escapeHtml(b.challengePh)}" aria-describedby="err-challenge_answer">
                      <button type="button" class="btn-icon" id="refresh-challenge" aria-label="${escapeHtml(b.refreshChallenge)}">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
                      </button>
                    </div>
                  </div>
                  <input type="hidden" id="challenge_token" name="challenge_token">
                  <span class="field-error" id="err-challenge_answer" role="alert"></span>
                </div>

                <div class="consent-box" id="consent-box">
                  <label class="consent-label" for="consent">
                    <input type="checkbox" id="consent" name="consent" aria-describedby="err-consent">
                    <span>${escapeHtml(b.consentText)} <button type="button" class="link-inline" id="open-privacy-inline">${escapeHtml(b.privacy)}</button></span>
                  </label>
                  <span class="field-error" id="err-consent" role="alert"></span>
                </div>

                <div class="booking-actions">
                  <button type="button" class="btn btn-whatsapp btn-lg btn-block" id="btn-whatsapp-submit">
                    <svg width="21" height="21" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${WA_PATH}"/></svg>
                    <span class="btn-label">${escapeHtml(b.btnWa)}</span>
                  </button>
                  <button type="submit" class="btn btn-primary btn-lg btn-block" id="btn-callback-submit">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
                    <span class="btn-label">${escapeHtml(b.btnCallback)}</span>
                  </button>
                </div>
                <p class="actions-footnote">${escapeHtml(b.footnote)}</p>
              </fieldset>
            </form>
          </div>

          <aside class="booking-sidebar">
            <div class="summary-card">
              <div class="summary-header">
                <h3>${escapeHtml(b.summaryTitle)}</h3>
                <span class="summary-status">${escapeHtml(b.summaryPending)}</span>
              </div>
              <dl class="summary-list">
                <div class="summary-row" id="sum-row-service"><dt>${escapeHtml(b.service)}</dt><dd id="sum-service" class="is-empty">${escapeHtml(b.notSelectedF)}</dd></div>
                <div class="summary-row" id="sum-row-date"><dt>${escapeHtml(b.date)}</dt><dd id="sum-date" class="is-empty">${escapeHtml(b.notSelected)}</dd></div>
                <div class="summary-row" id="sum-row-time"><dt>${escapeHtml(b.time)}</dt><dd id="sum-time" class="is-empty" dir="ltr">—</dd></div>
                <div class="summary-row" id="sum-row-patient"><dt>${escapeHtml(b.summaryPatient)}</dt><dd id="sum-patient" class="is-empty">—</dd></div>
              </dl>
              <p class="summary-note">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>
                <span>${escapeHtml(b.summaryNote)}</span>
              </p>
              <div class="summary-steps">
                <p class="summary-steps-title">${escapeHtml(b.howTitle)}</p>
                <ol>
                  <li><span>1</span>${escapeHtml(b.how1)}</li>
                  <li><span>2</span>${escapeHtml(b.how2)}</li>
                  <li><span>3</span>${escapeHtml(b.how3)}</li>
                </ol>
              </div>
            </div>
            <div class="hotline-card">
              <p class="hotline-label">${escapeHtml(b.hotlineLabel)}</p>
              <a href="tel:${escapeHtml(config.contact.phone_raw)}" class="hotline-link" dir="ltr">${escapeHtml(config.contact.phone_display)}</a>
              <p class="hotline-hours">${escapeHtml(workDaysLabel)} · <span dir="ltr">${escapeHtml(open)} - ${escapeHtml(close)}</span></p>
            </div>
          </aside>
        </div>
      </div>
    </section>`;
}

function renderContactSection({ config, lang, ui, num, isAlt }) {
  const c = config.contact;
  const cs = config.contact_section;
  const sep = lang === 'ar' ? '، ' : ', ';
  const shortAddr = [pickLoc(c.address, lang), pickLoc(c.city, lang), pickLoc(c.region, lang)].filter(Boolean).join(sep);
  const fullAddr = [shortAddr, pickLoc(c.country, lang)].filter(Boolean).join(sep);
  const open = c.hours_open || '08:30';
  const close = c.hours_close || '17:00';
  const closedDay = Number(c.closed_day);
  const dayOrder = [6, 0, 1, 2, 3, 4, 5];
  const scheduleHtml = dayOrder
    .map((dow) => {
      const closed = dow === closedDay;
      return `<li data-dow="${dow}"${closed ? ' class="is-closed-day"' : ''}><span>${escapeHtml(ui.weekdays[dow])}</span>${closed ? `<span class="badge-closed">${escapeHtml(ui.contact.closedBadge)}</span>` : `<span dir="ltr">${escapeHtml(open)} – ${escapeHtml(close)}</span>`}</li>`;
    })
    .join('\n                ');
  const hasCoords = String(c.maps_lat ?? '').trim() !== ''
    && String(c.maps_lng ?? '').trim() !== ''
    && Number.isFinite(Number(c.maps_lat))
    && Number.isFinite(Number(c.maps_lng));
  const mapQuery = hasCoords
    ? `${c.maps_lat},${c.maps_lng}`
    : (fullAddr || shortAddr || pickLoc(c.city, lang) || 'Algeria');
  const mapEmbed = `https://maps.google.com/maps?q=${encodeURIComponent(mapQuery)}&hl=${ui.mapHl}&z=15&output=embed`;
  const waDisplay = c.whatsapp ? `+${c.whatsapp.replace(/^(\d{3})(\d{3})(\d{2})(\d{2})(\d{2})$/, '$1 $2 $3 $4 $5')}` : c.phone_display;

  const socials = [];
  if (c.facebook_url) {
    socials.push(`<a href="${escapeHtml(c.facebook_url)}" target="_blank" rel="noopener noreferrer" class="social-pill social-fb" aria-label="Facebook">${FB_SVG}<span>Facebook</span></a>`);
  }
  if (c.instagram_url) {
    socials.push(`<a href="${escapeHtml(c.instagram_url)}" target="_blank" rel="noopener noreferrer" class="social-pill social-ig" aria-label="Instagram">${IG_SVG}<span>Instagram</span></a>`);
  }

  return `
    <section class="section${isAlt ? ' section-alt' : ''}" id="contact" aria-labelledby="contact-title">
      <div class="container">
        <div class="section-header" data-reveal>
          <div class="section-kicker section-kicker-center"><span class="kicker-num" dir="ltr">${num}</span><span>${escapeHtml(pickLoc(cs.kicker, lang))}</span></div>
          <h2 class="section-title" id="contact-title">${escapeHtml(pickLoc(cs.title, lang))}</h2>
          <p class="section-desc">${escapeHtml(pickLoc(cs.desc, lang))}</p>
        </div>

        <div class="contact-grid" data-reveal>
          <div class="contact-card">
            <ul class="contact-list">
              <li class="contact-item">
                <span class="contact-icon" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg></span>
                <div><p class="contact-label">${escapeHtml(ui.contact.address)}</p><p class="contact-value">${escapeHtml(fullAddr)}</p></div>
              </li>
              <li class="contact-item">
                <span class="contact-icon" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg></span>
                <div class="contact-item-grow">
                  <p class="contact-label">${escapeHtml(ui.contact.phone)}</p>
                  <div class="phone-copy-row">
                    <a href="tel:${escapeHtml(c.phone_raw)}" class="contact-link" dir="ltr">${escapeHtml(c.phone_display)}</a>
                    <button type="button" class="copy-btn" id="copy-phone-btn" data-copy="${escapeHtml(c.phone_raw)}">${escapeHtml(ui.contact.copy)}</button>
                  </div>
                </div>
              </li>
              <li class="contact-item">
                <span class="contact-icon" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg></span>
                <div><p class="contact-label">${escapeHtml(ui.contact.whatsapp)}</p><p class="contact-value"><a href="https://wa.me/${escapeHtml(c.whatsapp)}" target="_blank" rel="noopener noreferrer" class="contact-link" dir="ltr">${escapeHtml(waDisplay)}</a></p></div>
              </li>
              ${socials.length ? `<li class="contact-item"><span class="contact-icon" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg></span><div><p class="contact-label">${escapeHtml(ui.contact.social)}</p><div class="social-row">${socials.join('')}</div></div></li>` : ''}
            </ul>

            <div class="schedule-card">
              <p class="schedule-title">${escapeHtml(ui.contact.weeklyTitle)}</p>
              <ul class="schedule-list" id="weekly-schedule">${scheduleHtml}</ul>
            </div>

            <a href="${escapeHtml(c.maps_url)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-block contact-map-btn">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polygon points="3 11 22 2 13 21 11 13 3 11"/></svg>
              <span>${escapeHtml(ui.contact.mapBtn)}</span>
            </a>
          </div>

          <div class="map-card">
            <div class="map-badge" aria-hidden="true">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
              <span>${escapeHtml(shortAddr)}</span>
            </div>
            <div class="map-fallback" aria-hidden="true">${escapeHtml(ui.contact.mapLoading)}</div>
            <iframe src="${escapeHtml(mapEmbed)}" title="${escapeHtml(ui.contact.mapTitle)}" loading="lazy" referrerpolicy="no-referrer-when-downgrade" allowfullscreen></iframe>
          </div>
        </div>
      </div>
    </section>`;
}

function renderFooter({ config, sections, pages, lang, ui, previewToken, onSubpage }) {
  const c = config.contact;
  const siteName = pickLoc(config.brand.site_name, lang);
  const degree = pickLoc(config.brand.degree, lang);
  const exp = pickLoc(config.brand.experience_label, lang);
  const secLinks = sections
    .filter((s) => s.is_visible && ['hero', 'about', 'services', 'gallery', 'videos', 'booking'].includes(s.key))
    .map((s) => {
      const anchor = s.key === 'hero' ? '#home' : `#${s.key}`;
      const lbl = s.key === 'hero' ? ui.nav.home : ui.nav[s.key];
      return `<li><a href="${escapeHtml(buildHomeHref(anchor, lang, previewToken, onSubpage))}">${escapeHtml(lbl)}</a></li>`;
    })
    .join('\n            ');
  const footerPages = pages.filter((p) => p.show_in_footer);
  const socialLinks = [];
  if (c.facebook_url) socialLinks.push(`<a href="${escapeHtml(c.facebook_url)}" target="_blank" rel="noopener noreferrer" class="footer-social-btn" aria-label="Facebook">${FB_SVG}</a>`);
  if (c.instagram_url) socialLinks.push(`<a href="${escapeHtml(c.instagram_url)}" target="_blank" rel="noopener noreferrer" class="footer-social-btn" aria-label="Instagram">${IG_SVG}</a>`);

  return `
  <footer class="site-footer">
    <div class="container">
      <div class="footer-grid${footerPages.length ? ' footer-grid--4' : ''}">
        <div class="footer-col-brand">
          <div class="footer-brand">
            <div>
              <p class="footer-title">${escapeHtml(siteName)}</p>
              <p class="footer-sub">${escapeHtml(degree)} · ${escapeHtml(ui.hero.expPrefix)} ${escapeHtml(exp)}</p>
            </div>
          </div>
          <p class="footer-desc">${escapeHtml(pickLoc(config.footer.desc, lang))}</p>
          ${socialLinks.length ? `<div class="footer-socials">${socialLinks.join('')}</div>` : ''}
        </div>

        <div class="footer-col">
          <p class="footer-heading">${escapeHtml(ui.footer.sectionsHeading)}</p>
          <ul class="footer-nav">${secLinks}</ul>
        </div>

        ${footerPages.length ? `<div class="footer-col"><p class="footer-heading">${escapeHtml(ui.footer.pagesHeading)}</p><ul class="footer-nav">${footerPages.map((p) => `<li><a href="${escapeHtml(buildPageHref(p.slug, lang, previewToken))}">${escapeHtml(pickField(p, 'title', lang))}</a></li>`).join('')}</ul></div>` : ''}

        <div class="footer-col">
          <p class="footer-heading">${escapeHtml(ui.footer.contactHeading)}</p>
          <ul class="footer-nav">
            <li><a href="tel:${escapeHtml(c.phone_raw)}" dir="ltr">${escapeHtml(c.phone_display)}</a></li>
            <li><a href="https://wa.me/${escapeHtml(c.whatsapp)}" target="_blank" rel="noopener noreferrer">${escapeHtml(ui.footer.waChat)}</a></li>
            <li><a href="${escapeHtml(c.maps_url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(ui.footer.mapLink)}</a></li>
            <li><a href="/admin" class="footer-admin-link">${escapeHtml(ui.footer.adminLink)}</a></li>
          </ul>
        </div>
      </div>

      <div class="footer-bottom">
        <p class="footer-copy">${escapeHtml(pickLoc(config.footer.copyright, lang))}</p>
        <div class="footer-legal">
          <button type="button" class="footer-link-btn" id="open-privacy-footer">${escapeHtml(ui.footer.privacy)}</button>
          <span class="footer-sep" aria-hidden="true">·</span>
          <span>${escapeHtml(pickLoc(config.footer.disclaimer, lang))}</span>
        </div>
      </div>
    </div>
  </footer>`;
}

function renderDockAndModals({ ui, lang, previewToken, onSubpage }) {
  const bHref = buildHomeHref('#booking', lang, previewToken, onSubpage);
  return `
  <div class="sticky-dock" id="sticky-dock" role="region" aria-label="${escapeHtml(ui.dock.region)}">
    <div class="edge-tab" id="edge-tab">
      <div class="edge-menu-wrap" id="dock-menu" aria-hidden="true">
        <div class="edge-menu">
          <a href="${escapeHtml(bHref)}" class="edge-action edge-action-wa" data-booking-mode="whatsapp" data-tip="${escapeHtml(ui.dock.waTip)}" aria-label="${escapeHtml(ui.dock.waTip)}" tabindex="-1">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${WA_PATH}"/></svg>
          </a>
          <a href="${escapeHtml(bHref)}" class="edge-action edge-action-call" data-booking-mode="callback" data-tip="${escapeHtml(ui.dock.callTip)}" aria-label="${escapeHtml(ui.dock.callTip)}" tabindex="-1">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
          </a>
          <a href="${escapeHtml(bHref)}" class="edge-book-link" data-booking-mode="any" tabindex="-1">${escapeHtml(ui.dock.book)}</a>
          <span class="edge-sep" aria-hidden="true"></span>
        </div>
      </div>
      <button type="button" class="edge-toggle" id="dock-toggle" aria-expanded="false" aria-controls="dock-menu" aria-label="${escapeHtml(ui.dock.toggleAria)}">
        <span class="edge-toggle-icon" aria-hidden="true">
          <svg class="ic-book" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="4" width="18" height="18" rx="3"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/><polyline points="9 16 11 18 15 14"/></svg>
          <svg class="ic-close" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </span>
        <span class="edge-toggle-lbl">${escapeHtml(ui.dock.book)}</span>
      </button>
    </div>
  </div>

  <div class="modal-backdrop" id="privacy-modal" role="dialog" aria-modal="true" aria-labelledby="privacy-title" hidden>
    <div class="modal-card">
      <div class="modal-header">
        <h3 id="privacy-title">${escapeHtml(ui.privacy.title)}</h3>
        <button type="button" class="btn-icon" data-close-modal="privacy-modal" aria-label="${escapeHtml(ui.gallery.close)}">
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>
        </button>
      </div>
      <div class="modal-body">
        <p>${escapeHtml(ui.privacy.intro)}</p>
        <ul>${ui.privacy.items.map((it) => `<li>${escapeHtml(it)}</li>`).join('')}</ul>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-primary btn-sm" data-close-modal="privacy-modal">${escapeHtml(ui.privacy.ok)}</button>
      </div>
    </div>
  </div>

  <div class="modal-backdrop lightbox-backdrop" id="lightbox-modal" role="dialog" aria-modal="true" aria-labelledby="lightbox-caption" hidden>
    <div class="lightbox-card">
      <div class="lightbox-toolbar">
        <span class="lightbox-counter" id="lightbox-counter" dir="ltr"></span>
        <button type="button" class="btn-icon lightbox-close" data-close-modal="lightbox-modal" aria-label="${escapeHtml(ui.gallery.close)}">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>
        </button>
      </div>
      <div class="lightbox-stage">
        <button type="button" class="lightbox-nav lightbox-prev" id="lightbox-prev" aria-label="${escapeHtml(ui.gallery.prev)}" hidden><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><polyline points="9 18 15 12 9 6"/></svg></button>
        <img src="" alt="" id="lightbox-img" class="lightbox-img">
        <button type="button" class="lightbox-nav lightbox-next" id="lightbox-next" aria-label="${escapeHtml(ui.gallery.next)}" hidden><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><polyline points="15 18 9 12 15 6"/></svg></button>
      </div>
      <p id="lightbox-caption" class="lightbox-caption"></p>
    </div>
  </div>`;
}

function buildClientRuntimeConfig(config, services, lang, ui) {
  const c = config.contact;
  const open = c.hours_open || '08:30';
  const close = c.hours_close || '17:00';
  const [oh, om] = open.split(':').map(Number);
  const [ch, cm] = close.split(':').map(Number);
  const serviceLabels = {};
  for (const sv of services) serviceLabels[sv.title_ar] = pickField(sv, 'title', lang);
  const sep = lang === 'ar' ? '، ' : ', ';
  return {
    lang,
    dir: ui.dir,
    clinicName: pickLoc(config.brand.site_name, lang),
    doctorName: pickLoc(config.brand.doctor_name, lang),
    phoneRaw: c.phone_raw,
    phoneDisplay: c.phone_display,
    whatsapp: c.whatsapp,
    location: [pickLoc(c.address, lang), pickLoc(c.city, lang), pickLoc(c.region, lang)].filter(Boolean).join(sep),
    openHour: oh || 8,
    openMinute: om || 30,
    closeHour: ch || 17,
    closeMinute: cm || 0,
    hoursOpen: open,
    hoursClose: close,
    closedDay: Number(c.closed_day),
    timeSlots: buildTimeSlots(open, close),
    confirmationMsg: pickLoc(config.booking_section.confirmation_msg, lang),
    serviceLabels,
    ui,
  };
}

function renderHomePage({ bundle, rawLang, baseUrl, previewToken }) {
  const { config, sections, services, media, pages, meta } = bundle;
  const lang = resolveLang(rawLang, config.languages.enabled);
  const ui = getUi(lang);
  const version = String(Date.parse(previewToken ? meta.updated_at : meta.published_at) || Date.now());
  const c = config.contact;
  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': ['Dentist', 'MedicalClinic'],
    name: pickLoc(config.brand.site_name, lang),
    description: pickLoc(config.seo.description, lang),
    url: `${baseUrl}/`,
    telephone: c.phone_intl,
    hasMap: c.maps_url,
    availableLanguage: config.languages.enabled || ['ar'],
    address: {
      '@type': 'PostalAddress',
      streetAddress: pickLoc(c.address, lang),
      addressLocality: pickLoc(c.city, lang),
      addressRegion: pickLoc(c.region, lang),
      addressCountry: 'DZ',
    },
    ...(String(c.maps_lat ?? '').trim() !== '' && String(c.maps_lng ?? '').trim() !== '' && Number.isFinite(Number(c.maps_lat)) && Number.isFinite(Number(c.maps_lng))
      ? { geo: { '@type': 'GeoCoordinates', latitude: Number(c.maps_lat), longitude: Number(c.maps_lng) } }
      : {}),
    availableService: services.map((sv) => ({ '@type': 'MedicalProcedure', name: pickField(sv, 'title', lang) })),
  }).replace(/</g, '\\u003c');

  let numIdx = 0;
  let altToggle = true;
  const sectionsHtml = sections
    .filter((s) => s.is_visible)
    .map((s) => {
      if (s.key === 'hero') return renderHeroSection({ config, media, lang, ui });
      if (s.key === 'videos' && !media.some((m) => m.kind === 'video')) return '';
      numIdx += 1;
      const num = String(numIdx).padStart(2, '0');
      const isAlt = altToggle;
      if (s.key !== 'booking') altToggle = !altToggle;
      switch (s.key) {
        case 'about': return renderAboutSection({ config, lang, num, isAlt });
        case 'services': return renderServicesSection({ config, services, lang, ui, num, isAlt });
        case 'gallery': return renderGallerySection({ config, media, lang, ui, num, isAlt });
        case 'videos': return renderVideosSection({ config, media, lang, num, isAlt });
        case 'booking': return renderBookingSection({ config, services, lang, ui, num });
        case 'contact': return renderContactSection({ config, lang, ui, num, isAlt });
        default: return '';
      }
    })
    .join('\n');

  const runtime = buildClientRuntimeConfig(config, services, lang, ui);

  const navBase = previewPrefix(previewToken) || '/';
  return `${renderHead({
    config, lang, ui, baseUrl, canonicalPath: '/',
    pageTitle: pickLoc(config.seo.title, lang),
    pageDesc: pickLoc(config.seo.description, lang),
    ogImage: config.seo.og_image_url,
    previewToken, version, jsonLd,
  })}
<body${previewToken ? ' class="is-preview"' : ''}>
  <a href="#main-content" class="skip-link">${escapeHtml(ui.skipToContent)}</a>
  ${renderHeader({ config, sections, pages, lang, ui, basePath: navBase, previewToken, onSubpage: false })}
  <main id="main-content">${sectionsHtml}</main>
  ${renderFooter({ config, sections, pages, lang, ui, previewToken, onSubpage: false })}
  ${renderDockAndModals({ ui, lang, previewToken, onSubpage: false })}
  <script type="application/json" id="site-runtime">${safeJsonScript(runtime)}</script>
  <script src="/js/main.js?v=10" defer></script>
</body>
</html>`;
}

function renderCustomPage({ bundle, page, rawLang, baseUrl, previewToken }) {
  const { config, sections, services, pages, meta } = bundle;
  const lang = resolveLang(rawLang, config.languages.enabled);
  const ui = getUi(lang);
  const version = String(Date.parse(previewToken ? meta.updated_at : meta.published_at) || Date.now());
  const title = pickField(page, 'title', lang);
  const excerpt = pickField(page, 'excerpt', lang) || pickLoc(config.seo.description, lang);
  const bodyHtml = renderSafeRichText(pickField(page, 'body', lang));
  const siteName = pickLoc(config.brand.site_name, lang);
  const basePath = `/p/${page.slug}`;
  const navBase = `${previewPrefix(previewToken)}/p/${page.slug}`;
  const runtime = buildClientRuntimeConfig(config, services, lang, ui);

  return `${renderHead({
    config, lang, ui, baseUrl, canonicalPath: basePath,
    pageTitle: `${title} | ${siteName}`,
    pageDesc: excerpt,
    ogImage: page.cover_image_url || config.seo.og_image_url,
    previewToken, version, jsonLd: '',
  })}
<body class="is-subpage${previewToken ? ' is-preview' : ''}">
  <a href="#main-content" class="skip-link">${escapeHtml(ui.skipToContent)}</a>
  ${renderHeader({ config, sections, pages, lang, ui, basePath: navBase, previewToken, onSubpage: true })}
  <main id="main-content" class="custom-page-main">
    <article class="container custom-page-article">
      <a href="${escapeHtml(buildHomeHref('', lang, previewToken, true))}" class="custom-page-back">${escapeHtml(ui.page.backHome)}</a>
      <h1 class="custom-page-title">${escapeHtml(title)}</h1>
      ${pickField(page, 'excerpt', lang) ? `<p class="custom-page-excerpt">${escapeHtml(pickField(page, 'excerpt', lang))}</p>` : ''}
      ${page.cover_image_url ? `<figure class="custom-page-cover"><img src="${escapeHtml(page.cover_image_url)}" alt="${escapeHtml(title)}" loading="eager"></figure>` : ''}
      <div class="custom-page-body">${bodyHtml}</div>
      <div class="custom-page-cta">
        <a href="${escapeHtml(buildHomeHref('#booking', lang, previewToken, true))}" class="btn btn-primary btn-lg">${escapeHtml(ui.page.bookNow)}</a>
      </div>
    </article>
  </main>
  ${renderFooter({ config, sections, pages, lang, ui, previewToken, onSubpage: true })}
  ${renderDockAndModals({ ui, lang, previewToken, onSubpage: true })}
  <script type="application/json" id="site-runtime">${safeJsonScript(runtime)}</script>
  <script src="/js/main.js?v=10" defer></script>
</body>
</html>`;
}

module.exports = {
  renderHomePage,
  renderCustomPage,
};
