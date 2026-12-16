'use strict';

const path = require('path');
const crypto = require('crypto');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });

const MAPS_LAT = process.env.MAPS_LAT || '36.403768';
const MAPS_LNG = process.env.MAPS_LNG || '5.945064';
const MAPS_URL = process.env.MAPS_URL || 'https://goo.gl/maps/F8f98nbks2ADZiEy8?g_st=ac';

const SERVICES = [
  'جراحة الأسنان',
  'تقويم الأسنان',
  'أمراض الفم',
  'طب أسنان الأطفال',
  'قوالب الأسنان',
];

const STATUSES = {
  new: 'جديد',
  confirmed: 'مؤكد',
  no_answer: 'لم يرد',
  cancelled: 'ملغى',
};

function parseTimeToMinutes(hhmm, fallback) {
  if (typeof hhmm !== 'string') return fallback;
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return fallback;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return fallback;
  return hh * 60 + mm;
}

function buildTimeSlots(openStr = '08:30', closeStr = '17:00') {
  const openMins = parseTimeToMinutes(openStr, 8 * 60 + 30);
  const closeMins = parseTimeToMinutes(closeStr, 17 * 60);
  const lastSlot = Math.max(openMins, closeMins - 30);
  const slots = [];
  for (let mins = openMins; mins <= lastSlot && slots.length < 48; mins += 30) {
    const hh = String(Math.floor(mins / 60)).padStart(2, '0');
    const mm = String(mins % 60).padStart(2, '0');
    slots.push(`${hh}:${mm}`);
  }
  return slots.length > 0 ? slots : ['09:00'];
}

const TIME_SLOTS = buildTimeSlots('08:30', '17:00');

const CLINIC = {
  doctorName: 'الدكتور محمد زواوي',
  doctorShortName: 'د. محمد زواوي',
  degree: 'دكتور في جراحة الأسنان',
  experienceYears: 12,
  experienceLabel: '12 سنة',
  address: 'حي 5 جويلية',
  city: 'فرجيوة',
  region: 'ميلة',
  country: 'الجزائر',
  phoneRaw: '0542508534',
  phoneDisplay: '0542 50 85 34',
  phoneIntl: '+213542508534',
  whatsapp: '213542508534',
  mapsUrl: MAPS_URL,
  mapsLat: MAPS_LAT,
  mapsLng: MAPS_LNG,
  mapsEmbedUrl: `https://maps.google.com/maps?q=${encodeURIComponent(MAPS_LAT)},${encodeURIComponent(MAPS_LNG)}&hl=ar&z=15&output=embed`,
  timezone: 'Africa/Algiers',
  openHour: 8,
  openMinute: 30,
  closeHour: 17,
  closeMinute: 0,
  hoursLabel: 'السبت إلى الخميس: 08:30 - 17:00',
  closedDayLabel: 'الجمعة: مغلق',
  services: SERVICES,
  timeSlots: TIME_SLOTS,
  statuses: STATUSES,
};

const FONTS = {
  arabic: {
    Cairo: { label: 'Cairo (الافتراضي — عصري وواضح)', css: '/fonts/cairo.css', stack: "'Cairo'" },
    Tajawal: { label: 'Tajawal (ناعم وهندسي)', css: '/fonts/tajawal.css', stack: "'Tajawal'" },
    'IBM Plex Sans Arabic': {
      label: 'IBM Plex Sans Arabic (طبي رسمي)',
      css: '/fonts/ibm-plex-sans-arabic.css',
      stack: "'IBM Plex Sans Arabic'",
    },
  },
  latin: {
    Cairo: { label: 'Cairo (متناسق مع العربية)', css: '/fonts/cairo.css', stack: "'Cairo'" },
    Inter: { label: 'Inter (احترافي للفرنسية والإنجليزية)', css: '/fonts/inter.css', stack: "'Inter'" },
    'IBM Plex Sans Arabic': {
      label: 'IBM Plex Sans',
      css: '/fonts/ibm-plex-sans-arabic.css',
      stack: "'IBM Plex Sans Arabic'",
    },
  },
};

