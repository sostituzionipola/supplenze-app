/**
 * BACHECA_PREVIEW.JS — Pannello Semplificato Bacheca Proiezione
 * Modalità: Solo Registro | Solo Canva | Solo Video (se presenti) | Rotazione completa
 * Gestione multi-video: Upload file .mp4/.webm (Firebase Storage) o link Drive/YouTube, attiva/disattiva e rimuovi.
 */
var BachecaPreviewView = (() => {
  const PUBLIC_BASE_URL = 'https://sostituzionipola.github.io/supplenze-app/';
  let _previewDate = null;
  let _state = null;

  function getTodayYmd() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function formatMinSec(totalSec) {
    const s = Math.max(0, Number(totalSec) || 0);
    if (s === 0) return 'Fino a fine video';
    const m = Math.floor(s / 60);
    const r = s % 60;
    if (m === 0) return `${r}s`;
    return r === 0 ? `${m}m` : `${m}m ${String(r).padStart(2, '0')}s`;
  }

  function buildShareUrl(token, mode = null, useCurrentOrigin = false) {
    const base = useCurrentOrigin
      ? (window.location.origin + window.location.pathname.replace(/[^/]*$/, ''))
      : PUBLIC_BASE_URL;
    const params = new URLSearchParams();
    if (token) params.set('k', token);
    if (mode) params.set('mode', mode);
    const qs = params.toString();
    return qs ? `${base}bacheca.html?${qs}` : `${base}bacheca.html`;
  }

  function buildIframeUrl(cfg, dateStr, yearId) {
    const params = new URLSearchParams();
    params.set('preview', '1');
    if (cfg.token) params.set('k', cfg.token);
    if (cfg.mode) params.set('mode', cfg.mode);
    if (dateStr) params.set('date', dateStr);
    if (yearId) params.set('year_id', String(yearId));
    params.set('show_events', cfg.show_events !== false ? '1' : '0');
    return `./bacheca.html?${params.toString()}`;
  }

  async function render(container, state) {
    _state = state;
    if (!APP.isAdmin()) {
      container.innerHTML = `
        <div class="empty-state" style="max-width:600px; margin:40px auto; text-align:center;">
          <div class="icon" style="font-size:48px;">🔒</div>
          <h3>Accesso non autorizzato</h3>
          <p style="color:var(--text-secondary);">La gestione della Bacheca Proiezione è riservata agli Amministratori.</p>
        </div>`;
      return;
    }

    if (!_previewDate) _previewDate = getTodayYmd();
    container.innerHTML = '<div class="loading-overlay"><div class="spinner"></div> Caricamento bacheca...</div>';

    try {
      let cfg = await API.get('/board/config');
      if (!cfg?.token) {
        cfg = await API.post('/board/config/regenerate-token');
      }
      paint(container, cfg);
    } catch (e) {
      container.innerHTML = `<div class="empty-state">❌ Errore caricamento bacheca: ${escHtml(e.message)}</div>`;
    }
  }

  function paint(container, cfg) {
    const mode = cfg.mode || 'both';
    const regSec = Number(cfg.registry_seconds) || 10;
    const canvaSec = Number(cfg.canva_seconds) || 45;
    const showEvents = cfg.show_events !== false;
    const videos = Array.isArray(cfg.videos) ? cfg.videos : [];
    const activeVideos = videos.filter(v => v && v.active !== false && v.url);
    const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
    const shareLink = buildShareUrl(cfg.token, null, false);
    const openLink = buildShareUrl(cfg.token, null, isLocal);
    const iframeSrc = buildIframeUrl(cfg, _previewDate, _state.yearId);

    container.innerHTML = `
      <style>
        .bp-wrap { width: 100%; max-width: 1180px; margin: 0 auto; padding: 0 4px 40px; }
        .bp-bar {
          display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
          gap: 10px; background: var(--bg-card); border: 1px solid var(--border);
          border-radius: 14px; padding: 12px 16px; margin-bottom: 14px;
        }
        .bp-modes { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
        .bp-mode-btn {
          min-height: 42px; padding: 0 15px; border-radius: 10px; border: 1px solid var(--border);
          background: var(--bg-secondary); color: var(--text-primary); font-size: 13.5px; font-weight: 700;
          cursor: pointer; transition: border-color 0.15s, background 0.15s;
        }
        .bp-mode-btn:hover { border-color: var(--accent); background: var(--bg-hover); }
        .bp-mode-btn.active { background: #4f46e5; border-color: #4f46e5; color: #ffffff; }
        .bp-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }

        .bp-frame-shell {
          position: relative; width: 100%; aspect-ratio: 16 / 9; min-height: 360px;
          border-radius: 14px; overflow: hidden; border: 2px solid var(--border-thick);
          background: #0b1120; box-shadow: 0 12px 30px rgba(0, 0, 0, 0.35); margin-bottom: 14px;
        }
        .bp-frame { position: absolute; top: 0; left: 0; width: 100%; height: 100%; border: none; display: block; }

        .bp-section-card {
          background: var(--bg-card); border: 1px solid var(--border); border-radius: 14px;
          padding: 16px 18px; margin-bottom: 14px;
        }
        .bp-vid-form-grid {
          display: grid; grid-template-columns: 1fr 1.5fr 170px auto; gap: 10px; align-items: end;
        }
        .bp-minsec-box { display: flex; align-items: center; gap: 5px; }
        .bp-minsec-box input { width: 62px; text-align: center; padding: 6px 4px; }
        .bp-minsec-box span { font-size: 12px; font-weight: 700; color: var(--text-secondary); }
        .bp-vid-upload-grid {
          display: grid; grid-template-columns: 1.4fr 1fr auto; gap: 10px; align-items: end;
          margin-top: 10px; padding-top: 10px; border-top: 1px dashed var(--border);
        }
        .bp-vid-row {
          display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
          gap: 10px; padding: 11px 14px; border-radius: 10px;
          background: var(--bg-secondary); border: 1px solid var(--border); margin-top: 8px;
        }
        .bp-vid-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
        .bp-progress-wrap {
          display: none; margin-top: 10px; background: var(--bg-secondary); border-radius: 8px;
          overflow: hidden; border: 1px solid var(--border); height: 26px; position: relative;
        }
        .bp-progress-bar {
          height: 100%; width: 0%; background: #4f46e5; transition: width 0.2s;
        }
        .bp-progress-txt {
          position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
          font-size: 12px; font-weight: 700; color: #ffffff;
        }

        .bp-adv {
          background: var(--bg-card); border: 1px solid var(--border); border-radius: 14px; overflow: hidden;
        }
        .bp-adv summary {
          padding: 13px 18px; cursor: pointer; font-weight: 700; font-size: 14px;
          color: var(--text-primary); list-style: none; display: flex; align-items: center; justify-content: space-between;
        }
        .bp-adv summary::-webkit-details-marker { display: none; }
        .bp-adv-body {
          padding: 16px 18px; border-top: 1px solid var(--border);
          display: flex; flex-direction: column; gap: 14px;
        }
        .bp-adv-row { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
        .bp-both-controls { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }

        @media (max-width: 768px) {
          .bp-wrap { padding: 0 0 32px; overflow-x: hidden; }
          .bp-bar { flex-direction: column; align-items: stretch; padding: 12px; gap: 10px; }
          .bp-modes { display: grid; grid-template-columns: repeat(auto-fit, minmax(105px, 1fr)); gap: 6px; width: 100%; }
          .bp-mode-btn { width: 100%; min-height: 44px; padding: 0 6px; font-size: 12.5px; text-align: center; }
          .bp-both-controls { grid-column: 1 / -1; display: grid; grid-template-columns: 1fr 1fr; gap: 8px; width: 100%; }
          .bp-both-controls select { width: 100% !important; min-height: 44px !important; }
          .bp-both-controls button { grid-column: 1 / -1; width: 100%; min-height: 44px !important; justify-content: center; }
          .bp-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; width: 100%; }
          .bp-actions a, .bp-actions button { width: 100%; min-height: 44px !important; justify-content: center; padding: 0 10px !important; font-size: 13px; }
          .bp-frame-shell { aspect-ratio: 16 / 9; min-height: 210px; height: auto; border-radius: 10px; }
          .bp-section-card { padding: 14px 12px; }
          .bp-vid-form-grid, .bp-vid-upload-grid { grid-template-columns: 1fr; }
          .bp-vid-form-grid input, .bp-vid-form-grid select, .bp-vid-form-grid button,
          .bp-vid-upload-grid input, .bp-vid-upload-grid button { width: 100%; min-height: 44px !important; }
          .bp-vid-row { flex-direction: column; align-items: stretch; }
          .bp-vid-actions { display: grid; grid-template-columns: 1fr 1fr auto; gap: 6px; width: 100%; }
          .bp-vid-actions button, .bp-vid-actions select { min-height: 44px !important; width: 100%; justify-content: center; }
          .bp-adv summary { padding: 13px 14px; font-size: 13.5px; min-height: 48px; }
          .bp-adv-body { padding: 14px 12px; }
          .bp-adv-row { flex-direction: column; align-items: stretch; }
          .bp-adv-row input[type="text"], .bp-adv-row button { width: 100%; min-height: 44px !important; justify-content: center; }
          .bp-date-nav-row { flex-direction: row !important; flex-wrap: nowrap !important; width: 100%; }
          .bp-date-nav-row input[type="date"] { flex: 1; width: auto !important; min-height: 44px !important; }
          .bp-date-nav-row button { width: auto !important; min-width: 44px; min-height: 44px !important; }
        }
      </style>

      <div class="bp-wrap">
        <div class="page-header" style="margin-bottom:14px;">
          <h1 class="page-title" style="font-size:21px; font-weight:800; display:flex; align-items:center; gap:8px;">
            📺 Bacheca Proiezione
          </h1>
          <p style="font-size:13px; color:var(--text-secondary); margin-top:3px;">
            Scegli cosa proiettare nell'atrio con l'account <strong style="color:var(--text-primary);">bacheca.pola@padregemelli.net</strong> — la TV si aggiorna in automatico
          </p>
        </div>

        <!-- BARRA ESSENZIALE: MODALITÀ + APRI / COPIA -->
        <div class="bp-bar">
          <div class="bp-modes" role="radiogroup" aria-label="Modalità proiezione bacheca">
            <button type="button" class="bp-mode-btn ${mode === 'registry' ? 'active' : ''}" data-mode="registry">
              📋 Solo Registro
            </button>
            <button type="button" class="bp-mode-btn ${mode === 'canva' ? 'active' : ''}" data-mode="canva">
              🎨 Solo Canva
            </button>
            ${activeVideos.length > 0 ? `
            <button type="button" class="bp-mode-btn ${mode === 'videos' ? 'active' : ''}" data-mode="videos">
              🎬 Solo Video (${activeVideos.length})
            </button>` : ''}
            <button type="button" class="bp-mode-btn ${mode === 'both' ? 'active' : ''}" data-mode="both">
              🔄 ${activeVideos.length > 0 ? 'Tutto in rotazione' : 'Entrambe'}
            </button>
            ${mode === 'both' ? `
              <div class="bp-both-controls">
                <select id="bp-reg-sec-sel" class="form-control" style="width:auto; height:42px; font-size:12.5px;" title="Durata schermata Registro Operativo">
                  ${[10, 15, 20, 30, 45, 60].map(s => `<option value="${s}" ${regSec === s ? 'selected' : ''}>Registro: ${s}s</option>`).join('')}
                </select>
                <select id="bp-canva-sec-sel" class="form-control" style="width:auto; height:42px; font-size:12.5px;" title="Durata presentazione Canva">
                  ${[20, 30, 45, 60, 90, 120, 180].map(s => `<option value="${s}" ${canvaSec === s ? 'selected' : ''}>Canva: ${s}s</option>`).join('')}
                </select>
                <button type="button" class="btn btn-ghost btn-sm" id="bp-next-slide" style="min-height:42px; padding:0 12px;" title="Passa subito alla schermata successiva nell'anteprima">
                  ⏭️ Cambia ora
                </button>
              </div>
            ` : ''}
          </div>

          <div class="bp-actions">
            <a href="${escHtml(openLink)}" target="_blank" rel="noopener" class="btn btn-primary btn-sm" style="min-height:42px; padding:0 16px; display:inline-flex; align-items:center; text-decoration:none; font-weight:700;">
              🖥️ Apri Proiezione
            </a>
            <button type="button" class="btn btn-secondary btn-sm" id="bp-copy-link" style="min-height:42px; padding:0 14px;">
              📋 Copia Link
            </button>
          </div>
        </div>

        <!-- ANTEPRIMA LIVE 16:9 -->
        <div class="bp-frame-shell">
          <iframe id="bp-preview-iframe" class="bp-frame" src="${escHtml(iframeSrc)}" title="Anteprima Bacheca Proiezione"></iframe>
        </div>

        <!-- GESTIONE MULTI-VIDEO (LINK GOOGLE DRIVE / YOUTUBE + UPLOAD LEGGERO) -->
        <div class="bp-section-card">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:12px;">
            <div>
              <div style="font-size:15px; font-weight:700; color:var(--text-primary);">🎬 Video in Rotazione (${activeVideos.length} ${activeVideos.length === 1 ? 'attivo' : 'attivi'})</div>
              <div style="font-size:12.5px; color:var(--text-secondary);">Incolla un link <strong>Google Drive</strong> (condiviso "Chiunque abbia il link") o <strong>YouTube</strong>, oppure carica una clip breve dal PC</div>
            </div>
          </div>

          <!-- 1. Aggiungi da Link Google Drive / YouTube (0 € e nessun limite di peso) -->
          <form id="bp-link-video-form" class="bp-vid-form-grid">
            <div class="form-group" style="margin:0;">
              <label style="font-size:12px;">Titolo (facoltativo)</label>
              <input type="text" id="bp-vid-link-title" class="form-control" placeholder="Es. Open Day, Progetto..." style="min-height:42px;"/>
            </div>
            <div class="form-group" style="margin:0;">
              <label style="font-size:12px;">🔗 Link Google Drive o YouTube *</label>
              <input type="text" id="bp-vid-link-url" class="form-control" placeholder="https://drive.google.com/file/d/... oppure youtu.be/..." style="min-height:42px;" required/>
            </div>
            <div class="form-group" style="margin:0;">
              <label style="font-size:12px;">Durata (min : sec)</label>
              <div class="bp-minsec-box">
                <input type="number" id="bp-vid-link-min" class="form-control" min="0" max="30" step="1" value="0" style="min-height:42px; font-size:13px;" title="Minuti"/>
                <span>m</span>
                <input type="number" id="bp-vid-link-sec" class="form-control" min="0" max="59" step="1" value="45" style="min-height:42px; font-size:13px;" title="Secondi"/>
                <span>s</span>
              </div>
            </div>
            <button type="submit" class="btn btn-primary btn-sm" id="bp-add-vid-link" style="min-height:42px; padding:0 16px; font-weight:700;">
              ➕ Aggiungi Video
            </button>
          </form>

          <!-- 2. Upload diretto opzionale per clip brevi (< 100 MB, sempre fino a fine video) -->
          <form id="bp-upload-video-form" class="bp-vid-upload-grid">
            <div class="form-group" style="margin:0;">
              <label style="font-size:12px;">Oppure carica clip breve dal PC (.mp4 / .webm, max 100 MB — tutta fino alla fine)</label>
              <input type="file" id="bp-vid-file" class="form-control" accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov" style="min-height:42px; padding:6px 10px;" required/>
            </div>
            <div class="form-group" style="margin:0;">
              <label style="font-size:12px;">Titolo clip (facoltativo)</label>
              <input type="text" id="bp-vid-title" class="form-control" placeholder="Es. Saluto Dirigente..." style="min-height:42px;"/>
            </div>
            <button type="submit" class="btn btn-secondary btn-sm" id="bp-vid-upload-btn" style="min-height:42px; padding:0 16px; font-weight:700;">
              ⬆️ Carica File
            </button>
          </form>

          <div class="bp-progress-wrap" id="bp-vid-progress">
            <div class="bp-progress-bar" id="bp-vid-progress-bar"></div>
            <div class="bp-progress-txt" id="bp-vid-progress-txt">Caricamento 0%</div>
          </div>

          ${videos.length > 0 ? `
            <div style="margin-top:14px;">
              ${videos.map((v, idx) => `
                <div class="bp-vid-row">
                  <div style="min-width:0;">
                    <div style="font-weight:700; font-size:14px; color:var(--text-primary); ${v.active === false ? 'opacity:0.5; text-decoration:line-through;' : ''}">
                      ${idx + 1}. 🎬 ${escHtml(v.title || 'Video')}
                    </div>
                    <div style="font-size:12px; color:var(--text-secondary);">
                      Tipo: <strong>${v.type === 'mp4' ? 'File Video' : (v.type === 'youtube' ? 'YouTube' : 'Google Drive')}</strong>
                      &bull; Durata: <strong>${formatMinSec(v.duration_seconds)}</strong>
                      &bull; ${v.active === false ? '<span style="color:#f87171;">In pausa</span>' : '<span style="color:#4ade80;">Attivo</span>'}
                    </div>
                  </div>
                  <div class="bp-vid-actions">
                    <div class="bp-minsec-box" data-vid-minsec="${escHtml(v.id)}" data-vid-type="${escHtml(v.type)}">
                      <input type="number" class="form-control bp-vid-min-edit" data-vid-id="${escHtml(v.id)}" min="0" max="30" step="1" value="${Math.floor((Number(v.duration_seconds) || 0) / 60)}" style="height:38px; width:54px; font-size:12.5px;" title="Minuti per turno (0m 0s su file = fino a fine video)"/>
                      <span>m</span>
                      <input type="number" class="form-control bp-vid-sec-edit" data-vid-id="${escHtml(v.id)}" min="0" max="59" step="1" value="${(Number(v.duration_seconds) || 0) % 60}" style="height:38px; width:54px; font-size:12.5px;" title="Secondi per turno (0m 0s su file = fino a fine video)"/>
                      <span>s</span>
                    </div>
                    <button type="button" class="btn btn-ghost btn-sm bp-vid-toggle" data-vid-id="${escHtml(v.id)}" data-active="${v.active === false ? '0' : '1'}" style="min-height:38px;">
                      ${v.active === false ? '✅ Attiva' : '⏸️ Pausa'}
                    </button>
                    <button type="button" class="btn btn-ghost btn-sm bp-vid-del" data-vid-id="${escHtml(v.id)}" style="color:var(--danger-text); min-height:38px; min-width:38px;" title="Rimuovi video">
                      🗑️
                    </button>
                  </div>
                </div>
              `).join('')}
            </div>
          ` : ''}
        </div>

        <!-- OPZIONI AVANZATE (CHIUSE DI DEFAULT) -->
        <details class="bp-adv">
          <summary>
            <span>⚙️ Opzioni avanzate (Link Canva, Eventi, Data, PNG, Sicurezza)</span>
            <span style="font-size:12px; color:var(--text-secondary);">Apri ▾</span>
          </summary>
          <div class="bp-adv-body">
            <div>
              <label style="font-size:12.5px; font-weight:700; color:var(--text-primary); display:block; margin-bottom:6px;">🎨 Link Presentazione Canva (Embed o Watch)</label>
              <div class="bp-adv-row">
                <input type="text" id="bp-canva-url" class="form-control" value="${escHtml(cfg.canva_url || '')}" style="flex:1; min-width:240px; min-height:40px; font-size:12.5px;" placeholder="https://www.canva.com/design/.../watch?embed&autoplay=1&loop=1"/>
                <button type="button" class="btn btn-primary btn-sm" id="bp-save-canva" style="min-height:40px; padding:0 16px;">💾 Salva Canva</button>
              </div>
            </div>

            <div class="bp-adv-row" style="justify-content:space-between; padding-top:8px; border-top:1px solid var(--border);">
              <label style="display:inline-flex; align-items:center; gap:8px; font-size:13px; font-weight:600; color:var(--text-primary); cursor:pointer;">
                <input type="checkbox" id="bp-show-events" ${showEvents ? 'checked' : ''} style="width:16px; height:16px; cursor:pointer;">
                Mostra riquadro "Eventi di oggi" sul Registro
              </label>

              <div class="bp-adv-row bp-date-nav-row">
                <span style="font-size:12.5px; color:var(--text-secondary); font-weight:600; white-space:nowrap;">Data:</span>
                <button type="button" class="btn btn-secondary btn-sm" id="bp-prev-day" style="min-height:40px; min-width:40px;">◀</button>
                <input type="date" id="bp-date-input" class="form-control" value="${escHtml(_previewDate)}" style="width:146px; height:40px; font-size:12.5px;">
                <button type="button" class="btn btn-secondary btn-sm" id="bp-next-day" style="min-height:40px; min-width:40px;">▶</button>
                <button type="button" class="btn btn-ghost btn-sm" id="bp-today-btn" style="min-height:40px;">Oggi</button>
              </div>
            </div>

            <div class="bp-adv-row" style="justify-content:space-between; padding-top:8px; border-top:1px solid var(--border);">
              <div class="bp-adv-row">
                <button type="button" class="btn btn-secondary btn-sm" id="bp-download-png" style="min-height:40px; padding:0 14px;">🖼️ Scarica Slide Registro PNG</button>
                <button type="button" class="btn btn-ghost btn-sm" id="bp-regen-token" style="min-height:40px; color:var(--warning-text);">🔄 Rigenera Link di Sicurezza</button>
              </div>
              <div style="font-size:11.5px; color:var(--text-secondary);">
                Link diretti:
                <a href="${escHtml(buildShareUrl(cfg.token, 'registry', isLocal))}" target="_blank" rel="noopener" style="color:#a5b4fc; margin-left:6px;">Solo Registro</a> &bull;
                <a href="${escHtml(buildShareUrl(cfg.token, 'canva', isLocal))}" target="_blank" rel="noopener" style="color:#a5b4fc;">Solo Canva</a> &bull;
                <a href="${escHtml(buildShareUrl(cfg.token, 'both', isLocal))}" target="_blank" rel="noopener" style="color:#a5b4fc;">Rotazione</a>
              </div>
            </div>
          </div>
        </details>
      </div>
    `;

    // Adatta al 100% l'iframe alla card 16:9 compensando il solo zoom di .content-area
    const syncIframeZoom = () => {
      const iframeEl = container.querySelector('#bp-preview-iframe');
      if (!iframeEl) return;
      const ca = document.querySelector('.content-area');
      const z = parseFloat(ca?.style.zoom) || 1;
      iframeEl.style.zoom = (z !== 1 && z > 0) ? String(1 / z) : '';
      iframeEl.style.width = '100%';
      iframeEl.style.height = '100%';
    };
    syncIframeZoom();
    document.getElementById('ui-zoom-select')?.addEventListener('change', () => setTimeout(syncIframeZoom, 20));
    window.addEventListener('resize', syncIframeZoom, { passive: true });

    // Modalità
    container.querySelectorAll('.bp-mode-btn').forEach(btn => {
      btn.onclick = async () => {
        const nextMode = btn.dataset.mode;
        if (nextMode === mode) return;
        btn.disabled = true;
        try {
          const updated = await API.put('/board/config', { mode: nextMode });
          const labels = { registry: 'Solo Registro', canva: 'Solo Canva', videos: 'Solo Video', both: 'Rotazione completa' };
          APP.toast(`Modalità bacheca impostata su: ${labels[nextMode]}`, 'success');
          paint(container, updated);
        } catch (err) {
          APP.toast(err.message || 'Errore salvataggio modalità', 'error');
          btn.disabled = false;
        }
      };
    });

    container.querySelector('#bp-reg-sec-sel')?.addEventListener('change', async (e) => {
      try {
        const updated = await API.put('/board/config', { registry_seconds: Number(e.target.value) });
        APP.toast(`Durata Registro impostata a ${updated.registry_seconds}s.`, 'success');
        paint(container, updated);
      } catch (err) {
        APP.toast(err.message || 'Errore salvataggio durata', 'error');
      }
    });

    container.querySelector('#bp-canva-sec-sel')?.addEventListener('change', async (e) => {
      try {
        const updated = await API.put('/board/config', { canva_seconds: Number(e.target.value) });
        APP.toast(`Durata Canva impostata a ${updated.canva_seconds}s.`, 'success');
        paint(container, updated);
      } catch (err) {
        APP.toast(err.message || 'Errore salvataggio durata', 'error');
      }
    });

    container.querySelector('#bp-next-slide')?.addEventListener('click', () => {
      const iframe = container.querySelector('#bp-preview-iframe');
      iframe?.contentWindow?.postMessage({ type: 'BACHECA_NEXT_SLIDE' }, window.location.origin);
    });

    container.querySelector('#bp-copy-link').onclick = () => {
      navigator.clipboard.writeText(shareLink)
        .then(() => APP.toast('Link bacheca copiato negli appunti!', 'success'))
        .catch(() => APP.toast('Impossibile copiare automaticamente.', 'info'));
    };

    // Upload file video su Firebase Storage (sempre riprodotto tutto fino alla fine: dur = 0)
    container.querySelector('#bp-upload-video-form').onsubmit = async (e) => {
      e.preventDefault();
      const fileInp = container.querySelector('#bp-vid-file');
      const file = fileInp?.files?.[0];
      if (!file) { APP.toast('Seleziona un file video.', 'warning'); return; }
      const title = container.querySelector('#bp-vid-title').value.trim();
      const btn = container.querySelector('#bp-vid-upload-btn');
      const progWrap = container.querySelector('#bp-vid-progress');
      const progBar = container.querySelector('#bp-vid-progress-bar');
      const progTxt = container.querySelector('#bp-vid-progress-txt');

      btn.disabled = true;
      btn.textContent = 'Caricamento...';
      progWrap.style.display = 'block';

      try {
        const updated = await Engine.uploadBoardVideo(file, title, 0, (pct) => {
          progBar.style.width = `${pct}%`;
          progTxt.textContent = `Caricamento ${pct}%`;
        });
        APP.toast('Video caricato e aggiunto alla bacheca!', 'success');
        paint(container, updated);
      } catch (err) {
        APP.toast(err.message || 'Errore caricamento video', 'error');
        btn.disabled = false;
        btn.textContent = '⬆️ Carica File';
        progWrap.style.display = 'none';
      }
    };

    // Aggiungi video da link Google Drive / YouTube (durata min : sec)
    container.querySelector('#bp-link-video-form').onsubmit = async (e) => {
      e.preventDefault();
      const url = container.querySelector('#bp-vid-link-url').value.trim();
      const title = container.querySelector('#bp-vid-link-title').value.trim();
      const mins = Math.max(0, Number(container.querySelector('#bp-vid-link-min').value) || 0);
      const secs = Math.max(0, Number(container.querySelector('#bp-vid-link-sec').value) || 0);
      const totalSec = (mins * 60) + secs;
      if (!url) { APP.toast('Incolla un link Google Drive o YouTube.', 'warning'); return; }
      if (totalSec < 5) { APP.toast('Imposta una durata di almeno 5 secondi.', 'warning'); return; }
      const btn = container.querySelector('#bp-add-vid-link');
      btn.disabled = true;
      try {
        const updated = await API.post('/board/videos/link', { title, url, duration_seconds: totalSec });
        APP.toast(`Video aggiunto (${formatMinSec(totalSec)})!`, 'success');
        paint(container, updated);
      } catch (err) {
        APP.toast(err.message || 'Errore aggiunta link video', 'error');
        btn.disabled = false;
      }
    };

    // Azioni per singolo video (durata per turno min:sec, pausa/attiva, rimuovi)
    container.querySelectorAll('[data-vid-minsec]').forEach(box => {
      const vidId = box.dataset.vidMinsec;
      const vidType = box.dataset.vidType;
      const minInp = box.querySelector('.bp-vid-min-edit');
      const secInp = box.querySelector('.bp-vid-sec-edit');
      const saveMinSec = async () => {
        const totalSec = (Math.max(0, Number(minInp.value) || 0) * 60) + Math.max(0, Number(secInp.value) || 0);
        if (vidType !== 'mp4' && totalSec < 5) { APP.toast('Durata minima 5 secondi per link YouTube/Drive.', 'warning'); return; }
        if (vidType === 'mp4' && totalSec > 0 && totalSec < 5) { APP.toast('Imposta 0m 0s (tutto il video) oppure almeno 5 secondi.', 'warning'); return; }
        try {
          const updated = await API.put(`/board/videos/${vidId}`, { duration_seconds: totalSec });
          APP.toast(`Turno video aggiornato: ${formatMinSec(totalSec)}.`, 'success');
          paint(container, updated);
        } catch (err) { APP.toast(err.message || 'Errore aggiornamento', 'error'); }
      };
      minInp.onchange = saveMinSec;
      secInp.onchange = saveMinSec;
    });
    container.querySelectorAll('.bp-vid-toggle').forEach(btn => {
      btn.onclick = async () => {
        btn.disabled = true;
        const currActive = btn.dataset.active === '1';
        try {
          const updated = await API.put(`/board/videos/${btn.dataset.vidId}`, { active: !currActive });
          APP.toast(currActive ? 'Video messo in pausa.' : 'Video riattivato nella rotazione.', 'success');
          paint(container, updated);
        } catch (err) { APP.toast(err.message || 'Errore aggiornamento', 'error'); btn.disabled = false; }
      };
    });
    container.querySelectorAll('.bp-vid-del').forEach(btn => {
      btn.onclick = async () => {
        if (!await APP.confirm('Rimuovere definitivamente questo video dalla bacheca?')) return;
        btn.disabled = true;
        try {
          const updated = await API.del(`/board/videos/${btn.dataset.vidId}`);
          APP.toast('Video rimosso dalla bacheca.', 'success');
          paint(container, updated);
        } catch (err) { APP.toast(err.message || 'Errore rimozione', 'error'); btn.disabled = false; }
      };
    });

    // Opzioni avanzate esistenti
    container.querySelector('#bp-save-canva').onclick = async () => {
      const val = container.querySelector('#bp-canva-url').value.trim();
      const btn = container.querySelector('#bp-save-canva');
      btn.disabled = true;
      try {
        const updated = await API.put('/board/config', { canva_url: val });
        APP.toast('Link presentazione Canva salvato!', 'success');
        paint(container, updated);
      } catch (err) {
        APP.toast(err.message || 'Errore salvataggio link Canva', 'error');
        btn.disabled = false;
      }
    };

    container.querySelector('#bp-show-events').onchange = async (e) => {
      try {
        const updated = await API.put('/board/config', { show_events: e.target.checked });
        APP.toast(e.target.checked ? 'Eventi di oggi attivati.' : 'Eventi nascosti.', 'success');
        paint(container, updated);
      } catch (err) {
        APP.toast(err.message || 'Errore salvataggio', 'error');
      }
    };

    const shiftDate = (delta) => {
      const d = new Date(_previewDate + 'T12:00:00');
      d.setDate(d.getDate() + delta);
      _previewDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      paint(container, cfg);
    };
    container.querySelector('#bp-prev-day').onclick = () => shiftDate(-1);
    container.querySelector('#bp-next-day').onclick = () => shiftDate(1);
    container.querySelector('#bp-today-btn').onclick = () => { _previewDate = getTodayYmd(); paint(container, cfg); };
    container.querySelector('#bp-date-input').onchange = (e) => { if (e.target.value) { _previewDate = e.target.value; paint(container, cfg); } };

    container.querySelector('#bp-regen-token').onclick = async () => {
      if (!await APP.confirm('Rigenerare il link di sicurezza? Il vecchio link smetterà di funzionare.')) return;
      const btn = container.querySelector('#bp-regen-token');
      btn.disabled = true;
      try {
        const nextCfg = await API.post('/board/config/regenerate-token');
        APP.toast('Nuovo link di sicurezza generato!', 'success');
        paint(container, nextCfg);
      } catch (err) {
        APP.toast(err.message || 'Errore rigenerazione', 'error');
        btn.disabled = false;
      }
    };

    container.querySelector('#bp-download-png').onclick = async () => {
      const iframe = container.querySelector('#bp-preview-iframe');
      if (typeof html2canvas === 'undefined') {
        APP.toast('Libreria esportazione immagine non disponibile.', 'warning');
        return;
      }
      const btn = container.querySelector('#bp-download-png');
      btn.disabled = true;
      btn.textContent = 'Generazione...';
      try {
        const target = iframe?.contentDocument?.getElementById('board-capture-target');
        if (!target) throw new Error('Anteprima non ancora pronta, riprova tra un istante.');
        const canvas = await html2canvas(target, { scale: 2, backgroundColor: '#0b1120', logging: false });
        canvas.toBlob((blob) => {
          if (!blob) return;
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `Bacheca_Registro_${_previewDate}.png`;
          a.click();
          URL.revokeObjectURL(url);
          APP.toast('Slide Registro PNG scaricata!', 'success');
        }, 'image/png');
      } catch (err) {
        APP.toast('Errore esportazione: ' + err.message, 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = '🖼️ Scarica Slide Registro PNG';
      }
    };
  }

  return { render };
})();
