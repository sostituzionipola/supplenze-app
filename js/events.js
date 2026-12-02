/**
 * EVENTS.JS
 * Gestione degli eventi scolastici (classi, docenti, orario, giorno e spazio collegato).
 */
var EventsView = (() => {
  const HOURS = [8, 9, 10, 11, 12, 13, 14, 15];
  let _yearId, _teachers = [], _classes = [], _spaces = [], _bookings = [];
  let _filterPeriod = 'upcoming'; // 'upcoming' | 'all' | 'past'
  let _currentEvents = []; // Cache locale per la modifica rapida

  function getTodayYmd() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function formatHoursList(hours) {
    if (!Array.isArray(hours) || !hours.length) return '';
    const sorted = [...hours].map(Number).filter(h => !isNaN(h)).sort((a, b) => a - b);
    if (!sorted.length) return '';
    // Raggruppa ore consecutive in intervalli (es. 9,10 -> 09:00-11:00)
    const ranges = [];
    let start = sorted[0];
    let prev = sorted[0];
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i] === prev + 1) {
        prev = sorted[i];
      } else {
        ranges.push(`${String(start).padStart(2, '0')}:00–${String(prev + 1).padStart(2, '0')}:00`);
        start = sorted[i];
        prev = sorted[i];
      }
    }
    ranges.push(`${String(start).padStart(2, '0')}:00–${String(prev + 1).padStart(2, '0')}:00`);
    return ranges.join(', ');
  }

  async function render(container, state) {
    if (!state.yearId) {
      container.innerHTML = `
        <div class="empty-state" style="padding:40px">
          <div class="icon" style="font-size:48px; margin-bottom:16px;">📅</div>
          <h3 style="margin-bottom:8px;">Eventi Scolastici</h3>
          <p style="color:var(--text-secondary); max-width:400px; margin:0 auto 20px;">
            Seleziona l'<strong>Anno Scolastico</strong> per visualizzare o aggiungere eventi.
          </p>
        </div>`;
      return;
    }

    _yearId = state.yearId;
    container.innerHTML = '<div class="loading-overlay"><div class="spinner"></div> Caricamento eventi...</div>';

    try {
      const [events, teachers, classes, spaces, bookings] = await Promise.all([
        API.get(`/events?year_id=${_yearId}`),
        API.get(`/teachers?year_id=${_yearId}`),
        API.get(`/settings/classes?year_id=${_yearId}`),
        API.get('/spaces?include_inactive=1').catch(() => []),
        API.get(`/space-bookings?year_id=${_yearId}`).catch(() => [])
      ]);

      _teachers = teachers || [];
      _classes = classes || [];
      _spaces = spaces || [];
      _bookings = bookings || [];
      _currentEvents = events || [];

      const today = getTodayYmd();
      const upcomingCount = _currentEvents.filter(e => (e.date || '') >= today).length;
      const pastCount = _currentEvents.filter(e => (e.date || '') < today).length;
      const isBacheca = state.user?.role === 'bacheca';

      const filteredEvents = _currentEvents.filter(e => {
        if (_filterPeriod === 'upcoming') return (e.date || '') >= today;
        if (_filterPeriod === 'past') return (e.date || '') < today;
        return true;
      }).sort((a, b) => {
        const da = new Date(a.date).getTime();
        const db = new Date(b.date).getTime();
        return _filterPeriod === 'past' ? (db - da) : (da - db);
      });

      container.innerHTML = `
        <style>
          .ev-filter-bar { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 16px; }
          .ev-filter-btn {
            min-height: 40px; padding: 0 14px; border-radius: 10px; border: 1px solid var(--border);
            background: var(--bg-secondary); color: var(--text-primary); font-size: 13px; font-weight: 600;
            cursor: pointer; transition: border-color 0.15s, background 0.15s;
          }
          .ev-filter-btn:hover { border-color: var(--accent); background: var(--bg-hover); }
          .ev-filter-btn.active { background: #4f46e5; border-color: #4f46e5; color: #ffffff; }
          .ev-space-badge {
            display: inline-flex; align-items: center; gap: 5px; font-size: 12px; font-weight: 700;
            padding: 3px 10px; border-radius: 999px; background: rgba(99, 102, 241, 0.2);
            color: #c7d2fe; border: 1px solid rgba(129, 140, 248, 0.4);
          }
          .ev-hours-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(125px, 1fr)); gap: 8px; margin-top: 8px; }
          .ev-hour-pill {
            min-height: 44px; padding: 6px 10px; border-radius: 8px; border: 1.5px solid var(--border);
            background: var(--bg-primary); color: var(--text-primary); font-size: 12px; font-weight: 600;
            display: flex; flex-direction: column; justify-content: center; gap: 2px; cursor: pointer; text-align: left;
          }
          .ev-hour-pill:hover:not(:disabled) { border-color: #4ade80; }
          .ev-hour-pill.selected { border-color: #4ade80; background: rgba(35, 134, 54, 0.28); }
          .ev-hour-pill:disabled { cursor: not-allowed; opacity: 0.85; border-color: rgba(248, 113, 113, 0.45); background: rgba(248, 113, 113, 0.1); }
          .ev-modal-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
          @media (max-width: 768px) {
            .ev-filter-bar { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
            .ev-filter-btn { width: 100%; min-height: 44px; padding: 0 8px; font-size: 12.5px; text-align: center; }
            #event-add-btn { width: 100%; justify-content: center; min-height: 44px; }
            .event-card { flex-direction: column !important; }
            .event-date-box {
              width: 100% !important; flex-direction: row !important; justify-content: flex-start !important;
              gap: 10px; padding: 10px 14px !important; border-right: none !important;
              border-bottom: 1px solid var(--border);
            }
            .event-date-box > div:nth-child(2) { font-size: 20px !important; }
            .event-content { padding: 14px !important; }
            .event-details { grid-template-columns: 1fr !important; gap: 10px !important; }
            .ev-modal-grid { grid-template-columns: 1fr; }
            .ev-hours-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
            .ev-hour-pill { min-height: 48px; }
          }
        </style>

        <div class="page-header" style="margin-bottom: 18px;">
          <div class="flex justify-between items-center" style="flex-wrap:wrap; gap:12px;">
            <div>
              <div class="page-title">📅 Eventi Scolastici</div>
              <p class="text-muted" style="font-size: 13px; margin-top: 4px;">Pianificazione, condivisione attività e prenotazione spazio collegata</p>
            </div>
            ${!isBacheca ? `
            <button class="btn btn-primary" id="event-add-btn" style="min-height:44px;">
              <span style="font-size: 18px; margin-right: 8px;">+</span> Aggiungi Evento
            </button>` : ''}
          </div>
        </div>

        <div class="ev-filter-bar" role="tablist">
          <button type="button" class="ev-filter-btn ${_filterPeriod === 'upcoming' ? 'active' : ''}" data-period="upcoming">
            🔜 Prossimi (${upcomingCount})
          </button>
          <button type="button" class="ev-filter-btn ${_filterPeriod === 'all' ? 'active' : ''}" data-period="all">
            📋 Tutti (${_currentEvents.length})
          </button>
          <button type="button" class="ev-filter-btn ${_filterPeriod === 'past' ? 'active' : ''}" data-period="past">
            🕘 Passati (${pastCount})
          </button>
        </div>

        <div class="events-container">
          ${renderEventsList(filteredEvents)}
        </div>
      `;

      container.querySelector('#event-add-btn')?.addEventListener('click', () => openEventModal(container, state));
      container.querySelectorAll('.ev-filter-btn').forEach(btn => {
        btn.onclick = () => {
          _filterPeriod = btn.dataset.period;
          render(container, state);
        };
      });

    } catch (e) {
      container.innerHTML = `<div class="empty-state">❌ Errore caricamento eventi: ${escHtml(e.message)}</div>`;
    }
  }

  function renderEventsList(list) {
    if (!list.length) {
      const msg = _filterPeriod === 'upcoming'
        ? 'Nessun evento futuro in programma. Puoi visualizzare "Tutti" o aggiungerne uno nuovo.'
        : (_filterPeriod === 'past' ? 'Nessun evento passato registrato.' : 'Inizia aggiungendo il primo evento per quest\'anno scolastico.');
      return `
        <div class="empty-state" style="padding: 60px; background: var(--bg-secondary); border-radius: 16px; border: 2px dashed var(--border);">
          <div style="font-size: 48px; margin-bottom: 16px;">🗓️</div>
          <h3>Nessun evento programmato</h3>
          <p class="text-muted">${msg}</p>
        </div>
      `;
    }

    return `
      <div class="events-list" style="display: flex; flex-direction: column; gap: 16px;">
        ${list.map(event => renderEventCard(event)).join('')}
      </div>
    `;
  }

  function renderEventCard(e) {
    const eventDate = new Date((e.date || getTodayYmd()) + 'T12:00:00');
    const day = eventDate.getDate();
    const month = eventDate.toLocaleDateString('it-IT', { month: 'short' }).toUpperCase();
    const weekday = eventDate.toLocaleDateString('it-IT', { weekday: 'short' });

    const classNames = (Array.isArray(e.class_ids) ? e.class_ids : []).map(id => _classes.find(c => c.id == id)?.name).filter(Boolean).join(', ');
    const teacherNames = (Array.isArray(e.teacher_ids) ? e.teacher_ids : []).map(id => _teachers.find(t => t.id == id)?.name).filter(Boolean).join(', ');

    const spaceObj = e.space_id ? _spaces.find(s => String(s.id) === String(e.space_id)) : null;
    const spaceName = spaceObj?.name || e.space_name || '';
    const displayTime = e.time_range || formatHoursList(e.hours) || '—';

    const creator = e.created_by_name || 'Docente';
    const isBacheca = APP.getState().user?.role === 'bacheca';
    const canDelete = !isBacheca && (APP.isAdmin() || (APP.getState().user?.username === e.created_by));

    return `
      <div class="event-card" style="display: flex; background: var(--bg-secondary); border: 1px solid var(--border); border-radius: 12px; overflow: hidden; transition: transform 0.2s, box-shadow 0.2s; box-shadow: var(--shadow);">
        <div class="event-date-box" style="width: 80px; background: var(--bg-primary); display: flex; flex-direction: column; align-items: center; justify-content: center; border-right: 1px solid var(--border); padding: 12px; flex-shrink:0;">
          <div style="font-size: 11px; font-weight: 700; color: var(--text-muted); text-transform: uppercase;">${weekday}</div>
          <div style="font-size: 28px; font-weight: 800; color: var(--accent); line-height: 1;">${day}</div>
          <div style="font-size: 12px; font-weight: 700; color: var(--text-primary);">${month}</div>
        </div>
        
        <div class="event-content" style="flex: 1; padding: 16px; display: flex; flex-direction: column; gap: 12px; min-width:0;">
          <div class="flex justify-between items-start" style="gap:10px;">
            <div style="display:flex; flex-wrap:wrap; align-items:center; gap:8px;">
              <h3 style="margin: 0; font-size: 18px; color: var(--text-primary); font-weight: 700;">${escHtml(e.title)}</h3>
              ${spaceName ? `<span class="ev-space-badge">🏫 ${escHtml(spaceName)}</span>` : ''}
            </div>
            <div class="flex gap-4">
              ${canDelete ? `<button class="btn btn-ghost btn-sm" onclick="EventsView.openEventEdit('${escHtml(e.id)}')" title="Modifica">🖊️</button>` : ''}
              ${canDelete ? `<button class="btn btn-ghost btn-sm" onclick="EventsView.deleteEvent('${escHtml(e.id)}')" style="color: var(--danger-text)" title="Elimina">🗑️</button>` : ''}
            </div>
          </div>
          
          <div class="event-details" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 16px; margin-top: 4px;">
            <div class="detail-item">
              <span style="font-size: 11px; text-transform: uppercase; color: var(--text-muted); font-weight: 700; display: block; margin-bottom: 4px;">🏢 Classi</span>
              <span style="font-size: 14px; font-weight: 600; color: var(--text-primary);">${escHtml(classNames || 'Tutte')}</span>
            </div>
            <div class="detail-item">
              <span style="font-size: 11px; text-transform: uppercase; color: var(--text-muted); font-weight: 700; display: block; margin-bottom: 4px;">👨‍🏫 Docenti</span>
              <span style="font-size: 14px; font-weight: 600; color: var(--text-primary);">${escHtml(teacherNames || '—')}</span>
            </div>
            <div class="detail-item">
              <span style="font-size: 11px; text-transform: uppercase; color: var(--text-muted); font-weight: 700; display: block; margin-bottom: 4px;">🕒 Orario</span>
              <span style="font-size: 14px; font-weight: 600; color: var(--text-primary);">${escHtml(displayTime)}</span>
            </div>
            ${spaceName ? `
            <div class="detail-item">
              <span style="font-size: 11px; text-transform: uppercase; color: var(--text-muted); font-weight: 700; display: block; margin-bottom: 4px;">🏫 Spazio Prenotato</span>
              <span style="font-size: 14px; font-weight: 600; color: #c7d2fe;">${escHtml(spaceName)}</span>
            </div>` : ''}
          </div>
          
          ${e.description ? `
            <div style="margin-top: 8px; padding: 12px; background: var(--bg-primary); border-radius: 8px; border-left: 4px solid var(--accent); position: relative;">
               <span style="position: absolute; top: -10px; left: 10px; background: var(--bg-secondary); padding: 0 6px; font-size: 10px; font-weight: 800; color: var(--accent); text-transform: uppercase; border: 1px solid var(--border); border-radius: 4px;">Note</span>
               <div style="font-size: 13px; color: var(--text-primary); line-height: 1.5; white-space: pre-wrap;">${escHtml(e.description)}</div>
            </div>` : ''}
          
          <div class="event-footer" style="margin-top: 4px; display: flex; align-items: center; gap: 8px; font-size: 11px; color: var(--text-muted);">
            <div class="user-avatar-mini" style="width: 18px; height: 18px; background: var(--accent); color: white; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-weight: 700;">${escHtml(creator.charAt(0))}</div>
            <span>Aggiunto da <strong>${escHtml(creator)}</strong></span>
          </div>
        </div>
      </div>
    `;
  }

  async function openEventModal(container, state, eventToEdit = null) {
    const isEdit = !!eventToEdit;
    const activeSpaces = _spaces.filter(s => s.active !== false || (isEdit && String(s.id) === String(eventToEdit.space_id)));
    const selectedHours = new Set(Array.isArray(eventToEdit?.hours) ? eventToEdit.hours.map(Number) : []);

    const ov = APP.modal({
      title: isEdit ? '🖊️ Modifica Evento' : '📅 Programma Nuovo Evento',
      size: 'modal-md',
      body: `
        <div class="form-group">
          <label>Titolo Evento *</label>
          <input type="text" id="ev-m-title" value="${isEdit ? escHtml(eventToEdit.title) : ''}" placeholder="Es: Progetto Scacchi, Incontro Orientamento..." required/>
        </div>
        
        <div class="form-group">
          <label>Data *</label>
          <input type="date" id="ev-m-date" value="${isEdit ? escHtml(eventToEdit.date) : getTodayYmd()}" required/>
        </div>

        <div class="form-group">
          <label>🏫 Spazio Scolastico da Prenotare (opzionale)</label>
          <select id="ev-m-space" class="form-control">
            <option value="">-- Nessuno spazio / Attività esterna --</option>
            ${activeSpaces.map(s => `<option value="${escHtml(s.id)}" ${(isEdit && String(eventToEdit.space_id || '') === String(s.id)) ? 'selected' : ''}>${escHtml(s.name)}</option>`).join('')}
          </select>
          <small style="color:var(--text-secondary); font-size:11.5px;">Se scegli uno spazio, le fasce orarie selezionate verranno bloccate automaticamente anche in Prenotazione Spazi (senza limite di 2 settimane).</small>
        </div>

        <div id="ev-m-hours-section" style="display:none; margin-bottom:14px; padding:12px; background:var(--bg-secondary); border:1px solid var(--border); border-radius:10px;">
          <div style="font-weight:700; font-size:12.5px; color:var(--text-primary); margin-bottom:4px;">🕒 Seleziona Fasce Orarie da Prenotare nello Spazio *</div>
          <div style="font-size:11.5px; color:var(--text-secondary);">Le fasce già occupate quel giorno sono bloccate.</div>
          <div id="ev-m-hours-grid" class="ev-hours-grid"></div>
        </div>

        <div class="ev-modal-grid">
          <div class="form-group">
            <label>Classi Coinvolte</label>
            <select id="ev-m-classes" multiple placeholder="Seleziona classi">
              ${_classes.map(c => `<option value="${c.id}" ${(isEdit && (eventToEdit.class_ids || []).some(id => id == c.id)) ? 'selected' : ''}>${escHtml(c.name)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>Docenti Coinvolti</label>
            <select id="ev-m-teachers" multiple placeholder="Seleziona docenti">
              ${_teachers.map(t => `<option value="${t.id}" ${(isEdit && (eventToEdit.teacher_ids || []).some(id => id == t.id)) ? 'selected' : ''}>${escHtml(t.name)}</option>`).join('')}
            </select>
          </div>
        </div>

        <div class="form-group">
          <label>Fascia Oraria / Ore (es: 2ª - 4ª ora, oppure 09:00 - 11:00)</label>
          <input type="text" id="ev-m-time" value="${isEdit ? escHtml(eventToEdit.time_range || '') : ''}" placeholder="Inserisci orario..."/>
        </div>

        <div class="form-group">
          <label>Descrizione / Note (opzionale)</label>
          <textarea id="ev-m-desc" rows="3" placeholder="Aggiungi dettagli dell'evento...">${isEdit ? escHtml(eventToEdit.description || '') : ''}</textarea>
        </div>
      `,
      footer: `
        <button type="button" class="btn btn-ghost" id="ev-m-cancel">Annulla</button>
        <button type="button" class="btn btn-primary" id="ev-m-save">✅ ${isEdit ? 'Salva Modifiche' : 'Pubblica Evento'}</button>
      `
    });

    const spaceSel = ov.querySelector('#ev-m-space');
    const dateInp = ov.querySelector('#ev-m-date');
    const hoursSection = ov.querySelector('#ev-m-hours-section');
    const hoursGrid = ov.querySelector('#ev-m-hours-grid');
    const timeInp = ov.querySelector('#ev-m-time');
    let lastAutoTime = isEdit ? formatHoursList(eventToEdit.hours) : '';

    const renderSpaceHours = () => {
      const spId = spaceSel.value;
      const dt = dateInp.value;
      if (!spId) {
        hoursSection.style.display = 'none';
        return;
      }
      hoursSection.style.display = 'block';
      const dayBk = _bookings.filter(b =>
        String(b.space_id) === String(spId) &&
        b.date === dt &&
        (!isEdit || String(b.event_id || '') !== String(eventToEdit.id))
      );
      const takenMap = {};
      dayBk.forEach(b => { takenMap[Number(b.hour)] = b; });

      // Rimuove eventuali selezioni in conflitto
      [...selectedHours].forEach(h => { if (takenMap[h]) selectedHours.delete(h); });

      hoursGrid.innerHTML = HOURS.map(h => {
        const taken = takenMap[h];
        if (taken) {
          const who = taken.event_title ? `Evento: ${taken.event_title}` : (taken.teacher_name || 'Occupato');
          return `
            <button type="button" class="ev-hour-pill" disabled title="${escHtml(who)}">
              <span>🔒 ${h}:00–${h + 1}:00</span>
              <span style="font-size:10.5px; color:#fca5a5; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escHtml(who)}</span>
            </button>`;
        }
        const isSel = selectedHours.has(h);
        return `
          <button type="button" class="ev-hour-pill ${isSel ? 'selected' : ''}" data-ev-hour="${h}">
            <span>${isSel ? '✅' : '➕'} ${h}:00–${h + 1}:00</span>
            <span style="font-size:10.5px; color:${isSel ? '#86efac' : '#4ade80'};">${isSel ? 'Selezionata' : 'Libera'}</span>
          </button>`;
      }).join('');

      hoursGrid.querySelectorAll('[data-ev-hour]').forEach(btn => {
        btn.onclick = () => {
          const h = Number(btn.dataset.evHour);
          if (selectedHours.has(h)) selectedHours.delete(h);
          else selectedHours.add(h);
          const autoTxt = formatHoursList([...selectedHours]);
          if (!timeInp.value.trim() || timeInp.value.trim() === lastAutoTime) {
            timeInp.value = autoTxt;
          }
          lastAutoTime = autoTxt;
          renderSpaceHours();
        };
      });
    };

    spaceSel.onchange = renderSpaceHours;
    dateInp.onchange = renderSpaceHours;
    renderSpaceHours();

    // Inizializza TomSelect
    setTimeout(() => {
      new TomSelect(ov.querySelector('#ev-m-classes'), { plugins: ['remove_button'], closeAfterSelect: false });
      new TomSelect(ov.querySelector('#ev-m-teachers'), { plugins: ['remove_button'], closeAfterSelect: false });
    }, 50);

    ov.querySelector('#ev-m-cancel').onclick = () => ov.remove();
    ov.querySelector('#ev-m-save').onclick = async () => {
      const title = ov.querySelector('#ev-m-title').value.trim();
      const date = dateInp.value;
      const classIds = Array.from(ov.querySelector('#ev-m-classes').selectedOptions).map(o => parseInt(o.value));
      const teacherIds = Array.from(ov.querySelector('#ev-m-teachers').selectedOptions).map(o => parseInt(o.value));
      const spaceId = spaceSel.value || null;
      const spaceObj = spaceId ? _spaces.find(s => String(s.id) === String(spaceId)) : null;
      const spaceName = spaceObj ? spaceObj.name : '';
      const hoursArr = spaceId ? [...selectedHours].sort((a, b) => a - b) : [];
      const timeRange = timeInp.value.trim() || formatHoursList(hoursArr);
      const description = ov.querySelector('#ev-m-desc').value.trim();

      if (!title || !date) {
        APP.toast('Titolo e data sono obbligatori', 'error');
        return;
      }
      if (spaceId && !hoursArr.length) {
        APP.toast('Seleziona almeno una fascia oraria per prenotare lo spazio scelto.', 'warning');
        return;
      }

      const saveBtn = ov.querySelector('#ev-m-save');
      saveBtn.disabled = true;
      saveBtn.textContent = 'Salvataggio...';

      const user = APP.getState().user;
      const classNamesStr = classIds.map(id => _classes.find(c => c.id == id)?.name).filter(Boolean).join(', ');
      const eventData = {
        title,
        date,
        class_ids: classIds,
        teacher_ids: teacherIds,
        time_range: timeRange,
        description,
        space_id: spaceId,
        space_name: spaceName,
        hours: hoursArr,
        school_year_id: _yearId
      };

      try {
        if (isEdit) {
          // 1. Prima sincronizza/valida lo spazio (se c'è conflitto lancia errore prima di alterare l'evento)
          await API.post('/space-bookings/sync-event', {
            ...eventData,
            id: eventToEdit.id,
            class_names: classNamesStr,
            created_by: eventToEdit.created_by || user?.username || 'unknown',
            created_by_name: eventToEdit.created_by_name || user?.teacher?.name || user?.username || 'Docente'
          });
          await API.put(`/events/${eventToEdit.id}`, eventData);
          APP.toast(spaceId ? 'Evento e prenotazione spazio aggiornati!' : 'Evento aggiornato!', 'success');
        } else {
          const created = await API.post('/events', {
            ...eventData,
            created_by: user?.username || 'unknown',
            created_by_name: user?.teacher?.name || user?.username || 'Docente'
          });
          if (spaceId && created?.id) {
            try {
              await API.post('/space-bookings/sync-event', {
                ...eventData,
                id: created.id,
                class_names: classNamesStr,
                created_by: user?.username || 'unknown',
                created_by_name: user?.teacher?.name || user?.username || 'Docente'
              });
            } catch (syncErr) {
              // Rollback pulito se la transazione spazio ha rilevato un conflitto simultaneo
              await API.del(`/events/${created.id}`).catch(() => {});
              throw syncErr;
            }
          }
          APP.toast(spaceId ? 'Evento pubblicato e spazio prenotato!' : 'Evento aggiunto!', 'success');
        }

        ov.remove();
        render(container, state);
      } catch (err) {
        APP.toast('Errore: ' + err.message, 'error');
        saveBtn.disabled = false;
        saveBtn.textContent = isEdit ? '✅ Salva Modifiche' : '✅ Pubblica Evento';
      }
    };
  }

  function openEventEdit(id) {
    const event = _currentEvents.find(e => String(e.id) === String(id));
    if (event) openEventModal(document.getElementById('content-area'), APP.getState(), event);
  }

  async function deleteEvent(id) {
    if (await APP.confirm('Sei sicuro di voler eliminare questo evento? Eventuali fasce di spazio prenotate verranno liberate automaticamente.')) {
      try {
        await API.del(`/space-bookings/by-event/${id}`).catch(() => {});
        await API.del(`/events/${id}`);
        APP.toast('Evento eliminato e spazio liberato', 'success');
        EventsView.render(document.getElementById('content-area'), APP.getState());
      } catch (err) {
        APP.toast('Errore: ' + err.message, 'error');
      }
    }
  }

  return { render, deleteEvent, openEventEdit };
})();