const SUPPORTED_LANGS = ['ar', 'fr', 'en'];

const ICON_NAMES = ['tooth', 'braces', 'shield', 'smile', 'mold', 'sparkle', 'heart', 'scan'];

const SECTION_KEYS = ['hero', 'about', 'services', 'gallery', 'videos', 'booking', 'contact'];

const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

const SMTP_HOST = (process.env.SMTP_HOST || '').trim();
const RAW_SMTP_PASS = (process.env.SMTP_PASS || '').trim();
const SMTP_PASS =
  SMTP_HOST.toLowerCase() === 'smtp.gmail.com'
    ? RAW_SMTP_PASS.replace(/\s+/g, '')
    : RAW_SMTP_PASS;

const SUPABASE_URL = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
const SUPABASE_ANON_KEY = (process.env.SUPABASE_ANON_KEY || '').trim();
const SUPABASE_SERVICE_ROLE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const SUPABASE_BUCKET = (process.env.SUPABASE_STORAGE_BUCKET || 'media').trim();

const isServerless = Boolean(
  process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.VERCEL
);

const RAW_APP_MODE = (process.env.APP_MODE || 'both').trim().toLowerCase();
const APP_MODE = RAW_APP_MODE === 'public' || RAW_APP_MODE === 'admin' ? RAW_APP_MODE : 'both';

const ENV = {
  port: Number(process.env.PORT) || 3000,
  nodeEnv: process.env.NODE_ENV || 'development',
  appMode: APP_MODE,
  isServerless,
  siteUrl: (process.env.SITE_URL || '').replace(/\/+$/, ''),
  publicSiteUrl: (process.env.PUBLIC_SITE_URL || '').trim().replace(/\/+$/, ''),
  adminUrl: (process.env.ADMIN_URL || '').trim().replace(/\/+$/, ''),
  sessionSecret: SESSION_SECRET,
  sessionCookieName: 'clinic_session',
  sessionTtlMs: 8 * 60 * 60 * 1000, // 8 hours
  strictFrameProtection: process.env.STRICT_FRAME_PROTECTION === 'true',
  supabase: {
    url: SUPABASE_URL,
    anonKey: SUPABASE_ANON_KEY,
    serviceRoleKey: SUPABASE_SERVICE_ROLE_KEY,
    bucket: SUPABASE_BUCKET,
  },
  smtp: {
    host: SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === 'true',
    user: (process.env.SMTP_USER || '').trim(),
    pass: SMTP_PASS,
    from: (process.env.SMTP_FROM || `"${CLINIC.doctorShortName}" <no-reply@clinic.local>`).trim(),
    notifyEmail: (process.env.NOTIFY_EMAIL || '').trim(),
  },
};

function isSupabaseConfigured(mode = ENV.appMode) {
  if (mode === 'public') {
    return Boolean(ENV.supabase.url && ENV.supabase.anonKey);
  }
  return Boolean(ENV.supabase.url && ENV.supabase.anonKey && ENV.supabase.serviceRoleKey);
}

function getSupabaseOrigin() {
  if (!ENV.supabase.url) return '';
  try {
    return new URL(ENV.supabase.url).origin;
  } catch (_) {
    return '';
  }
}

function isSmtpConfigured() {
  return Boolean(ENV.smtp.host && ENV.smtp.user && ENV.smtp.pass && ENV.smtp.notifyEmail);
}

function isSmtpAwaitingPassword() {
  return Boolean(ENV.smtp.host && ENV.smtp.user && !ENV.smtp.pass && ENV.smtp.notifyEmail);
}

module.exports = {
  CLINIC,
  FONTS,
  SUPPORTED_LANGS,
  ICON_NAMES,
  SECTION_KEYS,
  ENV,
  parseTimeToMinutes,
  buildTimeSlots,
  isSupabaseConfigured,
  getSupabaseOrigin,
  isSmtpConfigured,
  isSmtpAwaitingPassword,
};
