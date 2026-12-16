'use strict';

const { CLINIC } = require('./config');
const { normalizeDigits } = require('./security');
const { getUi } = require('./i18n');

function getAlgiersNow() {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: CLINIC.timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const map = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const hour = map.hour === '24' ? '00' : map.hour;
  const dateStr = `${map.year}-${map.month}-${map.day}`;
  const timeStr = `${hour}:${map.minute}`;
  const minutesOfDay = Number(hour) * 60 + Number(map.minute);
  return { dateStr, timeStr, minutesOfDay };
}

function cleanText(value, maxLen) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function cleanMultiline(value, maxLen = 20000) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\r\n/g, '\n')
    .trim()
    .slice(0, maxLen);
}

function sanitizeUrl(raw, { allowRelative = true, allowEmpty = true } = {}) {
  const val = typeof raw === 'string' ? raw.trim() : '';
  if (!val) return allowEmpty ? '' : null;
  if (allowRelative && val.startsWith('/') && !val.startsWith('//')) {
    return val.slice(0, 600);
  }
  try {
    const u = new URL(val);
    if (u.protocol === 'https:' || u.protocol === 'http:') {
      return u.toString().slice(0, 1000);
    }
  } catch (_) {
    return null;
  }
  return null;
}

function toSafeEmbedVideoUrl(raw) {
  const val = typeof raw === 'string' ? raw.trim() : '';
  if (!val) return null;
  try {
    const u = new URL(val);
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
      let id = u.searchParams.get('v');
      if (!id && u.pathname.startsWith('/embed/')) id = u.pathname.split('/')[2];
      if (!id && u.pathname.startsWith('/shorts/')) id = u.pathname.split('/')[2];
      if (id && /^[a-zA-Z0-9_-]{6,20}$/.test(id)) {
        return `https://www.youtube-nocookie.com/embed/${id}?rel=0`;
      }
    }
    if (host === 'youtu.be') {
      const id = u.pathname.replace(/^\/+/, '').split('/')[0];
      if (id && /^[a-zA-Z0-9_-]{6,20}$/.test(id)) {
        return `https://www.youtube-nocookie.com/embed/${id}?rel=0`;
      }
    }
    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      const parts = u.pathname.split('/').filter(Boolean);
      const id = parts[parts.length - 1];
      if (id && /^\d{5,15}$/.test(id)) {
        return `https://player.vimeo.com/video/${id}`;
      }
    }
  } catch (_) {
    return null;
  }
  return null;
}

function sanitizeSlug(raw) {
  const s = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
  if (!s || ['admin', 'api', 'theme', 'assets', 'static', 'new'].includes(s)) return '';
  return s;
}

function sanitizeSvg(svgText) {
  if (typeof svgText !== 'string') return '';
  return svgText
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?>[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '')
    .trim();
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Safe minimal Markdown -> HTML (supports ## headings, **bold**, - bullet lists, paragraphs; zero raw HTML)
function renderSafeRichText(raw) {
  const text = cleanMultiline(raw, 25000);
  if (!text) return '';
  const lines = text.split('\n');
  const out = [];
  let inList = false;

  const fmtInline = (s) => escapeHtml(s).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      if (inList) {
        out.push('</ul>');
        inList = false;
      }
      continue;
    }
    if (line.startsWith('### ')) {
      if (inList) { out.push('</ul>'); inList = false; }
      out.push(`<h3>${fmtInline(line.slice(4))}</h3>`);
    } else if (line.startsWith('## ')) {
      if (inList) { out.push('</ul>'); inList = false; }
      out.push(`<h2>${fmtInline(line.slice(3))}</h2>`);
    } else if (line.startsWith('# ')) {
      if (inList) { out.push('</ul>'); inList = false; }
      out.push(`<h2>${fmtInline(line.slice(2))}</h2>`);
    } else if (line.startsWith('- ') || line.startsWith('* ') || line.startsWith('• ')) {
      if (!inList) { out.push('<ul>'); inList = true; }
      out.push(`<li>${fmtInline(line.slice(2))}</li>`);
    } else {
      if (inList) { out.push('</ul>'); inList = false; }
      out.push(`<p>${fmtInline(line)}</p>`);
    }
  }
  if (inList) out.push('</ul>');
  return out.join('\n');
}

function normalizeAndValidatePhone(raw) {
  const digitsOnly = normalizeDigits(raw).replace(/[\s\-().]/g, '');
  let normalized = digitsOnly;

  if (normalized.startsWith('+213')) {
    normalized = '0' + normalized.slice(4);
  } else if (normalized.startsWith('00213')) {
    normalized = '0' + normalized.slice(5);
  } else if (/^213[2-7]\d{7,8}$/.test(normalized)) {
    normalized = '0' + normalized.slice(3);
  }

  const isMobile = /^0[567]\d{8}$/.test(normalized);
  const isLandline = /^0[234]\d{7}$/.test(normalized);

  if (!isMobile && !isLandline) {
    return { valid: false, normalized: '', formatted: '' };
  }

  const formatted = isMobile
    ? normalized.replace(/^(\d{4})(\d{2})(\d{2})(\d{2})$/, '$1 $2 $3 $4')
    : normalized.replace(/^(\d{3})(\d{2})(\d{2})(\d{2})$/, '$1 $2 $3 $4');

  return { valid: true, normalized, formatted };
}

