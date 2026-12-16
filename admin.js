'use strict';

(function () {
  const SESSION_KEY = 'clinic_admin_session_token';
  const STATUS_LABELS = { new: 'جديد', confirmed: 'مؤكد', no_answer: 'لم يرد', cancelled: 'ملغى' };
  const TAB_TITLES = {
    overview: 'الرئيسية',
    appointments: 'المواعيد',
    content: 'تعديل الموقع',
    media: 'الصور والفيديو',
    settings: 'المظهر والإعدادات',
  };

  function $(id) { return document.getElementById(id); }

  const state = {
    authenticated: false,
    user: null,
    csrfToken: '',
    sessionToken: '',
    driver: 'sqlite',
    authMode: 'local',
    appMode: 'both',
    publicSiteUrl: '',
    needsSetup: false,
    smtpConfigured: false,
    smtpAwaitingPassword: false,
    notifyEmail: '',
    activeTab: 'overview',
    activeSubtab: 'info',
    apptStatus: 'all',
    apptSearch: '',
    apptDate: '',
    apptSort: 'date_asc',
    appointments: [],
  };

  try {
    state.sessionToken = sessionStorage.getItem(SESSION_KEY) || '';
  } catch (_) { state.sessionToken = ''; }

  function saveSessionToken(tok) {
    state.sessionToken = tok || '';
    try {
      if (tok) sessionStorage.setItem(SESSION_KEY, tok);
      else sessionStorage.removeItem(SESSION_KEY);
    } catch (_) { /* ignore */ }
  }

  let toastTimer = null;
  function showToast(msg, isError = false) {
    const el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.toggle('is-error', Boolean(isError));
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 3200);
  }

  function openModal(id) {
    const el = $(id);
    if (el) el.hidden = false;
  }
  function closeModal(id) {
    const el = $(id);
    if (el) el.hidden = true;
    if (id === 'preview-modal') {
      const f = $('preview-iframe');
      if (f) f.src = 'about:blank';
    }
  }

  let pendingConfirmFn = null;
  function askConfirm(title, desc, okLabel, onOk) {
    $('confirm-title').textContent = title;
    $('confirm-desc').textContent = desc;
    $('confirm-ok-btn').textContent = okLabel || 'تأكيد';
    pendingConfirmFn = onOk;
    openModal('confirm-modal');
  }
  $('confirm-ok-btn').addEventListener('click', async () => {
    const fn = pendingConfirmFn;
    pendingConfirmFn = null;
    closeModal('confirm-modal');
    if (fn) await fn();
  });

  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(btn.getAttribute('data-close-modal')));
  });
  document.querySelectorAll('.modal-backdrop').forEach((bd) => {
    bd.addEventListener('click', (e) => { if (e.target === bd) closeModal(bd.id); });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      document.querySelectorAll('.modal-backdrop:not([hidden])').forEach((m) => closeModal(m.id));
    }
  });

  async function apiFetch(url, options = {}) {
    const method = (options.method || 'GET').toUpperCase();
    const headers = new Headers(options.headers || {});
    if (options.body && typeof options.body === 'object' && !(options.body instanceof FormData) && !(options.body instanceof Blob)) {
      headers.set('Content-Type', 'application/json');
      options = { ...options, body: JSON.stringify(options.body) };
    }
    if (state.sessionToken) {
      headers.set('Authorization', `Bearer ${state.sessionToken}`);
      headers.set('X-Clinic-Session', state.sessionToken);
    }
    if (method !== 'GET' && method !== 'HEAD' && state.csrfToken) {
      headers.set('X-CSRF-Token', state.csrfToken);
    }
    const res = await fetch(url, { ...options, method, headers, credentials: 'same-origin', cache: 'no-store' });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && url !== '/api/admin/login' && url !== '/api/admin/me') {
      showLogin();
      throw new Error('انتهت الجلسة، يرجى تسجيل الدخول مجدداً.');
    }
    if (!res.ok) {
      const err = new Error(data.error || 'حدث خطأ أثناء تنفيذ العملية.');
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  function formatNumericDate(iso) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || '')) return iso || '';
    const [y, m, d] = iso.split('-');
    return `${d}/${m}/${y}`;
  }

  function maskNumericDate(raw) {
    const digits = String(raw || '').replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/\D/g, '').slice(0, 8);
    if (digits.length <= 2) return digits;
    if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
    return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
  }

  function parseNumericDate(raw) {
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(raw || '').trim());
    return m ? `${m[3]}-${m[2]}-${m[1]}` : '';
  }

  function getTodayAlgiers() {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Algiers', year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(new Date());
    const map = {};
    parts.forEach((p) => { if (p.type !== 'literal') map[p.type] = p.value; });
    return `${map.year}-${map.month}-${map.day}`;
  }

  function showLogin() {
    state.authenticated = false;
    state.csrfToken = '';
    saveSessionToken('');
    $('dashboard-view').hidden = true;
    $('login-view').hidden = false;
  }

  function updateDriverUi() {
    const pill = $('driver-pill');
    const desc = $('settings-driver-desc');
    if (state.driver === 'supabase') {
      if (pill) { pill.textContent = 'Supabase متصل'; pill.classList.remove('is-local'); }
      if (desc) desc.textContent = 'الموقع متصل حالياً بقاعدة البيانات السحابية Supabase.';
    } else {
      if (pill) { pill.textContent = 'محلي'; pill.classList.add('is-local'); }
      if (desc) desc.textContent = 'تُحفظ البيانات محلياً (SQLite). عند إضافة مفاتيح Supabase في الاستضافة ينتقل تلقائياً إليها.';
    }
  }

  function showDashboard(payload) {
    state.authenticated = true;
    state.user = payload.user;
    state.csrfToken = payload.csrfToken || '';
    state.driver = payload.driver || 'sqlite';
    state.authMode = payload.authMode || 'local';
    state.smtpConfigured = Boolean(payload.smtpConfigured);
    state.smtpAwaitingPassword = Boolean(payload.smtpAwaitingPassword);
    state.notifyEmail = payload.notifyEmail || '';
    if (payload.sessionToken) saveSessionToken(payload.sessionToken);

    $('admin-user-label').textContent = state.user?.username || 'المدير';
    updateDriverUi();

    const banner = $('smtp-banner');
    const msg = $('smtp-banner-msg');
    if (!state.smtpConfigured && banner && msg) {
      msg.textContent = state.smtpAwaitingPassword
        ? `تنبيهات البريد جاهزة على \u2066${state.notifyEmail}\u2069 بانتظار إضافة كلمة مرور التطبيق (SMTP_PASS).`
        : 'تنبيهات البريد تُحفظ حالياً داخل سجل التنبيهات فقط.';
      banner.hidden = false;
    } else if (banner) {
      banner.hidden = true;
    }

    $('login-view').hidden = true;
    $('dashboard-view').hidden = false;

    if (window.ClinicCMS && typeof window.ClinicCMS.init === 'function') {
      window.ClinicCMS.init();
    }
    switchTab('overview');
  }

  const dismissBtn = $('banner-dismiss');
  if (dismissBtn) dismissBtn.addEventListener('click', () => { $('smtp-banner').hidden = true; });

  // Sidebar & Navigation
  const sidebar = $('cms-sidebar');
  const sbBackdrop = $('sidebar-backdrop');
  function setSidebarOpen(open) {
    sidebar.classList.toggle('is-open', open);
    sbBackdrop.hidden = !open;
  }
  $('sidebar-open').addEventListener('click', () => setSidebarOpen(true));
  $('sidebar-close').addEventListener('click', () => setSidebarOpen(false));
  sbBackdrop.addEventListener('click', () => setSidebarOpen(false));

  function switchSubtab(sub) {
    const allowed = ['info', 'services', 'texts'];
    state.activeSubtab = allowed.includes(sub) ? sub : 'info';
    document.querySelectorAll('.subtab[data-subtab]').forEach((b) => {
      b.classList.toggle('is-active', b.getAttribute('data-subtab') === state.activeSubtab);
    });
    document.querySelectorAll('.subpanel[data-subpanel]').forEach((p) => {
      p.hidden = p.getAttribute('data-subpanel') !== state.activeSubtab;
    });
    if (window.ClinicCMS && typeof window.ClinicCMS.onTab === 'function') {
      window.ClinicCMS.onTab(state.activeSubtab);
    }
  }

  function switchTab(tab, sub) {
    if (!TAB_TITLES[tab]) tab = 'overview';
    state.activeTab = tab;
    $('view-title').textContent = TAB_TITLES[tab];
    document.querySelectorAll('.sb-link[data-tab]').forEach((b) => {
      b.classList.toggle('is-active', b.getAttribute('data-tab') === tab);
    });
    document.querySelectorAll('.view[data-view]').forEach((sec) => {
      sec.hidden = sec.getAttribute('data-view') !== tab;
    });
    setSidebarOpen(false);

    if (tab === 'overview') loadOverview();
    else if (tab === 'appointments') loadAppointments();
    else if (tab === 'content') switchSubtab(sub || state.activeSubtab || 'info');
    else if (window.ClinicCMS && typeof window.ClinicCMS.onTab === 'function') {
      window.ClinicCMS.onTab(tab);
    }
  }

  document.querySelectorAll('.sb-link[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.getAttribute('data-tab')));
  });
  document.querySelectorAll('.subtab[data-subtab]').forEach((btn) => {
    btn.addEventListener('click', () => switchSubtab(btn.getAttribute('data-subtab')));
  });
  document.querySelectorAll('[data-goto]').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.getAttribute('data-goto')));
  });

  // Login / First-Run Setup
  $('toggle-pass').addEventListener('click', () => {
    const inp = $('password');
    const show = inp.type === 'password';
    inp.type = show ? 'text' : 'password';
    $('toggle-pass').textContent = show ? 'إخفاء' : 'إظهار';
  });

  function applyLoginModeUi() {
    if (state.needsSetup) {
      $('login-title').textContent = 'إنشاء حساب المدير';
      $('login-subtitle').textContent = 'لأول مرة فقط — اختر اسم مستخدم وكلمة مرور قوية (8 أحرف على الأقل)';
      $('username-label').textContent = 'اسم المستخدم';
      $('username').type = 'text';
      $('username').placeholder = '';
      $('password').autocomplete = 'new-password';
      $('setup-confirm-wrap').hidden = false;
      $('setup-password-confirm').required = true;
      $('login-submit').textContent = 'إنشاء الحساب والدخول';
    } else {
      $('login-title').textContent = 'لوحة التحكم';
      $('login-subtitle').textContent = 'أدخل بياناتك لإدارة العيادة والموقع';
      if (state.authMode === 'supabase') {
        $('username-label').textContent = 'البريد الإلكتروني';
        $('username').type = 'email';
        $('username').placeholder = 'email@example.com';
      } else {
        $('username-label').textContent = 'اسم المستخدم';
        $('username').type = 'text';
        $('username').placeholder = '';
      }
      $('password').autocomplete = 'current-password';
      $('setup-confirm-wrap').hidden = true;
      $('setup-password-confirm').required = false;
      $('setup-password-confirm').value = '';
      $('login-submit').textContent = 'دخول';
    }
  }

  $('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = $('login-error');
    const btn = $('login-submit');
    errEl.hidden = true;
    const username = $('username').value.trim();
    const password = $('password').value;
    if (state.needsSetup && password !== $('setup-password-confirm').value) {
      errEl.textContent = 'كلمتا المرور غير متطابقتين.';
      errEl.hidden = false;
      return;
    }
    btn.disabled = true;
    btn.textContent = state.needsSetup ? 'جارٍ الإنشاء...' : 'جارٍ الدخول...';
    try {
      const endpoint = state.needsSetup ? '/api/admin/setup' : '/api/admin/login';
      const data = await apiFetch(endpoint, { method: 'POST', body: { username, password } });
      $('password').value = '';
      $('setup-password-confirm').value = '';
      state.needsSetup = false;
      applyLoginModeUi();
      showDashboard(data);
    } catch (err) {
      errEl.textContent = err.message;
      errEl.hidden = false;
    } finally {
      btn.disabled = false;
      btn.textContent = state.needsSetup ? 'إنشاء الحساب والدخول' : 'دخول';
    }
  });

  $('btn-logout').addEventListener('click', async () => {
    try { await apiFetch('/api/admin/logout', { method: 'POST' }); } catch (_) { /* ignore */ }
    showLogin();
    showToast('تم تسجيل الخروج.');
  });

  // Overview
  function updateNewBadge(count) {
    const b = $('sb-new-appts');
    if (!b) return;
    b.textContent = count;
    b.hidden = !count || count <= 0;
  }

  async function loadOverview() {
    try {
      const data = await apiFetch('/api/admin/cms/overview');
      const s = data.stats;
      $('ov-total-views').textContent = s.totalViews;
      $('ov-today-views').textContent = s.todayViews;
      $('ov-new-appts').textContent = s.apptCounts.new;
      $('ov-today-appts').textContent = s.todayAppts;
      $('ov-confirmed-appts').textContent = s.apptCounts.confirmed;
      $('ov-all-appts').textContent = s.apptCounts.all;
      $('ov-summary-counts').textContent = `${s.servicesCount} خدمات · ${s.mediaCount} صور`;
      updateNewBadge(s.apptCounts.new);
      renderOverviewChart(s.series || []);
      renderRecentAppointments(s.recentAppointments || []);
    } catch (err) {
      showToast(err.message, true);
    }
  }

  function renderOverviewChart(series) {
    const wrap = $('ov-chart');
    wrap.innerHTML = '';
    const W = 520, H = 160, padL = 20, padR = 20, padT = 22, padB = 26;
    const maxV = Math.max(1, ...series.map((d) => d.views));
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('class', 'chart-svg');

    for (let g = 0; g <= 2; g++) {
      const y = padT + ((H - padT - padB) * g) / 2;
      const line = document.createElementNS(ns, 'line');
      line.setAttribute('x1', padL); line.setAttribute('x2', W - padR);
      line.setAttribute('y1', y); line.setAttribute('y2', y);
      line.setAttribute('class', 'chart-grid');
      svg.appendChild(line);
    }

    const colW = (W - padL - padR) / Math.max(1, series.length);
    series.forEach((d, i) => {
      const bw = Math.min(36, colW * 0.54);
      const bh = Math.max(4, Math.round((d.views / maxV) * (H - padT - padB)));
      const x = padL + i * colW + (colW - bw) / 2;
      const y = H - padB - bh;
      const rect = document.createElementNS(ns, 'rect');
      rect.setAttribute('x', x); rect.setAttribute('y', y);
      rect.setAttribute('width', bw); rect.setAttribute('height', bh);
      rect.setAttribute('rx', '6'); rect.setAttribute('class', 'chart-bar');
      svg.appendChild(rect);

      const num = document.createElementNS(ns, 'text');
      num.setAttribute('x', x + bw / 2); num.setAttribute('y', y - 5);
      num.setAttribute('text-anchor', 'middle'); num.setAttribute('class', 'chart-num');
      num.textContent = String(d.views);
      svg.appendChild(num);

      const lbl = document.createElementNS(ns, 'text');
      lbl.setAttribute('x', x + bw / 2); lbl.setAttribute('y', H - 8);
      lbl.setAttribute('text-anchor', 'middle'); lbl.setAttribute('class', 'chart-lbl');
      lbl.textContent = formatNumericDate(d.date).slice(0, 5);
      svg.appendChild(lbl);
    });
    wrap.appendChild(svg);
  }

  function renderRecentAppointments(rows) {
    const wrap = $('ov-recent');
    wrap.innerHTML = '';
    if (!rows.length) {
      const p = document.createElement('p');
      p.className = 'muted-sm';
      p.textContent = 'لا توجد طلبات مواعيد بعد.';
      wrap.appendChild(p);
      return;
    }
    const list = document.createElement('div');
    list.className = 'row-list';
    rows.forEach((r) => {
      const item = document.createElement('div');
      item.className = 'row-item';
      const txt = document.createElement('div');
      txt.className = 'row-text';
      const st = document.createElement('strong');
      st.textContent = `${r.first_name} ${r.last_name} — ${r.service}`;
      const sub = document.createElement('span');
      sub.textContent = `${formatNumericDate(r.appointment_date)} · ${r.appointment_time} · \u2066${r.phone_formatted || r.phone}\u2069`;
      txt.append(st, sub);
      const pill = document.createElement('span');
      pill.className = `tag ${r.status === 'confirmed' ? 'tag-green' : r.status === 'new' ? 'tag-blue' : 'tag-amber'}`;
      pill.textContent = STATUS_LABELS[r.status] || r.status;
      item.append(txt, pill);
      list.appendChild(item);
    });
    wrap.appendChild(list);
  }

  // Appointments
  async function loadAppointments() {
    $('loading-state').hidden = false;
    $('empty-state').hidden = true;
    $('table-wrap').hidden = true;
    $('appointments-cards').hidden = true;
    $('dash-error').hidden = true;

    try {
      const qs = new URLSearchParams({
        status: state.apptStatus,
        q: state.apptSearch,
        date: state.apptDate,
        sort: state.apptSort,
      });
      const data = await apiFetch(`/api/admin/appointments?${qs.toString()}`);
      state.appointments = data.appointments || [];
      const c = data.counts || { all: 0, new: 0, confirmed: 0, no_answer: 0, cancelled: 0 };
      ['all', 'new', 'confirmed', 'no_answer', 'cancelled'].forEach((k) => {
        const el = $(`count-${k}`);
        if (el) el.textContent = c[k] || 0;
      });
      updateNewBadge(c.new || 0);

      if (!state.appointments.length) {
        $('empty-state').hidden = false;
      } else {
        renderAppointmentsTable(state.appointments);
        renderAppointmentsCards(state.appointments);
        $('table-wrap').hidden = false;
        $('appointments-cards').hidden = false;
      }
    } catch (err) {
      $('dash-error').textContent = err.message;
      $('dash-error').hidden = false;
    } finally {
      $('loading-state').hidden = true;
    }
  }

  function makeStatusSelect(row) {
    const sel = document.createElement('select');
    sel.className = `status-select status-${row.status}`;
    Object.entries(STATUS_LABELS).forEach(([val, lbl]) => {
      const opt = document.createElement('option');
      opt.value = val; opt.textContent = lbl; opt.selected = row.status === val;
      sel.appendChild(opt);
    });
    sel.addEventListener('change', async () => {
      const prev = row.status;
      try {
        await apiFetch(`/api/admin/appointments/${row.id}`, { method: 'PATCH', body: { status: sel.value } });
        row.status = sel.value;
        sel.className = `status-select status-${row.status}`;
        showToast('تم تحديث الحالة.');
        loadAppointments();
      } catch (err) { sel.value = prev; showToast(err.message, true); }
    });
    return sel;
  }

  function waUrlFor(r) {
    const digits = String(r.phone || '').replace(/\D/g, '');
    const waNum = digits.startsWith('0') ? `213${digits.slice(1)}` : digits;
    if (!waNum) return '';
    return `https://wa.me/${waNum}?text=${encodeURIComponent(`مرحباً ${r.first_name}، بخصوص طلب موعدك يوم ${formatNumericDate(r.appointment_date)} الساعة ${r.appointment_time}.`)}`;
  }

  function renderAppointmentsTable(rows) {
    const tbody = $('appointments-tbody');
    tbody.innerHTML = '';
    rows.forEach((r) => {
      const tr = document.createElement('tr');

      const tdDate = document.createElement('td');
      const dSt = document.createElement('strong'); dSt.dir = 'ltr'; dSt.textContent = formatNumericDate(r.appointment_date);
      const tDiv = document.createElement('div'); tDiv.dir = 'ltr'; tDiv.className = 'muted-sm'; tDiv.textContent = r.appointment_time;
      tdDate.append(dSt, tDiv);

      const tdPat = document.createElement('td');
      const nSt = document.createElement('strong'); nSt.textContent = `${r.first_name} ${r.last_name}`;
      const pLink = document.createElement('a'); pLink.href = `tel:${r.phone}`; pLink.dir = 'ltr'; pLink.className = 'muted-sm'; pLink.textContent = r.phone_formatted || r.phone;
      tdPat.append(nSt, document.createElement('br'), pLink);

      const tdSvc = document.createElement('td'); tdSvc.textContent = r.service;
      const tdNote = document.createElement('td'); tdNote.textContent = r.note || '—';
      const tdSt = document.createElement('td'); tdSt.appendChild(makeStatusSelect(r));

      const tdAct = document.createElement('td');
      const act = document.createElement('div'); act.className = 'row-actions';
      const waHref = waUrlFor(r);
      if (waHref) {
        const wa = document.createElement('a');
        wa.href = waHref; wa.target = '_blank'; wa.rel = 'noopener noreferrer';
        wa.className = 'btn btn-ghost btn-xs'; wa.textContent = 'واتساب';
        act.appendChild(wa);
      }
      const del = document.createElement('button');
      del.type = 'button'; del.className = 'btn btn-danger-ghost btn-xs'; del.textContent = 'حذف';
      del.addEventListener('click', () => {
        askConfirm('حذف الطلب', `هل تريد حذف طلب ${r.first_name} ${r.last_name}؟`, 'حذف', async () => {
          try { await apiFetch(`/api/admin/appointments/${r.id}`, { method: 'DELETE' }); showToast('تم الحذف.'); loadAppointments(); }
          catch (err) { showToast(err.message, true); }
        });
      });
      act.appendChild(del);
      tdAct.appendChild(act);

      tr.append(tdDate, tdPat, tdSvc, tdNote, tdSt, tdAct);
      tbody.appendChild(tr);
    });
  }

  function renderAppointmentsCards(rows) {
    const wrap = $('appointments-cards');
    wrap.innerHTML = '';
    rows.forEach((r) => {
      const card = document.createElement('div'); card.className = 'appt-card';
      const top = document.createElement('strong'); top.textContent = `${r.first_name} ${r.last_name} — ${r.service}`;
      const meta = document.createElement('span'); meta.className = 'muted-sm';
      meta.textContent = `${formatNumericDate(r.appointment_date)} · ${r.appointment_time} · \u2066${r.phone_formatted || r.phone}\u2069`;
      const row = document.createElement('div'); row.className = 'row-actions';
      row.appendChild(makeStatusSelect(r));
      const waHref = waUrlFor(r);
      if (waHref) {
        const wa = document.createElement('a');
        wa.href = waHref; wa.target = '_blank'; wa.rel = 'noopener noreferrer';
        wa.className = 'btn btn-ghost btn-xs'; wa.textContent = 'واتساب';
        row.appendChild(wa);
      }
      const del = document.createElement('button');
      del.type = 'button'; del.className = 'btn btn-danger-ghost btn-xs'; del.textContent = 'حذف';
      del.addEventListener('click', () => {
        askConfirm('حذف الطلب', `حذف طلب ${r.first_name} ${r.last_name}؟`, 'حذف', async () => {
          try { await apiFetch(`/api/admin/appointments/${r.id}`, { method: 'DELETE' }); showToast('تم الحذف.'); loadAppointments(); }
          catch (err) { showToast(err.message, true); }
        });
      });
      row.appendChild(del);
      card.append(top, meta, row);
      wrap.appendChild(card);
    });
  }

  document.querySelectorAll('[data-status-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.apptStatus = btn.getAttribute('data-status-filter');
      document.querySelectorAll('[data-status-filter]').forEach((b) => b.classList.toggle('is-active', b === btn));
      loadAppointments();
    });
  });

  let searchTimer = null;
  $('filter-search').addEventListener('input', (e) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { state.apptSearch = e.target.value.trim(); loadAppointments(); }, 250);
  });
  $('filter-sort').addEventListener('change', (e) => { state.apptSort = e.target.value; loadAppointments(); });
  $('btn-refresh').addEventListener('click', loadAppointments);

  function setFilterDate(iso) {
    state.apptDate = iso || '';
    $('filter-date').value = iso || '';
    $('filter-date-display').value = iso ? formatNumericDate(iso) : '';
    $('btn-clear-date').hidden = !iso;
    $('btn-today-filter').setAttribute('aria-pressed', String(iso === getTodayAlgiers()));
    $('btn-today-filter').classList.toggle('is-active', iso === getTodayAlgiers());
    loadAppointments();
  }
  $('filter-date').addEventListener('change', (e) => setFilterDate(e.target.value));
  $('filter-date-display').addEventListener('input', (e) => {
    const m = maskNumericDate(e.target.value);
    e.target.value = m;
    const iso = parseNumericDate(m);
    if (iso) setFilterDate(iso);
    else if (!m) setFilterDate('');
  });
  $('btn-today-filter').addEventListener('click', () => {
    const today = getTodayAlgiers();
    setFilterDate(state.apptDate === today ? '' : today);
  });
  $('btn-clear-date').addEventListener('click', () => setFilterDate(''));

  $('btn-export-csv').addEventListener('click', () => {
    if (!state.appointments.length) return showToast('لا توجد بيانات للتصدير.', true);
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [
      ['التاريخ', 'الوقت', 'الاسم', 'اللقب', 'الهاتف', 'الخدمة', 'الحالة', 'الملاحظة'].map(esc).join(','),
      ...state.appointments.map((r) => [
        formatNumericDate(r.appointment_date), r.appointment_time, r.first_name, r.last_name,
        r.phone, r.service, STATUS_LABELS[r.status] || r.status, r.note || '',
      ].map(esc).join(',')),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `appointments-${getTodayAlgiers()}.csv`;
    a.click();
    showToast('تم تحميل ملف المواعيد.');
  });

  // Email Logs
  async function openEmailLogs() {
    openModal('email-logs-modal');
    const body = $('email-logs-body');
    body.textContent = 'جارٍ التحميل...';
    try {
      const data = await apiFetch('/api/admin/email-logs');
      $('email-logs-status').textContent = data.smtpConfigured
        ? `الإرسال مفعّل إلى \u2066${data.notifyEmail}\u2069`
        : `وضع المعاينة — البريد: \u2066${data.notifyEmail}\u2069`;
      body.innerHTML = '';
      if (!data.logs.length) { body.textContent = 'لا توجد تنبيهات بعد.'; return; }
      data.logs.forEach((l) => {
        const div = document.createElement('div'); div.className = 'log-item';
        const h = document.createElement('strong'); h.textContent = `${l.subject} (${l.status})`;
        const pre = document.createElement('pre'); pre.className = 'log-pre'; pre.textContent = l.body_text;
        div.append(h, pre);
        body.appendChild(div);
      });
    } catch (err) { body.textContent = err.message; }
  }
  [$('btn-email-logs'), $('banner-open-logs'), $('btn-settings-logs')].forEach((b) => {
    if (b) b.addEventListener('click', openEmailLogs);
  });

  // Change Password
  $('password-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = $('password-error');
    errEl.hidden = true;
    const cur = $('current_password').value;
    const nw = $('new_password').value;
    const cf = $('confirm_password').value;
    if (nw !== cf) { errEl.textContent = 'كلمتا المرور غير متطابقتين.'; errEl.hidden = false; return; }
    try {
      await apiFetch('/api/admin/change-password', { method: 'POST', body: { current_password: cur, new_password: nw } });
      $('password-form').reset();
      showToast('تم تحديث كلمة المرور.');
    } catch (err) { errEl.textContent = err.message; errEl.hidden = false; }
  });

  window.ClinicAdmin = {
    $, state, apiFetch, showToast, openModal, closeModal, askConfirm, switchTab, switchSubtab, loadOverview,
  };

  // Bootstrap
  (async function init() {
    try {
      const mode = await fetch('/api/admin/auth-mode', { cache: 'no-store' }).then((r) => r.json());
      state.driver = mode.driver;
      state.authMode = mode.authMode;
      state.appMode = mode.appMode || 'both';
      state.publicSiteUrl = mode.publicSiteUrl || '';
      state.needsSetup = Boolean(mode.needsSetup);
      const backLink = $('login-back-link');
      const liveLink = $('sb-live-site-link');
      if (state.appMode === 'admin') {
        if (state.publicSiteUrl) {
          if (backLink) { backLink.href = state.publicSiteUrl; backLink.target = '_blank'; backLink.rel = 'noopener noreferrer'; }
          if (liveLink) { liveLink.href = state.publicSiteUrl; }
        } else {
          if (backLink) backLink.hidden = true;
          if (liveLink) liveLink.hidden = true;
        }
      }
      applyLoginModeUi();
    } catch (_) { /* ignore */ }

    if (state.needsSetup) { showLogin(); return; }

    try {
      const me = await apiFetch('/api/admin/me');
      if (me && me.authenticated) { showDashboard(me); return; }
    } catch (_) { /* not logged in */ }
    showLogin();
  })();
})();
