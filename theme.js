'use strict';

const { FONTS } = require('./config');

function sanitizeHex(val, fallback) {
  if (typeof val !== 'string') return fallback;
  const cleaned = val.trim();
  return /^#[0-9a-fA-F]{6}$/.test(cleaned) ? cleaned.toLowerCase() : fallback;
}

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function clampByte(n) {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function mixHex(hex, targetHex, weight) {
  const a = hexToRgb(hex);
  const b = hexToRgb(targetHex);
  const r = clampByte(a.r * (1 - weight) + b.r * weight);
  const g = clampByte(a.g * (1 - weight) + b.g * weight);
  const bl = clampByte(a.b * (1 - weight) + b.b * weight);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${bl.toString(16).padStart(2, '0')}`;
}

function rgba(hex, alpha) {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function sanitizeTheme(raw = {}) {
  const fontAr = FONTS.arabic[raw.font_ar] ? raw.font_ar : 'Cairo';
  const fontLatin = FONTS.latin[raw.font_latin] ? raw.font_latin : 'Cairo';
  const radius = ['sharp', 'default', 'rounded'].includes(raw.radius) ? raw.radius : 'default';
  return {
    primary: sanitizeHex(raw.primary, '#0866ff'),
    whatsapp: sanitizeHex(raw.whatsapp, '#0f8043'),
    bg: sanitizeHex(raw.bg, '#ffffff'),
    bg_alt: sanitizeHex(raw.bg_alt, '#f5f7fb'),
    ink: sanitizeHex(raw.ink, '#0b1220'),
    footer_bg: sanitizeHex(raw.footer_bg, '#0b1220'),
    font_ar: fontAr,
    font_latin: fontLatin,
    radius,
  };
}

function getFontCssPaths(theme) {
  const t = sanitizeTheme(theme);
  const set = new Set();
  set.add(FONTS.arabic[t.font_ar].css);
  set.add(FONTS.latin[t.font_latin].css);
  return Array.from(set);
}

function buildThemeCss(rawTheme, lang = 'ar') {
  const t = sanitizeTheme(rawTheme);
  const isDefaultPrimary = t.primary === '#0866ff';
  const primaryHover = isDefaultPrimary ? '#0052d6' : mixHex(t.primary, '#000000', 0.18);
  const primaryPressed = isDefaultPrimary ? '#0042b0' : mixHex(t.primary, '#000000', 0.30);
  const primaryDeep = isDefaultPrimary ? '#003fa8' : mixHex(t.primary, '#000000', 0.36);
  const primaryInk = isDefaultPrimary ? '#0443ad' : mixHex(t.primary, '#000000', 0.32);
  const primarySoft = isDefaultPrimary ? '#eaf2ff' : mixHex(t.primary, '#ffffff', 0.90);
  const primarySoftHover = isDefaultPrimary ? '#d8e8ff' : mixHex(t.primary, '#ffffff', 0.82);
  const primaryMist = isDefaultPrimary ? '#f4f8ff' : mixHex(t.primary, '#ffffff', 0.95);
  const waHover = t.whatsapp === '#0f8043' ? '#0a6835' : mixHex(t.whatsapp, '#000000', 0.18);

  const fontStack =
    lang === 'ar'
      ? `${FONTS.arabic[t.font_ar].stack}, ${FONTS.latin[t.font_latin].stack}, 'Segoe UI', Tahoma, Arial, sans-serif`
      : `${FONTS.latin[t.font_latin].stack}, ${FONTS.arabic[t.font_ar].stack}, 'Segoe UI', system-ui, Arial, sans-serif`;

  const radii =
    t.radius === 'sharp'
      ? { sm: '6px', md: '10px', lg: '14px', xl: '18px' }
      : t.radius === 'rounded'
      ? { sm: '16px', md: '22px', lg: '28px', xl: '34px' }
      : { sm: '12px', md: '16px', lg: '22px', xl: '28px' };

  return `:root {
  --blue: ${t.primary};
  --blue-hover: ${primaryHover};
  --blue-pressed: ${primaryPressed};
  --blue-deep: ${primaryDeep};
  --blue-soft: ${primarySoft};
  --blue-soft-hover: ${primarySoftHover};
  --blue-mist: ${primaryMist};
  --blue-border: ${rgba(t.primary, 0.22)};
  --blue-ink: ${primaryInk};
  --wa: ${t.whatsapp};
  --wa-hover: ${waHover};
  --bg: ${t.bg};
  --bg-alt: ${t.bg_alt};
  --surface: ${t.bg};
  --ink: ${t.ink};
  --ink-secondary: ${mixHex(t.ink, '#ffffff', 0.24)};
  --ink-muted: ${mixHex(t.ink, '#ffffff', 0.42)};
  --footer-bg: ${t.footer_bg};
  --shadow-hover: 0 2px 6px rgba(11, 18, 32, 0.05), 0 18px 40px -10px ${rgba(t.primary, 0.14)};
  --shadow-blue: 0 1px 2px ${rgba(t.primary, 0.24)}, 0 12px 26px -6px ${rgba(t.primary, 0.42)};
  --shadow-wa: 0 1px 2px ${rgba(t.whatsapp, 0.22)}, 0 10px 24px -6px ${rgba(t.whatsapp, 0.36)};
  --radius-sm: ${radii.sm};
  --radius-md: ${radii.md};
  --radius-lg: ${radii.lg};
  --radius-xl: ${radii.xl};
  --font: ${fontStack};
}
`;
}

module.exports = {
  sanitizeHex,
  sanitizeTheme,
  getFontCssPaths,
  buildThemeCss,
};