function parseIsoDate(dateStr) {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    return null;
  }
  return dt;
}

function addDaysToIso(dateStr, days) {
  const dt = parseIsoDate(dateStr);
  if (!dt) return dateStr;
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function formatLocalizedDate(isoDate, lang = 'ar') {
  const dt = parseIsoDate(isoDate);
  if (!dt) return isoDate;
  const ui = getUi(lang);
  return `${ui.weekdays[dt.getUTCDay()]} ${dt.getUTCDate()} ${ui.months[dt.getUTCMonth()]} ${dt.getUTCFullYear()}`;
}

function formatArabicDate(isoDate) {
  return formatLocalizedDate(isoDate, 'ar');
}

function validateName(value) {
  if (value.length < 2 || value.length > 50) return false;
  return /^[\u0600-\u06FFa-zA-ZÀ-ÿ\s'\-]+$/.test(value);
}

function validateAppointmentInput(body, opts = {}) {
  const lang = opts.lang || 'ar';
  const msg = getUi(lang).errors;
  const allowedServices = Array.isArray(opts.allowedServices) && opts.allowedServices.length > 0
    ? opts.allowedServices
    : CLINIC.services;
  const timeSlots = Array.isArray(opts.timeSlots) && opts.timeSlots.length > 0
    ? opts.timeSlots
    : CLINIC.timeSlots;
  const closedDay = typeof opts.closedDay === 'number' ? opts.closedDay : 5;

  const errors = {};
  const src = body && typeof body === 'object' ? body : {};

  const first_name = cleanText(src.first_name, 50);
  const last_name = cleanText(src.last_name, 50);
  const phoneCheck = normalizeAndValidatePhone(src.phone);
  const service = cleanText(src.service, 100);
  const appointment_date = cleanText(src.appointment_date, 20);
  const appointment_time = cleanText(src.appointment_time, 10);
  const note = cleanMultiline(src.note, 500);
  const consent = src.consent === true || src.consent === 'true' || src.consent === 1;

  if (!first_name) errors.first_name = msg.first_name_req;
  else if (!validateName(first_name)) errors.first_name = msg.first_name_inv;

  if (!last_name) errors.last_name = msg.last_name_req;
  else if (!validateName(last_name)) errors.last_name = msg.last_name_inv;

  if (!src.phone || !String(src.phone).trim()) errors.phone = msg.phone_req;
  else if (!phoneCheck.valid) errors.phone = msg.phone_inv;

  if (!service || !allowedServices.includes(service)) errors.service = msg.service_req;

  const nowAlgiers = getAlgiersNow();
  const maxDate = addDaysToIso(nowAlgiers.dateStr, 90);
  const parsedDate = parseIsoDate(appointment_date);

  if (!appointment_date) errors.appointment_date = msg.date_req;
  else if (!parsedDate) errors.appointment_date = msg.date_inv;
  else if (appointment_date < nowAlgiers.dateStr) errors.appointment_date = msg.date_past;
  else if (appointment_date > maxDate) errors.appointment_date = msg.date_max;
  else if (closedDay >= 0 && closedDay <= 6 && parsedDate.getUTCDay() === closedDay) {
    errors.appointment_date = msg.date_closed;
  }

  if (!appointment_time) errors.appointment_time = msg.time_req;
  else if (!timeSlots.includes(appointment_time)) errors.appointment_time = msg.time_inv;
  else if (!errors.appointment_date && appointment_date === nowAlgiers.dateStr) {
    const [hh, mm] = appointment_time.split(':').map(Number);
    if (hh * 60 + mm <= nowAlgiers.minutesOfDay) {
      errors.appointment_time = msg.time_past;
    }
  }

  if (typeof src.note === 'string' && src.note.trim().length > 500) errors.note = msg.note_len;
  if (!consent) errors.consent = msg.consent_req;

  if (Object.keys(errors).length > 0) return { valid: false, errors };

  return {
    valid: true,
    data: {
      first_name,
      last_name,
      phone: phoneCheck.normalized,
      service,
      appointment_date,
      appointment_time,
      note: note || null,
      lang: ['ar', 'fr', 'en'].includes(lang) ? lang : 'ar',
      consent_given: 1,
    },
  };
}

module.exports = {
  getAlgiersNow,
  cleanText,
  cleanMultiline,
  sanitizeUrl,
  toSafeEmbedVideoUrl,
  sanitizeSlug,
  sanitizeSvg,
  renderSafeRichText,
  normalizeAndValidatePhone,
  parseIsoDate,
  addDaysToIso,
  formatLocalizedDate,
  formatArabicDate,
  validateAppointmentInput,
  escapeHtml,
};
