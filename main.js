'use strict';

(function () {
  function $(id) {
    return document.getElementById(id);
  }

  let RT = {};
  try {
    const el = $('site-runtime');
    if (el) RT = JSON.parse(el.textContent || '{}');
  } catch (_) {
    RT = {};
  }

  const LANG = RT.lang || document.documentElement.lang || 'ar';
  const UI = RT.ui || {};
  const ERR = UI.errors || {};
  const BK = UI.booking || {};
  const HR = UI.hero || {};
  const TIMEZONE = 'Africa/Algiers';

  const WHATSAPP_NUMBER = RT.whatsapp || '213542508534';
  const CLINIC_NAME = RT.clinicName || 'عيادة الدكتور محمد زواوي';
  const PHONE_RAW = RT.phoneRaw || '0542508534';
  const PHONE_DISPLAY = RT.phoneDisplay || '0542 50 85 34';
  const LOCATION = RT.location || 'حي 5 جويلية، فرجيوة، ميلة';
  const HOURS_OPEN = RT.hoursOpen || '08:30';
  const HOURS_CLOSE = RT.hoursClose || '17:00';
  const OPEN_MINUTES = (RT.openHour ?? 8) * 60 + (RT.openMinute ?? 30);
  const CLOSE_MINUTES = (RT.closeHour ?? 17) * 60 + (RT.closeMinute ?? 0);
  const CLOSED_DAY = typeof RT.closedDay === 'number' ? RT.closedDay : 5;
  const ALL_SLOTS = Array.isArray(RT.timeSlots) && RT.timeSlots.length ? RT.timeSlots : ['09:00'];
  const MORNING_SLOTS = ALL_SLOTS.filter((s) => Number(s.split(':')[0]) < 12 || s === '12:00');
  const AFTERNOON_SLOTS = ALL_SLOTS.filter((s) => !MORNING_SLOTS.includes(s));
  const LAST_SLOT = ALL_SLOTS[ALL_SLOTS.length - 1] || '16:30';
  const LAST_SLOT_MINUTES = Number(LAST_SLOT.split(':')[0]) * 60 + Number(LAST_SLOT.split(':')[1]);
  const SERVICE_LABELS = RT.serviceLabels || {};
  const WEEKDAYS = UI.weekdays || ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  const MONTHS = UI.months || ['جانفي', 'فيفري', 'مارس', 'أفريل', 'ماي', 'جوان', 'جويلية', 'أوت', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

  // Privacy-friendly page view ping (once per session path, skipped in preview mode)
  if (!document.body.classList.contains('is-preview')) {
    try {
      const trackKey = `pv:${window.location.pathname}`;
      if (!sessionStorage.getItem(trackKey)) {
        sessionStorage.setItem(trackKey, '1');
        fetch('/api/track', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path: window.location.pathname }),
          keepalive: true,
        }).catch(() => {});
      }
    } catch (_) { /* ignore */ }
  }

  function normalizeDigits(str) {
    return String(str || '')
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
  }

  function parseIsoDate(dateStr) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr || '')) return null;
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
    return dt;
  }

  function addDays(dateStr, days) {
    const dt = parseIsoDate(dateStr);
    if (!dt) return dateStr;
    dt.setUTCDate(dt.getUTCDate() + days);
    return dt.toISOString().slice(0, 10);
  }

  function isClosedDow(dow) {
    return CLOSED_DAY >= 0 && CLOSED_DAY <= 6 && dow === CLOSED_DAY;
  }

  function getAlgiersNow() {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      weekday: 'short',
      hour12: false,
    }).formatToParts(new Date());
    const map = {};
    for (const p of parts) {
      if (p.type !== 'literal') map[p.type] = p.value;
    }
    const hour = map.hour === '24' ? '00' : map.hour;
    const dateStr = `${map.year}-${map.month}-${map.day}`;
    const minutesOfDay = Number(hour) * 60 + Number(map.minute);
    const weekdayMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    const dayOfWeek = weekdayMap[map.weekday] ?? parseIsoDate(dateStr).getUTCDay();
    return { dateStr, minutesOfDay, dayOfWeek };
  }

  function formatLocalizedDate(isoDate) {
    const dt = parseIsoDate(isoDate);
    if (!dt) return isoDate;
    return `${WEEKDAYS[dt.getUTCDay()]} ${dt.getUTCDate()} ${MONTHS[dt.getUTCMonth()]} ${dt.getUTCFullYear()}`;
  }

  function formatNumericDate(isoDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate || '')) return '';
    const [y, m, d] = isoDate.split('-');
    return `${d}/${m}/${y}`;
  }

  function maskNumericDate(raw) {
    const digits = normalizeDigits(raw).replace(/\D/g, '').slice(0, 8);
    if (digits.length <= 2) return digits;
    if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
    return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
  }

  function parseNumericDate(raw) {
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(normalizeDigits(raw).trim());
    if (!m) return '';
    const iso = `${m[3]}-${m[2]}-${m[1]}`;
    return parseIsoDate(iso) ? iso : '';
  }

  function getNextOpenDays(startDateStr, count, skipToday) {
    const days = [];
    let cursor = skipToday ? addDays(startDateStr, 1) : startDateStr;
    let guard = 0;
    while (days.length < count && guard < 30) {
      guard += 1;
      const dt = parseIsoDate(cursor);
      if (dt && !isClosedDow(dt.getUTCDay())) {
        days.push({
          iso: cursor,
          weekday: WEEKDAYS[dt.getUTCDay()],
          day: dt.getUTCDate(),
          month: MONTHS[dt.getUTCMonth()],
          isToday: cursor === startDateStr,
          isTomorrow: cursor === addDays(startDateStr, 1),
        });
      }
      cursor = addDays(cursor, 1);
    }
    return days;
  }

  function validatePhone(raw) {
    let cleaned = normalizeDigits(raw).replace(/[\s\-().]/g, '');
    if (cleaned.startsWith('+213')) cleaned = '0' + cleaned.slice(4);
    else if (cleaned.startsWith('00213')) cleaned = '0' + cleaned.slice(5);
    else if (/^213[2-7]\d{7,8}$/.test(cleaned)) cleaned = '0' + cleaned.slice(3);
    const isMobile = /^0[567]\d{8}$/.test(cleaned);
    const isLandline = /^0[234]\d{7}$/.test(cleaned);
    if (!isMobile && !isLandline) return { valid: false, normalized: '', formatted: '' };
    const formatted = isMobile
      ? cleaned.replace(/^(\d{4})(\d{2})(\d{2})(\d{2})$/, '$1 $2 $3 $4')
      : cleaned.replace(/^(\d{3})(\d{2})(\d{2})(\d{2})$/, '$1 $2 $3 $4');
    return { valid: true, normalized: cleaned, formatted };
  }

  function validateName(val) {
    const trimmed = val.replace(/\s+/g, ' ').trim();
    if (trimmed.length < 2 || trimmed.length > 50) return false;
    return /^[\u0600-\u06FFa-zA-ZÀ-ÿ\s'\-]+$/.test(trimmed);
  }

  async function copyTextToClipboard(text) {
    try {
      await navigator.clipboard.writeText(text);
    } catch (_) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.className = 'hp-field';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch (__) { /* ignore */ }
      ta.remove();
    }
  }

  // 1. Scroll-aware Header & Active Section Scrollspy
  const header = $('site-header');
  if (header) {
    const onScroll = () => header.classList.toggle('is-scrolled', window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
  }

  const navLinks = Array.from(document.querySelectorAll('[data-nav-section]'));
  if ('IntersectionObserver' in window && navLinks.length > 0 && !document.body.classList.contains('is-subpage')) {
    const spy = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const id = entry.target.id;
            navLinks.forEach((link) => {
              link.classList.toggle('is-active', link.getAttribute('data-nav-section') === id);
            });
          }
        });
      },
      { rootMargin: '-30% 0px -55% 0px', threshold: 0 }
    );
    ['home', 'about', 'services', 'gallery', 'videos', 'booking', 'contact'].forEach((id) => {
      const sec = $(id);
      if (sec) spy.observe(sec);
    });
  }

  // 2. Scroll Reveal
  if ('IntersectionObserver' in window && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    document.documentElement.classList.add('has-reveal');
    const revObs = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            revObs.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08, rootMargin: '0px 0px -40px 0px' }
    );
    document.querySelectorAll('[data-reveal]').forEach((el) => revObs.observe(el));
  }

  // 3. Mobile Navigation Drawer
  const menuToggle = $('menu-toggle');
  const mobileNav = $('mobile-nav');
  if (menuToggle && mobileNav) {
    const setMenuOpen = (open) => {
      menuToggle.setAttribute('aria-expanded', String(open));
      mobileNav.hidden = !open;
    };
    menuToggle.addEventListener('click', () => setMenuOpen(menuToggle.getAttribute('aria-expanded') !== 'true'));
    mobileNav.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => setMenuOpen(false)));
  }

  // 4. Live Clinic Status & Weekly Schedule
  function updateLiveSchedule() {
    const { dateStr, dayOfWeek, minutesOfDay } = getAlgiersNow();
    const statusEl = $('clinic-status');
    const textEl = statusEl ? statusEl.querySelector('.status-text') : null;
    const nextEl = $('next-open-label');
    const isClosedToday = isClosedDow(dayOfWeek);
    const isOpenNow = !isClosedToday && minutesOfDay >= OPEN_MINUTES && minutesOfDay < CLOSE_MINUTES;

    if (statusEl && textEl) {
      statusEl.classList.remove('is-open', 'is-closed');
      statusEl.classList.add(isOpenNow ? 'is-open' : 'is-closed');
      if (isOpenNow) {
        textEl.textContent =
          LANG === 'fr' ? `${HR.openNow} · Ferme à ${HOURS_CLOSE}`
            : LANG === 'en' ? `${HR.openNow} · Closes at ${HOURS_CLOSE}`
            : `${HR.openNow || 'مفتوح الآن'} · يغلق الساعة ${HOURS_CLOSE}`;
      } else {
        const [next] = getNextOpenDays(dateStr, 1, isClosedToday || minutesOfDay >= CLOSE_MINUTES);
        const dayWord = next ? (next.isToday ? HR.today : next.isTomorrow ? HR.tomorrow : next.weekday) : '';
        textEl.textContent =
          LANG === 'fr' ? `${HR.closedNow} · Ouvre ${dayWord} à ${HOURS_OPEN}`
            : LANG === 'en' ? `${HR.closedNow} · Opens ${dayWord} at ${HOURS_OPEN}`
            : `${HR.closedNow || 'مغلق الآن'} · يفتح ${dayWord} الساعة ${HOURS_OPEN}`;
      }
    }

    if (nextEl) {
      const skipToday = isClosedToday || minutesOfDay >= LAST_SLOT_MINUTES;
      const [first] = getNextOpenDays(dateStr, 1, skipToday);
      if (first) {
        const dayTitle = first.isToday ? HR.today : first.isTomorrow ? HR.tomorrow : first.weekday;
        nextEl.textContent = first.isToday
          ? (LANG === 'fr' ? `${dayTitle} (${first.day} ${first.month}) · jusqu’à ${HOURS_CLOSE}`
            : LANG === 'en' ? `${dayTitle} (${first.day} ${first.month}) · until ${HOURS_CLOSE}`
            : `${dayTitle} (${first.day} ${first.month}) · حتى ${HOURS_CLOSE}`)
          : (LANG === 'fr' ? `${dayTitle} ${first.day} ${first.month} · dès ${HOURS_OPEN}`
            : LANG === 'en' ? `${dayTitle} ${first.day} ${first.month} · from ${HOURS_OPEN}`
            : `${dayTitle} ${first.day} ${first.month} · ابتداءً من ${HOURS_OPEN}`);
      }
    }

    document.querySelectorAll('#weekly-schedule li').forEach((li) => {
      li.classList.toggle('is-today', Number(li.getAttribute('data-dow')) === dayOfWeek);
    });
  }
  updateLiveSchedule();
  setInterval(updateLiveSchedule, 60 * 1000);

  // 5. Copy Phone Button
  const copyBtn = $('copy-phone-btn');
  if (copyBtn) {
    let copyTimer = null;
    copyBtn.addEventListener('click', async () => {
      const val = copyBtn.getAttribute('data-copy') || PHONE_RAW;
      await copyTextToClipboard(val);
      copyBtn.textContent = `${UI.contact?.copied || 'تم النسخ'} ✓`;
      clearTimeout(copyTimer);
      copyTimer = setTimeout(() => { copyBtn.textContent = UI.contact?.copy || 'نسخ'; }, 2000);
    });
  }

  // 6. Modals & Lightbox
  function openModal(id) {
    const el = $(id);
    if (!el) return;
    el.hidden = false;
    document.body.classList.add('is-modal-open');
  }
  function closeModal(id) {
    const el = $(id);
    if (!el) return;
    el.hidden = true;
    document.body.classList.remove('is-modal-open');
  }

  [$('open-privacy-footer'), $('open-privacy-inline')].forEach((btn) => {
    if (btn) btn.addEventListener('click', () => openModal('privacy-modal'));
  });
  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(btn.getAttribute('data-close-modal')));
  });
  document.querySelectorAll('.modal-backdrop').forEach((bd) => {
    bd.addEventListener('click', (e) => { if (e.target === bd) closeModal(bd.id); });
  });

  const lbBtns = Array.from(document.querySelectorAll('.gallery-image-btn'));
  const lbModal = $('lightbox-modal');
  const lbImg = $('lightbox-img');
  const lbCap = $('lightbox-caption');
  const lbCounter = $('lightbox-counter');
  const lbPrev = $('lightbox-prev');
  const lbNext = $('lightbox-next');
  let lbIndex = 0;

  function showLightboxAt(idx) {
    if (!lbBtns.length || !lbImg) return;
    lbIndex = (idx + lbBtns.length) % lbBtns.length;
    const btn = lbBtns[lbIndex];
    lbImg.src = btn.getAttribute('data-lightbox-src') || '';
    lbImg.alt = btn.getAttribute('data-lightbox-caption') || '';
    if (lbCap) lbCap.textContent = btn.getAttribute('data-lightbox-caption') || '';
    if (lbCounter) lbCounter.textContent = `${lbIndex + 1} / ${lbBtns.length}`;
    if (lbPrev) lbPrev.hidden = lbBtns.length <= 1;
    if (lbNext) lbNext.hidden = lbBtns.length <= 1;
  }
  lbBtns.forEach((btn, idx) => {
    btn.addEventListener('click', () => { showLightboxAt(idx); openModal('lightbox-modal'); });
  });
  if (lbPrev) lbPrev.addEventListener('click', () => showLightboxAt(lbIndex - 1));
  if (lbNext) lbNext.addEventListener('click', () => showLightboxAt(lbIndex + 1));

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (lbModal && !lbModal.hidden) closeModal('lightbox-modal');
      const pm = $('privacy-modal');
      if (pm && !pm.hidden) closeModal('privacy-modal');
    } else if (lbModal && !lbModal.hidden) {
      if (e.key === 'ArrowLeft') showLightboxAt(LANG === 'ar' ? lbIndex + 1 : lbIndex - 1);
      if (e.key === 'ArrowRight') showLightboxAt(LANG === 'ar' ? lbIndex - 1 : lbIndex + 1);
    }
  });

  // 7. Booking Studio (only initialized when the #booking-form exists on the page)
  const form = $('booking-form');
  const successBox = $('booking-success');
  const whatsappBtn = $('btn-whatsapp-submit');
  const callbackBtn = $('btn-callback-submit');

  if (form) {
    const bookingStudioEl = form.closest('.booking-studio');
    const errorBanner = $('form-error-banner');
    const serviceEl = $('service');
    const dateEl = $('appointment_date');
    const dateDisplayEl = $('appointment_date_display');
    const timeEl = $('appointment_time');
    const quickDaysEl = $('quick-days');
    const slotsMorningEl = $('slots-morning');
    const slotsAfternoonEl = $('slots-afternoon');
    const periodTabs = Array.from(document.querySelectorAll('.period-tab'));
    const firstNameEl = $('first_name');
    const lastNameEl = $('last_name');
    const phoneEl = $('phone');
    const noteEl = $('note');
    const noteCountEl = $('note-count');
    const consentEl = $('consent');
    const challengeQuestionEl = $('challenge-question');
    const challengeAnswerEl = $('challenge_answer');
    const challengeTokenEl = $('challenge_token');
    const refreshChallengeBtn = $('refresh-challenge');
    const hintDateEl = $('hint-date');
    const hintTimeEl = $('hint-time');
    const successMsgEl = $('success-message');
    const successSummaryEl = $('success-summary');
    const successWaHintEl = $('success-wa-hint');
    const successWaLinkEl = $('success-whatsapp-link');
    const downloadIcsBtn = $('download-ics-btn');
    const copyWaBtn = $('copy-wa-btn');
    const newBookingBtn = $('new-booking-btn');

    const sumService = $('sum-service');
    const sumDate = $('sum-date');
    const sumTime = $('sum-time');
    const sumPatient = $('sum-patient');

    const allowedServices = Array.from(serviceEl.options).map((o) => o.value).filter(Boolean);
    let serverToday = getAlgiersNow().dateStr;
    let serverMaxDate = addDays(serverToday, 90);
    let lastSavedBooking = null;
    let lastWhatsAppText = '';
    let isSubmitting = false;

    function showFieldError(name, msg) {
      const err = $(`err-${name}`);
      if (err) err.textContent = msg || '';
      const target = name === 'appointment_date' ? dateDisplayEl : $(name);
      if (target) target.setAttribute('aria-invalid', msg ? 'true' : 'false');
    }

    function clearAllErrors() {
      ['service', 'appointment_date', 'appointment_time', 'first_name', 'last_name', 'phone', 'note', 'challenge_answer', 'consent']
        .forEach((f) => showFieldError(f, ''));
      if (errorBanner) { errorBanner.hidden = true; errorBanner.textContent = ''; }
    }

    function getServiceDisplay(val) {
      return SERVICE_LABELS[val] || val;
    }

    function updateSummary() {
      if (sumService) {
        const v = serviceEl.value;
        sumService.textContent = v ? getServiceDisplay(v) : (BK.notSelectedF || 'لم تُختر بعد');
        sumService.classList.toggle('is-empty', !v);
      }
      if (sumDate) {
        const v = dateEl.value;
        sumDate.textContent = v ? formatNumericDate(v) : (BK.notSelected || 'لم يُختر بعد');
        sumDate.classList.toggle('is-empty', !v);
      }
      if (sumTime) {
        const v = timeEl.value;
        sumTime.textContent = v || '—';
        sumTime.classList.toggle('is-empty', !v);
      }
      if (sumPatient) {
        const full = `${firstNameEl.value.trim()} ${lastNameEl.value.trim()}`.trim();
        sumPatient.textContent = full || '—';
        sumPatient.classList.toggle('is-empty', !full);
      }
    }

    function setPeriod(period) {
      periodTabs.forEach((tab) => {
        const active = tab.getAttribute('data-period') === period;
        tab.setAttribute('aria-selected', String(active));
      });
      if (slotsMorningEl) slotsMorningEl.hidden = period !== 'morning';
      if (slotsAfternoonEl) slotsAfternoonEl.hidden = period !== 'afternoon';
    }
    periodTabs.forEach((tab) => tab.addEventListener('click', () => setPeriod(tab.getAttribute('data-period'))));

    function renderTimePills() {
      const build = (container, slots) => {
        if (!container) return;
        container.innerHTML = '';
        slots.forEach((slot) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'slot-pill';
          btn.setAttribute('data-slot', slot);
          btn.setAttribute('aria-pressed', 'false');
          btn.setAttribute('dir', 'ltr');
          btn.textContent = slot;
          btn.addEventListener('click', () => {
            if (btn.disabled) return;
            timeEl.value = slot;
            document.querySelectorAll('.slot-pill').forEach((p) => {
              p.setAttribute('aria-pressed', String(p.getAttribute('data-slot') === slot));
            });
            showFieldError('appointment_time', '');
            updateSummary();
          });
          container.appendChild(btn);
        });
      };
      build(slotsMorningEl, MORNING_SLOTS);
      build(slotsAfternoonEl, AFTERNOON_SLOTS);
    }

    function refreshSlotAvailability() {
      const v = dateEl.value;
      const parsed = parseIsoDate(v);
      const now = getAlgiersNow();
      const closed = Boolean(parsed && isClosedDow(parsed.getUTCDay()));
      const isToday = v === serverToday;
      let morningAvail = 0;
      let afternoonAvail = 0;

      document.querySelectorAll('.slot-pill').forEach((pill) => {
        const slot = pill.getAttribute('data-slot');
        const [hh, mm] = slot.split(':').map(Number);
        const past = isToday && hh * 60 + mm <= now.minutesOfDay;
        const disabled = closed || past;
        pill.disabled = disabled;
        if (!disabled) {
          if (MORNING_SLOTS.includes(slot)) morningAvail += 1;
          else afternoonAvail += 1;
        } else if (timeEl.value === slot) {
          timeEl.value = '';
          pill.setAttribute('aria-pressed', 'false');
        }
      });

      if (hintTimeEl) {
        if (closed) hintTimeEl.textContent = `${WEEKDAYS[CLOSED_DAY]} ${BK.closedHintPrefix || 'مغلق'}`;
        else if (isToday && morningAvail === 0 && afternoonAvail === 0) hintTimeEl.textContent = BK.noSlotsToday || '';
        else hintTimeEl.textContent = `${HOURS_OPEN} – ${LAST_SLOT}`;
      }
      if (morningAvail === 0 && afternoonAvail > 0) setPeriod('afternoon');
      else if (morningAvail > 0 && AFTERNOON_SLOTS.length === 0) setPeriod('morning');
      updateSummary();
    }

    function renderQuickDays() {
      if (!quickDaysEl) return;
      const now = getAlgiersNow();
      const skipToday = isClosedDow(now.dayOfWeek) || now.minutesOfDay >= LAST_SLOT_MINUTES;
      const days = getNextOpenDays(serverToday, 6, skipToday);
      quickDaysEl.innerHTML = '';
      days.forEach((d) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'quick-day-pill';
        btn.setAttribute('data-iso', d.iso);
        btn.setAttribute('aria-pressed', String(dateEl.value === d.iso));
        const top = document.createElement('span');
        top.className = 'qd-day';
        top.textContent = d.isToday ? HR.today : d.isTomorrow ? HR.tomorrow : d.weekday;
        const bot = document.createElement('span');
        bot.className = 'qd-num';
        bot.setAttribute('dir', 'ltr');
        bot.textContent = formatNumericDate(d.iso).slice(0, 5);
        btn.appendChild(top);
        btn.appendChild(bot);
        btn.addEventListener('click', () => setSelectedDate(d.iso));
        quickDaysEl.appendChild(btn);
      });
    }

    function setSelectedDate(iso) {
      dateEl.value = iso || '';
      if (dateDisplayEl) dateDisplayEl.value = iso ? formatNumericDate(iso) : '';
      document.querySelectorAll('.quick-day-pill').forEach((p) => {
        p.setAttribute('aria-pressed', String(p.getAttribute('data-iso') === iso));
      });
      const dt = parseIsoDate(iso);
      if (hintDateEl) {
        if (dt && !isClosedDow(dt.getUTCDay())) {
          hintDateEl.textContent = formatLocalizedDate(iso);
          hintDateEl.hidden = false;
          showFieldError('appointment_date', '');
        } else if (dt && isClosedDow(dt.getUTCDay())) {
          hintDateEl.hidden = true;
          showFieldError('appointment_date', ERR.date_closed || '');
        } else {
          hintDateEl.hidden = true;
        }
      }
      refreshSlotAvailability();
    }

    if (dateDisplayEl) {
      dateDisplayEl.addEventListener('input', () => {
        const masked = maskNumericDate(dateDisplayEl.value);
        dateDisplayEl.value = masked;
        const iso = parseNumericDate(masked);
        if (iso) setSelectedDate(iso);
        else { dateEl.value = ''; if (hintDateEl) hintDateEl.hidden = true; updateSummary(); }
      });
    }
    if (dateEl) {
      dateEl.addEventListener('change', () => setSelectedDate(dateEl.value));
      dateEl.min = serverToday;
      dateEl.max = serverMaxDate;
    }

    document.querySelectorAll('[data-select-service]').forEach((link) => {
      link.addEventListener('click', () => {
        const svc = link.getAttribute('data-select-service');
        if (svc && allowedServices.includes(svc)) {
          serviceEl.value = svc;
          showFieldError('service', '');
          updateSummary();
        }
      });
    });

    serviceEl.addEventListener('change', () => { showFieldError('service', ''); updateSummary(); });
    firstNameEl.addEventListener('input', () => { showFieldError('first_name', ''); updateSummary(); });
    lastNameEl.addEventListener('input', () => { showFieldError('last_name', ''); updateSummary(); });
    phoneEl.addEventListener('input', () => showFieldError('phone', ''));
    noteEl.addEventListener('input', () => {
      if (noteCountEl) noteCountEl.textContent = `${noteEl.value.length} / 500`;
    });
    consentEl.addEventListener('change', () => showFieldError('consent', ''));
    challengeAnswerEl.addEventListener('input', () => showFieldError('challenge_answer', ''));

    function applyChallenge(data) {
      if (!data || !data.challenge) return;
      if (challengeQuestionEl) challengeQuestionEl.textContent = `${data.challenge.a} + ${data.challenge.b}`;
      if (challengeTokenEl) challengeTokenEl.value = data.challenge.token || '';
      if (challengeAnswerEl) challengeAnswerEl.value = '';
      if (data.today) serverToday = data.today;
      if (data.maxDate) serverMaxDate = data.maxDate;
      if (dateEl) { dateEl.min = serverToday; dateEl.max = serverMaxDate; }
    }

    async function loadChallenge() {
      if (document.body.classList.contains('is-preview')) {
        if (challengeQuestionEl) challengeQuestionEl.textContent = '2 + 3';
        return;
      }
      try {
        const res = await fetch('/api/challenge', { cache: 'no-store' });
        if (res.ok) applyChallenge(await res.json());
      } catch (_) { /* ignore */ }
    }
    if (refreshChallengeBtn) refreshChallengeBtn.addEventListener('click', loadChallenge);

    function validateForm() {
      clearAllErrors();
      let firstInvalid = null;
      const fail = (field, msg) => { showFieldError(field, msg); if (!firstInvalid) firstInvalid = field; };

      const firstName = firstNameEl.value.replace(/\s+/g, ' ').trim();
      const lastName = lastNameEl.value.replace(/\s+/g, ' ').trim();
      const phoneCheck = validatePhone(phoneEl.value);
      const service = serviceEl.value;
      const dateVal = dateEl.value;
      const timeVal = timeEl.value;
      const note = noteEl.value.trim();

      if (!service || !allowedServices.includes(service)) fail('service', ERR.service_req);
      const parsedDate = parseIsoDate(dateVal);
      if (!dateVal) fail('appointment_date', dateDisplayEl && dateDisplayEl.value.trim() ? ERR.date_inv : ERR.date_req);
      else if (!parsedDate) fail('appointment_date', ERR.date_inv);
      else if (dateVal < serverToday) fail('appointment_date', ERR.date_past);
      else if (dateVal > serverMaxDate) fail('appointment_date', ERR.date_max);
      else if (isClosedDow(parsedDate.getUTCDay())) fail('appointment_date', ERR.date_closed);

      if (!timeVal) fail('appointment_time', ERR.time_req);
      else if (parsedDate && dateVal === serverToday) {
        const now = getAlgiersNow();
        const [hh, mm] = timeVal.split(':').map(Number);
        if (hh * 60 + mm <= now.minutesOfDay) fail('appointment_time', ERR.time_past);
      }

      if (!firstName) fail('first_name', ERR.first_name_req);
      else if (!validateName(firstName)) fail('first_name', ERR.first_name_inv);
      if (!lastName) fail('last_name', ERR.last_name_req);
      else if (!validateName(lastName)) fail('last_name', ERR.last_name_inv);
      if (!phoneEl.value.trim()) fail('phone', ERR.phone_req);
      else if (!phoneCheck.valid) fail('phone', ERR.phone_inv);
      if (note.length > 500) fail('note', ERR.note_len);

      const ans = normalizeDigits(challengeAnswerEl.value).trim();
      if (!ans || !/^\d{1,3}$/.test(ans)) fail('challenge_answer', ERR.challenge_req);
      if (!consentEl.checked) fail('consent', ERR.consent_req);

      if (firstInvalid) {
        const el = firstInvalid === 'appointment_date' ? dateDisplayEl : $(firstInvalid);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          el.focus({ preventScroll: true });
        }
        return null;
      }

      return {
        first_name: firstName,
        last_name: lastName,
        phone: phoneCheck.normalized,
        phone_formatted: phoneCheck.formatted,
        service,
        appointment_date: dateVal,
        appointment_time: timeVal,
        note,
      };
    }

    function buildWhatsAppMessage(v) {
      const numDate = formatNumericDate(v.appointment_date);
      const lines = [
        `${BK.waGreeting || 'السلام عليكم، أرغب في حجز موعد لدى'} ${CLINIC_NAME}:`,
        `- ${BK.firstName || 'الاسم'}: ${v.first_name} ${v.last_name}`,
        `- ${BK.phone || 'الهاتف'}: \u2066${v.phone_formatted}\u2069`,
        `- ${BK.service || 'الخدمة'}: ${getServiceDisplay(v.service)}`,
        `- ${BK.date || 'اليوم'}: ${formatLocalizedDate(v.appointment_date)}${numDate ? ` (${numDate})` : ''}`,
        `- ${BK.time || 'الوقت'}: ${v.appointment_time}`,
      ];
      if (v.note) lines.push(`- ${BK.note || 'ملاحظة'}: ${v.note}`);
      return lines.join('\n');
    }

    if (copyWaBtn) {
      let timer = null;
      copyWaBtn.addEventListener('click', async () => {
        if (!lastWhatsAppText) return;
        await copyTextToClipboard(lastWhatsAppText);
        copyWaBtn.textContent = BK.copiedWa || 'تم نسخ الرسالة ✓';
        clearTimeout(timer);
        timer = setTimeout(() => { copyWaBtn.textContent = BK.copyWa || 'نسخ رسالة واتساب'; }, 2200);
      });
    }

    function downloadIcs(summary) {
      if (!summary) return;
      const dateCompact = summary.appointment_date.replace(/-/g, '');
      const [hh, mm] = summary.appointment_time.split(':').map(Number);
      const startCompact = `${String(hh).padStart(2, '0')}${String(mm).padStart(2, '0')}00`;
      const endTotal = hh * 60 + mm + 30;
      const endCompact = `${String(Math.floor(endTotal / 60)).padStart(2, '0')}${String(endTotal % 60).padStart(2, '0')}00`;
      const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
      const ics = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//Dental Clinic//CMS',
        'BEGIN:VEVENT',
        `UID:appt-${dateCompact}-${startCompact}@clinic`,
        `DTSTAMP:${stamp}`,
        `DTSTART;TZID=Africa/Algiers:${dateCompact}T${startCompact}`,
        `DTEND;TZID=Africa/Algiers:${dateCompact}T${endCompact}`,
        `SUMMARY:${getServiceDisplay(summary.service)} - ${CLINIC_NAME}`,
        `LOCATION:${CLINIC_NAME} - ${LOCATION}`,
        `DESCRIPTION:${PHONE_DISPLAY}`,
        'END:VEVENT',
        'END:VCALENDAR',
      ].join('\r\n');
      const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `appointment-${summary.appointment_date}.ics`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    if (downloadIcsBtn) downloadIcsBtn.addEventListener('click', () => downloadIcs(lastSavedBooking));

    async function submitBooking(mode) {
      if (isSubmitting) return;
      if (document.body.classList.contains('is-preview')) {
        const msg = LANG === 'ar'
          ? 'الإرسال معطّل في وضع المعاينة. جرّب الحجز من الموقع المباشر بعد النشر.'
          : LANG === 'fr'
            ? 'Envoi désactivé en mode aperçu.'
            : 'Submission is disabled in preview mode.';
        if (errorBanner) { errorBanner.textContent = msg; errorBanner.hidden = false; errorBanner.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
        return;
      }
      const values = validateForm();
      if (!values) return;

      isSubmitting = true;
      const activeBtn = mode === 'whatsapp' ? whatsappBtn : callbackBtn;
      const lbl = activeBtn ? activeBtn.querySelector('.btn-label') : null;
      const origLbl = lbl ? lbl.textContent : '';
      if (whatsappBtn) whatsappBtn.disabled = true;
      if (callbackBtn) callbackBtn.disabled = true;
      if (lbl) lbl.textContent = BK.sending || 'جارٍ الحفظ...';

      try {
        const res = await fetch('/api/appointments', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...values,
            lang: LANG,
            consent: true,
            website: $('website')?.value || '',
            challenge_token: challengeTokenEl.value,
            challenge_answer: normalizeDigits(challengeAnswerEl.value).trim(),
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (data.challenge) applyChallenge(data);

        if (!res.ok) {
          if (data.errors) Object.entries(data.errors).forEach(([k, v]) => showFieldError(k, v));
          if (errorBanner) {
            errorBanner.textContent = data.error || ERR.review;
            errorBanner.hidden = false;
            errorBanner.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
          return;
        }

        lastSavedBooking = values;
        lastWhatsAppText = buildWhatsAppMessage(values);
        const waUrl = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(lastWhatsAppText)}`;

        if (successMsgEl) successMsgEl.textContent = data.message || RT.confirmationMsg;
        if (successWaHintEl) successWaHintEl.hidden = mode !== 'whatsapp';
        if (successWaLinkEl) {
          successWaLinkEl.href = waUrl;
          const sLbl = successWaLinkEl.querySelector('.btn-label');
          if (sLbl) sLbl.textContent = mode === 'whatsapp' ? (BK.openWa || 'افتح واتساب') : (BK.sendWaAfter || 'واتساب');
        }
        if (successSummaryEl) {
          successSummaryEl.innerHTML = '';
          [
            [BK.service, getServiceDisplay(values.service)],
            [BK.date, `${formatLocalizedDate(values.appointment_date)} (${formatNumericDate(values.appointment_date)})`],
            [BK.time, values.appointment_time],
            [BK.summaryPatient, `${values.first_name} ${values.last_name}`],
          ].forEach(([k, v]) => {
            const dt = document.createElement('dt');
            dt.textContent = k;
            const dd = document.createElement('dd');
            dd.textContent = v;
            successSummaryEl.appendChild(dt);
            successSummaryEl.appendChild(dd);
          });
        }

        form.hidden = true;
        if (successBox) successBox.hidden = false;
        if (bookingStudioEl) bookingStudioEl.classList.add('is-submitted');
        successBox.scrollIntoView({ behavior: 'smooth', block: 'center' });

        if (mode === 'whatsapp') {
          try { window.open(waUrl, '_blank', 'noopener,noreferrer'); } catch (_) { /* fallback link shown */ }
        }
      } catch (_) {
        if (errorBanner) {
          errorBanner.textContent = ERR.network || 'خطأ في الاتصال بالخادم.';
          errorBanner.hidden = false;
        }
      } finally {
        isSubmitting = false;
        if (whatsappBtn) whatsappBtn.disabled = false;
        if (callbackBtn) callbackBtn.disabled = false;
        if (lbl) lbl.textContent = origLbl;
      }
    }

    if (whatsappBtn) whatsappBtn.addEventListener('click', () => submitBooking('whatsapp'));
    form.addEventListener('submit', (e) => { e.preventDefault(); submitBooking('callback'); });

    if (newBookingBtn) {
      newBookingBtn.addEventListener('click', () => {
        clearAllErrors();
        form.reset();
        if (noteCountEl) noteCountEl.textContent = '0 / 500';
        if (successBox) successBox.hidden = true;
        form.hidden = false;
        if (bookingStudioEl) bookingStudioEl.classList.remove('is-submitted');
        const now = getAlgiersNow();
        const [first] = getNextOpenDays(serverToday, 1, isClosedDow(now.dayOfWeek) || now.minutesOfDay >= LAST_SLOT_MINUTES);
        if (first) setSelectedDate(first.iso);
        updateSummary();
      });
    }

    renderTimePills();
    renderQuickDays();
    const nowInit = getAlgiersNow();
    const [firstOpen] = getNextOpenDays(serverToday, 1, isClosedDow(nowInit.dayOfWeek) || nowInit.minutesOfDay >= LAST_SLOT_MINUTES);
    if (firstOpen) setSelectedDate(firstOpen.iso);
    if (dateDisplayEl && firstOpen) dateDisplayEl.placeholder = formatNumericDate(firstOpen.iso);
    updateSummary();
    loadChallenge();
  }

  // 8. Expandable Edge Booking Tab
  const stickyDock = $('sticky-dock');
  const edgeTab = $('edge-tab');
  const dockToggle = $('dock-toggle');
  const dockMenu = $('dock-menu');
  const bookingSection = $('booking');
  const bookingCard = form ? form.closest('.booking-card') : null;
  const dockLinks = dockMenu ? Array.from(dockMenu.querySelectorAll('a')) : [];

  function setDockOpen(open) {
    if (!edgeTab || !dockToggle || !dockMenu) return;
    edgeTab.classList.toggle('is-open', open);
    dockToggle.setAttribute('aria-expanded', String(open));
    dockMenu.setAttribute('aria-hidden', String(!open));
    dockLinks.forEach((a) => { a.tabIndex = open ? 0 : -1; });
  }

  if (dockToggle) {
    dockToggle.addEventListener('click', (e) => {
      e.stopPropagation();
      setDockOpen(dockToggle.getAttribute('aria-expanded') !== 'true');
    });
  }

  dockLinks.forEach((link) => {
    link.addEventListener('click', (e) => {
      setDockOpen(false);
      if (bookingSection && form) {
        e.preventDefault();
        if (successBox && !successBox.hidden) {
          successBox.hidden = true;
          form.hidden = false;
        }
        bookingSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
        const pulse = (el) => {
          if (!el) return;
          el.classList.remove('is-highlighted');
          void el.offsetWidth;
          el.classList.add('is-highlighted');
          setTimeout(() => el.classList.remove('is-highlighted'), 1200);
        };
        pulse(bookingCard);
      }
    });
  });

  document.addEventListener('click', (e) => {
    if (edgeTab && edgeTab.classList.contains('is-open') && !edgeTab.contains(e.target)) setDockOpen(false);
  });

  if (stickyDock && bookingSection && 'IntersectionObserver' in window) {
    const dockObs = new IntersectionObserver(
      (entries) => {
        const hide = Boolean(entries[0] && entries[0].isIntersecting);
        if (hide) setDockOpen(false);
        stickyDock.classList.toggle('is-hidden', hide);
        stickyDock.setAttribute('aria-hidden', String(hide));
        if (dockToggle) dockToggle.tabIndex = hide ? -1 : 0;
      },
      { threshold: 0.22 }
    );
    dockObs.observe(bookingSection);
  }
})();
