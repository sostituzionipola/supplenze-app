/**
 * SPACES.JS — Prenotazione Spazi Scolastici (Aule, Laboratori, LIM, Carrelli)
 * Flusso guidato: Spazio -> Giorno (Lun-Ven, max 2 settimane) -> Fasce Orarie (8-16) -> Conferma
 * Tab Riepilogo: Giorno | Settimana | Mese + stampa + gestione spazi Admin.
 */
var SpacesView = (() => {
  const HOURS = [8, 9, 10, 11, 12, 13, 14, 15];
  const CATEGORIES = ['Tutti', 'Aula', 'Laboratorio', 'LIM', 'Spazio', 'Carrello'];
  const CAT_ICONS = {
    Aula: '🚪',
    Laboratorio: '🔬',
    LIM: '🖥️',
    Spazio: '🏛️',
    Carrello: '💻'
  };

  let _activeTab = 'book'; // 'book' | 'summary' | 'manage'
  let _selectedCategory = 'Tutti';
  let _searchSpace = '';
  let _selectedSpaceId = null;
  let _selectedDate = null;
  let _selectedHours = new Set();

  // Riepilogo state
  let _summaryMode = 'day'; // 'day' | 'week' | 'month'
  let _summaryRefDate = null;
  let _summarySpaceFilter = 'all';
  let _summaryOnlyMine = false;

  let _spaces = [];
  let _bookings = [];
  let _classes = [];
  let _teachers = [];
  let _state = null;

  function toYmd(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function getTodayYmd() {
    return toYmd(new Date());
  }

  function getMaxBookingYmd() {
    const now = new Date();
    const maxD = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 14);
    return toYmd(maxD);
  }

  function getSelectableWeekdays() {
    const list = [];
    const now = new Date();
    for (let i = 0; i <= 14; i++) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
      const dow = d.getDay();
      if (dow >= 1 && dow <= 5) {
        list.push({
          ymd: toYmd(d),
          dayShort: d.toLocaleDateString('it-IT', { weekday: 'short' }),
          dayNum: d.getDate(),
          monthShort: d.toLocaleDateString('it-IT', { month: 'short' }),
          weekIdx: getWeekKey(d)
        });
      }
    }
    return list;
  }

  function getWeekKey(d) {
    const tmp = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const day = tmp.getDay() || 7;
    tmp.setDate(tmp.getDate() - day + 1);
    return toYmd(tmp);
  }

  function getWeekRange(refYmd) {
    const d = new Date(refYmd + 'T12:00:00');
    const day = d.getDay() || 7;
    const mon = new Date(d.getFullYear(), d.getMonth(), d.getDate() - day + 1);
    const fri = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 4);
    return { start: toYmd(mon), end: toYmd(fri) };
  }

  function getMonthRange(refYmd) {
    const d = new Date(refYmd + 'T12:00:00');
    const first = new Date(d.getFullYear(), d.getMonth(), 1);
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0);
    return { start: toYmd(first), end: toYmd(last) };
  }

  function isOwnBooking(b, user) {
    if (!user || !b) return false;
    if (user.username && b.created_by && String(b.created_by).toLowerCase() === String(user.username).toLowerCase()) return true;
    if (user.teacher?.id && b.teacher_id && Number(b.teacher_id) === Number(user.teacher.id)) return true;
    return false;
  }

  function formatHourRange(h) {
    return `${h}:00 – ${h + 1}:00`;
  }

  function formatHourCompact(h) {
    return `${h}-${h + 1}`;
  }

  async function render(container, state) {
    _state = state;
    if (!state.yearId) {
      container.innerHTML = `
        <div class="empty-state" style="padding:40px">
          <div class="icon" style="font-size:48px; margin-bottom:16px;">🏫</div>
          <h3 style="margin-bottom:8px;">Prenotazione Spazi</h3>
          <p style="color:var(--text-secondary); max-width:420px; margin:0 auto 20px;">
            Seleziona l'<strong>Anno Scolastico</strong> attivo dal menu in alto per prenotare spazi o consultare il riepilogo.
          </p>
        </div>`;
      return;
    }

    const isBacheca = state.user?.role === 'bacheca';
    if (isBacheca && _activeTab !== 'summary') _activeTab = 'summary';
    if (_activeTab !== 'book' && _activeTab !== 'summary') _activeTab = 'book';

    const weekdays = getSelectableWeekdays();
    if (!_selectedDate || !weekdays.some(w => w.ymd === _selectedDate)) {
      _selectedDate = weekdays[0]?.ymd || getTodayYmd();
    }
    if (!_summaryRefDate) {
      _summaryRefDate = weekdays[0]?.ymd || getTodayYmd();
    }

    container.innerHTML = '<div class="loading-overlay"><div class="spinner"></div> Caricamento spazi...</div>';

    try {
      const [spaces, bookings, classes, teachers] = await Promise.all([
        API.get('/spaces?include_inactive=1'),
        API.get(`/space-bookings?year_id=${state.yearId}`),
        API.get(`/settings/classes?year_id=${state.yearId}`),
        API.get(`/teachers?year_id=${state.yearId}`)
      ]);
      _spaces = spaces || [];
      _bookings = bookings || [];
      _classes = classes || [];
      _teachers = teachers || [];

      const activeSpaces = _spaces.filter(s => s.active !== false);
      if (_selectedSpaceId && !activeSpaces.some(s => String(s.id) === String(_selectedSpaceId))) {
        _selectedSpaceId = null;
        _selectedHours.clear();
      }

      paint(container);
    } catch (e) {
      container.innerHTML = `<div class="empty-state">❌ Errore caricamento spazi: ${escHtml(e.message)}</div>`;
    }
  }

  function paint(container) {
    const isAdmin = APP.isAdmin();
    const isBacheca = _state.user?.role === 'bacheca';

    container.innerHTML = `
      <style>
        .sp-wrap { width: 100%; max-width: 1120px; margin: 0 auto; padding: 0 4px 40px; }
        .sp-tabs { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 18px; border-bottom: 1px solid var(--border); padding-bottom: 12px; }
        .sp-tab-btn {
          min-height: 44px; padding: 0 18px; border-radius: 10px; border: 1px solid var(--border);
          background: var(--bg-secondary); color: var(--text-primary); font-weight: 600; font-size: 13.5px;
          cursor: pointer; display: inline-flex; align-items: center; gap: 8px; transition: background 0.15s, border-color 0.15s, transform 0.1s;
        }
        .sp-tab-btn:hover { border-color: var(--accent); background: var(--bg-hover); }
        .sp-tab-btn:active { transform: scale(0.98); }
        .sp-tab-btn:focus-visible { outline: 2px solid var(--accent-hover); outline-offset: 2px; }
        .sp-tab-btn.active { background: #4f46e5; border-color: #4f46e5; color: #ffffff; }

        .sp-step-card {
          background: var(--bg-card); border: 1px solid var(--border); border-radius: 14px;
          padding: 18px 20px; margin-bottom: 16px;
        }
        .sp-step-header {
          display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;
          margin-bottom: 14px;
        }
        .sp-step-title { font-size: 15px; font-weight: 700; color: var(--text-primary); display: flex; align-items: center; gap: 8px; }
        .sp-step-badge {
          width: 24px; height: 24px; border-radius: 50%; background: #4f46e5; color: #ffffff;
          font-size: 12px; font-weight: 800; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;
        }

        .sp-filter-row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin-bottom: 14px; }
        .sp-cat-pill {
          min-height: 36px; padding: 0 12px; border-radius: 999px; border: 1px solid var(--border);
          background: var(--bg-secondary); color: var(--text-primary); font-size: 12.5px; font-weight: 600; cursor: pointer;
        }
        .sp-cat-pill:hover { border-color: var(--accent); }
        .sp-cat-pill.active { background: #4f46e5; border-color: #4f46e5; color: #ffffff; }

        .sp-space-grid {
          display: grid; grid-template-columns: repeat(auto-fill, minmax(195px, 1fr)); gap: 10px;
        }
        .sp-space-card {
          min-height: 62px; padding: 12px 14px; border-radius: 12px; border: 1.5px solid var(--border);
          background: var(--bg-secondary); color: var(--text-primary); cursor: pointer; text-align: left;
          display: flex; align-items: center; gap: 10px; transition: border-color 0.15s, background 0.15s, transform 0.1s;
        }
        .sp-space-card:hover { border-color: var(--accent-hover); background: var(--bg-hover); }
        .sp-space-card:active { transform: scale(0.99); }
        .sp-space-card:focus-visible { outline: 2px solid var(--accent-hover); outline-offset: 2px; }
        .sp-space-card.selected {
          border-color: var(--accent); background: rgba(99, 102, 241, 0.2); box-shadow: 0 0 0 1px var(--accent);
        }
        .sp-space-icon { font-size: 20px; flex-shrink: 0; }
        .sp-space-name { font-size: 13.5px; font-weight: 700; color: var(--text-primary); line-height: 1.25; }
        .sp-space-cat { font-size: 11px; color: var(--text-secondary); margin-top: 2px; }

        .sp-days-grid {
          display: grid; grid-template-columns: repeat(auto-fill, minmax(100px, 1fr)); gap: 8px;
        }
        .sp-day-btn {
          min-height: 68px; padding: 8px 6px; border-radius: 10px; border: 1.5px solid var(--border);
          background: var(--bg-secondary); color: var(--text-primary); cursor: pointer;
          display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px;
        }
        .sp-day-btn:hover { border-color: var(--accent-hover); background: var(--bg-hover); }
        .sp-day-btn.selected { background: #4f46e5; border-color: #4f46e5; color: #ffffff; }
        .sp-day-btn.selected .sp-day-sub { color: #e0e7ff; }
        .sp-day-sub { font-size: 11px; color: var(--text-secondary); font-weight: 600; text-transform: uppercase; }
        .sp-day-num { font-size: 17px; font-weight: 800; line-height: 1.1; }
        .sp-day-occ { font-size: 10.5px; font-weight: 700; padding: 1px 6px; border-radius: 999px; margin-top: 2px; }
        .sp-day-occ.free { background: rgba(74, 222, 128, 0.16); color: #4ade80; }
        .sp-day-occ.busy { background: rgba(251, 191, 36, 0.18); color: #fbbf24; }
        .sp-day-occ.full { background: rgba(248, 113, 113, 0.2); color: #f87171; }
        .sp-day-btn.selected .sp-day-occ { background: rgba(255, 255, 255, 0.2); color: #ffffff; }

        .sp-slots-grid {
          display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 10px;
        }
        .sp-slot-btn {
          min-height: 68px; padding: 12px 14px; border-radius: 12px; border: 1.5px solid var(--border);
          background: var(--bg-secondary); color: var(--text-primary); text-align: left; cursor: pointer;
          display: flex; flex-direction: column; justify-content: center; gap: 4px; transition: border-color 0.15s, background 0.15s;
        }
        .sp-slot-btn:hover:not(:disabled) { border-color: #4ade80; background: rgba(74, 222, 128, 0.08); }
        .sp-slot-btn.selected {
          border-color: #4ade80; background: rgba(35, 134, 54, 0.28); box-shadow: 0 0 0 1px #4ade80;
        }
        .sp-slot-btn:disabled {
          cursor: not-allowed; opacity: 0.88; border-color: rgba(248, 113, 113, 0.45);
          background: rgba(248, 113, 113, 0.1);
        }
        .sp-slot-time { font-size: 14px; font-weight: 800; color: var(--text-primary); display: flex; justify-content: space-between; align-items: center; }
        .sp-slot-status { font-size: 12px; font-weight: 600; }
        .sp-slot-status.free { color: #4ade80; }
        .sp-slot-status.picked { color: #86efac; }
        .sp-slot-status.taken { color: #fca5a5; }

        .sp-summary-toolbar {
          display: flex; flex-wrap: wrap; gap: 10px; align-items: center; justify-content: space-between;
          background: var(--bg-card); border: 1px solid var(--border); border-radius: 14px; padding: 14px 16px; margin-bottom: 16px;
        }
        .sp-summary-group { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
        .sp-period-btn {
          min-height: 40px; padding: 0 14px; border-radius: 8px; border: 1px solid var(--border);
          background: var(--bg-secondary); color: var(--text-primary); font-weight: 600; font-size: 13px; cursor: pointer;
        }
        .sp-period-btn.active { background: #4f46e5; border-color: #4f46e5; color: #ffffff; }

        .sp-date-block {
          background: var(--bg-card); border: 1px solid var(--border); border-radius: 14px;
          overflow: hidden; margin-bottom: 14px;
        }
        .sp-date-block-head {
          padding: 11px 16px; background: var(--bg-secondary); border-bottom: 1px solid var(--border);
          display: flex; justify-content: space-between; align-items: center; font-weight: 700; font-size: 14px; color: var(--text-primary);
        }
        .sp-bk-row {
          padding: 12px 16px; border-bottom: 1px solid var(--border);
          display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px;
        }
        .sp-bk-row:last-child { border-bottom: none; }
        .sp-bk-main { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; flex: 1; min-width: 220px; }
        .sp-bk-time {
          font-weight: 800; font-size: 13px; padding: 4px 10px; border-radius: 8px;
          background: rgba(99, 102, 241, 0.2); color: #c7d2fe; white-space: nowrap;
        }
        .sp-bk-space { font-weight: 700; font-size: 14px; color: var(--text-primary); }
        .sp-bk-meta { font-size: 13px; color: var(--text-secondary); }
        .sp-bk-event-badge {
          font-size: 11.5px; font-weight: 700; padding: 3px 9px; border-radius: 999px;
          background: rgba(251, 191, 36, 0.16); color: #fcd34d; border: 1px solid rgba(251, 191, 36, 0.35);
        }

        .sp-manage-row {
          display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px;
          padding: 12px 16px; border-bottom: 1px solid var(--border);
        }
        .sp-manage-row:last-child { border-bottom: none; }
        .sp-form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 12px; }
        .sp-period-nav { display: flex; flex-wrap: nowrap; gap: 8px; align-items: center; }
        .sp-period-label { font-weight: 700; font-size: 14px; min-width: 190px; text-align: center; color: var(--text-primary); }
        .sp-date-picker-wrap { display: flex; align-items: center; gap: 8px; }
        .sp-search-input { max-width: 240px; width: 100%; height: 42px; font-size: 13px; }
        .sp-confirm-bar {
          display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap;
          gap: 12px; padding-top: 12px; border-top: 1px solid var(--border);
        }

        @media (max-width: 768px) {
          .sp-wrap { padding: 0 0 32px; overflow-x: hidden; }
          .sp-step-card { padding: 14px 12px; border-radius: 12px; }
          .sp-step-header { flex-direction: column; align-items: stretch; gap: 10px; }
          .sp-search-input { max-width: 100%; min-height: 44px; font-size: 14px; }
          .sp-filter-row {
            flex-wrap: nowrap; overflow-x: auto; -webkit-overflow-scrolling: touch;
            padding-bottom: 4px; gap: 6px;
          }
          .sp-cat-pill { min-height: 44px; flex-shrink: 0; padding: 0 14px; font-size: 13px; }
          .sp-space-grid { grid-template-columns: 1fr 1fr; gap: 8px; }
          .sp-space-card { min-height: 58px; padding: 10px 11px; }
          .sp-space-name { font-size: 13px; }
          .sp-date-picker-wrap { width: 100%; justify-content: space-between; }
          .sp-date-picker-wrap input[type="date"] { flex: 1; min-height: 44px; font-size: 14px !important; }
          .sp-days-grid { grid-template-columns: repeat(auto-fill, minmax(76px, 1fr)); gap: 6px; }
          .sp-day-btn { min-height: 64px; padding: 6px 4px; }
          .sp-slots-grid { grid-template-columns: 1fr; gap: 8px; }
          .sp-slot-btn { min-height: 60px; padding: 11px 12px; }
          .sp-form-grid { grid-template-columns: 1fr; }
          .sp-confirm-bar { flex-direction: column; align-items: stretch; }
          .sp-confirm-bar button[type="submit"] { width: 100%; min-height: 48px; justify-content: center; }
          .sp-tabs { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
          .sp-tab-btn { width: 100%; min-height: 44px; justify-content: center; padding: 0 10px; font-size: 13px; }
          .sp-summary-toolbar { flex-direction: column; align-items: stretch; gap: 10px; padding: 12px; }
          .sp-summary-group { width: 100%; }
          .sp-summary-modes { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; width: 100%; }
          .sp-period-btn { min-height: 44px; width: 100%; padding: 0 8px; font-size: 13px; }
          .sp-period-nav { width: 100%; justify-content: space-between; }
          .sp-period-nav button { min-height: 44px; min-width: 44px; }
          .sp-period-label { flex: 1; min-width: 0; font-size: 13px; }
          .sp-summary-filters { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; width: 100%; }
          .sp-summary-filters select { grid-column: 1 / -1; width: 100%; min-height: 44px; }
          .sp-summary-filters button { width: 100%; min-height: 44px; justify-content: center; }
          .sp-bk-row { flex-direction: column; align-items: stretch; padding: 12px; }
          .sp-bk-main { min-width: 0; }
          .sp-del-bk-btn { width: 100%; min-height: 44px !important; justify-content: center; background: rgba(248, 113, 113, 0.1); border: 1px solid rgba(248, 113, 113, 0.3); }
        }
        @media (max-width: 400px) {
          .sp-space-grid { grid-template-columns: 1fr; }
        }
      </style>

      <div class="sp-wrap">
        <div class="page-header" style="margin-bottom: 16px;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
            <div>
              <h1 class="page-title" style="font-size:21px; font-weight:800; display:flex; align-items:center; gap:8px;">
                🏫 Prenotazione Spazi
              </h1>
              <p style="font-size:13px; color:var(--text-secondary); margin-top:3px;">
                Aule, laboratori, LIM e carrelli prenotabili fino a 2 settimane in anticipo (Lun–Ven, 8:00–16:00)
              </p>
            </div>
          </div>
        </div>

        <div class="sp-tabs" role="tablist">
          ${!isBacheca ? `
          <button type="button" class="sp-tab-btn ${_activeTab === 'book' ? 'active' : ''}" id="sp-tab-book" role="tab" aria-selected="${_activeTab === 'book'}">
            ➕ Prenota Spazio
          </button>` : ''}
          <button type="button" class="sp-tab-btn ${_activeTab === 'summary' ? 'active' : ''}" id="sp-tab-summary" role="tab" aria-selected="${_activeTab === 'summary'}">
            📋 Riepilogo Prenotazioni
          </button>
        </div>

        <div id="sp-tab-content"></div>
      </div>
    `;

    container.querySelector('#sp-tab-book')?.addEventListener('click', () => {
      _activeTab = 'book';
      paint(container);
    });
    container.querySelector('#sp-tab-summary')?.addEventListener('click', () => {
      _activeTab = 'summary';
      paint(container);
    });

    const contentEl = container.querySelector('#sp-tab-content');
    if (_activeTab === 'book' && !isBacheca) {
      renderBookingTab(contentEl, container);
    } else {
      renderSummaryTab(contentEl, container);
    }
  }

  // ── TAB 1: FLUSSO GUIDATO PRENOTA SPAZIO ───────────────────────────────────
  function renderBookingTab(target, rootContainer) {
    const activeSpaces = _spaces.filter(s => s.active !== false);
    const q = _searchSpace.trim().toLowerCase();
    const filteredSpaces = activeSpaces.filter(s => {
      if (_selectedCategory !== 'Tutti' && s.category !== _selectedCategory) return false;
      if (q && !String(s.name || '').toLowerCase().includes(q) && !String(s.category || '').toLowerCase().includes(q)) return false;
      return true;
    });

    const selectedSpace = activeSpaces.find(s => String(s.id) === String(_selectedSpaceId)) || null;
    const weekdays = getSelectableWeekdays();
    const minYmd = weekdays[0]?.ymd || getTodayYmd();
    const maxYmd = getMaxBookingYmd();

    const dayBookings = selectedSpace
      ? _bookings.filter(b => String(b.space_id) === String(selectedSpace.id) && b.date === _selectedDate)
      : [];
    const byHour = {};
    dayBookings.forEach(b => { byHour[Number(b.hour)] = b; });

    // Rimuove eventuali ore selezionate che sono nel frattempo state occupate
    [..._selectedHours].forEach(h => { if (byHour[h]) _selectedHours.delete(h); });

    const isAdmin = APP.isAdmin();
    const currentUser = _state.user;
    const defaultTeacherName = currentUser?.teacher?.name || currentUser?.name || currentUser?.username || 'Docente';

    target.innerHTML = `
      <!-- STEP 1: SCELTA SPAZIO -->
      <div class="sp-step-card">
        <div class="sp-step-header">
          <div class="sp-step-title">
            <span class="sp-step-badge">1</span> Scegli lo Spazio
          </div>
          <input type="text" id="sp-space-search" class="form-control sp-search-input" value="${escHtml(_searchSpace)}" placeholder="🔍 Cerca spazio...">
        </div>

        <div class="sp-filter-row">
          ${CATEGORIES.map(cat => `
            <button type="button" class="sp-cat-pill ${_selectedCategory === cat ? 'active' : ''}" data-cat="${escHtml(cat)}">
              ${cat === 'Tutti' ? 'Tutti (' + activeSpaces.length + ')' : (CAT_ICONS[cat] || '') + ' ' + escHtml(cat)}
            </button>
          `).join('')}
        </div>

        ${filteredSpaces.length === 0 ? `
          <div style="padding:20px; text-align:center; color:var(--text-secondary); font-size:13px;">
            Nessuno spazio trovato con i filtri selezionati.
          </div>
        ` : `
          <div class="sp-space-grid">
            ${filteredSpaces.map(s => {
              const isSel = selectedSpace && String(s.id) === String(selectedSpace.id);
              const icon = CAT_ICONS[s.category] || '🏫';
              return `
                <button type="button" class="sp-space-card ${isSel ? 'selected' : ''}" data-space-id="${escHtml(s.id)}">
                  <span class="sp-space-icon">${icon}</span>
                  <div>
                    <div class="sp-space-name">${escHtml(s.name)}</div>
                    <div class="sp-space-cat">${escHtml(s.category || 'Spazio')}</div>
                  </div>
                </button>`;
            }).join('')}
          </div>
        `}
      </div>

      ${!selectedSpace ? '' : `
        <!-- STEP 2: SCELTA GIORNO -->
        <div class="sp-step-card" id="sp-step-2">
          <div class="sp-step-header">
            <div class="sp-step-title">
              <span class="sp-step-badge">2</span> Scegli il Giorno — <span style="color:#a5b4fc;">${escHtml(selectedSpace.name)}</span>
            </div>
            <div class="sp-date-picker-wrap">
              <label for="sp-date-picker" style="font-size:12px; color:var(--text-secondary); font-weight:600; white-space:nowrap;">Data (max 14 gg):</label>
              <input type="date" id="sp-date-picker" class="form-control" value="${escHtml(_selectedDate)}" min="${escHtml(minYmd)}" max="${escHtml(maxYmd)}" style="width:155px; height:38px; font-size:13px;">
            </div>
          </div>

          <div class="sp-days-grid">
            ${weekdays.map(w => {
              const count = _bookings.filter(b => String(b.space_id) === String(selectedSpace.id) && b.date === w.ymd).length;
              const occClass = count === 0 ? 'free' : (count >= HOURS.length ? 'full' : 'busy');
              const occLabel = count === 0 ? 'Libero' : (count >= HOURS.length ? 'Completo' : `${count}/${HOURS.length} occ.`);
              const isSel = w.ymd === _selectedDate;
              return `
                <button type="button" class="sp-day-btn ${isSel ? 'selected' : ''}" data-day="${escHtml(w.ymd)}">
                  <span class="sp-day-sub">${escHtml(w.dayShort)}</span>
                  <span class="sp-day-num">${w.dayNum}</span>
                  <span class="sp-day-sub">${escHtml(w.monthShort)}</span>
                  <span class="sp-day-occ ${occClass}">${occLabel}</span>
                </button>`;
            }).join('')}
          </div>
        </div>

        <!-- STEP 3: SCELTA FASCE ORARIE -->
        <div class="sp-step-card" id="sp-step-3">
          <div class="sp-step-header">
            <div class="sp-step-title">
              <span class="sp-step-badge">3</span> Scegli le Fasce Orarie — <span style="color:#a5b4fc;">${escHtml(getDayName(_selectedDate))} ${escHtml(fmtDate(_selectedDate))}</span>
            </div>
            <div style="font-size:12px; color:var(--text-secondary);">
              Puoi selezionare una o più ore libere
            </div>
          </div>

          <div class="sp-slots-grid">
            ${HOURS.map(h => {
              const existing = byHour[h];
              const isPicked = !existing && _selectedHours.has(h);
              if (existing) {
                const ownerLabel = existing.event_title
                  ? `📅 Evento: ${existing.event_title}`
                  : `${existing.teacher_name || 'Docente'}${existing.class_name ? ' · ' + existing.class_name : ''}`;
                return `
                  <button type="button" class="sp-slot-btn" disabled title="Fascia già prenotata">
                    <div class="sp-slot-time">
                      <span>${formatHourRange(h)}</span>
                      <span>🔒</span>
                    </div>
                    <div class="sp-slot-status taken">Occupato — ${escHtml(ownerLabel)}</div>
                  </button>`;
              }
              return `
                <button type="button" class="sp-slot-btn ${isPicked ? 'selected' : ''}" data-hour="${h}">
                  <div class="sp-slot-time">
                    <span>${formatHourRange(h)}</span>
                    <span>${isPicked ? '✅' : '➕'}</span>
                  </div>
                  <div class="sp-slot-status ${isPicked ? 'picked' : 'free'}">
                    ${isPicked ? 'Selezionata per la prenotazione' : 'Libero — clicca per selezionare'}
                  </div>
                </button>`;
            }).join('')}
          </div>
        </div>

        <!-- STEP 4: DETTAGLI E CONFERMA -->
        <div class="sp-step-card" id="sp-step-4">
          <div class="sp-step-header">
            <div class="sp-step-title">
              <span class="sp-step-badge">4</span> Dettagli e Conferma
            </div>
          </div>

          <form id="sp-confirm-form">
            <div class="sp-form-grid">
              <div class="form-group" style="margin:0;">
                <label>Classe / Gruppo *</label>
                <select id="sp-bk-class" class="form-control" style="min-height:44px;">
                  <option value="">-- Seleziona classe --</option>
                  ${_classes.map(c => `<option value="${c.id}" data-name="${escHtml(c.name)}">${escHtml(c.name)}</option>`).join('')}
                  <option value="__custom__">Altro (Progetto / Gruppo / Collegio)</option>
                </select>
              </div>
              <div class="form-group" style="margin:0;">
                <label>Docente Prenotante</label>
                ${isAdmin ? `
                  <select id="sp-bk-teacher" class="form-control" style="min-height:44px;">
                    <option value="">${escHtml(defaultTeacherName)} (Account corrente)</option>
                    ${_teachers.map(t => `<option value="${t.id}" data-name="${escHtml(t.name)}">${escHtml(t.name)}</option>`).join('')}
                  </select>
                ` : `
                  <input type="text" class="form-control" value="${escHtml(defaultTeacherName)}" readonly style="min-height:44px; opacity:0.85;">
                `}
              </div>
            </div>

            <div class="form-group" id="sp-custom-class-wrap" style="display:none; margin-bottom:12px;">
              <label>Specifica Gruppo / Attività *</label>
              <input type="text" id="sp-bk-custom-class" class="form-control" placeholder="Es. Gruppo Potenziamento, Riunione Dipartimento..." style="min-height:44px;">
            </div>

            <div class="form-group" style="margin-bottom:16px;">
              <label>Note (facoltative)</label>
              <input type="text" id="sp-bk-notes" class="form-control" placeholder="Es. Esperimento scienze, verifica digitale, proiezione..." style="min-height:44px;">
            </div>

            <div class="sp-confirm-bar">
              <div style="font-size:13px; color:var(--text-secondary);">
                ${_selectedHours.size > 0
                  ? `Hai selezionato <strong style="color:var(--text-primary);">${_selectedHours.size} ${_selectedHours.size === 1 ? 'fascia' : 'fasce'}</strong>: <strong style="color:#86efac;">${[..._selectedHours].sort((a,b)=>a-b).map(formatHourCompact).join(', ')}</strong>`
                  : 'Seleziona almeno una fascia oraria libera nello Step 3.'}
              </div>
              <button type="submit" class="btn btn-primary" id="sp-bk-submit" style="min-height:46px; padding:0 22px; font-weight:700;" ${_selectedHours.size === 0 ? 'disabled' : ''}>
                ✅ Conferma Prenotazione
              </button>
            </div>
          </form>
        </div>
      `}
    `;

    // Wire Step 1 search & filters
    const searchInput = target.querySelector('#sp-space-search');
    if (searchInput) {
      searchInput.oninput = (e) => {
        _searchSpace = e.target.value;
        renderBookingTab(target, rootContainer);
        const refocus = target.querySelector('#sp-space-search');
        if (refocus) {
          refocus.focus();
          refocus.setSelectionRange(refocus.value.length, refocus.value.length);
        }
      };
    }
    target.querySelectorAll('.sp-cat-pill').forEach(btn => {
      btn.onclick = () => {
        _selectedCategory = btn.dataset.cat;
        renderBookingTab(target, rootContainer);
      };
    });
    target.querySelectorAll('.sp-space-card').forEach(btn => {
      btn.onclick = () => {
        const newId = btn.dataset.spaceId;
        if (String(_selectedSpaceId) !== String(newId)) {
          _selectedSpaceId = newId;
          _selectedHours.clear();
        }
        renderBookingTab(target, rootContainer);
        target.querySelector('#sp-step-2')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      };
    });

    // Wire Step 2 date buttons & date picker
    target.querySelectorAll('.sp-day-btn').forEach(btn => {
      btn.onclick = () => {
        _selectedDate = btn.dataset.day;
        _selectedHours.clear();
        renderBookingTab(target, rootContainer);
      };
    });
    const datePicker = target.querySelector('#sp-date-picker');
    if (datePicker) {
      datePicker.onchange = (e) => {
        const val = e.target.value;
        if (!val) return;
        const dow = new Date(val + 'T12:00:00').getDay();
        if (dow === 0 || dow === 6) {
          APP.toast('Puoi prenotare solo dal Lunedì al Venerdì.', 'warning');
          e.target.value = _selectedDate;
          return;
        }
        if (val < minYmd || val > maxYmd) {
          APP.toast('Puoi prenotare solo entro le prossime 2 settimane (14 giorni).', 'warning');
          e.target.value = _selectedDate;
          return;
        }
        _selectedDate = val;
        _selectedHours.clear();
        renderBookingTab(target, rootContainer);
      };
    }

    // Wire Step 3 hour slots
    target.querySelectorAll('.sp-slot-btn[data-hour]').forEach(btn => {
      btn.onclick = () => {
        const h = Number(btn.dataset.hour);
        if (_selectedHours.has(h)) _selectedHours.delete(h);
        else _selectedHours.add(h);
        renderBookingTab(target, rootContainer);
      };
    });

    // Wire Step 4 form
    const classSel = target.querySelector('#sp-bk-class');
    const customWrap = target.querySelector('#sp-custom-class-wrap');
    if (classSel && customWrap) {
      classSel.onchange = () => {
        customWrap.style.display = classSel.value === '__custom__' ? 'block' : 'none';
      };
    }

    const form = target.querySelector('#sp-confirm-form');
    if (form && selectedSpace) {
      form.onsubmit = async (e) => {
        e.preventDefault();
        if (_selectedHours.size === 0) {
          APP.toast('Seleziona almeno una fascia oraria libera.', 'warning');
          return;
        }
        const clsVal = classSel?.value || '';
        let classId = null;
        let className = '';
        if (clsVal === '__custom__') {
          className = (target.querySelector('#sp-bk-custom-class')?.value || '').trim();
          if (!className) {
            APP.toast('Indica il nome del gruppo o attività.', 'warning');
            return;
          }
        } else if (clsVal) {
          classId = Number(clsVal);
          className = classSel.selectedOptions[0]?.dataset?.name || classSel.selectedOptions[0]?.textContent || '';
        } else {
          APP.toast('Seleziona una classe o attività.', 'warning');
          return;
        }

        const notes = (target.querySelector('#sp-bk-notes')?.value || '').trim();
        let teacherId = currentUser?.teacher?.id || null;
        let teacherName = defaultTeacherName;
        const teacherSel = target.querySelector('#sp-bk-teacher');
        if (isAdmin && teacherSel && teacherSel.value) {
          teacherId = Number(teacherSel.value);
          teacherName = teacherSel.selectedOptions[0]?.dataset?.name || teacherSel.selectedOptions[0]?.textContent || defaultTeacherName;
        }

        const submitBtn = target.querySelector('#sp-bk-submit');
        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.textContent = 'Salvataggio...';
        }

        try {
          await API.post('/space-bookings', {
            space_id: selectedSpace.id,
            space_name: selectedSpace.name,
            date: _selectedDate,
            hours: [..._selectedHours].sort((a, b) => a - b),
            class_id: classId,
            class_name: className,
            notes,
            teacher_id: teacherId,
            teacher_name: teacherName,
            created_by: currentUser?.username || currentUser?.email || '',
            school_year_id: _state.yearId
          });
          _selectedHours.clear();
          APP.toast(`Prenotazione confermata per ${selectedSpace.name}!`, 'success');
          await render(rootContainer, _state);
        } catch (err) {
          APP.toast(err.message || 'Errore durante la prenotazione', 'error');
          await render(rootContainer, _state);
        }
      };
    }
  }

  // ── TAB 2: RIEPILOGO PRENOTAZIONI (GIORNO / SETTIMANA / MESE) ──────────────
  function renderSummaryTab(target, rootContainer) {
    let rangeStart = _summaryRefDate;
    let rangeEnd = _summaryRefDate;
    let periodLabel = `${getDayName(_summaryRefDate)} ${fmtDate(_summaryRefDate)}`;

    if (_summaryMode === 'week') {
      const r = getWeekRange(_summaryRefDate);
      rangeStart = r.start;
      rangeEnd = r.end;
      periodLabel = `Settimana ${fmtDate(r.start)} – ${fmtDate(r.end)}`;
    } else if (_summaryMode === 'month') {
      const r = getMonthRange(_summaryRefDate);
      rangeStart = r.start;
      rangeEnd = r.end;
      const d = new Date(_summaryRefDate + 'T12:00:00');
      periodLabel = d.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });
      periodLabel = periodLabel.charAt(0).toUpperCase() + periodLabel.slice(1);
    }

    const user = _state.user;
    const isAdmin = APP.isAdmin();

    const filtered = _bookings.filter(b => {
      if (b.date < rangeStart || b.date > rangeEnd) return false;
      if (_summarySpaceFilter !== 'all' && String(b.space_id) !== String(_summarySpaceFilter)) return false;
      if (_summaryOnlyMine && !isOwnBooking(b, user)) return false;
      return true;
    }).sort((a, b) => String(a.date).localeCompare(String(b.date)) || Number(a.hour) - Number(b.hour) || String(a.space_name || '').localeCompare(String(b.space_name || '')));

    // Raggruppa per data
    const grouped = new Map();
    filtered.forEach(b => {
      if (!grouped.has(b.date)) grouped.set(b.date, []);
      grouped.get(b.date).push(b);
    });

    target.innerHTML = `
      <div class="sp-summary-toolbar">
        <div class="sp-summary-group sp-summary-modes">
          <button type="button" class="sp-period-btn ${_summaryMode === 'day' ? 'active' : ''}" data-mode="day">Giorno</button>
          <button type="button" class="sp-period-btn ${_summaryMode === 'week' ? 'active' : ''}" data-mode="week">Settimana</button>
          <button type="button" class="sp-period-btn ${_summaryMode === 'month' ? 'active' : ''}" data-mode="month">Mese</button>
        </div>

        <div class="sp-period-nav">
          <button type="button" class="btn btn-secondary btn-sm" id="sp-sum-prev" style="min-height:42px; min-width:42px;" title="Periodo precedente">◀</button>
          <span class="sp-period-label">${escHtml(periodLabel)}</span>
          <button type="button" class="btn btn-secondary btn-sm" id="sp-sum-next" style="min-height:42px; min-width:42px;" title="Periodo successivo">▶</button>
          <button type="button" class="btn btn-ghost btn-sm" id="sp-sum-today" style="min-height:42px;">Oggi</button>
        </div>

        <div class="sp-summary-group sp-summary-filters">
          <select id="sp-sum-space" class="form-control" style="height:42px; min-width:170px; font-size:13px;">
            <option value="all">Tutti gli spazi</option>
            ${_spaces.map(s => `<option value="${escHtml(s.id)}" ${_summarySpaceFilter === String(s.id) ? 'selected' : ''}>${escHtml(s.name)}</option>`).join('')}
          </select>
          ${user?.role !== 'bacheca' ? `
          <label style="display:inline-flex; align-items:center; gap:6px; font-size:13px; font-weight:600; color:var(--text-primary); cursor:pointer; padding:0 6px; min-height:44px;">
            <input type="checkbox" id="sp-sum-mine" ${_summaryOnlyMine ? 'checked' : ''} style="width:18px; height:18px; cursor:pointer;">
            Solo le mie
          </label>` : ''}
          <button type="button" class="btn btn-secondary btn-sm" id="sp-sum-print" style="min-height:44px; padding:0 14px;">🖨️ Stampa</button>
        </div>
      </div>

      ${filtered.length === 0 ? `
        <div class="empty-state" style="padding:48px 20px; background:var(--bg-card); border-radius:14px; border:1px dashed var(--border);">
          <div style="font-size:40px; margin-bottom:10px;">📭</div>
          <h3 style="margin-bottom:6px;">Nessuna prenotazione trovata</h3>
          <p style="color:var(--text-secondary); font-size:13px;">Nessuno spazio risulta prenotato per il periodo e i filtri selezionati.</p>
        </div>
      ` : `
        ${[...grouped.entries()].map(([dateStr, items]) => `
          <div class="sp-date-block">
            <div class="sp-date-block-head">
              <span>📅 ${escHtml(getDayName(dateStr))} ${escHtml(fmtDate(dateStr))}</span>
              <span style="font-size:12px; color:var(--text-secondary);">${items.length} ${items.length === 1 ? 'prenotazione' : 'prenotazioni'}</span>
            </div>
            ${items.map(b => {
              const canDel = isAdmin || (isOwnBooking(b, user) && !b.event_id);
              const spaceObj = _spaces.find(s => String(s.id) === String(b.space_id));
              const spName = spaceObj?.name || b.space_name || b.space_id;
              return `
                <div class="sp-bk-row">
                  <div class="sp-bk-main">
                    <span class="sp-bk-time">${formatHourRange(Number(b.hour))}</span>
                    <div>
                      <div class="sp-bk-space">
                        ${escHtml(spName)}
                        ${b.event_id ? `<span class="sp-bk-event-badge" style="margin-left:6px;">📅 Evento: ${escHtml(b.event_title || 'Evento Scolastico')}</span>` : ''}
                      </div>
                      <div class="sp-bk-meta">
                        👤 <strong>${escHtml(b.teacher_name || 'Docente')}</strong>
                        ${b.class_name ? ` &bull; 🎓 Classe/Gruppo: <strong>${escHtml(b.class_name)}</strong>` : ''}
                        ${b.notes ? ` &bull; 📝 ${escHtml(b.notes)}` : ''}
                      </div>
                    </div>
                  </div>
                  ${canDel ? `
                    <button type="button" class="btn btn-ghost btn-sm sp-del-bk-btn" data-bk-id="${escHtml(b.id)}" data-is-event="${b.event_id ? '1' : '0'}" style="color:var(--danger-text); min-height:40px; padding:0 12px;" title="Annulla prenotazione">
                      🗑️ Annulla
                    </button>
                  ` : (b.event_id ? `<span style="font-size:11.5px; color:var(--text-secondary);">Gestito in Eventi</span>` : '')}
                </div>`;
            }).join('')}
          </div>
        `).join('')}
      `}
    `;

    target.querySelectorAll('.sp-period-btn').forEach(btn => {
      btn.onclick = () => {
        _summaryMode = btn.dataset.mode;
        renderSummaryTab(target, rootContainer);
      };
    });

    const shiftRef = (dir) => {
      const d = new Date(_summaryRefDate + 'T12:00:00');
      if (_summaryMode === 'day') d.setDate(d.getDate() + dir);
      else if (_summaryMode === 'week') d.setDate(d.getDate() + (7 * dir));
      else d.setMonth(d.getMonth() + dir);
      _summaryRefDate = toYmd(d);
      renderSummaryTab(target, rootContainer);
    };
    target.querySelector('#sp-sum-prev').onclick = () => shiftRef(-1);
    target.querySelector('#sp-sum-next').onclick = () => shiftRef(1);
    target.querySelector('#sp-sum-today').onclick = () => {
      _summaryRefDate = getTodayYmd();
      renderSummaryTab(target, rootContainer);
    };
    target.querySelector('#sp-sum-space').onchange = (e) => {
      _summarySpaceFilter = e.target.value;
      renderSummaryTab(target, rootContainer);
    };
    target.querySelector('#sp-sum-mine')?.addEventListener('change', (e) => {
      _summaryOnlyMine = e.target.checked;
      renderSummaryTab(target, rootContainer);
    });
    target.querySelector('#sp-sum-print').onclick = () => printSummary(periodLabel, filtered);

    target.querySelectorAll('.sp-del-bk-btn').forEach(btn => {
      btn.onclick = async () => {
        const bkId = btn.dataset.bkId;
        const isEv = btn.dataset.isEvent === '1';
        const msg = isEv
          ? 'Questa prenotazione è collegata a un Evento Scolastico. Vuoi comunque liberare questa fascia oraria?'
          : 'Confermi l\'annullamento di questa prenotazione?';
        if (!await APP.confirm(msg)) return;
        btn.disabled = true;
        try {
          await API.del(`/space-bookings/${bkId}`);
          APP.toast('Prenotazione annullata.', 'success');
          await render(rootContainer, _state);
        } catch (err) {
          APP.toast(err.message || 'Errore annullamento', 'error');
          btn.disabled = false;
        }
      };
    });
  }

  function printSummary(periodLabel, list) {
    const win = window.open('', '_blank');
    if (!win) {
      APP.toast('Consenti i pop-up nel browser per stampare il riepilogo.', 'warning');
      return;
    }
    const rowsHtml = list.length === 0
      ? '<tr><td colspan="5" style="text-align:center; padding:20px; color:#64748b;">Nessuna prenotazione nel periodo selezionato.</td></tr>'
      : list.map(b => {
          const spObj = _spaces.find(s => String(s.id) === String(b.space_id));
          const spName = spObj?.name || b.space_name || b.space_id;
          return `
            <tr>
              <td>${escHtml(getDayName(b.date))} ${escHtml(fmtDate(b.date))}</td>
              <td style="font-weight:700;">${formatHourRange(Number(b.hour))}</td>
              <td style="font-weight:700;">${escHtml(spName)}</td>
              <td>${escHtml(b.teacher_name || 'Docente')}${b.event_title ? '<br><small>[Evento: ' + escHtml(b.event_title) + ']</small>' : ''}</td>
              <td>${escHtml(b.class_name || '—')}${b.notes ? '<br><small>' + escHtml(b.notes) + '</small>' : ''}</td>
            </tr>`;
        }).join('');

    win.document.write(`<!DOCTYPE html>
      <html lang="it">
      <head>
        <meta charset="UTF-8"/>
        <title>Riepilogo Prenotazione Spazi - ${escHtml(periodLabel)}</title>
        <style>
          body { font-family: 'Segoe UI', system-ui, sans-serif; padding: 28px; color: #0f172a; }
          h1 { font-size: 20px; margin: 0 0 4px 0; }
          p { margin: 0 0 18px 0; color: #475569; font-size: 13px; }
          table { width: 100%; border-collapse: collapse; font-size: 13px; }
          th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; vertical-align: top; }
          th { background: #f1f5f9; font-weight: 700; }
          @media print { .no-print { display: none; } }
        </style>
      </head>
      <body>
        <h1>I.C. "Padre A. Gemelli" — Riepilogo Prenotazione Spazi</h1>
        <p>Periodo: <strong>${escHtml(periodLabel)}</strong> &bull; Generato il ${escHtml(new Date().toLocaleString('it-IT'))}</p>
        <table>
          <thead>
            <tr><th>Data</th><th>Fascia Oraria</th><th>Spazio</th><th>Docente / Evento</th><th>Classe e Note</th></tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
        <div class="no-print" style="margin-top:24px; text-align:center;">
          <button onclick="window.print()" style="padding:10px 20px; background:#0f172a; color:#fff; border:none; border-radius:6px; cursor:pointer; font-weight:700;">Stampa Riepilogo</button>
        </div>
      </body>
      </html>`);
    win.document.close();
  }

  // ── PAGINA DEDICATA AMMINISTRAZIONE: GESTISCI SPAZI (SOLO ADMIN) ───────────
  async function renderManage(container, state) {
    _state = state;
    if (!APP.isAdmin()) {
      container.innerHTML = `
        <div class="empty-state" style="max-width:600px; margin:40px auto; text-align:center;">
          <div class="icon" style="font-size:48px;">🔒</div>
          <h3>Accesso non autorizzato</h3>
          <p style="color:var(--text-secondary);">La gestione degli spazi è riservata agli Amministratori.</p>
        </div>`;
      return;
    }

    container.innerHTML = '<div class="loading-overlay"><div class="spinner"></div> Caricamento spazi...</div>';
    try {
      _spaces = (await API.get('/spaces?include_inactive=1')) || [];
      container.innerHTML = `
        <style>
          .sp-wrap { width: 100%; max-width: 1040px; margin: 0 auto; padding: 0 4px 40px; }
          .sp-step-card { background: var(--bg-card); border: 1px solid var(--border); border-radius: 14px; padding: 18px 20px; margin-bottom: 16px; }
          .sp-step-header { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; margin-bottom: 14px; }
          .sp-step-title { font-size: 15px; font-weight: 700; color: var(--text-primary); }
          .sp-date-block { background: var(--bg-card); border: 1px solid var(--border); border-radius: 14px; overflow: hidden; margin-bottom: 14px; }
          .sp-date-block-head { padding: 11px 16px; background: var(--bg-secondary); border-bottom: 1px solid var(--border); display: flex; justify-content: space-between; align-items: center; font-weight: 700; font-size: 14px; color: var(--text-primary); }
          .sp-manage-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; padding: 12px 16px; border-bottom: 1px solid var(--border); }
          .sp-manage-row:last-child { border-bottom: none; }
          .sp-manage-actions { display: flex; gap: 8px; flex-wrap: wrap; }
          @media (max-width: 768px) {
            .sp-wrap { padding: 0 0 32px; overflow-x: hidden; }
            .sp-step-card { padding: 14px 12px; }
            #sp-add-space-form { flex-direction: column !important; align-items: stretch !important; }
            #sp-add-space-form .form-group { min-width: 0 !important; width: 100%; }
            #sp-add-space-form input, #sp-add-space-form select, #sp-add-space-form button { min-height: 44px !important; width: 100%; }
            .sp-manage-row { flex-direction: column; align-items: stretch; padding: 12px; }
            .sp-manage-actions { display: grid; grid-template-columns: 1fr 1fr auto; gap: 6px; width: 100%; }
            .sp-manage-actions button { min-height: 44px !important; justify-content: center; }
          }
        </style>
        <div class="sp-wrap">
          <div class="page-header" style="margin-bottom:16px;">
            <h1 class="page-title" style="font-size:21px; font-weight:800; display:flex; align-items:center; gap:8px;">
              🏫 Gestisci Spazi
            </h1>
            <p style="font-size:13px; color:var(--text-secondary); margin-top:3px;">
              Aggiungi, rinomina, attiva o disattiva aule, laboratori, LIM e carrelli prenotabili dai docenti
            </p>
          </div>
          <div id="sp-manage-body"></div>
        </div>
      `;
      renderManageTab(container.querySelector('#sp-manage-body'), container, true);
    } catch (e) {
      container.innerHTML = `<div class="empty-state">❌ Errore caricamento spazi: ${escHtml(e.message)}</div>`;
    }
  }

  function renderManageTab(target, rootContainer, isStandalone = false) {
    const reloadFn = () => isStandalone ? renderManage(rootContainer, _state) : render(rootContainer, _state);
    target.innerHTML = `
      <div class="sp-step-card">
        <div class="sp-step-header">
          <div class="sp-step-title">➕ Aggiungi Nuovo Spazio</div>
        </div>
        <form id="sp-add-space-form" style="display:flex; flex-wrap:wrap; gap:10px; align-items:flex-end;">
          <div class="form-group" style="flex:1; min-width:220px; margin:0;">
            <label>Nome Spazio *</label>
            <input type="text" id="sp-new-name" class="form-control" placeholder="Es. Laboratorio Arte, Palestra..." style="min-height:42px;" required>
          </div>
          <div class="form-group" style="min-width:160px; margin:0;">
            <label>Categoria</label>
            <select id="sp-new-cat" class="form-control" style="min-height:42px;">
              <option value="Aula">Aula</option>
              <option value="Laboratorio">Laboratorio</option>
              <option value="LIM">LIM</option>
              <option value="Spazio">Spazio</option>
              <option value="Carrello">Carrello</option>
            </select>
          </div>
          <button type="submit" class="btn btn-primary" id="sp-new-submit" style="min-height:42px; padding:0 18px;">➕ Aggiungi</button>
        </form>
      </div>

      <div class="sp-date-block">
        <div class="sp-date-block-head">
          <span>🏫 Elenco Spazi Configurati (${_spaces.length})</span>
          <span style="font-size:12px; color:var(--text-secondary);">Visibili ai docenti se attivi</span>
        </div>
        ${_spaces.map(s => `
          <div class="sp-manage-row">
            <div>
              <div style="font-weight:700; font-size:14px; color:var(--text-primary); ${s.active === false ? 'opacity:0.5; text-decoration:line-through;' : ''}">
                ${CAT_ICONS[s.category] || '🏫'} ${escHtml(s.name)}
              </div>
              <div style="font-size:12px; color:var(--text-secondary);">
                Categoria: ${escHtml(s.category || 'Spazio')} &bull; Stato: ${s.active === false ? '<span style="color:#f87171;">Disattivato</span>' : '<span style="color:#4ade80;">Attivo</span>'}
              </div>
            </div>
            <div class="sp-manage-actions">
              <button type="button" class="btn btn-secondary btn-sm sp-edit-space-btn" data-id="${escHtml(s.id)}" style="min-height:44px;">✏️ Modifica</button>
              <button type="button" class="btn btn-ghost btn-sm sp-toggle-space-btn" data-id="${escHtml(s.id)}" data-active="${s.active === false ? '0' : '1'}" style="min-height:44px;">
                ${s.active === false ? '✅ Attiva' : '⏸️ Disattiva'}
              </button>
              <button type="button" class="btn btn-ghost btn-sm sp-del-space-btn" data-id="${escHtml(s.id)}" style="color:var(--danger-text); min-height:44px; min-width:44px;">🗑️</button>
            </div>
          </div>
        `).join('')}
      </div>
    `;

    const addForm = target.querySelector('#sp-add-space-form');
    addForm.onsubmit = async (e) => {
      e.preventDefault();
      const name = target.querySelector('#sp-new-name').value.trim();
      const category = target.querySelector('#sp-new-cat').value;
      if (!name) return;
      const btn = target.querySelector('#sp-new-submit');
      btn.disabled = true;
      try {
        await API.post('/spaces', { name, category });
        APP.toast(`Spazio "${name}" aggiunto!`, 'success');
        await reloadFn();
      } catch (err) {
        APP.toast(err.message || 'Errore aggiunta spazio', 'error');
        btn.disabled = false;
      }
    };

    target.querySelectorAll('.sp-edit-space-btn').forEach(btn => {
      btn.onclick = () => {
        const sp = _spaces.find(x => String(x.id) === String(btn.dataset.id));
        if (!sp) return;
        const ov = APP.modal({
          title: '✏️ Modifica Spazio',
          size: 'modal-sm',
          body: `
            <div class="form-group">
              <label>Nome Spazio *</label>
              <input type="text" id="m-sp-name" class="form-control" value="${escHtml(sp.name)}" required>
            </div>
            <div class="form-group">
              <label>Categoria</label>
              <select id="m-sp-cat" class="form-control">
                ${['Aula', 'Laboratorio', 'LIM', 'Spazio', 'Carrello'].map(c => `<option value="${c}" ${sp.category === c ? 'selected' : ''}>${c}</option>`).join('')}
              </select>
            </div>
          `,
          footer: `<button type="button" class="btn btn-ghost" id="m-sp-cancel">Annulla</button><button type="button" class="btn btn-primary" id="m-sp-save">✅ Salva</button>`
        });
        ov.querySelector('#m-sp-cancel').onclick = () => ov.remove();
        ov.querySelector('#m-sp-save').onclick = async () => {
          const newName = ov.querySelector('#m-sp-name').value.trim();
          const newCat = ov.querySelector('#m-sp-cat').value;
          if (!newName) { APP.toast('Inserisci un nome valido', 'warning'); return; }
          const saveBtn = ov.querySelector('#m-sp-save');
          saveBtn.disabled = true;
          try {
            await API.put(`/spaces/${sp.id}`, { name: newName, category: newCat });
            ov.remove();
            APP.toast('Spazio aggiornato!', 'success');
            await reloadFn();
          } catch (err) {
            APP.toast(err.message || 'Errore aggiornamento', 'error');
            saveBtn.disabled = false;
          }
        };
      };
    });

    target.querySelectorAll('.sp-toggle-space-btn').forEach(btn => {
      btn.onclick = async () => {
        const id = btn.dataset.id;
        const currentlyActive = btn.dataset.active === '1';
        btn.disabled = true;
        try {
          await API.put(`/spaces/${id}`, { active: !currentlyActive });
          APP.toast(currentlyActive ? 'Spazio disattivato' : 'Spazio riattivato', 'success');
          await reloadFn();
        } catch (err) {
          APP.toast(err.message || 'Errore aggiornamento', 'error');
          btn.disabled = false;
        }
      };
    });

    target.querySelectorAll('.sp-del-space-btn').forEach(btn => {
      btn.onclick = async () => {
        const sp = _spaces.find(x => String(x.id) === String(btn.dataset.id));
        if (!sp) return;
        if (!await APP.confirm(`Eliminare lo spazio "${sp.name}" dall'elenco?`)) return;
        btn.disabled = true;
        try {
          await API.del(`/spaces/${sp.id}`);
          APP.toast('Spazio eliminato', 'success');
          await reloadFn();
        } catch (err) {
          APP.toast(err.message || 'Errore eliminazione', 'error');
          btn.disabled = false;
        }
      };
    });
  }

  return { render, renderManage };
})();
