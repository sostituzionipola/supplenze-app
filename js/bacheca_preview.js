/**
 * BACHECA_PREVIEW.JS — Pannello Semplificato Bacheca Proiezione (3 modalità + Anteprima 16:9)
 * Visibile solo ad Admin e Admin Master nella sezione Amministrazione.
 */
var BachecaPreviewView = (() => {
  const PUBLIC_BASE_URL = 'https://sostituzionipola.github.io/supplenze-app/';
  let _previewDate = null;
  let _state = null;

  function getTodayYmd() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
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
    params.set('show_test_banner', cfg.show_test_banner !== false ? '1' : '0');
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
    const canvaSec = Number(cfg.canva_seconds) || 20;
    const showEvents = cfg.show_events !== false;
    const showTestBanner = cfg.show_test_banner !== false;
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
          .bp-modes { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; width: 100%; }
          .bp-mode-btn { width: 100%; min-height: 44px; padding: 0 6px; font-size: 12.5px; text-align: center; }
          .bp-both-controls { grid-column: 1 / -1; display: grid; grid-template-columns: 1fr 1fr; gap: 8px; width: 100%; }
          .bp-both-controls select { width: 100% !important; min-height: 44px !important; }
          .bp-both-controls button { grid-column: 1 / -1; width: 100%; min-height: 44px !important; justify-content: center; }
          .bp-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; width: 100%; }
          .bp-actions a, .bp-actions button { width: 100%; min-height: 44px !important; justify-content: center; padding: 0 10px !important; font-size: 13px; }
          .bp-frame-shell { aspect-ratio: 16 / 9; min-height: 210px; height: auto; border-radius: 10px; }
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

        <!-- BARRA ESSENZIALE: 3 MODALITÀ + APRI / COPIA -->
        <div class="bp-bar">
          <div class="bp-modes" role="radiogroup" aria-label="Modalità proiezione bacheca">
            <button type="button" class="bp-mode-btn ${mode === 'registry' ? 'active' : ''}" data-mode="registry">
              📋 Solo Registro
            </button>
            <button type="button" class="bp-mode-btn ${mode === 'canva' ? 'active' : ''}" data-mode="canva">
              🎨 Solo Canva
            </button>
            <button type="button" class="bp-mode-btn ${mode === 'both' ? 'active' : ''}" data-mode="both">
              🔄 Entrambe
            </button>
            ${mode === 'both' ? `
              <div class="bp-both-controls">
                <select id="bp-reg-sec-sel" class="form-control" style="width:auto; height:42px; font-size:12.5px;" title="Durata schermata Registro Operativo">
                  ${[10, 15, 20, 30, 45, 60].map(s => `<option value="${s}" ${regSec === s ? 'selected' : ''}>Registro: ${s}s</option>`).join('')}
                </select>
                <select id="bp-canva-sec-sel" class="form-control" style="width:auto; height:42px; font-size:12.5px;" title="Durata presentazione / video">
                  ${[10, 15, 20, 30, 45, 60, 90, 120, 180].map(s => `<option value="${s}" ${canvaSec === s ? 'selected' : ''}>Canva: ${s}s</option>`).join('')}
                </select>
                <button type="button" class="btn btn-ghost btn-sm" id="bp-next-slide" style="min-height:42px; padding:0 12px;" title="Passa subito all'altra presentazione nell'anteprima">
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
          <iframe id="bp-preview-iframe" class="bp-frame" src="${escHtml(iframeSrc)}" referrerpolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen title="Anteprima Bacheca Proiezione"></iframe>
        </div>

        <!-- OPZIONI AVANZATE (CHIUSE DI DEFAULT) -->
        <details class="bp-adv">
          <summary>
            <span>⚙️ Opzioni avanzate (Link YouTube / Canva, Eventi, Data anteprima, PNG, Sicurezza)</span>
            <span style="font-size:12px; color:var(--text-secondary);">Apri ▾</span>
          </summary>
          <div class="bp-adv-body">
            <div>
              <label style="font-size:12.5px; font-weight:700; color:var(--text-primary); display:block; margin-bottom:6px;">🎬 Link Video YouTube (Non in elenco) o Presentazione Canva</label>
              <div class="bp-adv-row">
                <input type="text" id="bp-canva-url" class="form-control" value="${escHtml(cfg.canva_url || '')}" style="flex:1; min-width:240px; min-height:40px; font-size:12.5px;" placeholder="https://youtu.be/... oppure https://www.canva.com/design/..."/>
                <button type="button" class="btn btn-primary btn-sm" id="bp-save-canva" style="min-height:40px; padding:0 16px;">💾 Salva Link</button>
              </div>
              <div style="font-size:11.5px; color:var(--text-secondary); margin-top:5px;">
                Incolla un link YouTube (es. <code>https://youtu.be/...</code>): si avvia da solo senza clic Play e ripete in loop infinito 24/7.
              </div>
            </div>

            <div class="bp-adv-row" style="justify-content:space-between; padding-top:8px; border-top:1px solid var(--border);">
              <div style="display:flex; flex-direction:column; gap:8px;">
                <label style="display:inline-flex; align-items:center; gap:8px; font-size:13px; font-weight:600; color:var(--text-primary); cursor:pointer;">
                  <input type="checkbox" id="bp-show-events" ${showEvents ? 'checked' : ''} style="width:16px; height:16px; cursor:pointer;">
                  Mostra riquadro "Eventi di oggi" sul Registro
                </label>
                <label style="display:inline-flex; align-items:center; gap:8px; font-size:13px; font-weight:600; color:var(--text-primary); cursor:pointer;">
                  <input type="checkbox" id="bp-show-test-banner" ${showTestBanner ? 'checked' : ''} style="width:16px; height:16px; cursor:pointer;">
                  Mostra avviso "Sistema in fase di test" sul Registro
                </label>
              </div>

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
                Link diretti singoli:
                <a href="${escHtml(buildShareUrl(cfg.token, 'registry', isLocal))}" target="_blank" rel="noopener" style="color:#a5b4fc; margin-left:6px;">Solo Registro</a> &bull;
                <a href="${escHtml(buildShareUrl(cfg.token, 'canva', isLocal))}" target="_blank" rel="noopener" style="color:#a5b4fc;">Solo Canva</a> &bull;
                <a href="${escHtml(buildShareUrl(cfg.token, 'both', isLocal))}" target="_blank" rel="noopener" style="color:#a5b4fc;">Entrambe</a>
              </div>
            </div>
          </div>
        </details>
      </div>
    `;

    // Adatta al 100% l'iframe alla card 16:9 compensando il solo zoom di .content-area senza restringere width/height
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

    // 3 pulsanti modalità
    container.querySelectorAll('.bp-mode-btn').forEach(btn => {
      btn.onclick = async () => {
        const nextMode = btn.dataset.mode;
        if (nextMode === mode) return;
        btn.disabled = true;
        try {
          const updated = await API.put('/board/config', { mode: nextMode });
          const labels = { registry: 'Solo Registro', canva: 'Solo Canva', both: 'Entrambe in rotazione' };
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

    container.querySelector('#bp-save-canva').onclick = async () => {
      const val = container.querySelector('#bp-canva-url').value.trim();
      const btn = container.querySelector('#bp-save-canva');
      btn.disabled = true;
      try {
        const updated = await API.put('/board/config', { canva_url: val });
        APP.toast('Link presentazione salvato! La bacheca si aggiorna in diretta.', 'success');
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

    container.querySelector('#bp-show-test-banner').onchange = async (e) => {
      try {
        const updated = await API.put('/board/config', { show_test_banner: e.target.checked });
        APP.toast(e.target.checked ? 'Avviso fase di test attivato sul Registro.' : 'Avviso fase di test nascosto.', 'success');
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
        if (!target) throw new Error('Apri o passa alla modalità Registro per scaricare lo screenshot del Registro.');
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
