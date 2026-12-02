// ==============================================================================
// MATRIZ LÍRICA STUDIO — MOTOR EDITORIAL WYSIWYG ESTILO INDESIGN
// Edição Direta na Folha Física A4 / A5 Duplo • Design Suíço P&B
// ==============================================================================

const STORAGE_KEY_DRAFT = 'matriz_lirica_rascunho_v1';
const STORAGE_KEY_AUTH_TOKEN = 'matriz_lirica_auth_token_v1';
const STORAGE_KEY_DEFAULT_CFG = 'matriz_lirica_default_config_v1';
const STORAGE_KEY_GUIDES = 'matriz_lirica_show_guides_v1';

const API_BASE = (() => {
  try {
    return new URL('.', window.location.href).pathname.replace(/\/$/, '');
  } catch (_) {
    return '';
  }
})();

function getDefaultMargins(paperMode) {
  if (paperMode === 'a5-duplo') {
    return { marginTopMm: 7.1, marginBottomMm: 7.1, marginLeftMm: 7.1, marginRightMm: 7.1 };
  }
  return { marginTopMm: 12.0, marginBottomMm: 12.0, marginLeftMm: 12.0, marginRightMm: 12.0 };
}

const LAYER_PALETTE = [
  { name: 'Azul', hex: '#3b82f6' },
  { name: 'Vermelho', hex: '#ef4444' },
  { name: 'Verde', hex: '#22c55e' },
  { name: 'Roxo', hex: '#a855f7' },
  { name: 'Laranja', hex: '#f97316' },
  { name: 'Ciano', hex: '#06b6d4' },
  { name: 'Magenta', hex: '#ec4899' },
  { name: 'Dourado', hex: '#eab308' }
];

function createDefaultLayers() {
  return [
    { id: 'layer_1', nome: 'Camada 1', cor: '#3b82f6', visivel: true, travada: false, expandida: true }
  ];
}

const STATE = {
  acervo: [],
  activeHinoId: null,
  selectedBlockIndex: 0,
  activeLayerId: 'layer_1',
  hino: {
    id: null,
    numero_ordem: '015',
    titulo: 'GRANDIOSO ÉS TU',
    autor: 'Stuart K. Hine',
    interprete: 'Hino Tradicional Cristão',
    tom_compasso: 'Tom: Bb • 4/4',
    tags: 'Adoração, Louvor, Clássico',
    estrutura: [],
    config: {
      paperMode: 'a5-duplo',
      columns: 1,
      tituloFontSizePt: 14.0,
      fontSizePt: 11.0,
      lineHeight: 1.45,
      letterSpacingPt: 0.0,
      comentarioEsqSizePt: 7.0,
      comentarioDirSizePt: 7.0,
      comentarioGapMm: 2.2,
      blockGapMm: 5.5,
      verticalDist: 'top',
      alinhamentoCorpo: 'left',
      fontFamily: "'Cinzel', serif",
      rodapeEsquerdo: '',
      rodapeDireito: '',
      marginTopMm: 7.1,
      marginBottomMm: 7.1,
      marginLeftMm: 7.1,
      marginRightMm: 7.1,
      layers: createDefaultLayers()
    }
  },
  isDirty: false,
  isClosed: false,
  zoomMode: 'auto',
  currentZoom: 1,
  showGuides: false,
  toolMode: 'select', // 'select' | 'freebox'
  project: null,
  serverProjects: []
};

window.STATE = STATE;

const AUTH_STATE = {
  token: localStorage.getItem(STORAGE_KEY_AUTH_TOKEN) || null,
  user: null
};

const HISTORY = {
  undo: [],
  redo: [],
  max: 60,
  lastSnap: '',
  timer: null
};

const PRESETS = {
  'a5-classico': {
    paperMode: 'a5-duplo', columns: 1, tituloFontSizePt: 14.0, fontSizePt: 11.0,
    lineHeight: 1.45, letterSpacingPt: 0.0, blockGapMm: 5.5, verticalDist: 'top',
    alinhamentoCorpo: 'left', ...getDefaultMargins('a5-duplo')
  },
  'a4-grande': {
    paperMode: 'a4', columns: 1, tituloFontSizePt: 18.0, fontSizePt: 14.0,
    lineHeight: 1.55, letterSpacingPt: 0.0, blockGapMm: 7.0, verticalDist: 'top',
    alinhamentoCorpo: 'left', ...getDefaultMargins('a4')
  },
  'a5-2col': {
    paperMode: 'a5-duplo', columns: 2, tituloFontSizePt: 12.5, fontSizePt: 9.5,
    lineHeight: 1.30, letterSpacingPt: 0.0, blockGapMm: 3.5, verticalDist: 'top',
    alinhamentoCorpo: 'left', marginTopMm: 6.0, marginBottomMm: 6.0, marginLeftMm: 6.0, marginRightMm: 6.0
  },
  'a4-paisagem-3col': {
    paperMode: 'a4-paisagem', columns: 3, tituloFontSizePt: 14.0, fontSizePt: 10.0,
    lineHeight: 1.35, letterSpacingPt: 0.0, blockGapMm: 4.0, verticalDist: 'top',
    alinhamentoCorpo: 'left', marginTopMm: 10.0, marginBottomMm: 10.0, marginLeftMm: 10.0, marginRightMm: 10.0
  }
};

// ------------------------------------------------------------------------------
// 1. HELPERS, SANITIZAÇÃO, API & HISTÓRICO
// ------------------------------------------------------------------------------
function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function showToast(msg, duration = 2600) {
  const toast = document.getElementById('toast-notification');
  if (!toast) return;
  toast.textContent = msg;
  toast.hidden = false;
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => { toast.hidden = true; }, duration);
}

async function apiFetch(url, options = {}) {
  const fullUrl = url.startsWith('/') ? `${API_BASE}${url}` : url;
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (AUTH_STATE.token) headers['Authorization'] = `Bearer ${AUTH_STATE.token}`;

  const res = await fetch(fullUrl, { credentials: 'same-origin', ...options, headers });

  if (res.status === 401 && url !== '/api/auth/login' && url !== '/api/auth/me') {
    AUTH_STATE.user = null;
    AUTH_STATE.token = null;
    localStorage.removeItem(STORAGE_KEY_AUTH_TOKEN);
    showLoginModal();
    throw new Error('Sessão expirada. Faça login para continuar.');
  }
  if (!res.ok) {
    let errMessage = `Erro HTTP ${res.status}`;
    try {
      const errJson = await res.json();
      if (errJson.error) errMessage = errJson.error;
    } catch (_) {}
    throw new Error(errMessage);
  }
  return res.json();
}

function updateHeaderDocPill() {
  const pill = document.getElementById('doc-title-pill');
  const dirty = document.getElementById('doc-dirty-pill');
  const btnSave = document.getElementById('btn-salvar-hino');
  const projPill = document.getElementById('project-active-pill');
  const closeBtn = document.getElementById('btn-close-active-doc');
  if (STATE.isClosed) {
    if (pill) pill.textContent = 'Sem documento aberto';
    if (dirty) dirty.hidden = true;
    if (btnSave) btnSave.classList.remove('is-dirty');
    if (projPill) projPill.hidden = true;
    if (closeBtn) closeBtn.hidden = true;
    return;
  }
  if (closeBtn) closeBtn.hidden = false;
  const num = (STATE.hino.numero_ordem || '').trim();
  const tit = (STATE.hino.titulo || 'SEM TÍTULO').trim();
  if (pill) pill.textContent = num ? `#${num}  ${tit}` : tit;
  if (dirty) dirty.hidden = !STATE.isDirty;
  if (btnSave) btnSave.classList.toggle('is-dirty', STATE.isDirty);
  if (projPill) {
    if (STATE.project) {
      const idx = (STATE.project.activePageIndex || 0) + 1;
      const tot = STATE.project.paginas?.length || 1;
      projPill.textContent = `📘 ${STATE.project.nome} · Pág ${idx}/${tot}`;
      projPill.hidden = false;
      const activeTitleEl = document.querySelector('#proj-pages-mount .proj-page-item.is-selected .proj-page-title');
      if (activeTitleEl) activeTitleEl.textContent = num ? `#${num} ${tit}` : tit;
    } else {
      projPill.hidden = true;
    }
  }
}

function updateHistoryUI() {
  const canUndo = HISTORY.undo.length > 1;
  const canRedo = HISTORY.redo.length > 0;
  const u1 = document.getElementById('btn-undo');
  const r1 = document.getElementById('btn-redo');
  const u2 = document.getElementById('mi-undo');
  const r2 = document.getElementById('mi-redo');
  if (u1) u1.disabled = !canUndo;
  if (r1) r1.disabled = !canRedo;
  if (u2) u2.disabled = !canUndo;
  if (r2) r2.disabled = !canRedo;
}

function resetHistory() {
  clearTimeout(HISTORY.timer);
  const snap = JSON.stringify(STATE.hino);
  HISTORY.undo = [snap];
  HISTORY.redo = [];
  HISTORY.lastSnap = snap;
  updateHistoryUI();
}

function commitHistoryNow() {
  clearTimeout(HISTORY.timer);
  const snap = JSON.stringify(STATE.hino);
  if (snap === HISTORY.lastSnap) return;
  HISTORY.undo.push(snap);
  if (HISTORY.undo.length > HISTORY.max) HISTORY.undo.shift();
  HISTORY.redo = [];
  HISTORY.lastSnap = snap;
  STATE.isDirty = true;
  updateHeaderDocPill();
  updateHistoryUI();
}

function scheduleHistoryCommit() {
  STATE.isDirty = true;
  updateHeaderDocPill();
  clearTimeout(HISTORY.timer);
  HISTORY.timer = setTimeout(commitHistoryNow, 550);
}

function undoHistory() {
  clearTimeout(HISTORY.timer);
  const cur = JSON.stringify(STATE.hino);
  if (cur !== HISTORY.lastSnap) {
    HISTORY.undo.push(cur);
    HISTORY.lastSnap = cur;
  }
  if (HISTORY.undo.length <= 1) { showToast('Nada para desfazer.'); return; }
  HISTORY.redo.push(HISTORY.undo.pop());
  const prev = HISTORY.undo[HISTORY.undo.length - 1];
  STATE.hino = JSON.parse(prev);
  HISTORY.lastSnap = prev;
  STATE.isDirty = true;
  STATE.selectedBlockIndex = Math.max(0, Math.min(STATE.selectedBlockIndex, (STATE.hino.estrutura.length || 1) - 1));
  syncAllUI();
  saveDraftToLocalStorage();
  updateHistoryUI();
  showToast('↶ Desfeito');
}

function redoHistory() {
  clearTimeout(HISTORY.timer);
  if (!HISTORY.redo.length) { showToast('Nada para refazer.'); return; }
  const next = HISTORY.redo.pop();
  HISTORY.undo.push(next);
  STATE.hino = JSON.parse(next);
  HISTORY.lastSnap = next;
  STATE.isDirty = true;
  STATE.selectedBlockIndex = Math.max(0, Math.min(STATE.selectedBlockIndex, (STATE.hino.estrutura.length || 1) - 1));
  syncAllUI();
  saveDraftToLocalStorage();
  updateHistoryUI();
  showToast('↷ Refeito');
}

let _draftSaveTimer = null;
function saveDraftToLocalStorage() {
  clearTimeout(_draftSaveTimer);
  _draftSaveTimer = null;
  if (STATE.isClosed) return;
  try {
    if (STATE.project) syncCurrentSheetIntoProject();
    localStorage.setItem(STORAGE_KEY_DRAFT, JSON.stringify({
      activeHinoId: STATE.activeHinoId,
      hino: STATE.hino,
      project: STATE.project,
      savedAt: Date.now()
    }));
  } catch (_) {}
}

function scheduleDraftSave(delayMs = 260) {
  if (STATE.isClosed) return;
  clearTimeout(_draftSaveTimer);
  _draftSaveTimer = setTimeout(saveDraftToLocalStorage, delayMs);
}

function loadDraftFromLocalStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_DRAFT);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.hino || !Array.isArray(parsed.hino.estrutura)) return false;
    STATE.activeHinoId = parsed.activeHinoId || null;
    if (parsed.project && Array.isArray(parsed.project.paginas) && parsed.project.paginas.length) {
      STATE.project = parsed.project;
    } else {
      STATE.project = null;
    }
    const pm = parsed.hino.config?.paperMode || 'a5-duplo';
    STATE.hino = {
      ...STATE.hino,
      ...parsed.hino,
      config: { ...STATE.hino.config, ...getDefaultMargins(pm), ...(parsed.hino.config || {}) }
    };
    return true;
  } catch (_) {
    return false;
  }
}

// ------------------------------------------------------------------------------
// 2. AUTENTICAÇÃO & USUÁRIOS
// ------------------------------------------------------------------------------
function showLoginModal() {
  const modal = document.getElementById('modal-login');
  if (!modal) return;
  modal.hidden = false;
  const fb = document.getElementById('login-feedback');
  if (fb) fb.hidden = true;
  const inp = document.getElementById('login-username-input');
  if (inp) setTimeout(() => inp.focus(), 80);
}

function hideLoginModal() {
  const modal = document.getElementById('modal-login');
  if (modal) modal.hidden = true;
}

function updateUserUI(user) {
  const el1 = document.getElementById('user-display-name');
  const el2 = document.getElementById('modal-current-user-name');
  if (el1 && user) el1.textContent = user.username;
  if (el2 && user) el2.textContent = user.username;
}

async function checkAuthAndInit() {
  try {
    const res = await apiFetch('/api/auth/me');
    if (res && res.user) {
      AUTH_STATE.user = res.user;
      updateUserUI(res.user);
      hideLoginModal();
      return true;
    }
  } catch (_) {}
  showLoginModal();
  return false;
}

async function onLoginSuccess(user, token) {
  AUTH_STATE.user = user;
  AUTH_STATE.token = token;
  localStorage.setItem(STORAGE_KEY_AUTH_TOKEN, token);
  hideLoginModal();
  updateUserUI(user);
  showToast(`Bem-vindo, ${user.username}!`);
  await loadAcervoList();
  await loadServerProjectsList();
  const restored = loadDraftFromLocalStorage();
  if (restored) {
    resetHistory();
    syncAllUI();
    if (STATE.project) setLeftDrawerTab('projeto');
    renderProjectPanel();
  } else if (STATE.acervo.length > 0) {
    await loadHinoToEditor(STATE.acervo[0].id);
  } else {
    startNewHino();
  }
}

async function handleLogout() {
  if (!confirm('Deseja realmente encerrar a sessão?')) return;
  try { await apiFetch('/api/auth/logout', { method: 'POST' }); } catch (_) {}
  AUTH_STATE.user = null;
  AUTH_STATE.token = null;
  localStorage.removeItem(STORAGE_KEY_AUTH_TOKEN);
  showLoginModal();
  showToast('Sessão encerrada.');
}

async function handleChangePassword(e) {
  e.preventDefault();
  const fb = document.getElementById('senha-feedback');
  const senhaAtual = document.getElementById('input-senha-atual').value;
  const novaSenha = document.getElementById('input-nova-senha').value;
  const confirma = document.getElementById('input-confirma-nova-senha').value;
  fb.hidden = true;
  fb.className = 'auth-feedback';

  if (!senhaAtual || !novaSenha || !confirma) {
    fb.textContent = 'Preencha todos os campos.'; fb.classList.add('is-error'); fb.hidden = false; return;
  }
  if (novaSenha !== confirma) {
    fb.textContent = 'A confirmação não coincide.'; fb.classList.add('is-error'); fb.hidden = false; return;
  }
  if (novaSenha.length < 4) {
    fb.textContent = 'A nova senha deve ter no mínimo 4 caracteres.'; fb.classList.add('is-error'); fb.hidden = false; return;
  }
  try {
    const res = await apiFetch('/api/auth/alterar-senha', {
      method: 'POST', body: JSON.stringify({ senhaAtual, novaSenha })
    });
    fb.textContent = res.message || 'Senha atualizada!'; fb.classList.add('is-success'); fb.hidden = false;
    document.getElementById('form-alterar-senha').reset();
    showToast('Senha atualizada!');
  } catch (err) {
    fb.textContent = err.message; fb.classList.add('is-error'); fb.hidden = false;
  }
}

async function loadUsersList() {
  const mount = document.getElementById('lista-usuarios-mount');
  if (!mount) return;
  try {
    const users = await apiFetch('/api/auth/usuarios');
    if (!users.length) { mount.innerHTML = '<p style="font-size:12px;color:#999;">Nenhum usuário.</p>'; return; }
    mount.innerHTML = `
      <table class="usuarios-table">
        <thead><tr><th>ID</th><th>Usuário</th><th>Criado</th><th style="text-align:right;">Ação</th></tr></thead>
        <tbody>
          ${users.map(u => {
            const isSelf = AUTH_STATE.user && (AUTH_STATE.user.id === u.id || AUTH_STATE.user.username.toLowerCase() === u.username.toLowerCase());
            return `
              <tr>
                <td>#${u.id}</td>
                <td><strong>${escapeHtml(u.username)}</strong> ${isSelf ? '<span class="swiss-badge" style="margin-left:4px;">VOCÊ</span>' : ''}</td>
                <td>${u.criado_em ? u.criado_em.slice(0, 10) : '-'}</td>
                <td style="text-align:right;">
                  ${!isSelf ? `<button type="button" class="tb-btn tb-xs tb-danger btn-delete-user" data-id="${u.id}" data-name="${escapeHtml(u.username)}">✕ Excluir</button>` : '<span style="color:#888;font-size:11px;">(Sua conta)</span>'}
                </td>
              </tr>`;
          }).join('')}
        </tbody>
      </table>`;
    mount.querySelectorAll('.btn-delete-user').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (!confirm(`Remover o usuário "${btn.dataset.name}"?`)) return;
        try {
          await apiFetch(`/api/auth/usuarios/${btn.dataset.id}`, { method: 'DELETE' });
          showToast(`Usuário "${btn.dataset.name}" removido.`);
          await loadUsersList();
        } catch (err) { alert(err.message); }
      });
    });
  } catch (err) {
    mount.innerHTML = `<p style="color:#f87171;">${escapeHtml(err.message)}</p>`;
  }
}

async function handleCreateUser(e) {
  e.preventDefault();
  const fb = document.getElementById('usuarios-feedback');
  const nome = document.getElementById('input-novo-usuario-nome');
  const senha = document.getElementById('input-novo-usuario-senha');
  fb.hidden = true; fb.className = 'auth-feedback';
  if (!nome.value.trim() || !senha.value) {
    fb.textContent = 'Informe usuário e senha.'; fb.classList.add('is-error'); fb.hidden = false; return;
  }
  try {
    const res = await apiFetch('/api/auth/usuarios', {
      method: 'POST', body: JSON.stringify({ username: nome.value.trim(), password: senha.value })
    });
    fb.textContent = res.message || 'Usuário criado!'; fb.classList.add('is-success'); fb.hidden = false;
    nome.value = ''; senha.value = '';
    await loadUsersList();
  } catch (err) {
    fb.textContent = err.message; fb.classList.add('is-error'); fb.hidden = false;
  }
}

function initAuthUI() {
  const formLogin = document.getElementById('form-login');
  if (formLogin) {
    formLogin.addEventListener('submit', async e => {
      e.preventDefault();
      const fb = document.getElementById('login-feedback');
      const uEl = document.getElementById('login-username-input');
      const pEl = document.getElementById('login-password-input');
      const btn = document.getElementById('btn-submeter-login');
      fb.hidden = true; fb.className = 'auth-feedback';
      if (!uEl.value.trim() || !pEl.value) {
        fb.textContent = 'Preencha usuário e senha.'; fb.classList.add('is-error'); fb.hidden = false; return;
      }
      btn.disabled = true; btn.textContent = 'Autenticando…';
      try {
        const res = await apiFetch('/api/auth/login', {
          method: 'POST', body: JSON.stringify({ username: uEl.value.trim(), password: pEl.value })
        });
        uEl.value = ''; pEl.value = '';
        await onLoginSuccess(res.user, res.token);
      } catch (err) {
        fb.textContent = err.message; fb.classList.add('is-error'); fb.hidden = false; pEl.focus();
      } finally {
        btn.disabled = false; btn.textContent = 'ENTRAR NO STUDIO ➔';
      }
    });
  }

  const btnPass = document.getElementById('btn-toggle-login-pass');
  if (btnPass) {
    btnPass.addEventListener('click', () => {
      const p = document.getElementById('login-password-input');
      if (!p) return;
      p.type = p.type === 'password' ? 'text' : 'password';
      btnPass.textContent = p.type === 'password' ? '👁' : '🔒';
    });
  }

  document.getElementById('btn-logout')?.addEventListener('click', () => { closeAllMenus(); handleLogout(); });

  const modalConta = document.getElementById('modal-conta');
  document.getElementById('btn-abrir-modal-conta')?.addEventListener('click', () => {
    closeAllMenus();
    modalConta.hidden = false;
    loadUsersList();
  });
  document.getElementById('btn-fechar-modal-conta')?.addEventListener('click', () => { modalConta.hidden = true; });
  modalConta?.addEventListener('click', e => { if (e.target === modalConta) modalConta.hidden = true; });

  document.querySelectorAll('.auth-tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.auth-tab-btn').forEach(b => b.classList.remove('is-active'));
      document.querySelectorAll('.auth-pane').forEach(p => { p.hidden = true; p.classList.remove('is-active'); });
      btn.classList.add('is-active');
      const target = document.getElementById(btn.dataset.authPane);
      if (target) { target.hidden = false; target.classList.add('is-active'); }
      if (btn.dataset.authPane === 'auth-pane-usuarios') loadUsersList();
    });
  });

  document.getElementById('form-alterar-senha')?.addEventListener('submit', handleChangePassword);
  document.getElementById('form-criar-usuario')?.addEventListener('submit', handleCreateUser);
}

// ------------------------------------------------------------------------------
// 3. MENUS ESTILO INDESIGN & GAVETAS RECOLHÍVEIS
// ------------------------------------------------------------------------------
function closeAllMenus() {
  document.querySelectorAll('.id-menu-dropdown').forEach(d => { d.hidden = true; });
  document.querySelectorAll('.id-menu-trigger').forEach(t => t.setAttribute('aria-expanded', 'false'));
}

function initMenusAndDrawers() {
  document.querySelectorAll('.id-menu-trigger').forEach(trigger => {
    const menuId = trigger.dataset.menu;
    const dropdown = document.getElementById(menuId);
    if (!dropdown) return;

    trigger.addEventListener('click', e => {
      e.stopPropagation();
      const willOpen = dropdown.hidden;
      closeAllMenus();
      if (willOpen) {
        dropdown.hidden = false;
        trigger.setAttribute('aria-expanded', 'true');
      }
    });

    // Hover troca de menu automaticamente quando outro menu já está aberto (estilo desktop/InDesign)
    trigger.addEventListener('mouseenter', () => {
      const anyOpen = Array.from(document.querySelectorAll('.id-menu-dropdown')).some(d => !d.hidden);
      if (anyOpen && dropdown.hidden) {
        closeAllMenus();
        dropdown.hidden = false;
        trigger.setAttribute('aria-expanded', 'true');
      }
    });
  });

  document.addEventListener('click', e => {
    if (!e.target.closest('.id-menu-wrap')) closeAllMenus();
  });

  const setDrawer = (side, open) => {
    document.body.dataset[side === 'left' ? 'leftOpen' : 'rightOpen'] = open ? 'true' : 'false';
    const sbBtn = document.getElementById(side === 'left' ? 'btn-sb-toggle-left' : 'btn-sb-toggle-right');
    if (sbBtn) sbBtn.classList.toggle('is-active', open);
    updateFocusBtnUI();
    setTimeout(() => window.dispatchEvent(new Event('resize')), 180);
  };

  const toggleDrawer = side => {
    const cur = document.body.dataset[side === 'left' ? 'leftOpen' : 'rightOpen'] === 'true';
    setDrawer(side, !cur);
  };

  const updateFocusBtnUI = () => {
    const bothClosed = document.body.dataset.leftOpen === 'false' && document.body.dataset.rightOpen === 'false';
    const btn = document.getElementById('btn-editorial-focus');
    if (btn) {
      btn.classList.toggle('is-active', bothClosed);
      btn.setAttribute('aria-pressed', String(bothClosed));
    }
  };

  const toggleFocusMode = () => {
    const bothClosed = document.body.dataset.leftOpen === 'false' && document.body.dataset.rightOpen === 'false';
    setDrawer('left', bothClosed);
    setDrawer('right', bothClosed);
  };

  window._studioToggleDrawer = toggleDrawer;
  window._studioSetDrawer = setDrawer;
  window._studioToggleFocus = toggleFocusMode;

  // Em telas menores (< 960px), começa com painéis recolhidos para a folha ficar centralizada
  if (window.innerWidth < 960) {
    setDrawer('left', false);
    setDrawer('right', false);
  } else {
    setDrawer('left', true);
    setDrawer('right', true);
  }

  document.getElementById('btn-collapse-left')?.addEventListener('click', () => setDrawer('left', false));
  document.getElementById('btn-collapse-right')?.addEventListener('click', () => setDrawer('right', false));
  document.getElementById('btn-sb-toggle-left')?.addEventListener('click', () => toggleDrawer('left'));
  document.getElementById('btn-sb-toggle-right')?.addEventListener('click', () => toggleDrawer('right'));
  document.getElementById('btn-editorial-focus')?.addEventListener('click', toggleFocusMode);

  // Itens do Menu Superior
  document.getElementById('mi-novo-hino')?.addEventListener('click', () => { closeAllMenus(); startNewHino(); });
  document.getElementById('mi-abrir-acervo')?.addEventListener('click', () => { closeAllMenus(); setDrawer('left', true); document.getElementById('acervo-search-input')?.focus(); });
  document.getElementById('mi-salvar-hino')?.addEventListener('click', () => { closeAllMenus(); saveHinoToSqlite(); });
  document.getElementById('mi-duplicar-atual')?.addEventListener('click', () => { closeAllMenus(); duplicateCurrentHino(); });
  document.getElementById('mi-exportar-json')?.addEventListener('click', () => { closeAllMenus(); exportBackupJson(); });
  document.getElementById('mi-importar-json')?.addEventListener('click', () => { closeAllMenus(); window._openBackupModal?.(); });
  document.getElementById('mi-imprimir')?.addEventListener('click', () => { closeAllMenus(); window.print(); });

  document.getElementById('mi-undo')?.addEventListener('click', () => { closeAllMenus(); undoHistory(); });
  document.getElementById('mi-redo')?.addEventListener('click', () => { closeAllMenus(); redoHistory(); });
  document.getElementById('mi-colar-letra')?.addEventListener('click', () => { closeAllMenus(); openColagemModal(); });
  document.getElementById('mi-add-bloco')?.addEventListener('click', () => { closeAllMenus(); addNewBlockAt(STATE.hino.estrutura.length - 1); });
  document.getElementById('mi-tool-freebox')?.addEventListener('click', () => { closeAllMenus(); setFreeboxTool(STATE.toolMode !== 'freebox'); });
  document.getElementById('mi-nova-camada')?.addEventListener('click', () => { closeAllMenus(); createNewLayer(); });
  document.getElementById('mi-toggle-num')?.addEventListener('click', () => { closeAllMenus(); toggleAllNumbering(); });

  document.getElementById('mi-auto-fit')?.addEventListener('click', () => { closeAllMenus(); autoFitSheet(); });
  document.getElementById('mi-margem-espiral')?.addEventListener('click', () => { closeAllMenus(); applySpiralMargin(); });
  document.getElementById('mi-salvar-padrao')?.addEventListener('click', () => { closeAllMenus(); saveDefaultLayoutPreset(); });
  document.getElementById('mi-limpar-padrao')?.addEventListener('click', () => { closeAllMenus(); clearDefaultLayoutPreset(); });

  document.getElementById('mi-toggle-guides')?.addEventListener('click', () => { closeAllMenus(); toggleGuides(); });
  document.getElementById('mi-toggle-layers')?.addEventListener('click', () => { closeAllMenus(); openLayersPanel(); });
  document.getElementById('btn-sb-layers')?.addEventListener('click', () => openLayersPanel());
  document.getElementById('mi-toggle-left')?.addEventListener('click', () => { closeAllMenus(); toggleDrawer('left'); });
  document.getElementById('mi-toggle-right')?.addEventListener('click', () => { closeAllMenus(); toggleDrawer('right'); });
  document.getElementById('mi-focus-mode')?.addEventListener('click', () => { closeAllMenus(); toggleFocusMode(); });

  document.querySelectorAll('[data-zoom-set]').forEach(btn => {
    btn.addEventListener('click', () => {
      closeAllMenus();
      applyStudioZoom(btn.dataset.zoomSet);
    });
  });
}

// ------------------------------------------------------------------------------
// 4. UTILITÁRIOS DE VERSOS, COLAGEM INTELIGENTE & FORMATAÇÃO NA SELEÇÃO
// ------------------------------------------------------------------------------
function normalizeAndSplitVerseLines(html) {
  if (!html) return [''];
  const temp = document.createElement('div');
  temp.innerHTML = html;
  const lines = [];
  let current = '';

  function walk(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      current += escapeHtml(node.textContent);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const tag = node.tagName.toLowerCase();
    if (tag === 'br') {
      lines.push(current);
      current = '';
      return;
    }
    if (tag === 'div' || tag === 'p') {
      if (current.length > 0) {
        lines.push(current);
        current = '';
      }
      Array.from(node.childNodes).forEach(walk);
      lines.push(current);
      current = '';
      return;
    }
    const allowed = ['b', 'strong', 'u', 'i', 'em', 'sup', 'sub', 'span'];
    if (allowed.includes(tag)) {
      const cls = node.getAttribute('class') ? ` class="${escapeHtml(node.getAttribute('class'))}"` : '';
      const before = current;
      current = '';
      Array.from(node.childNodes).forEach(walk);
      const inner = current;
      current = before + `<${tag}${cls}>${inner}</${tag}>`;
      return;
    }
    Array.from(node.childNodes).forEach(walk);
  }

  Array.from(temp.childNodes).forEach(walk);
  if (current.length > 0 || lines.length === 0) lines.push(current);
  return lines;
}

function isChordOnlyLine(line) {
  const s = line.trim();
  if (!s) return false;
  const tokens = s.replace(/[|]/g, ' ').trim().split(/\s+/);
  if (!tokens.length) return false;
  const chordRe = /^[A-G](#|b)?(m|maj|min|dim|aug|sus|add)?\d*(\([#b]?\d+\))?(\/[A-G](#|b)?)?$/;
  return tokens.every(t => chordRe.test(t)) && s.length <= 80;
}

function sanitizeRawLyricText(rawText) {
  return rawText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .filter(line => {
      const t = line.trim();
      if (/^\[(intro|solo|tab|base|interl[uú]dio|final)\]/i.test(t)) return false;
      if (/^https?:\/\//i.test(t)) return false;
      if (isChordOnlyLine(t)) return false;
      return true;
    })
    .map(line => line.replace(/[ \t]{2,}/g, ' ').replace(/\.\.\./g, '…').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function openColagemModal() {
  const modal = document.getElementById('modal-colagem');
  if (!modal) return;
  modal.hidden = false;
  setTimeout(() => document.getElementById('textarea-colagem-bruta')?.focus(), 60);
}

function closeColagemModal() {
  const modal = document.getElementById('modal-colagem');
  if (modal) modal.hidden = true;
}

function processLyricRawPaste() {
  const textarea = document.getElementById('textarea-colagem-bruta');
  let rawText = (textarea.value || '').trim();
  const autoNumerar = document.getElementById('check-auto-numerar-estrofes')?.checked ?? true;
  const higienizar = document.getElementById('check-higienizar-colagem')?.checked ?? true;

  if (!rawText) { showToast('Cole a letra antes de distribuir.'); return; }
  if (higienizar) rawText = sanitizeRawLyricText(rawText);

  const rawParagraphs = rawText.split(/\n\s*\n+/);
  const newBlocks = [];

  rawParagraphs.forEach((pText, i) => {
    const trimmed = pText.trim();
    if (!trimmed) return;
    const isRefrao = /^(?:\[r\]|refr[aã]o|coro|refr[aã]o:)/i.test(trimmed);
    const cleanText = trimmed.replace(/^(?:\[r\]|refr[aã]o|coro|refr[aã]o:)\s*/i, '');
    const lines = cleanText.split(/\n+/).map(l => escapeHtml(l.trim())).filter(Boolean);
    const htmlLines = lines.join('<br>');

    newBlocks.push({
      id: `b_${Date.now()}_${i}`,
      tipo: isRefrao ? 'refrao' : (autoNumerar ? 'estrofe_numerada' : 'estrofe_livre'),
      rotuloCustom: '',
      comentarioEsquerdo: '',
      comentarioDireito: '',
      italico: false,
      recuo: isRefrao,
      barraLateral: isRefrao,
      quebraColuna: false,
      alinhamento: 'left',
      html: htmlLines
    });
  });

  if (newBlocks.length > 0) {
    STATE.hino.estrutura = newBlocks;
    STATE.selectedBlockIndex = 0;
    commitHistoryNow();
    syncAllUI();
    saveDraftToLocalStorage();
    textarea.value = '';
    closeColagemModal();
    showToast(`Letra distribuída na folha em ${newBlocks.length} blocos!`);
  }
}

let _mirrorCopy2Raf = null;
function scheduleMirrorCopy2() {
  if (_mirrorCopy2Raf !== null) return;
  _mirrorCopy2Raf = requestAnimationFrame(() => {
    _mirrorCopy2Raf = null;
    mirrorCopy2Only();
  });
}

// Sincroniza HTML do bloco ativo a partir do DOM editável da Cópia 1
function syncActiveBlockHtmlFromDom(idx) {
  const blockEl = document.querySelector(`#pagina-copia-1 [data-block-index="${idx}"]`);
  const b = STATE.hino.estrutura[idx];
  if (!blockEl || !b) return;

  const simpleEd = blockEl.querySelector('.bloco-verso-editable');
  if (simpleEd) {
    b.html = simpleEd.innerHTML;
  } else {
    const lineSpans = blockEl.querySelectorAll('.linha-verso-editable');
    if (lineSpans.length) {
      b.html = Array.from(lineSpans).map(sp => sp.innerHTML).join('<br>');
    }
  }
  scheduleMirrorCopy2();
  scheduleHistoryCommit();
  scheduleDraftSave();
  requestAnimationFrame(checkPageOverflow);
}

function applyGrifoFormat(type) {
  const idx = STATE.selectedBlockIndex;
  const b = STATE.hino.estrutura[idx];
  if (!b) return;

  if (type.startsWith('align-')) {
    const targetAlign = type.replace('align-', '');
    b.alinhamento = (targetAlign === 'justify' && b.alinhamento === 'justify') ? 'left' : targetAlign;
    commitHistoryNow();
    renderPhysicalSheet(false);
    updateAlignmentButtonsUI();
    saveDraftToLocalStorage();
    return;
  }

  const sel = window.getSelection();
  const isInsideSheet = sel && sel.rangeCount > 0 && document.getElementById('pagina-copia-1')?.contains(sel.anchorNode);

  if (!isInsideSheet || sel.isCollapsed) {
    showToast('Selecione palavras diretamente na folha para aplicar este formato.');
    return;
  }

  if (type === 'bold') {
    document.execCommand('bold', false, null);
  } else if (type === 'underline') {
    document.execCommand('underline', false, null);
  } else if (type === 'both') {
    document.execCommand('bold', false, null);
    document.execCommand('underline', false, null);
  } else if (type === 'superscript') {
    document.execCommand('superscript', false, null);
  } else if (type === 'subscript') {
    document.execCommand('subscript', false, null);
  } else if (type === 'clear') {
    document.execCommand('removeFormat', false, null);
  }

  syncActiveBlockHtmlFromDom(idx);
  commitHistoryNow();
  hideFloatingFormatBar();
}

function updateAlignmentButtonsUI() {
  const b = STATE.hino.estrutura[STATE.selectedBlockIndex];
  const cur = b?.alinhamento || 'left';
  const map = {
    'btn-grifo-align-left': 'left',
    'btn-grifo-align-center': 'center',
    'btn-grifo-align-right': 'right',
    'btn-grifo-align-justify': 'justify'
  };
  Object.entries(map).forEach(([id, val]) => {
    document.getElementById(id)?.classList.toggle('is-active', cur === val);
  });
}

function toggleAllNumbering() {
  const blocks = STATE.hino.estrutura || [];
  if (!blocks.length) return;
  const hasAny = blocks.some(b => b.tipo === 'estrofe_numerada');
  blocks.forEach(b => {
    if (b.tipo === 'estrofe_numerada' || b.tipo === 'estrofe_livre') {
      b.tipo = hasAny ? 'estrofe_livre' : 'estrofe_numerada';
    }
  });
  commitHistoryNow();
  syncAllUI();
  saveDraftToLocalStorage();
  showToast(hasAny ? 'Numeração de estrofes desativada.' : 'Numeração de estrofes ativada.');
}

// Mini Barra Flutuante ao Selecionar Texto na Folha
function updateFloatingFormatBar() {
  const bar = document.getElementById('floating-format-bar');
  const p1 = document.getElementById('pagina-copia-1');
  if (!bar || !p1) return;

  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount || !sel.toString().trim()) {
    bar.hidden = true;
    return;
  }
  const anchorEl = sel.anchorNode?.nodeType === 1 ? sel.anchorNode : sel.anchorNode?.parentElement;
  if (!anchorEl || !p1.contains(anchorEl) || !anchorEl.closest('.bloco-verso-editable, .linha-verso-editable')) {
    bar.hidden = true;
    return;
  }

  const rect = sel.getRangeAt(0).getBoundingClientRect();
  if (!rect || (rect.width === 0 && rect.height === 0)) { bar.hidden = true; return; }

  bar.hidden = false;
  const barW = bar.offsetWidth || 180;
  const left = Math.max(10, Math.min(window.innerWidth - barW - 10, rect.left + (rect.width - barW) / 2));
  const top = Math.max(82, rect.top - 40);
  bar.style.left = `${left}px`;
  bar.style.top = `${top}px`;
}

function hideFloatingFormatBar() {
  const bar = document.getElementById('floating-format-bar');
  if (bar) bar.hidden = true;
}

// ------------------------------------------------------------------------------
// 5. OPERAÇÕES DE BLOCO (SELECIONAR, MOVER, DUPLICAR, DIVIDIR, UNIR, ADICIONAR)
// ------------------------------------------------------------------------------
function placeCaretAtEnd(el) {
  if (!el) return;
  el.focus({ preventScroll: true });
  try {
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  } catch (_) {}
}

function selectBlock(idx, focusText = false) {
  ensureDocumentLayers();
  const blocks = STATE.hino.estrutura || [];
  if (!blocks.length) {
    STATE.selectedBlockIndex = -1;
    syncInspectorFromSelectedBlock();
    renderLayersPanel();
    return;
  }
  STATE.selectedBlockIndex = Math.max(0, Math.min(idx, blocks.length - 1));
  const selBlock = blocks[STATE.selectedBlockIndex];
  if (selBlock?.layerId) {
    STATE.activeLayerId = selBlock.layerId;
  }

  document.querySelectorAll('#pagina-copia-1 [data-block-index]').forEach(el => {
    el.classList.toggle('is-focused-block', Number(el.dataset.blockIndex) === STATE.selectedBlockIndex);
  });

  syncInspectorFromSelectedBlock();
  updateAlignmentButtonsUI();
  renderLayersPanel();

  if (focusText && selBlock && !isBlockEffectivelyLocked(selBlock) && !isBlockEffectivelyHidden(selBlock)) {
    requestAnimationFrame(() => {
      const target = document.querySelector(`#pagina-copia-1 [data-block-index="${STATE.selectedBlockIndex}"] .bloco-verso-editable, #pagina-copia-1 [data-block-index="${STATE.selectedBlockIndex}"] .linha-verso-editable`);
      if (target) placeCaretAtEnd(target);
    });
  }
}

function addNewBlockAt(afterIdx) {
  ensureDocumentLayers();
  const activeLayer = getLayerById(STATE.activeLayerId);
  if (activeLayer?.travada) {
    showToast(`🔒 A camada "${activeLayer.nome}" está travada. Destrave ou selecione outra camada.`);
    return;
  }
  const newBlock = {
    id: `b_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    tipo: 'estrofe_numerada',
    rotuloCustom: '',
    comentarioEsquerdo: '',
    comentarioDireito: '',
    italico: false,
    recuo: false,
    barraLateral: false,
    quebraColuna: false,
    alinhamento: 'left',
    layerId: STATE.activeLayerId,
    zOrder: getNextLayerZOrder(STATE.activeLayerId),
    oculto: false,
    travado: false,
    nomeCamada: '',
    html: ''
  };
  const insertAt = Math.max(0, Math.min(afterIdx + 1, STATE.hino.estrutura.length));
  STATE.hino.estrutura.splice(insertAt, 0, newBlock);
  STATE.selectedBlockIndex = insertAt;
  commitHistoryNow();
  renderPhysicalSheet(true);
  syncInspectorFromSelectedBlock();
  renderLayersPanel();
  saveDraftToLocalStorage();
}

function moveBlock(idx, delta) {
  const arr = STATE.hino.estrutura;
  const target = idx + delta;
  if (target < 0 || target >= arr.length) return;
  if (isBlockEffectivelyLocked(arr[idx])) { showToast('🔒 Bloco ou camada travada.'); return; }
  [arr[target], arr[idx]] = [arr[idx], arr[target]];
  STATE.selectedBlockIndex = target;
  commitHistoryNow();
  renderPhysicalSheet(false);
  syncInspectorFromSelectedBlock();
  saveDraftToLocalStorage();
}

function duplicateBlock(idx) {
  const orig = STATE.hino.estrutura[idx];
  if (!orig) return;
  const copy = JSON.parse(JSON.stringify(orig));
  copy.id = `b_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  copy.travado = false;
  copy.zOrder = getNextLayerZOrder(copy.layerId || STATE.activeLayerId);
  if (copy.livre) {
    const dims = getPageDimensionsMm();
    copy.xMm = Number(Math.min(dims.w - 15, Number(copy.xMm ?? 12) + 5).toFixed(1));
    copy.yMm = Number(Math.min(dims.h - 10, Number(copy.yMm ?? 30) + 5).toFixed(1));
    copy.zIndex = (copy.zIndex || 21) + 1;
  }
  STATE.hino.estrutura.splice(idx + 1, 0, copy);
  STATE.selectedBlockIndex = idx + 1;
  commitHistoryNow();
  renderPhysicalSheet(false);
  syncInspectorFromSelectedBlock();
  saveDraftToLocalStorage();
  showToast('Bloco duplicado!');
}

function splitBlock(idx) {
  const orig = STATE.hino.estrutura[idx];
  if (!orig) return;
  const lines = normalizeAndSplitVerseLines(orig.html || '');
  if (lines.length < 2) { showToast('O bloco precisa ter ao menos 2 versos para dividir.'); return; }
  const mid = Math.ceil(lines.length / 2);
  orig.html = lines.slice(0, mid).join('<br>');
  const next = {
    ...JSON.parse(JSON.stringify(orig)),
    id: `b_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    comentarioEsquerdo: '',
    comentarioDireito: '',
    quebraColuna: false,
    html: lines.slice(mid).join('<br>')
  };
  STATE.hino.estrutura.splice(idx + 1, 0, next);
  STATE.selectedBlockIndex = idx + 1;
  commitHistoryNow();
  renderPhysicalSheet(false);
  syncInspectorFromSelectedBlock();
  saveDraftToLocalStorage();
  showToast('Bloco dividido!');
}

function mergeBlockBelow(idx) {
  const arr = STATE.hino.estrutura;
  if (idx < 0 || idx >= arr.length - 1) return;
  const cur = arr[idx];
  const next = arr[idx + 1];
  cur.html = [cur.html || '', next.html || ''].filter(s => s.trim()).join('<br>');
  if (next.comentarioEsquerdo?.trim()) {
    cur.comentarioEsquerdo = [cur.comentarioEsquerdo || '', next.comentarioEsquerdo].filter(s => s.trim()).join('\n');
  }
  if (next.comentarioDireito?.trim()) {
    cur.comentarioDireito = [cur.comentarioDireito || '', next.comentarioDireito].filter(s => s.trim()).join('\n');
  }
  arr.splice(idx + 1, 1);
  STATE.selectedBlockIndex = idx;
  commitHistoryNow();
  renderPhysicalSheet(false);
  syncInspectorFromSelectedBlock();
  saveDraftToLocalStorage();
  showToast('Blocos unidos!');
}

function deleteBlock(idx) {
  if (idx < 0 || idx >= STATE.hino.estrutura.length) return;
  if (isBlockEffectivelyLocked(STATE.hino.estrutura[idx])) {
    showToast('🔒 Bloco ou camada travada — destrave antes de excluir.');
    return;
  }
  STATE.hino.estrutura.splice(idx, 1);
  STATE.selectedBlockIndex = Math.max(0, Math.min(idx, STATE.hino.estrutura.length - 1));
  commitHistoryNow();
  renderPhysicalSheet(false);
  syncInspectorFromSelectedBlock();
  saveDraftToLocalStorage();
}

function getDefaultHeaderCfg() {
  return {
    visivel: true,
    estilo: 'classico',
    alinhamento: 'left',
    borda: 'swiss',
    fonte: 'editorial',
    maiusculas: true,
    subItalico: true,
    numSizePt: 16.0,
    subSizePt: 7.8,
    gapBottomMm: 3.0,
    mostrarNum: true,
    mostrarTom: true,
    mostrarInt: true,
    mostrarAut: true,
    mostrarExtra: false,
    extraTexto: '',
    livre: false,
    xMm: 7.1,
    yMm: 7.1,
    wMm: 134.0
  };
}

function getDefaultFooterCfg() {
  return {
    visivel: true,
    layout: '3-col',
    borda: 'thin',
    fonte: 'mono',
    sizePt: 6.5,
    padTopMm: 1.5,
    negrito: false,
    italico: false,
    maiusculas: false,
    livre: false,
    xMm: 7.1,
    yMm: 196.0,
    wMm: 134.0
  };
}

function ensureHeaderFooterCfg() {
  if (!STATE.hino.config) STATE.hino.config = {};
  STATE.hino.config.headerCfg = { ...getDefaultHeaderCfg(), ...(STATE.hino.config.headerCfg || {}) };
  STATE.hino.config.footerCfg = { ...getDefaultFooterCfg(), ...(STATE.hino.config.footerCfg || {}) };
  if (STATE.hino.config.rodapeCentro === undefined) STATE.hino.config.rodapeCentro = '';
  return { hCfg: STATE.hino.config.headerCfg, fCfg: STATE.hino.config.footerCfg };
}

function resolveHfFontFamily(key) {
  if (key === 'match') return STATE.hino.config.fontFamily || "'Cinzel', serif";
  if (key === 'serif') return 'Georgia, "Times New Roman", Times, serif';
  if (key === 'mono') return '"IBM Plex Mono", "Consolas", "Courier New", monospace';
  return '"Helvetica Neue", Helvetica, Arial, "Liberation Sans", sans-serif';
}

function applyHeaderFooterAttrs(elHeader, elFooter) {
  const { hCfg, fCfg } = ensureHeaderFooterCfg();
  if (elHeader) {
    elHeader.dataset.hHidden = String(hCfg.visivel === false);
    elHeader.dataset.hStyle = hCfg.estilo || 'classico';
    elHeader.dataset.hAlign = hCfg.alinhamento || 'left';
    elHeader.dataset.hBorder = hCfg.borda || 'swiss';
    elHeader.dataset.hUpper = String(hCfg.maiusculas !== false);
    elHeader.dataset.hSubItalic = String(hCfg.subItalico !== false);
    elHeader.style.setProperty('--hf-h-num-pt', `${Number(hCfg.numSizePt ?? 16).toFixed(1)}pt`);
    elHeader.style.setProperty('--hf-h-sub-pt', `${Number(hCfg.subSizePt ?? 7.8).toFixed(1)}pt`);
    elHeader.style.setProperty('--hf-h-gap-mm', `${Number(hCfg.gapBottomMm ?? 3).toFixed(1)}mm`);
    elHeader.style.setProperty('--hf-h-font', resolveHfFontFamily(hCfg.fonte || 'editorial'));

    const isFreeH = Boolean(hCfg.livre);
    elHeader.classList.toggle('is-hf-free', isFreeH);
    if (isFreeH) {
      elHeader.style.left = `${Number(hCfg.xMm ?? 7.1).toFixed(2)}mm`;
      elHeader.style.top = `${Number(hCfg.yMm ?? 7.1).toFixed(2)}mm`;
      elHeader.style.width = `${Number(hCfg.wMm ?? 134).toFixed(2)}mm`;
    } else {
      elHeader.style.left = '';
      elHeader.style.top = '';
      elHeader.style.width = '';
    }
  }

  if (elFooter) {
    elFooter.dataset.fHidden = String(fCfg.visivel === false);
    elFooter.dataset.fLayout = fCfg.layout || '3-col';
    elFooter.dataset.fBorder = fCfg.borda || 'thin';
    elFooter.dataset.fBold = String(Boolean(fCfg.negrito));
    elFooter.dataset.fItalic = String(Boolean(fCfg.italico));
    elFooter.dataset.fUpper = String(Boolean(fCfg.maiusculas));
    elFooter.style.setProperty('--hf-f-size-pt', `${Number(fCfg.sizePt ?? 6.5).toFixed(1)}pt`);
    elFooter.style.setProperty('--hf-f-pad-mm', `${Number(fCfg.padTopMm ?? 1.5).toFixed(1)}mm`);
    elFooter.style.setProperty('--hf-f-font', resolveHfFontFamily(fCfg.fonte || 'mono'));

    const isFreeF = Boolean(fCfg.livre);
    elFooter.classList.toggle('is-hf-free', isFreeF);
    if (isFreeF) {
      elFooter.style.left = `${Number(fCfg.xMm ?? 7.1).toFixed(2)}mm`;
      elFooter.style.top = `${Number(fCfg.yMm ?? 196).toFixed(2)}mm`;
      elFooter.style.width = `${Number(fCfg.wMm ?? 134).toFixed(2)}mm`;
    } else {
      elFooter.style.left = '';
      elFooter.style.top = '';
      elFooter.style.width = '';
    }
  }
}

// ------------------------------------------------------------------------------
// 6. RENDERIZAÇÃO WYSIWYG DA FOLHA FÍSICA + ESPELHO CÓPIA 2
// ------------------------------------------------------------------------------
function buildHeaderHtml(isEditable) {
  const h = STATE.hino;
  const { hCfg } = ensureHeaderFooterCfg();
  const ed = isEditable ? 'contenteditable="true" spellcheck="false"' : '';
  const hasNum = Boolean((h.numero_ordem || '').trim());
  const hasTom = Boolean((h.tom_compasso || '').trim());
  const hasInt = Boolean((h.interprete || '').trim());
  const hasAut = Boolean((h.autor || '').trim());
  const showNum = hCfg.mostrarNum !== false;
  const showTom = hCfg.mostrarTom !== false;
  const showInt = hCfg.mostrarInt !== false;
  const showAut = hCfg.mostrarAut !== false;
  const showExtra = Boolean(hCfg.mostrarExtra);

  const numHtml = !showNum ? '' : (isEditable
    ? `<span class="cabecalho-numero ${hasNum ? '' : 'is-empty-meta'}" ${ed} data-meta-field="numero_ordem" data-placeholder="Nº">${escapeHtml(h.numero_ordem || '')}</span>`
    : (hasNum ? `<span class="cabecalho-numero">${escapeHtml(h.numero_ordem)}</span>` : ''));

  const titHtml = `<h2 class="cabecalho-titulo" ${ed} data-meta-field="titulo" data-placeholder="TÍTULO DA CANÇÃO">${escapeHtml(h.titulo || (isEditable ? '' : 'SEM TÍTULO'))}</h2>`;

  const tomHtml = !showTom ? '' : (isEditable
    ? `<span class="cabecalho-tom ${hasTom ? '' : 'is-empty-meta'}" ${ed} data-meta-field="tom_compasso" data-placeholder="Tom • 4/4">${escapeHtml(h.tom_compasso || '')}</span>`
    : (hasTom ? `<span class="cabecalho-tom">${escapeHtml(h.tom_compasso)}</span>` : ''));

  let subHtml = '';
  if (showInt || showAut) {
    const allSubEmpty = (!showInt || !hasInt) && (!showAut || !hasAut);
    if (isEditable) {
      subHtml = `
        <div class="cabecalho-linha-sub ${allSubEmpty ? 'is-all-empty' : ''}">
          ${showInt ? `<span class="${hasInt ? '' : 'is-empty-meta'}" ${ed} data-meta-field="interprete" data-placeholder="Intérprete / Grupo">${escapeHtml(h.interprete || '')}</span>` : ''}
          ${showAut ? `<span class="cabecalho-autor ${hasAut ? '' : 'is-empty-meta'}" ${ed} data-meta-field="autor" data-placeholder="Autor">${hasAut ? escapeHtml(h.autor) : ''}</span>` : ''}
        </div>`;
    } else if ((showInt && hasInt) || (showAut && hasAut)) {
      subHtml = `
        <div class="cabecalho-linha-sub">
          ${showInt && hasInt ? `<span>${escapeHtml(h.interprete)}</span>` : ''}
          ${showAut && hasAut ? `<span class="cabecalho-autor">Autor: ${escapeHtml(h.autor)}</span>` : ''}
        </div>`;
    }
  }

  const extraTxt = (hCfg.extraTexto || '').trim();
  const extraHtml = showExtra
    ? (isEditable
        ? `<div class="cabecalho-extra-line ${extraTxt ? '' : 'is-empty-meta'}" ${ed} data-hf-extra="1" data-placeholder="Subtítulo / Referência bíblica / Dedicatória…">${escapeHtml(hCfg.extraTexto || '')}</div>`
        : (extraTxt ? `<div class="cabecalho-extra-line">${escapeHtml(hCfg.extraTexto)}</div>` : ''))
    : '';

  const barHtml = isEditable ? `
    <div class="hf-sheet-bar no-print" contenteditable="false">
      ${hCfg.livre ? `<button type="button" class="hf-move-btn" data-hf-move="header" title="Arrastar cabeçalho pela folha">✥ Mover</button>` : ''}
      <button type="button" class="${hCfg.livre ? 'is-active' : ''}" data-hf-act="toggle-free" data-hf-part="header" title="${hCfg.livre ? 'Fixar cabeçalho no topo' : 'Soltar cabeçalho para mover e redimensionar'}">${hCfg.livre ? '📌 Fixar' : '✥ Soltar'}</button>
      <button type="button" class="${hCfg.alinhamento === 'left' ? 'is-active' : ''}" data-hf-act="align" data-hf-part="header" data-val="left" title="Alinhar à esquerda">⇤</button>
      <button type="button" class="${hCfg.alinhamento === 'center' ? 'is-active' : ''}" data-hf-act="align" data-hf-part="header" data-val="center" title="Centralizar">≡</button>
      <button type="button" class="${hCfg.alinhamento === 'right' ? 'is-active' : ''}" data-hf-act="align" data-hf-part="header" data-val="right" title="Alinhar à direita">⇥</button>
      <button type="button" data-hf-act="open" data-hf-part="header" title="Abrir opções completas de Cabeçalho">⚙ Cabeçalho</button>
      <button type="button" data-hf-act="hide" data-hf-part="header" title="Ocultar cabeçalho">👁</button>
    </div>
    ${hCfg.livre ? `<span class="hf-resize-handle hf-rh-w no-print" data-hf-rh="w" data-hf-part="header"></span><span class="hf-resize-handle hf-rh-e no-print" data-hf-rh="e" data-hf-part="header"></span>` : ''}
  ` : '';

  return `
    ${barHtml}
    <div class="cabecalho-linha-principal">
      ${numHtml}${titHtml}${tomHtml}
    </div>
    ${subHtml}
    ${extraHtml}
  `;
}

function buildBlockToolbarHtml(b, idx, total) {
  const isFree = Boolean(b.livre);
  const moveBtn = isFree
    ? `<button type="button" class="sbt-move" data-move-idx="${idx}" title="Clique e arraste para posicionar em qualquer lugar da folha">✥ Mover</button>`
    : `<span class="sbt-drag" draggable="true" data-drag-idx="${idx}" title="Arrastar para reordenar no fluxo">⋮⋮</span>`;
  return `
    <div class="sheet-block-toolbar no-print" contenteditable="false">
      ${moveBtn}
      <button type="button" class="sbt-free ${isFree ? 'is-active' : ''}" data-sbt="toggle-free" data-idx="${idx}" title="${isFree ? 'Voltar bloco ao fluxo automático' : 'Soltar bloco em posição e largura livres (InDesign)'}">${isFree ? '📌 Fixar' : '✥ Livre'}</button>
      <select class="sbt-tipo" data-idx="${idx}" title="Tipo do bloco">
        <option value="estrofe_numerada" ${b.tipo === 'estrofe_numerada' ? 'selected' : ''}># Estrofe</option>
        <option value="estrofe_livre" ${b.tipo === 'estrofe_livre' ? 'selected' : ''}>≡ Livre</option>
        <option value="refrao" ${b.tipo === 'refrao' ? 'selected' : ''}>⇥ Refrão</option>
        <option value="ponte" ${b.tipo === 'ponte' ? 'selected' : ''}>🏷 Ponte</option>
      </select>
      ${!isFree ? `<button type="button" data-sbt="up" data-idx="${idx}" title="Subir (Alt+↑)" ${idx === 0 ? 'disabled' : ''}>↑</button>` : ''}
      ${!isFree ? `<button type="button" data-sbt="down" data-idx="${idx}" title="Descer (Alt+↓)" ${idx === total - 1 ? 'disabled' : ''}>↓</button>` : ''}
      <button type="button" data-sbt="dup" data-idx="${idx}" title="Duplicar bloco">⎘</button>
      <button type="button" data-sbt="split" data-idx="${idx}" title="Dividir em 2">✂</button>
      ${!isFree ? `<button type="button" data-sbt="merge" data-idx="${idx}" title="Unir com abaixo" ${idx === total - 1 ? 'disabled' : ''}>⤓</button>` : ''}
      <button type="button" data-sbt="note-left" data-idx="${idx}" title="Anotação Esquerda (Solo/Todos)">◀+</button>
      <button type="button" data-sbt="note-right" data-idx="${idx}" title="Anotação Direita (2×/Bis)">+▶</button>
      <button type="button" data-sbt="add" data-idx="${idx}" title="Novo bloco abaixo">+</button>
      <button type="button" class="sbt-del" data-sbt="del" data-idx="${idx}" title="Excluir bloco">×</button>
    </div>
  `;
}

function buildSingleBlockHtml(b, idx, currentNum, isEditable, totalBlocks) {
  const layer = getBlockLayer(b);
  const layerColor = layer?.cor || '#3b82f6';
  const isHidden = isBlockEffectivelyHidden(b);
  const isLocked = isBlockEffectivelyLocked(b);
  const canEdit = isEditable && !isLocked && !isHidden;
  const isFree = Boolean(b.livre);
  const isFocused = isEditable && !isLocked && !isHidden && idx === STATE.selectedBlockIndex;
  const hasLeft = Boolean((b.comentarioEsquerdo || '').trim());
  const hasRight = Boolean((b.comentarioDireito || '').trim());
  const hasAnyComment = hasLeft || hasRight;

  const toolbar = canEdit ? buildBlockToolbarHtml(b, idx, totalBlocks) : '';
  const handles = (canEdit && isFree) ? `
    <span class="resize-handle rh-nw no-print" data-rh="nw" data-idx="${idx}"></span>
    <span class="resize-handle rh-n no-print" data-rh="n" data-idx="${idx}"></span>
    <span class="resize-handle rh-ne no-print" data-rh="ne" data-idx="${idx}"></span>
    <span class="resize-handle rh-e no-print" data-rh="e" data-idx="${idx}"></span>
    <span class="resize-handle rh-se no-print" data-rh="se" data-idx="${idx}"></span>
    <span class="resize-handle rh-s no-print" data-rh="s" data-idx="${idx}"></span>
    <span class="resize-handle rh-sw no-print" data-rh="sw" data-idx="${idx}"></span>
    <span class="resize-handle rh-w no-print" data-rh="w" data-idx="${idx}"></span>
  ` : '';

  const badgeHtml = (b.tipo === 'ponte' && (b.rotuloCustom || '').trim())
    ? `<div><span class="rotulo-custom-badge">${escapeHtml(b.rotuloCustom)}</span></div>`
    : '';

  const extraStyles = [`--layer-color:${layerColor}`];
  if (isFree) {
    extraStyles.push(`left:${Number(b.xMm ?? 12).toFixed(2)}mm`);
    extraStyles.push(`top:${Number(b.yMm ?? 30).toFixed(2)}mm`);
    extraStyles.push(`width:${Number(b.wMm ?? 65).toFixed(2)}mm`);
    if (b.hMm && Number(b.hMm) > 0) extraStyles.push(`min-height:${Number(b.hMm).toFixed(2)}mm`);
    extraStyles.push(`z-index:${computeBlockZIndex(b, idx)}`);
  }
  if (b.fontSizePt && Number(b.fontSizePt) > 0) {
    extraStyles.push(`font-size:calc(${Number(b.fontSizePt).toFixed(1)}pt * var(--escala-iso, 1))`);
  }
  const borderAttr = isFree ? ` data-border="${escapeHtml(b.bordaCaixa || 'none')}"` : '';
  const layerAttr = ` data-layer-id="${escapeHtml(layer?.id || 'layer_1')}"`;

  if (!hasAnyComment) {
    const classes = ['bloco-lirico'];
    if (isFree) classes.push('free-block');
    if (isHidden) classes.push('is-layer-hidden');
    if (isLocked) classes.push('is-locked');
    if (b.recuo || b.tipo === 'refrao') classes.push('is-recuado');
    if (b.barraLateral || b.tipo === 'refrao') classes.push('com-barra-lateral');
    if (b.italico) classes.push('is-italico');
    if (b.quebraColuna && !isFree) classes.push('force-col-break');
    if (isFocused) classes.push('is-focused-block');

    const numTag = currentNum ? `<span class="numero-estrofe" contenteditable="false">${currentNum}.</span>` : '';
    const versoBody = canEdit
      ? `<div class="bloco-verso-editable" contenteditable="true" spellcheck="false" data-placeholder="Digite os versos aqui…">${b.html || ''}</div>`
      : (b.html || '');

    const styleAttr = extraStyles.length ? ` style="${extraStyles.join(';')}"` : '';
    return `
      <div class="${classes.join(' ')}" data-block-index="${idx}" data-tipo="${b.tipo}" data-align="${b.alinhamento || 'left'}"${layerAttr}${borderAttr}${styleAttr}>
        ${toolbar}
        ${handles}
        ${badgeHtml}
        ${numTag}${versoBody}
      </div>
    `;
  }

  // Bloco com anotações laterais linha-a-linha
  const verseLines = normalizeAndSplitVerseLines(b.html || '');
  const leftLines = hasLeft ? (b.comentarioEsquerdo || '').split(/\r?\n/) : [];
  const rightLines = hasRight ? (b.comentarioDireito || '').split(/\r?\n/) : [];
  const totalLines = Math.max(verseLines.length, leftLines.length, rightLines.length);

  const rowsHtml = [];
  for (let i = 0; i < totalLines; i++) {
    const lTxt = (leftLines[i] || '').trim();
    const rTxt = (rightLines[i] || '').trim();
    const vTxt = verseLines[i] !== undefined ? verseLines[i] : '';
    const numTag = (currentNum && i === 0) ? `<span class="numero-estrofe" contenteditable="false">${currentNum}.</span>` : '';

    const leftCol = hasLeft
      ? `<div class="linha-col-comentario col-esquerda">${lTxt ? `<span class="comentario-badge">${escapeHtml(lTxt)}</span>` : ''}</div>`
      : '';
    const versoCol = canEdit
      ? `<div class="linha-col-verso">${numTag}<span class="linha-verso-editable" contenteditable="true" spellcheck="false" data-line-index="${i}" data-placeholder="…">${vTxt}</span></div>`
      : `<div class="linha-col-verso">${numTag}${vTxt}</div>`;
    const rightCol = hasRight
      ? `<div class="linha-col-comentario col-direita">${rTxt ? `<span class="comentario-badge">${escapeHtml(rTxt)}</span>` : ''}</div>`
      : '';

    rowsHtml.push(`<div class="bloco-linha-row">${leftCol}${versoCol}${rightCol}</div>`);
  }

  const wClasses = ['bloco-comentario-wrapper'];
  if (isFree) wClasses.push('free-block');
  if (isHidden) wClasses.push('is-layer-hidden');
  if (isLocked) wClasses.push('is-locked');
  if (b.recuo || b.tipo === 'refrao') wClasses.push('is-recuado');
  if (b.barraLateral || b.tipo === 'refrao') wClasses.push('com-barra-lateral');
  if (b.italico) wClasses.push('is-italico');
  if (b.quebraColuna && !isFree) wClasses.push('force-col-break');
  if (isFocused) wClasses.push('is-focused-block');
  if (hasLeft) wClasses.push('has-comentario-esq');
  if (hasRight) wClasses.push('has-comentario-dir');

  if (b.tamComentarioEsq) extraStyles.push(`--user-comentario-esq-size:${b.tamComentarioEsq}pt`);
  if (b.tamComentarioDir) extraStyles.push(`--user-comentario-dir-size:${b.tamComentarioDir}pt`);
  const styleAttr = extraStyles.length ? ` style="${extraStyles.join(';')}"` : '';

  return `
    <div class="${wClasses.join(' ')}" data-block-index="${idx}" data-tipo="${b.tipo}" data-align="${b.alinhamento || 'left'}"${layerAttr}${borderAttr}${styleAttr}>
      ${toolbar}
      ${handles}
      ${badgeHtml}
      <div class="bloco-linhas-grid">${rowsHtml.join('')}</div>
    </div>
  `;
}

function buildBlocksHtml(isEditable, onlyFree = false) {
  const blocks = STATE.hino.estrutura || [];
  let estrofeNum = 1;
  const nums = blocks.map(b => (b.tipo === 'estrofe_numerada' ? estrofeNum++ : null));

  const html = blocks
    .map((b, idx) => {
      const isFree = Boolean(b.livre);
      if (onlyFree !== isFree) return '';
      return buildSingleBlockHtml(b, idx, nums[idx], isEditable, blocks.length);
    })
    .join('');

  if (!onlyFree && isEditable) {
    return html + `<button type="button" id="btn-sheet-add-block" class="sheet-add-block-btn no-print">+ Novo Bloco</button>`;
  }
  return html;
}

function buildFooterHtml(isEditable) {
  const h = STATE.hino;
  const cfg = h.config || {};
  const { fCfg } = ensureHeaderFooterCfg();
  const hasNum = Boolean((h.numero_ordem || '').trim());
  const esq = cfg.rodapeEsquerdo ? cfg.rodapeEsquerdo : (h.titulo || '');
  const centro = cfg.rodapeCentro || '';
  const dir = cfg.rodapeDireito ? cfg.rodapeDireito : (hasNum ? `#${h.numero_ordem}` : '');
  const ed = isEditable ? 'contenteditable="true" spellcheck="false"' : '';

  const barHtml = isEditable ? `
    <div class="hf-sheet-bar no-print" contenteditable="false">
      ${fCfg.livre ? `<button type="button" class="hf-move-btn" data-hf-move="footer" title="Arrastar rodapé pela folha">✥ Mover</button>` : ''}
      <button type="button" class="${fCfg.livre ? 'is-active' : ''}" data-hf-act="toggle-free" data-hf-part="footer" title="${fCfg.livre ? 'Fixar rodapé na base' : 'Soltar rodapé para mover e redimensionar'}">${fCfg.livre ? '📌 Fixar' : '✥ Soltar'}</button>
      <button type="button" class="${fCfg.layout === '3-col' ? 'is-active' : ''}" data-hf-act="align" data-hf-part="footer" data-val="3-col" title="3 Colunas">⫴</button>
      <button type="button" class="${fCfg.layout === 'left' ? 'is-active' : ''}" data-hf-act="align" data-hf-part="footer" data-val="left" title="Esquerda">⇤</button>
      <button type="button" class="${fCfg.layout === 'center' ? 'is-active' : ''}" data-hf-act="align" data-hf-part="footer" data-val="center" title="Centralizar">≡</button>
      <button type="button" class="${fCfg.layout === 'right' ? 'is-active' : ''}" data-hf-act="align" data-hf-part="footer" data-val="right" title="Direita">⇥</button>
      <button type="button" data-hf-act="open" data-hf-part="footer" title="Abrir opções completas de Rodapé">⚙ Rodapé</button>
      <button type="button" data-hf-act="hide" data-hf-part="footer" title="Ocultar rodapé">👁</button>
    </div>
    ${fCfg.livre ? `<span class="hf-resize-handle hf-rh-w no-print" data-hf-rh="w" data-hf-part="footer"></span><span class="hf-resize-handle hf-rh-e no-print" data-hf-rh="e" data-hf-part="footer"></span>` : ''}
  ` : '';

  const esqSpan = isEditable
    ? `<span class="rodape-texto-esq ${esq ? '' : 'is-empty-meta'}" ${ed} data-placeholder="Rodapé esq.">${escapeHtml(esq)}</span>`
    : (esq ? `<span class="rodape-texto-esq">${escapeHtml(esq)}</span>` : '<span></span>');

  const centroSpan = isEditable
    ? `<span class="rodape-texto-centro ${centro ? '' : 'is-empty-meta'}" ${ed} data-placeholder="Centro (opcional)">${escapeHtml(centro)}</span>`
    : (centro ? `<span class="rodape-texto-centro">${escapeHtml(centro)}</span>` : '<span></span>');

  const dirSpan = isEditable
    ? `<span class="rodape-texto-dir ${dir ? '' : 'is-empty-meta'}" ${ed} data-placeholder="Rodapé dir.">${escapeHtml(dir)}</span>`
    : (dir ? `<span class="rodape-texto-dir">${escapeHtml(dir)}</span>` : '<span></span>');

  return `${barHtml}${esqSpan}${centroSpan}${dirSpan}`;
}

function mirrorCopy2Only() {
  if (STATE.hino.config.paperMode !== 'a5-duplo') return;
  const cab2 = document.getElementById('mount-cabecalho-2');
  const rod2 = document.getElementById('mount-rodape-2');
  applyHeaderFooterAttrs(cab2, rod2);
  cab2.innerHTML = buildHeaderHtml(false);
  document.getElementById('mount-corpo-2').innerHTML = buildBlocksHtml(false, false);
  rod2.innerHTML = buildFooterHtml(false);
  const fl2 = document.getElementById('free-layer-2');
  if (fl2) fl2.innerHTML = buildBlocksHtml(false, true);
}

function applySheetCssVars() {
  const cfg = STATE.hino.config;
  const folha = document.getElementById('folha-fisica');
  if (!folha) return;
  const defM = getDefaultMargins(cfg.paperMode);

  folha.dataset.paperMode = cfg.paperMode;
  folha.dataset.columns = String(cfg.columns);
  folha.dataset.vDist = cfg.verticalDist || 'top';
  folha.dataset.alignCorpo = cfg.alinhamentoCorpo || 'left';
  folha.classList.toggle('show-guides', Boolean(STATE.showGuides));

  folha.style.setProperty('--user-title-size', `${cfg.tituloFontSizePt || 14}pt`);
  folha.style.setProperty('--user-font-pt', `${cfg.fontSizePt}pt`);
  folha.style.setProperty('--user-line-height', String(cfg.lineHeight));
  folha.style.setProperty('--user-letter-spacing', `${cfg.letterSpacingPt || 0}pt`);
  folha.style.setProperty('--user-block-gap-mm', `${cfg.blockGapMm}mm`);
  folha.style.setProperty('--user-comentario-esq-size', `${cfg.comentarioEsqSizePt || 7.0}pt`);
  folha.style.setProperty('--user-comentario-dir-size', `${cfg.comentarioDirSizePt || 7.0}pt`);
  folha.style.setProperty('--user-comentario-gap-mm', `${cfg.comentarioGapMm || 2.2}mm`);
  folha.style.setProperty('--user-font-family', cfg.fontFamily || "'Cinzel', serif");
  folha.style.setProperty('--user-margin-top-mm', `${cfg.marginTopMm ?? defM.marginTopMm}mm`);
  folha.style.setProperty('--user-margin-bottom-mm', `${cfg.marginBottomMm ?? defM.marginBottomMm}mm`);
  folha.style.setProperty('--user-margin-left-mm', `${cfg.marginLeftMm ?? defM.marginLeftMm}mm`);
  folha.style.setProperty('--user-margin-right-mm', `${cfg.marginRightMm ?? defM.marginRightMm}mm`);
}

function renderPhysicalSheet(focusSelected = false) {
  ensureDocumentLayers();
  ensureHeaderFooterCfg();
  applySheetCssVars();

  const cab1 = document.getElementById('mount-cabecalho-1');
  const rod1 = document.getElementById('mount-rodape-1');
  applyHeaderFooterAttrs(cab1, rod1);
  cab1.innerHTML = buildHeaderHtml(true);
  document.getElementById('mount-corpo-1').innerHTML = buildBlocksHtml(true, false);
  rod1.innerHTML = buildFooterHtml(true);
  const fl1 = document.getElementById('free-layer-1');
  if (fl1) fl1.innerHTML = buildBlocksHtml(true, true);

  mirrorCopy2Only();
  attachDirectSheetEvents();
  updateDynamicPrintPageSize(STATE.hino.config.paperMode);
  renderLayersPanel();

  const cntEl = document.getElementById('sb-blocks-count');
  if (cntEl) cntEl.textContent = `Blocos: ${(STATE.hino.estrutura || []).length}`;

  if (focusSelected) {
    selectBlock(STATE.selectedBlockIndex, true);
  }
  requestAnimationFrame(checkPageOverflow);
}

function attachDirectSheetEvents() {
  const p1 = document.getElementById('pagina-copia-1');
  if (!p1) return;

  // 1. Edição direta no Cabeçalho (Nº, Título, Tom, Intérprete, Autor)
  p1.querySelectorAll('#mount-cabecalho-1 [data-meta-field]').forEach(el => {
    const field = el.dataset.metaField;
    el.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); el.blur(); }
    });
    el.addEventListener('input', () => {
      const val = el.textContent.replace(/\r?\n/g, ' ').trim();
      STATE.hino[field] = val;
      el.classList.toggle('is-empty-meta', !val);

      if (field === 'interprete' || field === 'autor') {
        const subRow = p1.querySelector('.cabecalho-linha-sub');
        if (subRow) subRow.classList.toggle('is-all-empty', !(STATE.hino.interprete || '').trim() && !(STATE.hino.autor || '').trim());
      }

      // Sincroniza inputs do Inspetor + título no topo + espelho Cópia 2
      const metaMap = {
        numero_ordem: 'meta-numero-input',
        titulo: 'meta-titulo-input',
        tom_compasso: 'meta-tom-input',
        interprete: 'meta-interprete-input',
        autor: 'meta-autor-input'
      };
      const inp = document.getElementById(metaMap[field]);
      if (inp && document.activeElement !== inp) inp.value = val;

      // Se rodapé está no modo auto, atualiza rodapé também
      if (field === 'titulo' && !STATE.hino.config.rodapeEsquerdo) {
        const rEsq = p1.querySelector('.rodape-texto-esq');
        if (rEsq) rEsq.textContent = val;
      }
      if (field === 'numero_ordem' && !STATE.hino.config.rodapeDireito) {
        const rDir = p1.querySelector('.rodape-texto-dir');
        if (rDir) rDir.textContent = val ? `#${val}` : '';
      }

      mirrorCopy2Only();
      updateHeaderDocPill();
      scheduleHistoryCommit();
      saveDraftToLocalStorage();
    });
  });

  // 1.5. Linha Extra Livre no Cabeçalho
  p1.querySelectorAll('#mount-cabecalho-1 [data-hf-extra]').forEach(el => {
    el.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); el.blur(); } });
    el.addEventListener('input', () => {
      const { hCfg } = ensureHeaderFooterCfg();
      const val = el.textContent.replace(/\r?\n/g, ' ').trim();
      hCfg.extraTexto = val;
      el.classList.toggle('is-empty-meta', !val);
      mirrorCopy2Only();
      scheduleHistoryCommit();
      saveDraftToLocalStorage();
    });
  });

  // 2. Edição direta no Rodapé (Esquerda, Centro e Direita)
  p1.querySelectorAll('#mount-rodape-1 .rodape-texto-esq').forEach(span => {
    span.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); span.blur(); } });
    span.addEventListener('input', () => {
      const val = span.textContent.trim();
      STATE.hino.config.rodapeEsquerdo = val;
      span.classList.toggle('is-empty-meta', !val);
      const inp = document.getElementById('meta-rodape-esq-input');
      const hfInp = document.getElementById('hf-f-esq');
      if (inp && document.activeElement !== inp) inp.value = val;
      if (hfInp && document.activeElement !== hfInp) hfInp.value = val;
      mirrorCopy2Only();
      scheduleHistoryCommit();
      saveDraftToLocalStorage();
    });
  });
  p1.querySelectorAll('#mount-rodape-1 .rodape-texto-centro').forEach(span => {
    span.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); span.blur(); } });
    span.addEventListener('input', () => {
      const val = span.textContent.trim();
      STATE.hino.config.rodapeCentro = val;
      span.classList.toggle('is-empty-meta', !val);
      const inp = document.getElementById('meta-rodape-centro-input');
      const hfInp = document.getElementById('hf-f-centro');
      if (inp && document.activeElement !== inp) inp.value = val;
      if (hfInp && document.activeElement !== hfInp) hfInp.value = val;
      mirrorCopy2Only();
      scheduleHistoryCommit();
      saveDraftToLocalStorage();
    });
  });
  p1.querySelectorAll('#mount-rodape-1 .rodape-texto-dir').forEach(span => {
    span.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); span.blur(); } });
    span.addEventListener('input', () => {
      const val = span.textContent.trim();
      STATE.hino.config.rodapeDireito = val;
      span.classList.toggle('is-empty-meta', !val);
      const inp = document.getElementById('meta-rodape-dir-input');
      const hfInp = document.getElementById('hf-f-dir');
      if (inp && document.activeElement !== inp) inp.value = val;
      if (hfInp && document.activeElement !== hfInp) hfInp.value = val;
      mirrorCopy2Only();
      scheduleHistoryCommit();
      saveDraftToLocalStorage();
    });
  });

  // 2.5. Barra flutuante rápida e Arraste/Redimensionamento Livre do Cabeçalho & Rodapé
  p1.querySelectorAll('[data-hf-act]').forEach(btn => {
    btn.addEventListener('mousedown', e => e.stopPropagation());
    btn.addEventListener('click', e => {
      e.stopPropagation();
      const act = btn.dataset.hfAct;
      const part = btn.dataset.hfPart;
      const { hCfg, fCfg } = ensureHeaderFooterCfg();
      if (act === 'open') {
        openHeaderFooterDialog(part);
      } else if (act === 'toggle-free') {
        toggleHfFreeMode(part);
      } else if (act === 'align') {
        if (part === 'header') hCfg.alinhamento = btn.dataset.val;
        else fCfg.layout = btn.dataset.val;
        commitHistoryNow();
        renderPhysicalSheet(false);
        syncHeaderFooterDialog();
        saveDraftToLocalStorage();
      } else if (act === 'hide') {
        if (part === 'header') {
          hCfg.visivel = false;
          showToast('Cabeçalho ocultado — reative em Página ▾ → Cabeçalho & Rodapé');
        } else {
          fCfg.visivel = false;
          showToast('Rodapé ocultado — reative em Página ▾ → Cabeçalho & Rodapé');
        }
        commitHistoryNow();
        renderPhysicalSheet(false);
        syncHeaderFooterDialog();
        saveDraftToLocalStorage();
      }
    });
  });

  p1.querySelectorAll('[data-hf-move]').forEach(btn => {
    btn.addEventListener('mousedown', e => {
      e.preventDefault();
      e.stopPropagation();
      startMoveHfElement(e, btn.dataset.hfMove);
    });
  });

  p1.querySelectorAll('[data-hf-rh]').forEach(handle => {
    handle.addEventListener('mousedown', e => {
      e.preventDefault();
      e.stopPropagation();
      startResizeHfElement(e, handle.dataset.hfPart, handle.dataset.hfRh);
    });
  });

  // 3. Clique / Foco e Edição Direta nos Blocos (Fluxo + Camada Livre)
  let dragFromIdx = null;

  p1.querySelectorAll('[data-block-index]').forEach(blockEl => {
    const idx = Number(blockEl.dataset.blockIndex);

    blockEl.addEventListener('mousedown', e => {
      if (STATE.toolMode === 'freebox') return;
      if (e.target.closest('.sheet-block-toolbar') || e.target.closest('.resize-handle')) return;
      const b = STATE.hino.estrutura[idx];
      if (b && isBlockEffectivelyLocked(b)) {
        showToast('🔒 Bloco ou camada travada — destrave no painel Camadas (F7).');
        return;
      }
      if (STATE.selectedBlockIndex !== idx) {
        selectBlock(idx, false);
      }
      // Em bloco livre, se clicar na área vazia (fora de texto já focado), só arrasta se mover >= 5px;
      // se for clique simples, coloca o cursor imediatamente no texto para digitar!
      if (blockEl.classList.contains('free-block') && e.button === 0 && !e.target.closest('[contenteditable="true"]')) {
        const sx = e.clientX, sy = e.clientY;
        let moved = false;
        const onProbeMove = ev => {
          if (Math.hypot(ev.clientX - sx, ev.clientY - sy) >= 5) {
            moved = true;
            cleanupProbe();
            startMoveFreeBlock(e, idx, blockEl);
          }
        };
        const onProbeUp = () => {
          cleanupProbe();
          if (!moved) {
            const ed = blockEl.querySelector('.bloco-verso-editable, .linha-verso-editable');
            if (ed) placeCaretAtEnd(ed);
          }
        };
        const cleanupProbe = () => {
          window.removeEventListener('mousemove', onProbeMove);
          window.removeEventListener('mouseup', onProbeUp);
        };
        window.addEventListener('mousemove', onProbeMove);
        window.addEventListener('mouseup', onProbeUp);
      }
    });

    // Clique em qualquer área do bloco que não seja diretamente no texto já coloca o cursor para digitar
    blockEl.addEventListener('click', e => {
      if (STATE.toolMode === 'freebox') return;
      if (e.target.closest('.sheet-block-toolbar') || e.target.closest('.resize-handle')) return;
      const b = STATE.hino.estrutura[idx];
      if (b && isBlockEffectivelyLocked(b)) return;
      if (!e.target.closest('[contenteditable="true"]')) {
        const ed = blockEl.querySelector('.bloco-verso-editable, .linha-verso-editable');
        if (ed) placeCaretAtEnd(ed);
      }
    });

    // Drag & Drop de reordenação no fluxo (apenas blocos não-livres)
    if (!blockEl.classList.contains('free-block')) {
      blockEl.addEventListener('dragover', e => {
        if (dragFromIdx === null) return;
        e.preventDefault();
        blockEl.classList.add('is-drag-over');
      });
      blockEl.addEventListener('dragleave', () => blockEl.classList.remove('is-drag-over'));
      blockEl.addEventListener('drop', e => {
        if (dragFromIdx === null) return;
        e.preventDefault();
        blockEl.classList.remove('is-drag-over');
        if (idx !== dragFromIdx) {
          const arr = STATE.hino.estrutura;
          const [moved] = arr.splice(dragFromIdx, 1);
          arr.splice(idx, 0, moved);
          STATE.selectedBlockIndex = idx;
          commitHistoryNow();
          renderPhysicalSheet(false);
          syncInspectorFromSelectedBlock();
          saveDraftToLocalStorage();
          showToast('Bloco reposicionado!');
        }
      });
    }

    // Editáveis de verso (simples ou por linha)
    blockEl.querySelectorAll('.bloco-verso-editable, .linha-verso-editable').forEach(edEl => {
      edEl.addEventListener('focus', () => selectBlock(idx, false));
      edEl.addEventListener('input', () => syncActiveBlockHtmlFromDom(idx));
      edEl.addEventListener('keydown', e => {
        if (e.key === 'Enter') {
          e.preventDefault();
          if (edEl.classList.contains('linha-verso-editable')) {
            const lineIdx = Number(edEl.dataset.lineIndex);
            const lines = normalizeAndSplitVerseLines(STATE.hino.estrutura[idx].html || '');
            lines.splice(lineIdx + 1, 0, '');
            STATE.hino.estrutura[idx].html = lines.join('<br>');
            commitHistoryNow();
            renderPhysicalSheet(false);
            requestAnimationFrame(() => {
              const nextSpan = document.querySelector(`#pagina-copia-1 [data-block-index="${idx}"] .linha-verso-editable[data-line-index="${lineIdx + 1}"]`);
              if (nextSpan) nextSpan.focus();
            });
          } else {
            document.execCommand('insertLineBreak');
            syncActiveBlockHtmlFromDom(idx);
          }
        }
      });
      edEl.addEventListener('paste', e => {
        e.preventDefault();
        const text = (e.clipboardData || window.clipboardData).getData('text/plain');
        document.execCommand('insertHTML', false, escapeHtml(text).replace(/\r?\n/g, '<br>'));
        syncActiveBlockHtmlFromDom(idx);
      });
    });
  });

  // 3.5. Alça "✥ Mover" e 8 Alças de Redimensionamento dos Blocos Livres
  p1.querySelectorAll('[data-move-idx]').forEach(btn => {
    btn.addEventListener('mousedown', e => {
      e.preventDefault();
      e.stopPropagation();
      const idx = Number(btn.dataset.moveIdx);
      const blockEl = p1.querySelector(`.free-block[data-block-index="${idx}"]`);
      if (blockEl) startMoveFreeBlock(e, idx, blockEl);
    });
  });

  p1.querySelectorAll('.resize-handle[data-rh]').forEach(handle => {
    handle.addEventListener('mousedown', e => {
      e.preventDefault();
      e.stopPropagation();
      const idx = Number(handle.dataset.idx);
      const dir = handle.dataset.rh;
      const blockEl = p1.querySelector(`.free-block[data-block-index="${idx}"]`);
      if (blockEl) startResizeFreeBlock(e, idx, dir, blockEl);
    });
  });

  // 4. Barra Flutuante de Ações do Bloco na Folha
  p1.querySelectorAll('.sbt-drag').forEach(handle => {
    handle.addEventListener('dragstart', e => {
      dragFromIdx = Number(handle.dataset.dragIdx);
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', String(dragFromIdx));
    });
    handle.addEventListener('dragend', () => {
      dragFromIdx = null;
      p1.querySelectorAll('[data-block-index]').forEach(el => el.classList.remove('is-drag-over'));
    });
  });

  p1.querySelectorAll('.sbt-tipo').forEach(sel => {
    sel.addEventListener('change', () => {
      const idx = Number(sel.dataset.idx);
      const b = STATE.hino.estrutura[idx];
      if (!b) return;
      b.tipo = sel.value;
      if (b.tipo === 'refrao') { b.recuo = true; b.barraLateral = true; }
      commitHistoryNow();
      renderPhysicalSheet(false);
      syncInspectorFromSelectedBlock();
      saveDraftToLocalStorage();
    });
  });

  p1.querySelectorAll('[data-sbt]').forEach(btn => {
    btn.addEventListener('mousedown', e => e.stopPropagation());
    btn.addEventListener('click', e => {
      e.stopPropagation();
      const act = btn.dataset.sbt;
      const idx = Number(btn.dataset.idx);
      if (act === 'toggle-free') toggleBlockFreeMode(idx);
      else if (act === 'up') moveBlock(idx, -1);
      else if (act === 'down') moveBlock(idx, 1);
      else if (act === 'dup') duplicateBlock(idx);
      else if (act === 'split') splitBlock(idx);
      else if (act === 'merge') mergeBlockBelow(idx);
      else if (act === 'add') addNewBlockAt(idx);
      else if (act === 'del') deleteBlock(idx);
      else if (act === 'note-left' || act === 'note-right') {
        selectBlock(idx, false);
        window._studioSetDrawer?.('right', true);
        const sec = document.getElementById('insp-bloco-section');
        if (sec) sec.open = true;
        setTimeout(() => document.getElementById(act === 'note-left' ? 'insp-bloco-esq' : 'insp-bloco-dir')?.focus(), 120);
      }
    });
  });

  // 5. Botão "+ Novo Bloco" no final da folha
  document.getElementById('btn-sheet-add-block')?.addEventListener('click', () => {
    addNewBlockAt(STATE.hino.estrutura.length - 1);
  });
}

// ------------------------------------------------------------------------------
// 6.5. MOTOR DE BLOCOS LIVRES (DESENHO [T], ARRASTE LIVRE, 8 ALÇAS & SMART GUIDES)
// ------------------------------------------------------------------------------
function getPageDimensionsMm() {
  const pm = STATE.hino.config.paperMode;
  if (pm === 'a4') return { w: 210, h: 297 };
  if (pm === 'a4-paisagem') return { w: 297, h: 210 };
  return { w: 148.5, h: 210 };
}

function getPageMetrics() {
  const p1 = document.getElementById('pagina-copia-1');
  const dims = getPageDimensionsMm();
  const rect = p1.getBoundingClientRect();
  return {
    p1,
    dims,
    rect,
    pxPerMmX: rect.width / dims.w,
    pxPerMmY: rect.height / dims.h
  };
}

function setFreeboxTool(active) {
  STATE.toolMode = active ? 'freebox' : 'select';
  document.body.dataset.tool = STATE.toolMode;
  const btn = document.getElementById('btn-tool-freebox');
  if (btn) {
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  }
  if (active) {
    showToast('Ferramenta [T] ativa: clique e arraste em qualquer lugar da folha para desenhar uma caixa livre! (Esc cancela)');
  }
}

function hideGuidesAndHud() {
  const gv = document.getElementById('smart-guide-v');
  const gh = document.getElementById('smart-guide-h');
  const hud = document.getElementById('transform-hud');
  if (gv) gv.hidden = true;
  if (gh) gh.hidden = true;
  if (hud) hud.hidden = true;
}

function showTransformHud(xMm, yMm, text) {
  const hud = document.getElementById('transform-hud');
  if (!hud) return;
  hud.textContent = text;
  hud.style.left = `${Math.max(2, xMm)}mm`;
  hud.style.top = `${Math.max(2, yMm - 6)}mm`;
  hud.hidden = false;
}

function computeSmartSnap(xMm, yMm, wMm, hMm, selfIdx, disableSnap) {
  const dims = getPageDimensionsMm();
  const cfg = STATE.hino.config;
  const defM = getDefaultMargins(cfg.paperMode);
  const mL = cfg.marginLeftMm ?? defM.marginLeftMm;
  const mR = cfg.marginRightMm ?? defM.marginRightMm;
  const mT = cfg.marginTopMm ?? defM.marginTopMm;
  const mB = cfg.marginBottomMm ?? defM.marginBottomMm;

  const gv = document.getElementById('smart-guide-v');
  const gh = document.getElementById('smart-guide-h');
  if (disableSnap) {
    if (gv) gv.hidden = true;
    if (gh) gh.hidden = true;
    return { x: xMm, y: yMm };
  }

  const snapTol = 1.6; // mm
  const vTargets = [mL, dims.w - mR, dims.w / 2];
  const hTargets = [mT, dims.h - mB, dims.h / 2];

  // Alinhamento com outros blocos livres na página
  (STATE.hino.estrutura || []).forEach((ob, i) => {
    if (i === selfIdx || !ob.livre) return;
    const ox = Number(ob.xMm ?? 12);
    const oy = Number(ob.yMm ?? 30);
    const ow = Number(ob.wMm ?? 65);
    vTargets.push(ox, ox + ow, ox + ow / 2);
    hTargets.push(oy);
  });

  let snappedX = xMm;
  let guideX = null;
  for (const t of vTargets) {
    if (Math.abs(xMm - t) <= snapTol) { snappedX = t; guideX = t; break; }
    if (Math.abs((xMm + wMm) - t) <= snapTol) { snappedX = t - wMm; guideX = t; break; }
    if (Math.abs((xMm + wMm / 2) - t) <= snapTol) { snappedX = t - wMm / 2; guideX = t; break; }
  }

  let snappedY = yMm;
  let guideY = null;
  for (const t of hTargets) {
    if (Math.abs(yMm - t) <= snapTol) { snappedY = t; guideY = t; break; }
    if (hMm > 0 && Math.abs((yMm + hMm) - t) <= snapTol) { snappedY = t - hMm; guideY = t; break; }
    if (hMm > 0 && Math.abs((yMm + hMm / 2) - t) <= snapTol) { snappedY = t - hMm / 2; guideY = t; break; }
  }

  if (gv) {
    if (guideX !== null) { gv.style.left = `${guideX}mm`; gv.hidden = false; }
    else gv.hidden = true;
  }
  if (gh) {
    if (guideY !== null) { gh.style.top = `${guideY}mm`; gh.hidden = false; }
    else gh.hidden = true;
  }
  return { x: snappedX, y: snappedY };
}

function toggleBlockFreeMode(idx) {
  const b = STATE.hino.estrutura[idx];
  if (!b) return;

  if (!b.livre) {
    // Captura a posição exata atual do bloco na folha para soltar sem pular!
    const { dims, rect, pxPerMmX, pxPerMmY } = getPageMetrics();
    const curEl = document.querySelector(`#pagina-copia-1 [data-block-index="${idx}"]`);
    let xMm = 12, yMm = 32, wMm = Math.round((dims.w - 24) * 10) / 10;
    if (curEl) {
      const br = curEl.getBoundingClientRect();
      xMm = Math.max(2, Math.min(dims.w - 20, (br.left - rect.left) / pxPerMmX));
      yMm = Math.max(2, Math.min(dims.h - 15, (br.top - rect.top) / pxPerMmY));
      wMm = Math.max(25, Math.min(dims.w - 6, br.width / pxPerMmX));
    }
    const maxZ = (STATE.hino.estrutura || []).reduce((m, item) => Math.max(m, item.zIndex || 21), 21);
    b.livre = true;
    b.xMm = Number(xMm.toFixed(1));
    b.yMm = Number(yMm.toFixed(1));
    b.wMm = Number(wMm.toFixed(1));
    b.hMm = 0;
    b.zIndex = maxZ + 1;
    b.bordaCaixa = b.bordaCaixa || 'none';
    showToast('✥ Bloco solto! Arraste pela alça "✥ Mover" ou redimensione nos 8 pontos.');
  } else {
    b.livre = false;
    showToast('📌 Bloco retornado ao fluxo automático da página.');
  }

  STATE.selectedBlockIndex = idx;
  commitHistoryNow();
  renderPhysicalSheet(false);
  syncInspectorFromSelectedBlock();
  saveDraftToLocalStorage();
}

function startMoveFreeBlock(e, idx, blockEl) {
  const b = STATE.hino.estrutura[idx];
  if (!b || !b.livre || isBlockEffectivelyLocked(b)) return;
  selectBlock(idx, false);
  const { dims, pxPerMmX, pxPerMmY } = getPageMetrics();

  const startClientX = e.clientX;
  const startClientY = e.clientY;
  const origX = Number(b.xMm ?? 12);
  const origY = Number(b.yMm ?? 30);
  const curW = Number(b.wMm ?? 65);
  const curH = blockEl.getBoundingClientRect().height / pxPerMmY;

  blockEl.classList.add('is-moving');

  const onMove = ev => {
    const dxMm = (ev.clientX - startClientX) / pxPerMmX;
    const dyMm = (ev.clientY - startClientY) / pxPerMmY;
    let nx = Math.max(0, Math.min(dims.w - 10, origX + dxMm));
    let ny = Math.max(0, Math.min(dims.h - 8, origY + dyMm));

    const snapped = computeSmartSnap(nx, ny, curW, curH, idx, ev.altKey);
    b.xMm = Number(snapped.x.toFixed(1));
    b.yMm = Number(snapped.y.toFixed(1));

    blockEl.style.left = `${b.xMm}mm`;
    blockEl.style.top = `${b.yMm}mm`;
    showTransformHud(b.xMm, b.yMm, `X: ${b.xMm.toFixed(1)}mm  Y: ${b.yMm.toFixed(1)}mm`);

    const fx = document.getElementById('insp-free-x');
    const fy = document.getElementById('insp-free-y');
    if (fx) fx.value = b.xMm.toFixed(1);
    if (fy) fy.value = b.yMm.toFixed(1);
    mirrorCopy2Only();
  };

  const onUp = () => {
    window.removeEventListener('mousemove', onMove);
    window.removeEventListener('mouseup', onUp);
    blockEl.classList.remove('is-moving');
    hideGuidesAndHud();
    commitHistoryNow();
    saveDraftToLocalStorage();
  };

  window.addEventListener('mousemove', onMove);
  window.addEventListener('mouseup', onUp);
}

function startResizeFreeBlock(e, idx, dir, blockEl) {
  const b = STATE.hino.estrutura[idx];
  if (!b || !b.livre || isBlockEffectivelyLocked(b)) return;
  selectBlock(idx, false);
  const { dims, pxPerMmX, pxPerMmY } = getPageMetrics();

  const startClientX = e.clientX;
  const startClientY = e.clientY;
  const origX = Number(b.xMm ?? 12);
  const origY = Number(b.yMm ?? 30);
  const origW = Number(b.wMm ?? 65);
  const measuredH = blockEl.getBoundingClientRect().height / pxPerMmY;
  const origH = (b.hMm && Number(b.hMm) > 0) ? Number(b.hMm) : measuredH;

  const onMove = ev => {
    const dxMm = (ev.clientX - startClientX) / pxPerMmX;
    const dyMm = (ev.clientY - startClientY) / pxPerMmY;

    let nx = origX, ny = origY, nw = origW, nh = b.hMm ? origH : 0;

    if (dir.includes('e')) nw = Math.max(15, Math.min(dims.w - origX, origW + dxMm));
    if (dir.includes('w')) {
      const maxShift = origW - 15;
      const shift = Math.max(-origX, Math.min(maxShift, dxMm));
      nx = origX + shift;
      nw = origW - shift;
    }
    if (dir.includes('s')) nh = Math.max(8, Math.min(dims.h - origY, origH + dyMm));
    if (dir.includes('n')) {
      const maxShiftY = origH - 8;
      const shiftY = Math.max(-origY, Math.min(maxShiftY, dyMm));
      ny = origY + shiftY;
      nh = origH - shiftY;
    }

    b.xMm = Number(nx.toFixed(1));
    b.yMm = Number(ny.toFixed(1));
    b.wMm = Number(nw.toFixed(1));
    if (dir.includes('n') || dir.includes('s')) {
      b.hMm = Number(nh.toFixed(1));
      blockEl.style.minHeight = `${b.hMm}mm`;
    }
    blockEl.style.left = `${b.xMm}mm`;
    blockEl.style.top = `${b.yMm}mm`;
    blockEl.style.width = `${b.wMm}mm`;

    showTransformHud(b.xMm, b.yMm, `L: ${b.wMm.toFixed(1)}mm${b.hMm ? ` × A: ${b.hMm.toFixed(1)}mm` : ''}`);
    syncInspectorFromSelectedBlock();
    mirrorCopy2Only();
  };

  const onUp = () => {
    window.removeEventListener('mousemove', onMove);
    window.removeEventListener('mouseup', onUp);
    hideGuidesAndHud();
    commitHistoryNow();
    saveDraftToLocalStorage();
  };

  window.addEventListener('mousemove', onMove);
  window.addEventListener('mouseup', onUp);
}

function createFreeBlockAtMm(xMm, yMm, wMm = 65, hMm = 0) {
  ensureDocumentLayers();
  const activeLayer = getLayerById(STATE.activeLayerId);
  if (activeLayer?.travada) {
    showToast(`🔒 A camada "${activeLayer.nome}" está travada. Destrave ou selecione outra camada.`);
    return;
  }
  if (activeLayer?.visivel === false) {
    activeLayer.visivel = true;
  }
  const dims = getPageDimensionsMm();
  const safeW = Math.max(18, Math.min(dims.w - 6, wMm));
  const safeX = Math.max(3, Math.min(dims.w - safeW - 3, xMm));
  const safeY = Math.max(3, Math.min(dims.h - 14, yMm));
  const nextOrder = getNextLayerZOrder(STATE.activeLayerId);

  const newBlock = {
    id: `b_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    tipo: 'estrofe_livre',
    rotuloCustom: '',
    comentarioEsquerdo: '',
    comentarioDireito: '',
    italico: false,
    recuo: false,
    barraLateral: false,
    quebraColuna: false,
    alinhamento: 'left',
    livre: true,
    layerId: STATE.activeLayerId,
    zOrder: nextOrder,
    oculto: false,
    travado: false,
    nomeCamada: '',
    xMm: Number(safeX.toFixed(1)),
    yMm: Number(safeY.toFixed(1)),
    wMm: Number(safeW.toFixed(1)),
    hMm: hMm ? Number(hMm.toFixed(1)) : 0,
    fontSizePt: 0,
    bordaCaixa: 'none',
    zIndex: 20 + nextOrder,
    html: ''
  };

  STATE.hino.estrutura.push(newBlock);
  STATE.selectedBlockIndex = STATE.hino.estrutura.length - 1;
  commitHistoryNow();
  renderPhysicalSheet(true);
  syncInspectorFromSelectedBlock();
  saveDraftToLocalStorage();
}

function initFreeboxDrawInteraction() {
  const p1 = document.getElementById('pagina-copia-1');
  const marquee = document.getElementById('draw-marquee');
  if (!p1 || !marquee) return;

  // Duplo-clique em qualquer espaço vazio da folha cria caixa livre ali mesmo já pronta para digitar!
  p1.addEventListener('dblclick', e => {
    if (STATE.toolMode === 'freebox') return;
    if (
      e.target.closest('[data-block-index]') ||
      e.target.closest('#mount-cabecalho-1') ||
      e.target.closest('#mount-rodape-1') ||
      e.target.closest('button')
    ) return;

    const { dims, rect, pxPerMmX, pxPerMmY } = getPageMetrics();
    const clickX = Math.max(3, Math.min(dims.w - 20, (e.clientX - rect.left) / pxPerMmX));
    const clickY = Math.max(3, Math.min(dims.h - 14, (e.clientY - rect.top) / pxPerMmY));

    createFreeBlockAtMm(clickX, clickY, Math.min(72, dims.w - clickX - 6), 0);
  });

  p1.addEventListener('mousedown', e => {
    if (STATE.toolMode !== 'freebox' || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();

    const { dims, rect, pxPerMmX, pxPerMmY } = getPageMetrics();
    const startX = Math.max(0, Math.min(dims.w, (e.clientX - rect.left) / pxPerMmX));
    const startY = Math.max(0, Math.min(dims.h, (e.clientY - rect.top) / pxPerMmY));
    let curX = startX, curY = startY;

    marquee.style.left = `${startX}mm`;
    marquee.style.top = `${startY}mm`;
    marquee.style.width = '0mm';
    marquee.style.height = '0mm';
    marquee.hidden = false;

    const onMove = ev => {
      curX = Math.max(0, Math.min(dims.w, (ev.clientX - rect.left) / pxPerMmX));
      curY = Math.max(0, Math.min(dims.h, (ev.clientY - rect.top) / pxPerMmY));
      const x = Math.min(startX, curX);
      const y = Math.min(startY, curY);
      const w = Math.abs(curX - startX);
      const h = Math.abs(curY - startY);
      marquee.style.left = `${x}mm`;
      marquee.style.top = `${y}mm`;
      marquee.style.width = `${w}mm`;
      marquee.style.height = `${h}mm`;
      showTransformHud(x, y, `X:${x.toFixed(1)} Y:${y.toFixed(1)} • L:${w.toFixed(1)}mm A:${h.toFixed(1)}mm`);
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      marquee.hidden = true;
      hideGuidesAndHud();

      let x = Math.min(startX, curX);
      let y = Math.min(startY, curY);
      let w = Math.abs(curX - startX);
      let h = Math.abs(curY - startY);

      if (w < 8 && h < 8) {
        w = Math.min(68, dims.w - x - 4);
        if (w < 25) { x = Math.max(4, dims.w - 65); w = 60; }
        h = 0;
      } else {
        w = Math.max(18, w);
        h = h >= 10 ? Number(h.toFixed(1)) : 0;
      }

      setFreeboxTool(false);
      createFreeBlockAtMm(x, y, w, h);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  });
}

// ------------------------------------------------------------------------------
// 6.8. MOTOR DE CAMADAS ESTILO ADOBE INDESIGN (F7)
// Camadas nomeadas com cores, olho (visível), cadeado (travar), proxy ■,
// sub-árvore de objetos, z-index em pilha real e reordenação por arraste/teclado
// ------------------------------------------------------------------------------
let _layersLiveTimer = null;

function announceLayersStatus(msg) {
  const region = document.getElementById('layers-live-region');
  if (!region) return;
  region.textContent = '';
  clearTimeout(_layersLiveTimer);
  _layersLiveTimer = setTimeout(() => {
    region.textContent = msg;
  }, 500);
}

function ensureDocumentLayers() {
  if (!STATE.hino.config) STATE.hino.config = {};
  let layers = STATE.hino.config.layers;
  if (!Array.isArray(layers) || layers.length === 0) {
    layers = createDefaultLayers();
    STATE.hino.config.layers = layers;
  }

  layers.forEach((l, i) => {
    if (!l.id) l.id = `layer_${i + 1}`;
    if (!l.nome) l.nome = `Camada ${i + 1}`;
    if (!l.cor) l.cor = LAYER_PALETTE[i % LAYER_PALETTE.length].hex;
    if (l.visivel === undefined) l.visivel = true;
    if (l.travada === undefined) l.travada = false;
    if (l.expandida === undefined) l.expandida = true;
  });

  const layerIds = new Set(layers.map(l => l.id));
  if (!STATE.activeLayerId || !layerIds.has(STATE.activeLayerId)) {
    STATE.activeLayerId = layers[0].id;
  }

  const defaultLayerId = layers[layers.length - 1].id;
  (STATE.hino.estrutura || []).forEach((b, idx) => {
    if (!b.layerId || !layerIds.has(b.layerId)) {
      b.layerId = defaultLayerId;
    }
    if (typeof b.zOrder !== 'number' || Number.isNaN(b.zOrder)) {
      b.zOrder = typeof b.zIndex === 'number' ? b.zIndex : (idx + 1);
    }
    if (b.oculto === undefined) b.oculto = false;
    if (b.travado === undefined) b.travado = false;
    if (b.nomeCamada === undefined) b.nomeCamada = '';
  });

  return layers;
}

function getLayerById(layerId) {
  const layers = ensureDocumentLayers();
  return layers.find(l => l.id === layerId) || layers[0];
}

function getBlockLayer(b) {
  const layers = ensureDocumentLayers();
  if (!b) return layers[0];
  return layers.find(l => l.id === b.layerId) || layers[layers.length - 1];
}

function isBlockEffectivelyHidden(b) {
  if (!b) return false;
  const layer = getBlockLayer(b);
  return Boolean(b.oculto) || layer?.visivel === false;
}

function isBlockEffectivelyLocked(b) {
  if (!b) return false;
  const layer = getBlockLayer(b);
  return Boolean(b.travado) || Boolean(layer?.travada);
}

function getNextLayerZOrder(layerId) {
  const items = (STATE.hino.estrutura || []).filter(b => b.layerId === layerId);
  const maxOrder = items.reduce((m, b) => Math.max(m, Number(b.zOrder) || 0), 0);
  return maxOrder + 1;
}

function getSortedLayerBlocks(layerId) {
  const all = STATE.hino.estrutura || [];
  const entries = [];
  all.forEach((b, idx) => {
    if (b.layerId === layerId) entries.push({ block: b, idx });
  });
  // Itens mais acima na árvore = visualmente na frente (maior zOrder primeiro; fluxo ordenado pelo índice)
  entries.sort((a, b) => {
    const aFree = Boolean(a.block.livre);
    const bFree = Boolean(b.block.livre);
    if (aFree !== bFree) return aFree ? -1 : 1;
    if (aFree) return (Number(b.block.zOrder) || 0) - (Number(a.block.zOrder) || 0);
    return a.idx - b.idx;
  });
  return entries;
}

function computeBlockZIndex(b, idx) {
  const layers = ensureDocumentLayers();
  const layerIdx = layers.findIndex(l => l.id === b.layerId);
  const layerRank = layers.length - (layerIdx >= 0 ? layerIdx : layers.length - 1);
  const sameLayer = getSortedLayerBlocks(b.layerId);
  const posFromTop = sameLayer.findIndex(item => item.idx === idx);
  const subRank = posFromTop >= 0 ? (sameLayer.length - posFromTop) : 1;
  return 20 + layerRank * 100 + Math.min(98, subRank);
}

function getBlockDisplayLabel(b, idx) {
  if (b.nomeCamada && b.nomeCamada.trim()) return b.nomeCamada.trim();
  const plain = (b.html || '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (plain) {
    return plain.length > 26 ? `${plain.slice(0, 26)}…` : plain;
  }
  if (b.tipo === 'refrao') return `Refrão #${idx + 1}`;
  if (b.tipo === 'ponte') return b.rotuloCustom?.trim() || `Ponte #${idx + 1}`;
  return b.livre ? `Caixa Livre #${idx + 1}` : `Bloco #${idx + 1}`;
}

function openLayersPanel() {
  window._studioSetDrawer?.('right', true);
  const sec = document.getElementById('insp-camadas-section');
  if (sec) {
    sec.open = true;
    sec.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  renderLayersPanel();
}

function createNewLayer() {
  const layers = ensureDocumentLayers();
  const usedColors = new Set(layers.map(l => l.cor));
  const nextPalette = LAYER_PALETTE.find(p => !usedColors.has(p.hex)) || LAYER_PALETTE[layers.length % LAYER_PALETTE.length];
  let n = layers.length + 1;
  while (layers.some(l => l.nome.toLowerCase() === `camada ${n}`)) n++;

  const newLayer = {
    id: `layer_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
    nome: `Camada ${n}`,
    cor: nextPalette.hex,
    visivel: true,
    travada: false,
    expandida: true
  };

  layers.unshift(newLayer);
  STATE.activeLayerId = newLayer.id;
  commitHistoryNow();
  renderPhysicalSheet(false);
  syncInspectorFromSelectedBlock();
  saveDraftToLocalStorage();
  announceLayersStatus(`${newLayer.nome} criada no topo da pilha.`);
  showToast(`📚 ${newLayer.nome} criada (${nextPalette.name})`);
}

function duplicateActiveLayer() {
  const layers = ensureDocumentLayers();
  const idx = layers.findIndex(l => l.id === STATE.activeLayerId);
  if (idx < 0) return;
  const orig = layers[idx];
  const usedColors = new Set(layers.map(l => l.cor));
  const nextPalette = LAYER_PALETTE.find(p => !usedColors.has(p.hex)) || LAYER_PALETTE[(idx + 1) % LAYER_PALETTE.length];

  const copyLayer = {
    id: `layer_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
    nome: `${orig.nome} cópia`,
    cor: nextPalette.hex,
    visivel: true,
    travada: false,
    expandida: true
  };

  layers.splice(idx, 0, copyLayer);
  const dims = getPageDimensionsMm();
  const clonedBlocks = [];
  (STATE.hino.estrutura || []).forEach(b => {
    if (b.layerId !== orig.id) return;
    const cp = JSON.parse(JSON.stringify(b));
    cp.id = `b_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    cp.layerId = copyLayer.id;
    cp.travado = false;
    if (cp.livre) {
      cp.xMm = Number(Math.min(dims.w - 15, Number(cp.xMm ?? 12) + 4).toFixed(1));
      cp.yMm = Number(Math.min(dims.h - 10, Number(cp.yMm ?? 30) + 4).toFixed(1));
    }
    clonedBlocks.push(cp);
  });
  if (clonedBlocks.length) {
    STATE.hino.estrutura.push(...clonedBlocks);
    STATE.selectedBlockIndex = STATE.hino.estrutura.length - 1;
  }
  STATE.activeLayerId = copyLayer.id;
  commitHistoryNow();
  renderPhysicalSheet(false);
  syncInspectorFromSelectedBlock();
  saveDraftToLocalStorage();
  announceLayersStatus(`Camada duplicada como ${copyLayer.nome}.`);
  showToast(`⎘ ${copyLayer.nome} criada (${clonedBlocks.length} bloco(s))`);
}

function deleteActiveLayer() {
  const layers = ensureDocumentLayers();
  if (layers.length <= 1) {
    showToast('O documento precisa manter ao menos 1 camada.');
    return;
  }
  const idx = layers.findIndex(l => l.id === STATE.activeLayerId);
  if (idx < 0) return;
  const target = layers[idx];
  const fallback = layers[idx + 1] || layers[idx - 1];
  const affected = (STATE.hino.estrutura || []).filter(b => b.layerId === target.id);

  if (affected.length > 0) {
    const ok = confirm(`Excluir "${target.nome}"?\n\nOs ${affected.length} bloco(s) desta camada serão movidos com segurança para "${fallback.nome}".`);
    if (!ok) return;
    affected.forEach(b => {
      b.layerId = fallback.id;
      b.zOrder = getNextLayerZOrder(fallback.id);
    });
  }

  layers.splice(idx, 1);
  STATE.activeLayerId = fallback.id;
  commitHistoryNow();
  renderPhysicalSheet(false);
  syncInspectorFromSelectedBlock();
  saveDraftToLocalStorage();
  announceLayersStatus(`${target.nome} excluída.`);
  showToast(affected.length
    ? `🗑 ${target.nome} excluída (${affected.length} bloco(s) movidos para ${fallback.nome})`
    : `🗑 ${target.nome} excluída.`);
}

function moveLayerOrder(layerId, targetIdx) {
  const layers = ensureDocumentLayers();
  const fromIdx = layers.findIndex(l => l.id === layerId);
  if (fromIdx < 0) return false;
  const clamped = Math.max(0, Math.min(layers.length - 1, targetIdx));
  if (clamped === fromIdx) return false;

  const [moved] = layers.splice(fromIdx, 1);
  layers.splice(clamped, 0, moved);
  STATE.activeLayerId = moved.id;
  commitHistoryNow();
  renderPhysicalSheet(false);
  syncInspectorFromSelectedBlock();
  saveDraftToLocalStorage();
  announceLayersStatus(`${moved.nome} movida para posição ${clamped + 1} de ${layers.length}.`);
  return true;
}

function toggleLayerVisibility(layerId) {
  const layer = getLayerById(layerId);
  if (!layer) return;
  layer.visivel = layer.visivel === false;
  commitHistoryNow();
  renderPhysicalSheet(false);
  saveDraftToLocalStorage();
  showToast(layer.visivel ? `👁 ${layer.nome} visível` : `🙈 ${layer.nome} ocultada`);
}

function toggleLayerLock(layerId) {
  const layer = getLayerById(layerId);
  if (!layer) return;
  layer.travada = !layer.travada;
  commitHistoryNow();
  renderPhysicalSheet(false);
  saveDraftToLocalStorage();
  showToast(layer.travada ? `🔒 ${layer.nome} travada` : `🔓 ${layer.nome} destravada`);
}

function toggleLayerExpand(layerId) {
  const layer = getLayerById(layerId);
  if (!layer) return;
  layer.expandida = layer.expandida === false;
  renderLayersPanel();
  saveDraftToLocalStorage();
}

function cycleLayerColor(layerId) {
  const layer = getLayerById(layerId);
  if (!layer) return;
  const curIdx = LAYER_PALETTE.findIndex(p => p.hex.toLowerCase() === String(layer.cor || '').toLowerCase());
  const next = LAYER_PALETTE[(curIdx + 1) % LAYER_PALETTE.length];
  layer.cor = next.hex;
  commitHistoryNow();
  renderPhysicalSheet(false);
  saveDraftToLocalStorage();
  showToast(`🎨 Cor de "${layer.nome}": ${next.name}`);
}

function renameLayer(layerId, newName) {
  const layer = getLayerById(layerId);
  const clean = (newName || '').trim();
  if (!layer || !clean || clean === layer.nome) {
    renderLayersPanel();
    return;
  }
  layer.nome = clean;
  commitHistoryNow();
  renderLayersPanel();
  syncInspectorFromSelectedBlock();
  saveDraftToLocalStorage();
}

function moveBlockToLayer(blockIdx, targetLayerId) {
  ensureDocumentLayers();
  const b = STATE.hino.estrutura[blockIdx];
  const targetLayer = getLayerById(targetLayerId);
  if (!b || !targetLayer) return;
  if (b.layerId === targetLayer.id) return;

  b.layerId = targetLayer.id;
  b.zOrder = getNextLayerZOrder(targetLayer.id);
  STATE.activeLayerId = targetLayer.id;
  commitHistoryNow();
  renderPhysicalSheet(false);
  syncInspectorFromSelectedBlock();
  saveDraftToLocalStorage();
  announceLayersStatus(`Bloco movido para ${targetLayer.nome}.`);
  showToast(`📚 Bloco movido para "${targetLayer.nome}"`);
}

function toggleBlockVisibility(blockIdx) {
  const b = STATE.hino.estrutura[blockIdx];
  if (!b) return;
  b.oculto = !b.oculto;
  commitHistoryNow();
  renderPhysicalSheet(false);
  saveDraftToLocalStorage();
}

function toggleBlockLock(blockIdx) {
  const b = STATE.hino.estrutura[blockIdx];
  if (!b) return;
  b.travado = !b.travado;
  commitHistoryNow();
  renderPhysicalSheet(false);
  saveDraftToLocalStorage();
}

function renameBlockLayerLabel(blockIdx, newName) {
  const b = STATE.hino.estrutura[blockIdx];
  if (!b) return;
  b.nomeCamada = (newName || '').trim();
  commitHistoryNow();
  renderLayersPanel();
  saveDraftToLocalStorage();
}

function reorderLayerItems(layerId, orderedBlockIndices) {
  // orderedBlockIndices está de cima (frente) para baixo (trás)
  const total = orderedBlockIndices.length;
  const freeEntries = [];
  const flowIndices = [];

  orderedBlockIndices.forEach((bIdx, pos) => {
    const b = STATE.hino.estrutura[bIdx];
    if (!b) return;
    b.zOrder = total - pos;
    if (b.livre) freeEntries.push(bIdx);
    else flowIndices.push(bIdx);
  });

  // Para blocos no fluxo dentro da mesma camada, reorganiza as posições relativas em STATE.hino.estrutura
  if (flowIndices.length >= 2) {
    const slots = [...flowIndices].sort((a, b) => a - b);
    const reorderedFlowBlocks = flowIndices.map(i => STATE.hino.estrutura[i]);
    const selectedObj = STATE.hino.estrutura[STATE.selectedBlockIndex];
    slots.forEach((slotIdx, i) => {
      STATE.hino.estrutura[slotIdx] = reorderedFlowBlocks[i];
    });
    const newSelIdx = STATE.hino.estrutura.indexOf(selectedObj);
    if (newSelIdx >= 0) STATE.selectedBlockIndex = newSelIdx;
  }

  commitHistoryNow();
  renderPhysicalSheet(false);
  syncInspectorFromSelectedBlock();
  saveDraftToLocalStorage();
}

function moveBlockWithinLayer(blockIdx, delta) {
  const b = STATE.hino.estrutura[blockIdx];
  if (!b) return false;
  const sorted = getSortedLayerBlocks(b.layerId);
  const curPos = sorted.findIndex(item => item.idx === blockIdx);
  const targetPos = curPos + delta;
  if (curPos < 0 || targetPos < 0 || targetPos >= sorted.length) return false;

  const indices = sorted.map(item => item.idx);
  const [moved] = indices.splice(curPos, 1);
  indices.splice(targetPos, 0, moved);
  reorderLayerItems(b.layerId, indices);
  announceLayersStatus(`${getBlockDisplayLabel(b, blockIdx)} movido para posição ${targetPos + 1} de ${indices.length}.`);
  return true;
}

// Reordenação acessível por Pointer Capture + Drop Marker + Escape + moveBefore() fallback
function attachLayerPointerDrag({ treeEl, containerEl, itemSelector, handleSelector, onCommit, crossLayerSelector, onCrossLayerDrop }) {
  const handles = containerEl.querySelectorAll(handleSelector);
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  handles.forEach(handle => {
    handle.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      const item = handle.closest(itemSelector);
      if (!item || item.parentElement !== containerEl) return;
      e.preventDefault();
      e.stopPropagation();

      const pointerId = e.pointerId;
      const startY = e.clientY;
      const startScrollTop = treeEl.scrollTop;
      const siblings = Array.from(containerEl.querySelectorAll(`:scope > ${itemSelector}`));
      const origIdx = siblings.indexOf(item);
      if (origIdx < 0) return;

      let dropRefNode = item.nextElementSibling;
      let targetCrossLayerId = null;
      let ended = false;
      let rafScroll = null;
      let lastClientY = e.clientY;

      try { handle.setPointerCapture(pointerId); } catch (_) {}
      document.body.classList.add('is-layer-dragging');
      item.classList.add('is-dragging-row');

      const clearMarker = () => {
        treeEl.removeAttribute('data-drop');
        treeEl.style.removeProperty('--drop-x');
        treeEl.style.removeProperty('--drop-y');
        treeEl.style.removeProperty('--drop-w');
        treeEl.style.removeProperty('--drop-h');
        treeEl.querySelectorAll('.layer-group.is-drop-target').forEach(g => g.classList.remove('is-drop-target'));
      };

      const updateDropSpot = clientY => {
        lastClientY = clientY;
        const dy = (clientY - startY) + (treeEl.scrollTop - startScrollTop);
        item.style.translate = `0px ${dy}px`;

        // Suporte a soltar bloco sobre outra camada (cross-layer move!)
        if (crossLayerSelector && onCrossLayerDrop) {
          targetCrossLayerId = null;
          treeEl.querySelectorAll('.layer-group').forEach(grp => {
            const r = grp.getBoundingClientRect();
            const isOver = clientY >= r.top && clientY <= r.bottom && grp.dataset.layerId !== containerEl.dataset.layerId;
            grp.classList.toggle('is-drop-target', isOver);
            if (isOver) targetCrossLayerId = grp.dataset.layerId;
          });
          if (targetCrossLayerId) {
            treeEl.removeAttribute('data-drop');
            return;
          }
        }

        // Detecção por ponto médio de layout (offsetTop + offsetHeight / 2)
        const cRect = containerEl.getBoundingClientRect();
        const clampedY = Math.max(cRect.top, Math.min(cRect.bottom, clientY));
        const pointerInContainer = (clampedY - cRect.top) - containerEl.clientTop + containerEl.scrollTop;

        const currentSibs = Array.from(containerEl.querySelectorAll(`:scope > ${itemSelector}`));
        let refNode = null;
        for (const sib of currentSibs) {
          if (sib === item) continue;
          const mid = sib.offsetTop + sib.offsetHeight / 2;
          if (pointerInContainer < mid) {
            refNode = sib;
            break;
          }
        }
        dropRefNode = refNode;

        // Ignora marker quando o destino é o próprio slot atual (no-op)
        const isNoOp = (refNode === item.nextElementSibling) || (refNode === null && item.nextElementSibling === null);
        if (isNoOp) {
          treeEl.removeAttribute('data-drop');
          return;
        }

        let markerY = cRect.bottom;
        if (refNode) {
          const rNext = refNode.getBoundingClientRect();
          const prev = refNode.previousElementSibling === item ? item.previousElementSibling : refNode.previousElementSibling;
          if (prev) {
            const rPrev = prev.getBoundingClientRect();
            markerY = (rPrev.bottom + rNext.top) / 2;
          } else {
            markerY = rNext.top;
          }
        } else {
          const lastOther = [...currentSibs].reverse().find(s => s !== item);
          if (lastOther) markerY = lastOther.getBoundingClientRect().bottom;
        }

        treeEl.dataset.drop = '1';
        treeEl.style.setProperty('--drop-x', `${Math.round(cRect.left + 4)}px`);
        treeEl.style.setProperty('--drop-y', `${Math.round(markerY)}px`);
        treeEl.style.setProperty('--drop-w', `${Math.max(40, Math.round(cRect.width - 8))}px`);
        treeEl.style.setProperty('--drop-h', '2px');
      };

      // Auto-scroll suave próximo às bordas da árvore de camadas
      let lastFrame = performance.now();
      const scrollStep = now => {
        if (ended) return;
        const dt = Math.min(48, now - lastFrame);
        lastFrame = now;
        const tRect = treeEl.getBoundingClientRect();
        const edgeZone = Math.min(item.offsetHeight || 28, tRect.height / 3);
        let speed = 0;
        if (lastClientY < tRect.top + edgeZone) {
          speed = -((tRect.top + edgeZone - lastClientY) / Math.max(1, edgeZone)) * 0.28 * dt;
        } else if (lastClientY > tRect.bottom - edgeZone) {
          speed = ((lastClientY - (tRect.bottom - edgeZone)) / Math.max(1, edgeZone)) * 0.28 * dt;
        }
        if (Math.abs(speed) >= 0.4) {
          const beforeScroll = treeEl.scrollTop;
          treeEl.scrollTop += speed;
          if (treeEl.scrollTop !== beforeScroll) updateDropSpot(lastClientY);
        }
        rafScroll = requestAnimationFrame(scrollStep);
      };
      rafScroll = requestAnimationFrame(scrollStep);

      const finish = (cancelled) => {
        if (ended) return;
        ended = true;
        cancelAnimationFrame(rafScroll);
        document.removeEventListener('pointermove', onMove);
        document.removeEventListener('pointerup', onUp);
        document.removeEventListener('pointercancel', onCancel);
        document.removeEventListener('keydown', onKeyDown);
        handle.removeEventListener('lostpointercapture', onLost);

        document.body.classList.remove('is-layer-dragging');
        clearMarker();

        const releasedRect = item.getBoundingClientRect();
        item.classList.remove('is-dragging-row');
        item.style.translate = '';

        if (cancelled) {
          if (!reduceMotion && item.animate) {
            const finalRect = item.getBoundingClientRect();
            item.animate(
              [{ translate: `0px ${releasedRect.top - finalRect.top}px` }, { translate: '0px 0px' }],
              { duration: 150, easing: 'ease-out' }
            );
          }
          announceLayersStatus('Reordenação cancelada.');
          return;
        }

        if (targetCrossLayerId && onCrossLayerDrop) {
          onCrossLayerDrop(item, targetCrossLayerId);
          return;
        }

        const isNoOp = (dropRefNode === item.nextElementSibling) || (dropRefNode === null && item.nextElementSibling === null);
        if (!isNoOp) {
          if ('moveBefore' in Element.prototype) {
            containerEl.moveBefore(item, dropRefNode);
          } else if (dropRefNode) {
            dropRefNode.before(item);
          } else {
            containerEl.append(item);
          }
          item.scrollIntoView({ block: 'nearest', inline: 'nearest' });
          const finalOrder = Array.from(containerEl.querySelectorAll(`:scope > ${itemSelector}`));
          onCommit(finalOrder, item);
        }
      };

      const onMove = ev => { if (ev.pointerId === pointerId) updateDropSpot(ev.clientY); };
      const onUp = ev => { if (ev.pointerId === pointerId) finish(false); };
      const onCancel = ev => { if (ev.pointerId === pointerId) finish(true); };
      const onLost = () => { if (!ended) finish(true); };
      const onKeyDown = ev => {
        if (ev.key === 'Escape') {
          ev.preventDefault();
          ev.stopPropagation();
          finish(true);
        }
      };

      document.addEventListener('pointermove', onMove);
      document.addEventListener('pointerup', onUp);
      document.addEventListener('pointercancel', onCancel);
      document.addEventListener('keydown', onKeyDown);
      handle.addEventListener('lostpointercapture', onLost);
    });
  });
}

function startInlineRename(targetEl, initialText, onSave) {
  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'layer-rename-input';
  input.value = initialText;
  targetEl.replaceWith(input);
  input.focus();
  input.select();

  let done = false;
  const commit = save => {
    if (done) return;
    done = true;
    onSave(save ? input.value : initialText);
  };
  input.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Enter') { e.preventDefault(); commit(true); }
    if (e.key === 'Escape') { e.preventDefault(); commit(false); }
  });
  input.addEventListener('blur', () => commit(true));
  input.addEventListener('click', e => e.stopPropagation());
}

function renderLayersPanel() {
  const mount = document.getElementById('layers-tree-mount');
  const countPill = document.getElementById('insp-layers-count');
  if (!mount) return;

  const layers = ensureDocumentLayers();
  if (countPill) countPill.textContent = String(layers.length);

  const selBlock = STATE.hino.estrutura[STATE.selectedBlockIndex];
  const selLayerId = selBlock ? selBlock.layerId : null;

  mount.innerHTML = layers.map((layer, lIdx) => {
    const items = getSortedLayerBlocks(layer.id);
    const isActive = layer.id === STATE.activeLayerId;
    const isHidden = layer.visivel === false;
    const isLocked = Boolean(layer.travada);
    const isExpanded = layer.expandida !== false;
    const hasSel = selLayerId === layer.id;

    const itemsHtml = isExpanded ? `
      <div class="layer-items-list" data-layer-id="${escapeHtml(layer.id)}" style="--layer-color:${escapeHtml(layer.cor)}">
        ${items.length === 0
          ? `<div class="layer-items-empty">Camada vazia — crie ou arraste blocos para cá</div>`
          : items.map(({ block, idx }, itemPos) => {
              const isItemSel = idx === STATE.selectedBlockIndex;
              const itemHidden = Boolean(block.oculto) || isHidden;
              const itemLocked = Boolean(block.travado) || isLocked;
              const label = getBlockDisplayLabel(block, idx);
              return `
                <div class="layer-item-row ${isItemSel ? 'is-selected-item' : ''} ${itemHidden ? 'is-hidden-item' : ''}"
                     data-block-idx="${idx}" data-layer-id="${escapeHtml(layer.id)}" style="--layer-color:${escapeHtml(layer.cor)}" role="listitem">
                  <button type="button" class="layer-icon-btn ${itemHidden ? 'is-off' : ''}" data-item-act="vis" data-idx="${idx}" aria-pressed="${!block.oculto}" title="${block.oculto ? 'Mostrar bloco' : 'Ocultar bloco'}">👁</button>
                  <button type="button" class="layer-icon-btn ${itemLocked ? 'is-locked-on' : 'is-off'}" data-item-act="lock" data-idx="${idx}" aria-pressed="${Boolean(block.travado)}" title="${block.travado ? 'Destravar bloco' : 'Travar bloco'}">🔒</button>
                  <button type="button" class="layer-item-drag-handle" aria-label="Arrastar ${escapeHtml(label)} para reordenar ou trocar de camada" title="Arrastar para reordenar ou mover para outra camada">⋮⋮</button>
                  <span class="layer-item-type" title="${block.livre ? 'Caixa Livre (posição absoluta)' : 'Bloco no Fluxo'}">${block.livre ? '✥' : '¶'}</span>
                  <span class="layer-item-label" data-item-rename="${idx}" title="Clique seleciona • Duplo clique renomeia">${escapeHtml(label)}</span>
                  <span class="layer-item-moves">
                    <button type="button" class="layer-item-move-btn" data-item-act="up" data-idx="${idx}" title="Subir na pilha" ${itemPos === 0 ? 'disabled' : ''}>↑</button>
                    <button type="button" class="layer-item-move-btn" data-item-act="down" data-idx="${idx}" title="Descer na pilha" ${itemPos === items.length - 1 ? 'disabled' : ''}>↓</button>
                  </span>
                  <span class="layer-item-dot" aria-hidden="true"></span>
                </div>
              `;
            }).join('')}
      </div>
    ` : '';

    return `
      <div class="layer-group ${isActive ? 'is-active-group' : ''}" data-layer-id="${escapeHtml(layer.id)}" data-layer-idx="${lIdx}" style="--layer-color:${escapeHtml(layer.cor)}" role="listitem">
        <div class="layer-row ${isActive ? 'is-active-layer' : ''} ${isHidden ? 'is-hidden-layer' : ''} ${isLocked ? 'is-locked-layer' : ''}" data-layer-select="${escapeHtml(layer.id)}">
          <button type="button" class="layer-icon-btn ${isHidden ? 'is-off' : ''}" data-layer-act="vis" data-layer-id="${escapeHtml(layer.id)}" aria-pressed="${!isHidden}" title="${isHidden ? 'Mostrar camada' : 'Ocultar camada'}">👁</button>
          <button type="button" class="layer-icon-btn ${isLocked ? 'is-locked-on' : 'is-off'}" data-layer-act="lock" data-layer-id="${escapeHtml(layer.id)}" aria-pressed="${isLocked}" title="${isLocked ? 'Destravar camada' : 'Travar camada'}">🔒</button>
          <button type="button" class="layer-expand-btn ${isExpanded ? 'is-open' : ''}" data-layer-act="expand" data-layer-id="${escapeHtml(layer.id)}" aria-expanded="${isExpanded}" title="Expandir/recolher objetos da camada">▸</button>
          <button type="button" class="layer-color-bar" data-layer-act="color" data-layer-id="${escapeHtml(layer.id)}" title="Clique para alternar cor da camada"></button>
          <span class="layer-name" data-layer-rename="${escapeHtml(layer.id)}" title="Clique ativa • Duplo clique renomeia">${escapeHtml(layer.nome)}<span class="layer-count-tag">(${items.length})</span></span>
          <span class="layer-pen-badge" title="Camada ativa para novos blocos">${isActive ? '✎' : ''}</span>
          <button type="button" class="layer-drag-handle" aria-label="Arrastar ${escapeHtml(layer.nome)} para reordenar" title="Arrastar para mudar ordem de sobreposição">⋮⋮</button>
          <button type="button" class="layer-proxy-btn ${hasSel ? 'has-selection' : ''}" data-layer-act="proxy" data-layer-id="${escapeHtml(layer.id)}" title="${hasSel ? 'Bloco selecionado está nesta camada' : 'Mover bloco selecionado para esta camada'}"></button>
        </div>
        ${itemsHtml}
      </div>
    `;
  }).join('');

  // Atualiza estado dos botões do rodapé de camadas
  const activeIdx = layers.findIndex(l => l.id === STATE.activeLayerId);
  const btnUp = document.getElementById('btn-layer-up');
  const btnDown = document.getElementById('btn-layer-down');
  const btnDel = document.getElementById('btn-layer-del');
  if (btnUp) btnUp.disabled = activeIdx <= 0;
  if (btnDown) btnDown.disabled = activeIdx < 0 || activeIdx >= layers.length - 1;
  if (btnDel) btnDel.disabled = layers.length <= 1;

  // Eventos das linhas de Camada
  mount.querySelectorAll('[data-layer-select]').forEach(row => {
    row.addEventListener('click', e => {
      if (e.target.closest('button') || e.target.closest('input')) return;
      STATE.activeLayerId = row.dataset.layerSelect;
      renderLayersPanel();
    });
  });

  mount.querySelectorAll('[data-layer-rename]').forEach(el => {
    el.addEventListener('dblclick', e => {
      e.stopPropagation();
      const lId = el.dataset.layerRename;
      const layer = getLayerById(lId);
      if (!layer) return;
      startInlineRename(el, layer.nome, newVal => renameLayer(lId, newVal));
    });
  });

  mount.querySelectorAll('[data-layer-act]').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      const act = btn.dataset.layerAct;
      const lId = btn.dataset.layerId;
      if (act === 'vis') toggleLayerVisibility(lId);
      else if (act === 'lock') toggleLayerLock(lId);
      else if (act === 'expand') toggleLayerExpand(lId);
      else if (act === 'color') cycleLayerColor(lId);
      else if (act === 'proxy') {
        if (STATE.selectedBlockIndex >= 0 && STATE.hino.estrutura[STATE.selectedBlockIndex]) {
          moveBlockToLayer(STATE.selectedBlockIndex, lId);
        } else {
          STATE.activeLayerId = lId;
          renderLayersPanel();
        }
      }
    });
  });

  // Eventos dos sub-itens (objetos/blocos)
  mount.querySelectorAll('.layer-item-row').forEach(row => {
    row.addEventListener('click', e => {
      if (e.target.closest('button') || e.target.closest('input')) return;
      const idx = Number(row.dataset.blockIdx);
      selectBlock(idx, false);
      const sheetEl = document.querySelector(`#pagina-copia-1 [data-block-index="${idx}"]`);
      sheetEl?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  });

  mount.querySelectorAll('[data-item-rename]').forEach(el => {
    el.addEventListener('dblclick', e => {
      e.stopPropagation();
      const idx = Number(el.dataset.itemRename);
      const b = STATE.hino.estrutura[idx];
      if (!b) return;
      startInlineRename(el, getBlockDisplayLabel(b, idx), newVal => renameBlockLayerLabel(idx, newVal));
    });
  });

  mount.querySelectorAll('[data-item-act]').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      const act = btn.dataset.itemAct;
      const idx = Number(btn.dataset.idx);
      if (act === 'vis') toggleBlockVisibility(idx);
      else if (act === 'lock') toggleBlockLock(idx);
      else if (act === 'up') moveBlockWithinLayer(idx, -1);
      else if (act === 'down') moveBlockWithinLayer(idx, 1);
    });
  });

  // Drag-and-drop de reordenação das Camadas (empilhamento z-index real)
  attachLayerPointerDrag({
    treeEl: mount,
    containerEl: mount,
    itemSelector: '.layer-group',
    handleSelector: '.layer-drag-handle',
    onCommit: (orderedEls) => {
      const idOrder = orderedEls.map(el => el.dataset.layerId);
      const byId = new Map(layers.map(l => [l.id, l]));
      STATE.hino.config.layers = idOrder.map(id => byId.get(id)).filter(Boolean);
      commitHistoryNow();
      renderPhysicalSheet(false);
      syncInspectorFromSelectedBlock();
      saveDraftToLocalStorage();
      announceLayersStatus('Ordem das camadas atualizada.');
    }
  });

  // Drag-and-drop dos Blocos dentro da camada OU arrastando para outra camada
  mount.querySelectorAll('.layer-items-list').forEach(listEl => {
    const lId = listEl.dataset.layerId;
    attachLayerPointerDrag({
      treeEl: mount,
      containerEl: listEl,
      itemSelector: '.layer-item-row',
      handleSelector: '.layer-item-drag-handle',
      crossLayerSelector: '.layer-group',
      onCrossLayerDrop: (draggedItem, targetLayerId) => {
        const bIdx = Number(draggedItem.dataset.blockIdx);
        moveBlockToLayer(bIdx, targetLayerId);
      },
      onCommit: (orderedEls) => {
        const orderedIndices = orderedEls.map(el => Number(el.dataset.blockIdx));
        reorderLayerItems(lId, orderedIndices);
        announceLayersStatus('Ordem dos blocos na camada atualizada.');
      }
    });
  });
}

function initLayersPanelUI() {
  document.getElementById('btn-layer-add')?.addEventListener('click', createNewLayer);
  document.getElementById('btn-layer-dup')?.addEventListener('click', duplicateActiveLayer);
  document.getElementById('btn-layer-up')?.addEventListener('click', () => {
    const layers = ensureDocumentLayers();
    const idx = layers.findIndex(l => l.id === STATE.activeLayerId);
    if (idx > 0) moveLayerOrder(STATE.activeLayerId, idx - 1);
  });
  document.getElementById('btn-layer-down')?.addEventListener('click', () => {
    const layers = ensureDocumentLayers();
    const idx = layers.findIndex(l => l.id === STATE.activeLayerId);
    if (idx >= 0 && idx < layers.length - 1) moveLayerOrder(STATE.activeLayerId, idx + 1);
  });
  document.getElementById('btn-layer-del')?.addEventListener('click', deleteActiveLayer);

  document.getElementById('insp-bloco-layer')?.addEventListener('change', e => {
    const idx = STATE.selectedBlockIndex;
    if (idx >= 0 && STATE.hino.estrutura[idx]) {
      moveBlockToLayer(idx, e.target.value);
    }
  });
}

// ------------------------------------------------------------------------------
// 6.9. MOTOR DINÂMICO DE CABEÇALHO & RODAPÉ (ESTILOS, BORDAS, SLOTS & LIVRE)
// ------------------------------------------------------------------------------
let _activeHfTab = 'header';

function toggleHfFreeMode(part) {
  const { hCfg, fCfg } = ensureHeaderFooterCfg();
  const targetCfg = part === 'header' ? hCfg : fCfg;
  const el = document.getElementById(part === 'header' ? 'mount-cabecalho-1' : 'mount-rodape-1');

  if (!targetCfg.livre) {
    const { dims, rect, pxPerMmX, pxPerMmY } = getPageMetrics();
    if (el) {
      const r = el.getBoundingClientRect();
      targetCfg.xMm = Number(Math.max(2, Math.min(dims.w - 30, (r.left - rect.left) / pxPerMmX)).toFixed(1));
      targetCfg.yMm = Number(Math.max(2, Math.min(dims.h - 10, (r.top - rect.top) / pxPerMmY)).toFixed(1));
      targetCfg.wMm = Number(Math.max(30, Math.min(dims.w - 4, r.width / pxPerMmX)).toFixed(1));
    }
    targetCfg.livre = true;
    showToast(part === 'header'
      ? '✥ Cabeçalho solto! Arraste por "✥ Mover" ou ajuste a largura nas laterais.'
      : '✥ Rodapé solto! Arraste por "✥ Mover" ou ajuste a largura nas laterais.');
  } else {
    targetCfg.livre = false;
    showToast(part === 'header' ? '📌 Cabeçalho fixado no topo da folha.' : '📌 Rodapé fixado na base da folha.');
  }

  commitHistoryNow();
  renderPhysicalSheet(false);
  syncHeaderFooterDialog();
  saveDraftToLocalStorage();
}

function startMoveHfElement(e, part) {
  const { hCfg, fCfg } = ensureHeaderFooterCfg();
  const targetCfg = part === 'header' ? hCfg : fCfg;
  const el = document.getElementById(part === 'header' ? 'mount-cabecalho-1' : 'mount-rodape-1');
  if (!el || !targetCfg.livre) return;

  const { dims, pxPerMmX, pxPerMmY } = getPageMetrics();
  const startClientX = e.clientX;
  const startClientY = e.clientY;
  const origX = Number(targetCfg.xMm ?? 7.1);
  const origY = Number(targetCfg.yMm ?? (part === 'header' ? 7.1 : dims.h - 16));
  const curW = Number(targetCfg.wMm ?? (dims.w - 14.2));
  const curH = el.getBoundingClientRect().height / pxPerMmY;

  const onMove = ev => {
    const dxMm = (ev.clientX - startClientX) / pxPerMmX;
    const dyMm = (ev.clientY - startClientY) / pxPerMmY;
    const nx = Math.max(0, Math.min(dims.w - 20, origX + dxMm));
    const ny = Math.max(0, Math.min(dims.h - 6, origY + dyMm));
    const snapped = computeSmartSnap(nx, ny, curW, curH, -1, ev.altKey);

    targetCfg.xMm = Number(snapped.x.toFixed(1));
    targetCfg.yMm = Number(snapped.y.toFixed(1));
    el.style.left = `${targetCfg.xMm}mm`;
    el.style.top = `${targetCfg.yMm}mm`;
    showTransformHud(targetCfg.xMm, targetCfg.yMm, `X: ${targetCfg.xMm.toFixed(1)}mm  Y: ${targetCfg.yMm.toFixed(1)}mm`);
    syncHeaderFooterDialog();
    mirrorCopy2Only();
  };

  const onUp = () => {
    window.removeEventListener('mousemove', onMove);
    window.removeEventListener('mouseup', onUp);
    hideGuidesAndHud();
    commitHistoryNow();
    saveDraftToLocalStorage();
  };

  window.addEventListener('mousemove', onMove);
  window.addEventListener('mouseup', onUp);
}

function startResizeHfElement(e, part, dir) {
  const { hCfg, fCfg } = ensureHeaderFooterCfg();
  const targetCfg = part === 'header' ? hCfg : fCfg;
  const el = document.getElementById(part === 'header' ? 'mount-cabecalho-1' : 'mount-rodape-1');
  if (!el || !targetCfg.livre) return;

  const { dims, pxPerMmX } = getPageMetrics();
  const startClientX = e.clientX;
  const origX = Number(targetCfg.xMm ?? 7.1);
  const origW = Number(targetCfg.wMm ?? (dims.w - 14.2));

  const onMove = ev => {
    const dxMm = (ev.clientX - startClientX) / pxPerMmX;
    let nx = origX, nw = origW;
    if (dir === 'e') {
      nw = Math.max(30, Math.min(dims.w - origX, origW + dxMm));
    } else {
      const shift = Math.max(-origX, Math.min(origW - 30, dxMm));
      nx = origX + shift;
      nw = origW - shift;
    }
    targetCfg.xMm = Number(nx.toFixed(1));
    targetCfg.wMm = Number(nw.toFixed(1));
    el.style.left = `${targetCfg.xMm}mm`;
    el.style.width = `${targetCfg.wMm}mm`;
    showTransformHud(targetCfg.xMm, Number(targetCfg.yMm ?? 7.1), `Largura: ${targetCfg.wMm.toFixed(1)}mm`);
    syncHeaderFooterDialog();
    mirrorCopy2Only();
  };

  const onUp = () => {
    window.removeEventListener('mousemove', onMove);
    window.removeEventListener('mouseup', onUp);
    hideGuidesAndHud();
    commitHistoryNow();
    saveDraftToLocalStorage();
  };

  window.addEventListener('mousemove', onMove);
  window.addEventListener('mouseup', onUp);
}

function setHfDialogTab(tab) {
  _activeHfTab = tab === 'footer' ? 'footer' : 'header';
  const tH = document.getElementById('hf-tab-header');
  const tF = document.getElementById('hf-tab-footer');
  const pH = document.getElementById('hf-pane-header');
  const pF = document.getElementById('hf-pane-footer');
  if (tH) { tH.classList.toggle('is-active', _activeHfTab === 'header'); tH.setAttribute('aria-selected', String(_activeHfTab === 'header')); }
  if (tF) { tF.classList.toggle('is-active', _activeHfTab === 'footer'); tF.setAttribute('aria-selected', String(_activeHfTab === 'footer')); }
  if (pH) pH.hidden = _activeHfTab !== 'header';
  if (pF) pF.hidden = _activeHfTab !== 'footer';
}

function openHeaderFooterDialog(tab = 'header') {
  closeAllMenus();
  const popPag = document.getElementById('pop-pagina');
  if (popPag && typeof popPag.hidePopover === 'function' && popPag.matches(':popover-open')) {
    try { popPag.hidePopover(); } catch (_) {}
  }
  setHfDialogTab(tab);
  syncHeaderFooterDialog();
  const dlg = document.getElementById('dialog-cabecalho-rodape');
  if (!dlg) return;
  if (typeof dlg.showPopover === 'function') {
    if (!dlg.matches(':popover-open')) dlg.showPopover();
  } else if (typeof dlg.show === 'function' && !dlg.open) {
    dlg.show();
  }
}

function syncHeaderFooterDialog() {
  const { hCfg, fCfg } = ensureHeaderFooterCfg();
  const cfg = STATE.hino.config;

  const setChk = (id, v) => { const el = document.getElementById(id); if (el) el.checked = Boolean(v); };
  const setVal = (id, v) => { const el = document.getElementById(id); if (el && document.activeElement !== el) el.value = v; };

  // Cabeçalho
  setChk('hf-h-visivel', hCfg.visivel !== false);
  const btnHLivre = document.getElementById('hf-h-livre-btn');
  if (btnHLivre) {
    btnHLivre.textContent = hCfg.livre ? '✥ Livre (Ativo)' : '📌 Fixo no Topo';
    btnHLivre.classList.toggle('is-active', Boolean(hCfg.livre));
  }
  document.querySelectorAll('.hf-h-style-btn').forEach(b => b.classList.toggle('is-active', b.dataset.hStyle === hCfg.estilo));
  document.querySelectorAll('.hf-h-align-btn').forEach(b => b.classList.toggle('is-active', b.dataset.hAlign === hCfg.alinhamento));
  setVal('hf-h-border', hCfg.borda || 'swiss');
  setVal('hf-h-font', hCfg.fonte || 'editorial');
  setChk('hf-h-upper', hCfg.maiusculas !== false);
  setChk('hf-h-sub-italic', hCfg.subItalico !== false);
  setVal('hf-h-title-pt', Number(cfg.tituloFontSizePt || 14).toFixed(1));
  setVal('hf-h-num-pt', Number(hCfg.numSizePt ?? 16).toFixed(1));
  setVal('hf-h-sub-pt', Number(hCfg.subSizePt ?? 7.8).toFixed(1));
  setVal('hf-h-gap-mm', Number(hCfg.gapBottomMm ?? 3).toFixed(1));
  setChk('hf-h-show-num', hCfg.mostrarNum !== false);
  setChk('hf-h-show-tom', hCfg.mostrarTom !== false);
  setChk('hf-h-show-int', hCfg.mostrarInt !== false);
  setChk('hf-h-show-aut', hCfg.mostrarAut !== false);
  setChk('hf-h-show-extra', Boolean(hCfg.mostrarExtra));
  const hFreeBox = document.getElementById('hf-h-free-box');
  if (hFreeBox) hFreeBox.hidden = !hCfg.livre;
  setVal('hf-h-x', Number(hCfg.xMm ?? 7.1).toFixed(1));
  setVal('hf-h-y', Number(hCfg.yMm ?? 7.1).toFixed(1));
  setVal('hf-h-w', Number(hCfg.wMm ?? 134).toFixed(1));

  // Rodapé
  setChk('hf-f-visivel', fCfg.visivel !== false);
  const btnFLivre = document.getElementById('hf-f-livre-btn');
  if (btnFLivre) {
    btnFLivre.textContent = fCfg.livre ? '✥ Livre (Ativo)' : '📌 Fixo na Base';
    btnFLivre.classList.toggle('is-active', Boolean(fCfg.livre));
  }
  setVal('hf-f-layout', fCfg.layout || '3-col');
  setVal('hf-f-border', fCfg.borda || 'thin');
  setVal('hf-f-font', fCfg.fonte || 'mono');
  setVal('hf-f-size-pt', Number(fCfg.sizePt ?? 6.5).toFixed(1));
  setVal('hf-f-pad-mm', Number(fCfg.padTopMm ?? 1.5).toFixed(1));
  setChk('hf-f-bold', Boolean(fCfg.negrito));
  setChk('hf-f-italic', Boolean(fCfg.italico));
  setChk('hf-f-upper', Boolean(fCfg.maiusculas));
  setVal('hf-f-esq', cfg.rodapeEsquerdo || '');
  setVal('hf-f-centro', cfg.rodapeCentro || '');
  setVal('hf-f-dir', cfg.rodapeDireito || '');
  const fFreeBox = document.getElementById('hf-f-free-box');
  if (fFreeBox) fFreeBox.hidden = !fCfg.livre;
  setVal('hf-f-x', Number(fCfg.xMm ?? 7.1).toFixed(1));
  setVal('hf-f-y', Number(fCfg.yMm ?? 196).toFixed(1));
  setVal('hf-f-w', Number(fCfg.wMm ?? 134).toFixed(1));
}

function applyHeaderPreset(styleName) {
  const { hCfg } = ensureHeaderFooterCfg();
  hCfg.visivel = true;
  hCfg.estilo = styleName;
  if (styleName === 'classico') {
    hCfg.alinhamento = 'left'; hCfg.borda = 'swiss'; hCfg.fonte = 'editorial'; hCfg.maiusculas = true;
  } else if (styleName === 'centralizado') {
    hCfg.alinhamento = 'center'; hCfg.borda = 'double'; hCfg.fonte = 'match'; hCfg.maiusculas = true;
  } else if (styleName === 'minimal') {
    hCfg.alinhamento = 'left'; hCfg.borda = 'none'; hCfg.fonte = 'match'; hCfg.maiusculas = false;
  } else if (styleName === 'caixa') {
    hCfg.alinhamento = 'center'; hCfg.borda = 'box'; hCfg.fonte = 'editorial'; hCfg.maiusculas = true;
  } else if (styleName === 'invertido') {
    hCfg.alinhamento = 'center'; hCfg.borda = 'none'; hCfg.fonte = 'editorial'; hCfg.maiusculas = true;
  }
  commitHistoryNow();
  renderPhysicalSheet(false);
  syncHeaderFooterDialog();
  saveDraftToLocalStorage();
}

function initHeaderFooterDialog() {
  document.getElementById('mi-cabecalho-rodape')?.addEventListener('click', () => openHeaderFooterDialog('header'));
  document.getElementById('btn-pop-open-hf')?.addEventListener('click', () => openHeaderFooterDialog('header'));

  document.querySelectorAll('[data-hf-tab]').forEach(btn => {
    btn.addEventListener('click', () => setHfDialogTab(btn.dataset.hfTab));
  });

  // Fallback para fechar caso popover nativo não exista
  document.getElementById('btn-hf-close')?.addEventListener('click', () => {
    const dlg = document.getElementById('dialog-cabecalho-rodape');
    if (dlg && typeof dlg.hidePopover !== 'function' && dlg.open) dlg.close();
  });

  const commitHf = (schedule = false) => {
    if (schedule) scheduleHistoryCommit();
    else commitHistoryNow();
    renderPhysicalSheet(false);
    syncControlsFromState();
    syncHeaderFooterDialog();
    saveDraftToLocalStorage();
  };

  // Cabeçalho controls
  document.getElementById('hf-h-visivel')?.addEventListener('change', e => { ensureHeaderFooterCfg().hCfg.visivel = e.target.checked; commitHf(); });
  document.getElementById('hf-h-livre-btn')?.addEventListener('click', () => toggleHfFreeMode('header'));
  document.querySelectorAll('.hf-h-style-btn').forEach(btn => btn.addEventListener('click', () => applyHeaderPreset(btn.dataset.hStyle)));
  document.querySelectorAll('.hf-h-align-btn').forEach(btn => btn.addEventListener('click', () => { ensureHeaderFooterCfg().hCfg.alinhamento = btn.dataset.hAlign; commitHf(); }));
  document.getElementById('hf-h-border')?.addEventListener('change', e => { ensureHeaderFooterCfg().hCfg.borda = e.target.value; commitHf(); });
  document.getElementById('hf-h-font')?.addEventListener('change', e => { ensureHeaderFooterCfg().hCfg.fonte = e.target.value; commitHf(); });
  document.getElementById('hf-h-upper')?.addEventListener('change', e => { ensureHeaderFooterCfg().hCfg.maiusculas = e.target.checked; commitHf(); });
  document.getElementById('hf-h-sub-italic')?.addEventListener('change', e => { ensureHeaderFooterCfg().hCfg.subItalico = e.target.checked; commitHf(); });
  document.getElementById('hf-h-show-num')?.addEventListener('change', e => { ensureHeaderFooterCfg().hCfg.mostrarNum = e.target.checked; commitHf(); });
  document.getElementById('hf-h-show-tom')?.addEventListener('change', e => { ensureHeaderFooterCfg().hCfg.mostrarTom = e.target.checked; commitHf(); });
  document.getElementById('hf-h-show-int')?.addEventListener('change', e => { ensureHeaderFooterCfg().hCfg.mostrarInt = e.target.checked; commitHf(); });
  document.getElementById('hf-h-show-aut')?.addEventListener('change', e => { ensureHeaderFooterCfg().hCfg.mostrarAut = e.target.checked; commitHf(); });
  document.getElementById('hf-h-show-extra')?.addEventListener('change', e => { ensureHeaderFooterCfg().hCfg.mostrarExtra = e.target.checked; commitHf(); });

  const bindHfNum = (id, part, key, min, max, isRootCfg = false) => {
    document.getElementById(id)?.addEventListener('input', e => {
      const v = parseFloat(e.target.value);
      if (isNaN(v)) return;
      const clamped = Math.max(min, Math.min(max, v));
      if (isRootCfg) STATE.hino.config[key] = clamped;
      else ensureHeaderFooterCfg()[part === 'header' ? 'hCfg' : 'fCfg'][key] = clamped;
      commitHf(true);
    });
  };
  bindHfNum('hf-h-title-pt', 'header', 'tituloFontSizePt', 8, 36, true);
  bindHfNum('hf-h-num-pt', 'header', 'numSizePt', 8, 34);
  bindHfNum('hf-h-sub-pt', 'header', 'subSizePt', 5.5, 16);
  bindHfNum('hf-h-gap-mm', 'header', 'gapBottomMm', 0, 24);
  bindHfNum('hf-h-x', 'header', 'xMm', 0, 290);
  bindHfNum('hf-h-y', 'header', 'yMm', 0, 290);
  bindHfNum('hf-h-w', 'header', 'wMm', 30, 290);

  document.getElementById('hf-h-center-x')?.addEventListener('click', () => {
    const { hCfg } = ensureHeaderFooterCfg();
    const dims = getPageDimensionsMm();
    hCfg.xMm = Number(Math.max(0, (dims.w - Number(hCfg.wMm ?? 134)) / 2).toFixed(1));
    commitHf();
    showToast('↔ Cabeçalho centralizado na folha!');
  });

  // Rodapé controls
  document.getElementById('hf-f-visivel')?.addEventListener('change', e => { ensureHeaderFooterCfg().fCfg.visivel = e.target.checked; commitHf(); });
  document.getElementById('hf-f-livre-btn')?.addEventListener('click', () => toggleHfFreeMode('footer'));
  document.getElementById('hf-f-layout')?.addEventListener('change', e => { ensureHeaderFooterCfg().fCfg.layout = e.target.value; commitHf(); });
  document.getElementById('hf-f-border')?.addEventListener('change', e => { ensureHeaderFooterCfg().fCfg.borda = e.target.value; commitHf(); });
  document.getElementById('hf-f-font')?.addEventListener('change', e => { ensureHeaderFooterCfg().fCfg.fonte = e.target.value; commitHf(); });
  document.getElementById('hf-f-bold')?.addEventListener('change', e => { ensureHeaderFooterCfg().fCfg.negrito = e.target.checked; commitHf(); });
  document.getElementById('hf-f-italic')?.addEventListener('change', e => { ensureHeaderFooterCfg().fCfg.italico = e.target.checked; commitHf(); });
  document.getElementById('hf-f-upper')?.addEventListener('change', e => { ensureHeaderFooterCfg().fCfg.maiusculas = e.target.checked; commitHf(); });
  bindHfNum('hf-f-size-pt', 'footer', 'sizePt', 5, 14);
  bindHfNum('hf-f-pad-mm', 'footer', 'padTopMm', 0, 12);
  bindHfNum('hf-f-x', 'footer', 'xMm', 0, 290);
  bindHfNum('hf-f-y', 'footer', 'yMm', 0, 290);
  bindHfNum('hf-f-w', 'footer', 'wMm', 30, 290);

  const bindFooterTxt = (id, key) => {
    document.getElementById(id)?.addEventListener('input', e => {
      STATE.hino.config[key] = e.target.value;
      commitHf(true);
    });
  };
  bindFooterTxt('hf-f-esq', 'rodapeEsquerdo');
  bindFooterTxt('hf-f-centro', 'rodapeCentro');
  bindFooterTxt('hf-f-dir', 'rodapeDireito');

  document.getElementById('hf-f-center-x')?.addEventListener('click', () => {
    const { fCfg } = ensureHeaderFooterCfg();
    const dims = getPageDimensionsMm();
    fCfg.xMm = Number(Math.max(0, (dims.w - Number(fCfg.wMm ?? 134)) / 2).toFixed(1));
    commitHf();
    showToast('↔ Rodapé centralizado na folha!');
  });

  document.getElementById('btn-hf-reset')?.addEventListener('click', () => {
    if (_activeHfTab === 'header') {
      STATE.hino.config.headerCfg = getDefaultHeaderCfg();
      showToast('↺ Cabeçalho restaurado para o padrão Suíço.');
    } else {
      STATE.hino.config.footerCfg = getDefaultFooterCfg();
      STATE.hino.config.rodapeCentro = '';
      showToast('↺ Rodapé restaurado para o padrão.');
    }
    commitHf();
  });
}

function updateDynamicPrintPageSize(paperMode) {
  let styleEl = document.getElementById('dynamic-page-size-style');
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'dynamic-page-size-style';
    document.head.appendChild(styleEl);
  }
  const isLandscape = paperMode === 'a5-duplo' || paperMode === 'a4-paisagem';
  styleEl.textContent = `@page { size: ${isLandscape ? 'A4 landscape' : 'A4 portrait'}; margin: 0; }`;
}

function checkPageOverflow() {
  const folha = document.getElementById('folha-fisica');
  const alertBanner = document.getElementById('stage-overflow-alert');
  const occBadge = document.getElementById('stage-occupancy-badge');
  const linhaLimite = document.getElementById('linha-limite-pagina');
  const pagina1 = document.getElementById('pagina-copia-1');
  const corpo1 = document.getElementById('mount-corpo-1');
  const cab1 = document.getElementById('mount-cabecalho-1');
  const rod1 = document.getElementById('mount-rodape-1');

  if (!pagina1 || !folha) return;

  // Medição precisa ignorando o botão não-imprimível "+ Novo Bloco"
  const addBtn = document.getElementById('btn-sheet-add-block');
  const prevDisp = addBtn ? addBtn.style.display : '';
  if (addBtn) addBtn.style.display = 'none';

  const clientH = pagina1.clientHeight || 1;
  const scrollH = pagina1.scrollHeight;
  const isOverflowing = scrollH > (clientH + 4);

  if (occBadge) {
    const pageHeightMm = STATE.hino.config.paperMode === 'a4' ? 297 : 210;
    const pxPerMm = clientH / pageHeightMm;

    let usedPx = scrollH;
    if (!isOverflowing && corpo1) {
      const styleP = window.getComputedStyle(pagina1);
      const padV = (parseFloat(styleP.paddingTop) || 0) + (parseFloat(styleP.paddingBottom) || 0);
      const cabH = cab1 ? cab1.offsetHeight : 0;
      const rodH = rod1 ? rod1.offsetHeight : 0;
      const blockEls = corpo1.querySelectorAll('[data-block-index]');
      let contentH = 0;
      if (blockEls.length > 0) {
        const firstR = blockEls[0].getBoundingClientRect();
        const lastR = blockEls[blockEls.length - 1].getBoundingClientRect();
        const zf = STATE.currentZoom || 1;
        contentH = Math.max(0, (lastR.bottom - firstR.top) / zf);
      }
      usedPx = Math.min(clientH, padV + cabH + rodH + contentH + 10);
    }

    const pct = Math.round((usedPx / clientH) * 100);
    const diffMm = Math.round(Math.abs(clientH - usedPx) / Math.max(pxPerMm, 0.1));

    occBadge.classList.remove('is-tight', 'is-over');
    if (isOverflowing) {
      occBadge.classList.add('is-over');
      occBadge.textContent = `Ocupação: ${Math.max(101, pct)}% • Excesso: +${Math.max(1, diffMm)}mm`;
    } else {
      if (pct >= 92) occBadge.classList.add('is-tight');
      occBadge.textContent = `Ocupação: ${Math.min(100, pct)}% • Sobra: ${diffMm}mm`;
    }
  }

  if (addBtn) addBtn.style.display = prevDisp;
  if (alertBanner) alertBanner.hidden = !isOverflowing;
  if (linhaLimite) linhaLimite.hidden = !isOverflowing;
}

// ------------------------------------------------------------------------------
// 7. AUTO-FIT, ESCALA ÓPTICA + ZOOM MANUAL & DETECÇÃO DE FONTES
// ------------------------------------------------------------------------------
function autoFitSheet() {
  const cfg = STATE.hino.config;
  const pagina1 = document.getElementById('pagina-copia-1');
  if (!pagina1) return;

  const addBtn = document.getElementById('btn-sheet-add-block');
  if (addBtn) addBtn.style.display = 'none';

  let iterations = 0;
  while (pagina1.scrollHeight > (pagina1.clientHeight + 3) && iterations < 25) {
    iterations++;
    if (cfg.blockGapMm > 2.5) {
      cfg.blockGapMm = Math.max(2.0, Number((cfg.blockGapMm - 0.5).toFixed(1)));
    } else if (cfg.lineHeight > 1.25) {
      cfg.lineHeight = Math.max(1.15, Number((cfg.lineHeight - 0.05).toFixed(2)));
    } else if (cfg.fontSizePt > 8.5) {
      cfg.fontSizePt = Math.max(8.0, Number((cfg.fontSizePt - 0.5).toFixed(1)));
      if (cfg.tituloFontSizePt > 11.0) cfg.tituloFontSizePt = Math.max(11.0, Number((cfg.tituloFontSizePt - 0.5).toFixed(1)));
    } else if (cfg.columns === 1) {
      cfg.columns = 2; cfg.fontSizePt = 10.5; cfg.lineHeight = 1.35; cfg.blockGapMm = 4.5; break;
    } else if (cfg.columns === 2) {
      cfg.columns = 3; cfg.fontSizePt = 9.5; cfg.lineHeight = 1.25; cfg.blockGapMm = 3.5; break;
    } else {
      break;
    }
    applySheetCssVars();
  }

  const corpo = document.getElementById('mount-corpo-1');
  if (corpo && !iterations) {
    const ocup = corpo.scrollHeight / pagina1.clientHeight;
    if (ocup < 0.60) {
      cfg.verticalDist = 'space-between';
      if (cfg.fontSizePt < 13.5) cfg.fontSizePt = Number((cfg.fontSizePt + 1.0).toFixed(1));
      if (cfg.lineHeight < 1.70) cfg.lineHeight = Number((cfg.lineHeight + 0.15).toFixed(2));
      if (cfg.blockGapMm < 10.0) cfg.blockGapMm = Number((cfg.blockGapMm + 2.0).toFixed(1));
    }
  }

  commitHistoryNow();
  syncAllUI();
  saveDraftToLocalStorage();
  showToast('⚡ Ritmo auto-equilibrado na folha! (Ctrl+Z para desfazer)');
}

function applyStudioZoom(modeOrNum) {
  if (modeOrNum === 'auto' || modeOrNum === 'fit-width') {
    STATE.zoomMode = modeOrNum;
  } else {
    const clamped = Math.max(0.25, Math.min(3.0, Number(modeOrNum)));
    STATE.zoomMode = String(Number(clamped.toFixed(2)));
  }
  const sel = document.getElementById('stage-zoom-select');
  if (sel) {
    const valStr = STATE.zoomMode;
    if (Array.from(sel.options).some(o => o.value === valStr)) {
      sel.value = valStr;
    } else {
      // Adiciona opção dinâmica temporária se for valor intermediário (ex: 112%)
      let customOpt = sel.querySelector('option[data-custom="1"]');
      if (!customOpt) {
        customOpt = document.createElement('option');
        customOpt.dataset.custom = '1';
        sel.appendChild(customOpt);
      }
      customOpt.value = valStr;
      customOpt.textContent = `${Math.round(parseFloat(valStr) * 100)}%`;
      sel.value = valStr;
    }
  }
  window.dispatchEvent(new Event('resize'));
}

function stepStudioZoom(delta) {
  const base = STATE.currentZoom || 1;
  const next = Math.max(0.25, Math.min(3.0, Math.round((base + delta) * 20) / 20));
  applyStudioZoom(next);
}

function initOpticalScaleLens() {
  const wrapper = document.getElementById('stage-scroll-wrapper');
  const sizer = document.getElementById('zoom-sizer');
  const container = document.getElementById('optical-scale-container');
  const folha = document.getElementById('folha-fisica');
  const readout = document.getElementById('cb-zoom-readout');
  if (!wrapper || !sizer || !container || !folha) return;

  let lastAvailW = -1, lastAvailH = -1, lastPhysW = -1, lastPhysH = -1, lastZoomMode = null;

  const updateScale = () => {
    if (window.matchMedia && window.matchMedia('print').matches) {
      lastZoomMode = null;
      STATE.currentZoom = 1;
      container.style.removeProperty('--zoom-palco');
      sizer.style.width = '';
      sizer.style.height = '';
      return;
    }

    const availW = Math.max(120, wrapper.clientWidth - 56);
    const availH = Math.max(120, wrapper.clientHeight - 64);
    const physW = folha.offsetWidth || (STATE.hino.config.paperMode === 'a4' ? 794 : 1123);
    const physH = folha.offsetHeight || (STATE.hino.config.paperMode === 'a4' ? 1123 : 794);

    if (
      availW === lastAvailW && availH === lastAvailH &&
      physW === lastPhysW && physH === lastPhysH &&
      STATE.zoomMode === lastZoomMode
    ) {
      return;
    }
    lastAvailW = availW; lastAvailH = availH;
    lastPhysW = physW; lastPhysH = physH;
    lastZoomMode = STATE.zoomMode;

    let z = 1;
    if (STATE.zoomMode === 'auto') {
      z = Math.min(1.35, availW / physW, availH / physH);
      z = Math.max(0.25, z);
    } else if (STATE.zoomMode === 'fit-width') {
      z = Math.max(0.25, Math.min(3.0, availW / physW));
    } else {
      const parsed = parseFloat(STATE.zoomMode);
      z = (!isNaN(parsed) && parsed >= 0.25) ? Math.min(3.0, parsed) : 1;
    }

    STATE.currentZoom = z;
    container.style.setProperty('--zoom-palco', z.toFixed(4));
    sizer.style.width = `${Math.ceil(physW * z)}px`;
    sizer.style.height = `${Math.ceil(physH * z)}px`;

    if (readout) {
      readout.textContent = `${Math.round(z * 100)}%`;
    }
  };

  if (window.ResizeObserver) {
    new ResizeObserver(() => requestAnimationFrame(updateScale)).observe(wrapper);
  }
  window.addEventListener('resize', updateScale, { passive: true });
  window.addEventListener('beforeprint', () => {
    container.style.removeProperty('--zoom-palco');
    sizer.style.width = '';
    sizer.style.height = '';
  });
  window.addEventListener('afterprint', updateScale);

  // Zoom suave com Ctrl + Roda do Mouse (ou pinça no touchpad) sobre a mesa de trabalho
  wrapper.addEventListener('wheel', e => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const step = e.deltaY < 0 ? 0.15 : -0.15;
    stepStudioZoom(step);
  }, { passive: false });

  // Pan (Mãozinha) segurando botão do meio do mouse ou clicando no fundo grafite
  let isPanning = false;
  let panStartX = 0, panStartY = 0, scrollStartX = 0, scrollStartY = 0;
  wrapper.addEventListener('mousedown', e => {
    const isMiddle = e.button === 1;
    const isBackdrop = e.button === 0 && (e.target === wrapper || e.target === sizer);
    if (!isMiddle && !isBackdrop) return;
    e.preventDefault();
    isPanning = true;
    panStartX = e.clientX;
    panStartY = e.clientY;
    scrollStartX = wrapper.scrollLeft;
    scrollStartY = wrapper.scrollTop;
    wrapper.classList.add('is-panning');
  });
  window.addEventListener('mousemove', e => {
    if (!isPanning) return;
    wrapper.scrollLeft = scrollStartX - (e.clientX - panStartX);
    wrapper.scrollTop = scrollStartY - (e.clientY - panStartY);
  });
  window.addEventListener('mouseup', () => {
    if (!isPanning) return;
    isPanning = false;
    wrapper.classList.remove('is-panning');
  });

  // Botões de Zoom na Control Bar e na Statusbar
  document.getElementById('btn-cb-zoom-in')?.addEventListener('click', () => stepStudioZoom(0.15));
  document.getElementById('btn-cb-zoom-out')?.addEventListener('click', () => stepStudioZoom(-0.15));
  document.getElementById('btn-cb-zoom-fit')?.addEventListener('click', () => applyStudioZoom('auto'));
  document.getElementById('btn-sb-zoom-in')?.addEventListener('click', () => stepStudioZoom(0.15));
  document.getElementById('btn-sb-zoom-out')?.addEventListener('click', () => stepStudioZoom(-0.15));

  updateScale();
}

async function detectLocalSystemFonts() {
  const btn = document.getElementById('btn-carregar-fontes-sistema');
  const select = document.getElementById('cb-font-select');
  if (!btn || !select) return;
  if (!('queryLocalFonts' in window)) {
    showToast('Detecção de fontes locais requer Chrome ou Edge no desktop.');
    return;
  }
  btn.disabled = true; btn.textContent = '⏳ Lendo fontes…';
  try {
    const fonts = await window.queryLocalFonts();
    const families = Array.from(new Set(fonts.map(f => f.family).filter(Boolean))).sort((a, b) => a.localeCompare(b));
    select.querySelector('optgroup[data-group="local-os"]')?.remove();
    const grp = document.createElement('optgroup');
    grp.label = `Fontes do Sistema (${families.length})`;
    grp.dataset.group = 'local-os';
    families.forEach(fam => {
      const opt = document.createElement('option');
      opt.value = `"${fam}", sans-serif`;
      opt.textContent = fam;
      grp.appendChild(opt);
    });
    select.prepend(grp);
    select.value = STATE.hino.config.fontFamily;
    btn.textContent = `✓ ${families.length} Fontes Carregadas`;
    showToast(`${families.length} fontes locais disponíveis na barra superior!`);
  } catch (err) {
    btn.textContent = '🔍 Detectar Fontes do Sistema';
    showToast(err.name === 'NotAllowedError' ? 'Permissão de fontes recusada.' : `Erro: ${err.message}`);
  } finally {
    btn.disabled = false;
  }
}

// ------------------------------------------------------------------------------
// 8. SINCRONIZAÇÃO DE CONTROLES (CONTROL BAR + INSPETOR)
// ------------------------------------------------------------------------------
function syncInspectorFromSelectedBlock() {
  const layers = ensureDocumentLayers();
  const b = STATE.hino.estrutura[STATE.selectedBlockIndex];
  const badge = document.getElementById('insp-bloco-badge');
  const body = document.getElementById('insp-bloco-body');
  const layerSel = document.getElementById('insp-bloco-layer');
  if (layerSel) {
    layerSel.innerHTML = layers.map(l =>
      `<option value="${escapeHtml(l.id)}">${escapeHtml(l.nome)}${l.travada ? ' 🔒' : ''}${l.visivel === false ? ' (oculta)' : ''}</option>`
    ).join('');
  }
  if (!b || !body) {
    if (badge) badge.textContent = '—';
    return;
  }

  const labelMap = { estrofe_numerada: 'Estrofe #', estrofe_livre: 'Livre', refrao: 'Refrão', ponte: 'Ponte' };
  if (badge) badge.textContent = `B${STATE.selectedBlockIndex + 1} • ${labelMap[b.tipo] || 'Bloco'}`;
  if (layerSel) layerSel.value = b.layerId || layers[layers.length - 1].id;

  document.getElementById('insp-bloco-tipo').value = b.tipo || 'estrofe_numerada';
  const rotWrap = document.getElementById('insp-rotulo-wrap');
  const rotInp = document.getElementById('insp-bloco-rotulo');
  if (rotWrap) rotWrap.hidden = b.tipo !== 'ponte';
  if (rotInp && document.activeElement !== rotInp) rotInp.value = b.rotuloCustom || '';

  document.getElementById('insp-bloco-recuo').checked = Boolean(b.recuo);
  document.getElementById('insp-bloco-barra').checked = Boolean(b.barraLateral);
  document.getElementById('insp-bloco-italico').checked = Boolean(b.italico);
  document.getElementById('insp-bloco-colbreak').checked = Boolean(b.quebraColuna);

  const esqEl = document.getElementById('insp-bloco-esq');
  const dirEl = document.getElementById('insp-bloco-dir');
  if (esqEl && document.activeElement !== esqEl) esqEl.value = b.comentarioEsquerdo || '';
  if (dirEl && document.activeElement !== dirEl) dirEl.value = b.comentarioDireito || '';

  const esqSz = b.tamComentarioEsq || STATE.hino.config.comentarioEsqSizePt || 7.0;
  const dirSz = b.tamComentarioDir || STATE.hino.config.comentarioDirSizePt || 7.0;
  document.getElementById('insp-esq-size-val').textContent = `${Number(esqSz).toFixed(1)}pt`;
  document.getElementById('insp-dir-size-val').textContent = `${Number(dirSz).toFixed(1)}pt`;

  const total = STATE.hino.estrutura.length;
  document.getElementById('insp-btn-up').disabled = STATE.selectedBlockIndex <= 0 || Boolean(b.livre);
  document.getElementById('insp-btn-down').disabled = STATE.selectedBlockIndex >= total - 1 || Boolean(b.livre);
  document.getElementById('insp-btn-merge').disabled = STATE.selectedBlockIndex >= total - 1 || Boolean(b.livre);

  // Painel Transform / Posição Livre
  const btnLivre = document.getElementById('insp-btn-toggle-livre');
  const tBox = document.getElementById('insp-transform-box');
  const isFree = Boolean(b.livre);
  if (btnLivre) {
    btnLivre.textContent = isFree ? '✥ Livre (Ativo)' : 'Modo Fluxo';
    btnLivre.classList.toggle('is-active', isFree);
  }
  if (tBox) tBox.hidden = !isFree;
  if (isFree) {
    const setN = (id, v) => { const el = document.getElementById(id); if (el && document.activeElement !== el) el.value = v; };
    setN('insp-free-x', Number(b.xMm ?? 12).toFixed(1));
    setN('insp-free-y', Number(b.yMm ?? 30).toFixed(1));
    setN('insp-free-w', Number(b.wMm ?? 65).toFixed(1));
    setN('insp-free-h', b.hMm ? Number(b.hMm).toFixed(1) : '');
    setN('insp-free-font', b.fontSizePt ? Number(b.fontSizePt).toFixed(1) : '');
    const bSel = document.getElementById('insp-free-border');
    if (bSel) bSel.value = b.bordaCaixa || 'none';
  }
}

function syncControlsFromState() {
  const h = STATE.hino;
  const cfg = h.config;
  const defM = getDefaultMargins(cfg.paperMode);

  // Control Bar: Papel & Colunas
  document.getElementById('btn-stage-paper-a4')?.classList.toggle('is-active', cfg.paperMode === 'a4');
  document.getElementById('btn-stage-paper-a4-paisagem')?.classList.toggle('is-active', cfg.paperMode === 'a4-paisagem');
  document.getElementById('btn-stage-paper-a5')?.classList.toggle('is-active', cfg.paperMode === 'a5-duplo');

  document.getElementById('btn-stage-col-1')?.classList.toggle('is-active', Number(cfg.columns) === 1);
  document.getElementById('btn-stage-col-2')?.classList.toggle('is-active', Number(cfg.columns) === 2);
  document.getElementById('btn-stage-col-3')?.classList.toggle('is-active', Number(cfg.columns) === 3);

  // Control Bar: Fonte & Readouts
  const fontSel = document.getElementById('cb-font-select');
  if (fontSel) {
    const curFont = cfg.fontFamily || "'Cinzel', serif";
    if (!Array.from(fontSel.options).some(o => o.value === curFont)) {
      const opt = document.createElement('option');
      opt.value = curFont; opt.textContent = curFont.replace(/["']/g, '');
      fontSel.appendChild(opt);
    }
    fontSel.value = curFont;
  }

  document.getElementById('stage-titulo-badge').textContent = Number(cfg.tituloFontSizePt || 14).toFixed(1);
  document.getElementById('stage-font-badge').textContent = Number(cfg.fontSizePt || 11).toFixed(1);
  document.getElementById('stage-lh-badge').textContent = Number(cfg.lineHeight || 1.45).toFixed(2);
  document.getElementById('stage-gap-badge').textContent = Number(cfg.blockGapMm || 5.5).toFixed(1);

  // Resumos compactos nos gatilhos dos popovers da Control Bar
  const pageSum = document.getElementById('cb-page-summary');
  if (pageSum) {
    const shortPaper = cfg.paperMode === 'a4' ? 'A4' : (cfg.paperMode === 'a4-paisagem' ? 'Pais.' : 'A5×2');
    pageSum.textContent = `${shortPaper} · ${cfg.columns || 1}C`;
  }
  const typoSum = document.getElementById('cb-typo-summary');
  if (typoSum) {
    const rawOpt = fontSel?.selectedOptions?.[0]?.textContent || 'Fonte';
    const shortFont = rawOpt.split('/')[0].trim();
    const labelFont = shortFont.length > 11 ? `${shortFont.slice(0, 10)}…` : shortFont;
    typoSum.textContent = `${labelFont} · ${Number(cfg.fontSizePt || 11).toFixed(0)}pt`;
  }

  // Inspetor: Margens & Tipografia Fina
  document.getElementById('cfg-margin-top-input').value = Number(cfg.marginTopMm ?? defM.marginTopMm).toFixed(1);
  document.getElementById('cfg-margin-bottom-input').value = Number(cfg.marginBottomMm ?? defM.marginBottomMm).toFixed(1);
  document.getElementById('cfg-margin-left-input').value = Number(cfg.marginLeftMm ?? defM.marginLeftMm).toFixed(1);
  document.getElementById('cfg-margin-right-input').value = Number(cfg.marginRightMm ?? defM.marginRightMm).toFixed(1);

  document.getElementById('cfg-letter-spacing-input').value = Number(cfg.letterSpacingPt || 0).toFixed(1);
  document.getElementById('cfg-comentario-gap-input').value = Number(cfg.comentarioGapMm || 2.2).toFixed(1);
  document.getElementById('cfg-comentario-esq-size-input').value = Number(cfg.comentarioEsqSizePt || 7.0).toFixed(1);
  document.getElementById('cfg-comentario-dir-size-input').value = Number(cfg.comentarioDirSizePt || 7.0).toFixed(1);
  document.getElementById('cfg-v-dist-select').value = cfg.verticalDist || 'top';
  document.getElementById('cfg-align-corpo-select').value = cfg.alinhamentoCorpo || 'left';

  // Inspetor: Metadados
  const setVal = (id, v) => { const el = document.getElementById(id); if (el && document.activeElement !== el) el.value = v || ''; };
  setVal('meta-numero-input', h.numero_ordem);
  setVal('meta-titulo-input', h.titulo);
  setVal('meta-autor-input', h.autor);
  setVal('meta-interprete-input', h.interprete);
  setVal('meta-tom-input', h.tom_compasso);
  setVal('meta-tags-input', h.tags);
  setVal('meta-rodape-esq-input', cfg.rodapeEsquerdo);
  setVal('meta-rodape-centro-input', cfg.rodapeCentro);
  setVal('meta-rodape-dir-input', cfg.rodapeDireito);

  // Status Bar
  const paperNames = { 'a4': 'A4 RETRATO • 210×297mm', 'a4-paisagem': 'A4 PAISAGEM • 297×210mm', 'a5-duplo': 'A5 DUPLO • 2× 148.5×210mm' };
  document.getElementById('stage-paper-badge').textContent = paperNames[cfg.paperMode] || paperNames['a5-duplo'];

  updateHeaderDocPill();
  updateAlignmentButtonsUI();
  syncInspectorFromSelectedBlock();
}

function syncAllUI() {
  syncControlsFromState();
  syncHeaderFooterDialog();
  renderPhysicalSheet(false);
}

// ------------------------------------------------------------------------------
// 9. EVENTOS DA CONTROL BAR, INSPETOR & PRESETS
// ------------------------------------------------------------------------------
function applySpiralMargin() {
  const cfg = STATE.hino.config;
  cfg.marginLeftMm = cfg.paperMode === 'a5-duplo' ? 12.5 : 18.0;
  commitHistoryNow();
  syncControlsFromState();
  applySheetCssVars();
  requestAnimationFrame(checkPageOverflow);
  saveDraftToLocalStorage();
  showToast(`Folga de encadernação aplicada (Margem Esquerda: ${cfg.marginLeftMm}mm)`);
}

function saveDefaultLayoutPreset() {
  const copy = JSON.parse(JSON.stringify(STATE.hino.config));
  copy.rodapeEsquerdo = ''; copy.rodapeDireito = '';
  delete copy.layers;
  localStorage.setItem(STORAGE_KEY_DEFAULT_CFG, JSON.stringify(copy));
  showToast('★ Layout atual salvo como padrão para novos hinos!');
}

function clearDefaultLayoutPreset() {
  localStorage.removeItem(STORAGE_KEY_DEFAULT_CFG);
  showToast('↺ Padrão de fábrica restaurado.');
}

function toggleGuides() {
  STATE.showGuides = !STATE.showGuides;
  localStorage.setItem(STORAGE_KEY_GUIDES, STATE.showGuides ? '1' : '0');
  document.getElementById('folha-fisica')?.classList.toggle('show-guides', STATE.showGuides);
  const btn = document.getElementById('btn-stage-guides');
  if (btn) {
    btn.classList.toggle('is-active', STATE.showGuides);
    btn.setAttribute('aria-pressed', String(STATE.showGuides));
  }
  showToast(STATE.showGuides ? '⊞ Guias de margem ativadas' : 'Guias de margem ocultadas');
}

function initControlsAndInspector() {
  const setPaperMode = mode => {
    const cfg = STATE.hino.config;
    const prevDef = getDefaultMargins(cfg.paperMode);
    const wasDef =
      Math.abs((cfg.marginTopMm ?? prevDef.marginTopMm) - prevDef.marginTopMm) < 0.05 &&
      Math.abs((cfg.marginBottomMm ?? prevDef.marginBottomMm) - prevDef.marginBottomMm) < 0.05 &&
      Math.abs((cfg.marginLeftMm ?? prevDef.marginLeftMm) - prevDef.marginLeftMm) < 0.05 &&
      Math.abs((cfg.marginRightMm ?? prevDef.marginRightMm) - prevDef.marginRightMm) < 0.05;
    cfg.paperMode = mode;
    if (wasDef) Object.assign(cfg, getDefaultMargins(mode));
    commitHistoryNow();
    syncAllUI();
    saveDraftToLocalStorage();
    window.dispatchEvent(new Event('resize'));
  };

  document.getElementById('btn-stage-paper-a4')?.addEventListener('click', () => setPaperMode('a4'));
  document.getElementById('btn-stage-paper-a4-paisagem')?.addEventListener('click', () => setPaperMode('a4-paisagem'));
  document.getElementById('btn-stage-paper-a5')?.addEventListener('click', () => setPaperMode('a5-duplo'));

  const setColumns = cols => {
    STATE.hino.config.columns = cols;
    commitHistoryNow();
    syncControlsFromState();
    applySheetCssVars();
    requestAnimationFrame(checkPageOverflow);
    saveDraftToLocalStorage();
  };
  document.getElementById('btn-stage-col-1')?.addEventListener('click', () => setColumns(1));
  document.getElementById('btn-stage-col-2')?.addEventListener('click', () => setColumns(2));
  document.getElementById('btn-stage-col-3')?.addEventListener('click', () => setColumns(3));

  const stepConfig = (key, delta, min, max, prec = 1) => {
    const cfg = STATE.hino.config;
    const defM = getDefaultMargins(cfg.paperMode);
    const cur = cfg[key] ?? defM[key] ?? 0;
    cfg[key] = Number(Math.max(min, Math.min(max, Number(cur) + delta)).toFixed(prec));
    scheduleHistoryCommit();
    syncControlsFromState();
    applySheetCssVars();
    requestAnimationFrame(checkPageOverflow);
    saveDraftToLocalStorage();
  };

  document.getElementById('btn-stage-titulo-dec')?.addEventListener('click', () => stepConfig('tituloFontSizePt', -0.5, 8, 36, 1));
  document.getElementById('btn-stage-titulo-inc')?.addEventListener('click', () => stepConfig('tituloFontSizePt', 0.5, 8, 36, 1));
  document.getElementById('btn-stage-font-dec')?.addEventListener('click', () => stepConfig('fontSizePt', -0.5, 7, 24, 1));
  document.getElementById('btn-stage-font-inc')?.addEventListener('click', () => stepConfig('fontSizePt', 0.5, 7, 24, 1));
  document.getElementById('btn-stage-lh-dec')?.addEventListener('click', () => stepConfig('lineHeight', -0.05, 1.10, 2.30, 2));
  document.getElementById('btn-stage-lh-inc')?.addEventListener('click', () => stepConfig('lineHeight', 0.05, 1.10, 2.30, 2));
  document.getElementById('btn-stage-gap-dec')?.addEventListener('click', () => stepConfig('blockGapMm', -0.5, 1, 25, 1));
  document.getElementById('btn-stage-gap-inc')?.addEventListener('click', () => stepConfig('blockGapMm', 0.5, 1, 25, 1));

  document.getElementById('cb-font-select')?.addEventListener('change', e => {
    STATE.hino.config.fontFamily = e.target.value;
    commitHistoryNow();
    syncControlsFromState();
    applySheetCssVars();
    requestAnimationFrame(checkPageOverflow);
    saveDraftToLocalStorage();
  });

  // Formatação na Control Bar + Barra Flutuante (mousedown preventDefault mantém seleção na folha!)
  const bindFmt = (id, type) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('mousedown', e => e.preventDefault());
    el.addEventListener('click', () => applyGrifoFormat(type));
  };
  bindFmt('btn-grifo-negrito', 'bold');
  bindFmt('btn-grifo-sublinhado', 'underline');
  bindFmt('btn-grifo-ambos', 'both');
  bindFmt('btn-grifo-sobrescrito', 'superscript');
  bindFmt('btn-grifo-subscrito', 'subscript');
  bindFmt('btn-grifo-limpar', 'clear');
  bindFmt('btn-grifo-align-left', 'align-left');
  bindFmt('btn-grifo-align-center', 'align-center');
  bindFmt('btn-grifo-align-right', 'align-right');
  bindFmt('btn-grifo-align-justify', 'align-justify');

  document.querySelectorAll('#floating-format-bar [data-fmt]').forEach(btn => {
    btn.addEventListener('mousedown', e => e.preventDefault());
    btn.addEventListener('click', () => applyGrifoFormat(btn.dataset.fmt));
  });
  document.addEventListener('selectionchange', () => requestAnimationFrame(updateFloatingFormatBar));

  // Auto-fit, Ferramenta Caixa Livre [T], Colar, Imprimir, Undo/Redo, Salvar
  document.getElementById('btn-tool-freebox')?.addEventListener('click', () => setFreeboxTool(STATE.toolMode !== 'freebox'));
  document.getElementById('btn-stage-auto-fit')?.addEventListener('click', autoFitSheet);
  document.getElementById('btn-overflow-autofit')?.addEventListener('click', autoFitSheet);
  document.getElementById('btn-open-colar-modal')?.addEventListener('click', openColagemModal);
  document.getElementById('btn-print-stage')?.addEventListener('click', () => window.print());
  document.getElementById('btn-undo')?.addEventListener('click', undoHistory);
  document.getElementById('btn-redo')?.addEventListener('click', redoHistory);
  document.getElementById('btn-salvar-hino')?.addEventListener('click', saveHinoToSqlite);
  document.getElementById('btn-novo-hino')?.addEventListener('click', startNewHino);

  // Modal Colagem
  document.getElementById('btn-fechar-modal-colagem')?.addEventListener('click', closeColagemModal);
  document.getElementById('btn-cancelar-colagem')?.addEventListener('click', closeColagemModal);
  document.getElementById('btn-processar-colagem')?.addEventListener('click', processLyricRawPaste);
  document.getElementById('modal-colagem')?.addEventListener('click', e => { if (e.target.id === 'modal-colagem') closeColagemModal(); });

  // Presets (tanto no Menu, no Popover Página quanto no Inspetor)
  document.querySelectorAll('.preset-btn[data-preset]').forEach(btn => {
    btn.addEventListener('click', () => {
      closeAllMenus();
      const popPag = document.getElementById('pop-pagina');
      if (popPag && typeof popPag.hidePopover === 'function' && popPag.matches(':popover-open')) {
        try { popPag.hidePopover(); } catch (_) {}
      }
      const p = PRESETS[btn.dataset.preset];
      if (!p) return;
      Object.assign(STATE.hino.config, p);
      commitHistoryNow();
      syncAllUI();
      saveDraftToLocalStorage();
      window.dispatchEvent(new Event('resize'));
      showToast(`Preset aplicado! (Ctrl+Z para desfazer)`);
    });
  });

  // Steppers do Inspetor (Margens & Ritmo Fino)
  document.querySelectorAll('[data-step]').forEach(btn => {
    btn.addEventListener('click', () => {
      const s = btn.dataset.step;
      const d = Number(btn.dataset.dir);
      if (s === 'm-top') stepConfig('marginTopMm', d * 0.5, 3, 35, 1);
      if (s === 'm-bottom') stepConfig('marginBottomMm', d * 0.5, 3, 35, 1);
      if (s === 'm-left') stepConfig('marginLeftMm', d * 0.5, 3, 40, 1);
      if (s === 'm-right') stepConfig('marginRightMm', d * 0.5, 3, 40, 1);
      if (s === 'spacing') stepConfig('letterSpacingPt', d * 0.2, -1.5, 6, 1);
      if (s === 'comentario-gap') stepConfig('comentarioGapMm', d * 0.2, 0.5, 10, 1);
      if (s === 'comentario-esq') stepConfig('comentarioEsqSizePt', d * 0.5, 4.5, 16, 1);
      if (s === 'comentario-dir') stepConfig('comentarioDirSizePt', d * 0.5, 4.5, 16, 1);
    });
  });

  const bindNumInput = (id, key, min, max) => {
    document.getElementById(id)?.addEventListener('input', e => {
      const v = parseFloat(e.target.value);
      if (isNaN(v)) return;
      STATE.hino.config[key] = Math.max(min, Math.min(max, v));
      scheduleHistoryCommit();
      applySheetCssVars();
      requestAnimationFrame(checkPageOverflow);
      saveDraftToLocalStorage();
    });
  };
  bindNumInput('cfg-margin-top-input', 'marginTopMm', 3, 35);
  bindNumInput('cfg-margin-bottom-input', 'marginBottomMm', 3, 35);
  bindNumInput('cfg-margin-left-input', 'marginLeftMm', 3, 40);
  bindNumInput('cfg-margin-right-input', 'marginRightMm', 3, 40);
  bindNumInput('cfg-letter-spacing-input', 'letterSpacingPt', -1.5, 6);
  bindNumInput('cfg-comentario-gap-input', 'comentarioGapMm', 0.5, 10);
  bindNumInput('cfg-comentario-esq-size-input', 'comentarioEsqSizePt', 4.5, 16);
  bindNumInput('cfg-comentario-dir-size-input', 'comentarioDirSizePt', 4.5, 16);

  document.getElementById('cfg-v-dist-select')?.addEventListener('change', e => {
    STATE.hino.config.verticalDist = e.target.value;
    commitHistoryNow(); applySheetCssVars(); requestAnimationFrame(checkPageOverflow); saveDraftToLocalStorage();
  });
  document.getElementById('cfg-align-corpo-select')?.addEventListener('change', e => {
    STATE.hino.config.alinhamentoCorpo = e.target.value;
    commitHistoryNow(); applySheetCssVars(); requestAnimationFrame(checkPageOverflow); saveDraftToLocalStorage();
  });

  document.getElementById('btn-margem-espiral')?.addEventListener('click', applySpiralMargin);
  document.getElementById('btn-margem-reset')?.addEventListener('click', () => {
    Object.assign(STATE.hino.config, getDefaultMargins(STATE.hino.config.paperMode));
    commitHistoryNow(); syncControlsFromState(); applySheetCssVars(); requestAnimationFrame(checkPageOverflow); saveDraftToLocalStorage();
    showToast('Margens padrão restauradas.');
  });
  document.getElementById('btn-salvar-preset-padrao')?.addEventListener('click', saveDefaultLayoutPreset);
  document.getElementById('btn-carregar-fontes-sistema')?.addEventListener('click', detectLocalSystemFonts);

  // Guias & Zoom Statusbar
  STATE.showGuides = localStorage.getItem(STORAGE_KEY_GUIDES) === '1';
  const btnG = document.getElementById('btn-stage-guides');
  if (btnG) {
    btnG.classList.toggle('is-active', STATE.showGuides);
    btnG.setAttribute('aria-pressed', String(STATE.showGuides));
    btnG.addEventListener('click', toggleGuides);
  }
  document.getElementById('stage-zoom-select')?.addEventListener('change', e => {
    applyStudioZoom(e.target.value);
  });

  // Inspetor: Bloco Selecionado
  document.getElementById('insp-bloco-tipo')?.addEventListener('change', e => {
    const b = STATE.hino.estrutura[STATE.selectedBlockIndex];
    if (!b) return;
    b.tipo = e.target.value;
    if (b.tipo === 'refrao') { b.recuo = true; b.barraLateral = true; }
    commitHistoryNow(); renderPhysicalSheet(false); syncInspectorFromSelectedBlock(); saveDraftToLocalStorage();
  });
  document.getElementById('insp-bloco-rotulo')?.addEventListener('input', e => {
    const b = STATE.hino.estrutura[STATE.selectedBlockIndex];
    if (!b) return;
    b.rotuloCustom = e.target.value;
    scheduleHistoryCommit(); renderPhysicalSheet(false); saveDraftToLocalStorage();
  });

  const bindBlockCheck = (id, key) => {
    document.getElementById(id)?.addEventListener('change', e => {
      const b = STATE.hino.estrutura[STATE.selectedBlockIndex];
      if (!b) return;
      b[key] = e.target.checked;
      commitHistoryNow(); renderPhysicalSheet(false); saveDraftToLocalStorage();
    });
  };
  bindBlockCheck('insp-bloco-recuo', 'recuo');
  bindBlockCheck('insp-bloco-barra', 'barraLateral');
  bindBlockCheck('insp-bloco-italico', 'italico');
  bindBlockCheck('insp-bloco-colbreak', 'quebraColuna');

  document.getElementById('insp-bloco-esq')?.addEventListener('input', e => {
    const b = STATE.hino.estrutura[STATE.selectedBlockIndex];
    if (!b) return;
    b.comentarioEsquerdo = e.target.value;
    scheduleHistoryCommit(); renderPhysicalSheet(false); saveDraftToLocalStorage();
  });
  document.getElementById('insp-bloco-dir')?.addEventListener('input', e => {
    const b = STATE.hino.estrutura[STATE.selectedBlockIndex];
    if (!b) return;
    b.comentarioDireito = e.target.value;
    scheduleHistoryCommit(); renderPhysicalSheet(false); saveDraftToLocalStorage();
  });

  document.querySelectorAll('[data-insp-chip]').forEach(btn => {
    btn.addEventListener('click', () => {
      const b = STATE.hino.estrutura[STATE.selectedBlockIndex];
      if (!b) return;
      const side = btn.dataset.inspChip;
      const key = side === 'left' ? 'comentarioEsquerdo' : 'comentarioDireito';
      const val = btn.dataset.val;
      b[key] = (b[key] && b[key].trim()) ? `${b[key].trim()}\n${val}` : val;
      commitHistoryNow(); renderPhysicalSheet(false); syncInspectorFromSelectedBlock(); saveDraftToLocalStorage();
    });
  });
  document.querySelectorAll('[data-insp-clear]').forEach(btn => {
    btn.addEventListener('click', () => {
      const b = STATE.hino.estrutura[STATE.selectedBlockIndex];
      if (!b) return;
      const key = btn.dataset.inspClear === 'left' ? 'comentarioEsquerdo' : 'comentarioDireito';
      b[key] = '';
      commitHistoryNow(); renderPhysicalSheet(false); syncInspectorFromSelectedBlock(); saveDraftToLocalStorage();
    });
  });

  const stepBlockNoteSize = (side, dir) => {
    const b = STATE.hino.estrutura[STATE.selectedBlockIndex];
    if (!b) return;
    const key = side === 'left' ? 'tamComentarioEsq' : 'tamComentarioDir';
    const defKey = side === 'left' ? 'comentarioEsqSizePt' : 'comentarioDirSizePt';
    const base = b[key] ? Number(b[key]) : (STATE.hino.config[defKey] || 7.0);
    b[key] = Number(Math.max(4.5, Math.min(16.0, base + dir * 0.5)).toFixed(1));
    scheduleHistoryCommit(); renderPhysicalSheet(false); syncInspectorFromSelectedBlock(); saveDraftToLocalStorage();
  };
  document.getElementById('insp-esq-size-dec')?.addEventListener('click', () => stepBlockNoteSize('left', -1));
  document.getElementById('insp-esq-size-inc')?.addEventListener('click', () => stepBlockNoteSize('left', 1));
  document.getElementById('insp-dir-size-dec')?.addEventListener('click', () => stepBlockNoteSize('right', -1));
  document.getElementById('insp-dir-size-inc')?.addEventListener('click', () => stepBlockNoteSize('right', 1));

  document.getElementById('insp-btn-up')?.addEventListener('click', () => moveBlock(STATE.selectedBlockIndex, -1));
  document.getElementById('insp-btn-down')?.addEventListener('click', () => moveBlock(STATE.selectedBlockIndex, 1));
  document.getElementById('insp-btn-dup')?.addEventListener('click', () => duplicateBlock(STATE.selectedBlockIndex));
  document.getElementById('insp-btn-split')?.addEventListener('click', () => splitBlock(STATE.selectedBlockIndex));
  document.getElementById('insp-btn-merge')?.addEventListener('click', () => mergeBlockBelow(STATE.selectedBlockIndex));
  document.getElementById('insp-btn-del')?.addEventListener('click', () => deleteBlock(STATE.selectedBlockIndex));

  // Inspetor: Transform (Posição Livre X, Y, Largura, Altura, Fonte, Moldura, Camadas)
  document.getElementById('insp-btn-toggle-livre')?.addEventListener('click', () => toggleBlockFreeMode(STATE.selectedBlockIndex));

  const bindFreeNum = (id, key, min, max) => {
    document.getElementById(id)?.addEventListener('input', e => {
      const b = STATE.hino.estrutura[STATE.selectedBlockIndex];
      if (!b || !b.livre) return;
      if (e.target.value === '' && (key === 'hMm' || key === 'fontSizePt')) {
        b[key] = 0;
      } else {
        const v = parseFloat(e.target.value);
        if (isNaN(v)) return;
        b[key] = Math.max(min, Math.min(max, v));
      }
      scheduleHistoryCommit();
      renderPhysicalSheet(false);
      saveDraftToLocalStorage();
    });
  };
  bindFreeNum('insp-free-x', 'xMm', 0, 290);
  bindFreeNum('insp-free-y', 'yMm', 0, 290);
  bindFreeNum('insp-free-w', 'wMm', 15, 290);
  bindFreeNum('insp-free-h', 'hMm', 0, 290);
  bindFreeNum('insp-free-font', 'fontSizePt', 6, 36);

  document.getElementById('insp-free-border')?.addEventListener('change', e => {
    const b = STATE.hino.estrutura[STATE.selectedBlockIndex];
    if (!b || !b.livre) return;
    b.bordaCaixa = e.target.value;
    commitHistoryNow(); renderPhysicalSheet(false); saveDraftToLocalStorage();
  });

  document.getElementById('insp-free-center-x')?.addEventListener('click', () => {
    const b = STATE.hino.estrutura[STATE.selectedBlockIndex];
    if (!b || !b.livre) return;
    const dims = getPageDimensionsMm();
    b.xMm = Number(Math.max(0, (dims.w - Number(b.wMm ?? 65)) / 2).toFixed(1));
    commitHistoryNow(); renderPhysicalSheet(false); syncInspectorFromSelectedBlock(); saveDraftToLocalStorage();
    showToast('↔ Bloco centralizado horizontalmente!');
  });

  document.getElementById('insp-free-front')?.addEventListener('click', () => {
    const b = STATE.hino.estrutura[STATE.selectedBlockIndex];
    if (!b || !b.livre) return;
    if (isBlockEffectivelyLocked(b)) { showToast('🔒 Bloco ou camada travada.'); return; }
    b.zOrder = getNextLayerZOrder(b.layerId);
    b.zIndex = computeBlockZIndex(b, STATE.selectedBlockIndex);
    commitHistoryNow(); renderPhysicalSheet(false); saveDraftToLocalStorage();
    showToast('▲ Bloco trazido para frente na camada');
  });

  document.getElementById('insp-free-back')?.addEventListener('click', () => {
    const b = STATE.hino.estrutura[STATE.selectedBlockIndex];
    if (!b || !b.livre) return;
    if (isBlockEffectivelyLocked(b)) { showToast('🔒 Bloco ou camada travada.'); return; }
    const sameLayer = (STATE.hino.estrutura || []).filter(it => it.layerId === b.layerId);
    const minOrder = sameLayer.reduce((m, it) => Math.min(m, Number(it.zOrder) || 1), 1);
    b.zOrder = minOrder - 1;
    b.zIndex = computeBlockZIndex(b, STATE.selectedBlockIndex);
    commitHistoryNow(); renderPhysicalSheet(false); saveDraftToLocalStorage();
    showToast('▼ Bloco enviado para trás na camada');
  });

  // Inspetor: Metadados sincronizados com a folha
  const bindMeta = (id, key, isConfig = false) => {
    document.getElementById(id)?.addEventListener('input', e => {
      if (isConfig) STATE.hino.config[key] = e.target.value.trim();
      else STATE.hino[key] = e.target.value.trim();
      scheduleHistoryCommit();
      renderPhysicalSheet(false);
      updateHeaderDocPill();
      saveDraftToLocalStorage();
    });
  };
  bindMeta('meta-numero-input', 'numero_ordem');
  bindMeta('meta-titulo-input', 'titulo');
  bindMeta('meta-autor-input', 'autor');
  bindMeta('meta-interprete-input', 'interprete');
  bindMeta('meta-tom-input', 'tom_compasso');
  bindMeta('meta-tags-input', 'tags');
  bindMeta('meta-rodape-esq-input', 'rodapeEsquerdo', true);
  bindMeta('meta-rodape-centro-input', 'rodapeCentro', true);
  bindMeta('meta-rodape-dir-input', 'rodapeDireito', true);
}

// ------------------------------------------------------------------------------
// 10. ACERVO SQLITE, SALVAR, DUPLICAR & BACKUP JSON
// ------------------------------------------------------------------------------
async function loadAcervoList(query = '') {
  try {
    const qStr = query ? `?q=${encodeURIComponent(query)}` : '';
    const items = await apiFetch(`/api/hinos${qStr}`);
    STATE.acervo = items;
    const cnt = document.getElementById('acervo-total-count');
    if (cnt) cnt.textContent = String(items.length);
    renderAcervoList(items);
  } catch (err) {
    showToast(`Erro ao carregar acervo: ${err.message}`);
  }
}

function renderAcervoList(items) {
  const mount = document.getElementById('acervo-lista-mount');
  if (!mount) return;
  if (!items.length) {
    mount.innerHTML = `<div style="padding:14px;text-align:center;color:#888;font-size:11.5px;">Nenhum hino encontrado.</div>`;
    return;
  }

  mount.innerHTML = items.map(item => {
    const isSel = STATE.activeHinoId === item.id;
    return `
      <div class="acervo-item ${isSel ? 'is-selected' : ''}" data-id="${item.id}">
        <div class="acervo-item-top">
          ${item.numero_ordem ? `<span class="acervo-num-badge">#${escapeHtml(item.numero_ordem)}</span>` : ''}
          <strong class="acervo-item-titulo">${escapeHtml(item.titulo)}</strong>
        </div>
        <div class="acervo-item-bottom">
          <span class="acervo-item-meta">${escapeHtml(item.interprete || 'Tradicional')}${item.tom_compasso ? ` • ${escapeHtml(item.tom_compasso)}` : ''}</span>
          <div class="acervo-item-actions">
            <button type="button" class="tb-btn tb-xs" data-action="duplicate" data-id="${item.id}" title="Duplicar hino">⎘</button>
            <button type="button" class="tb-btn tb-xs tb-danger" data-action="delete" data-id="${item.id}" title="Excluir hino">×</button>
          </div>
        </div>
      </div>
    `;
  }).join('');

  mount.querySelectorAll('.acervo-item').forEach(card => {
    card.addEventListener('click', e => {
      if (e.target.closest('button')) return;
      loadHinoToEditor(Number(card.dataset.id));
    });
  });

  mount.querySelectorAll('[data-action="duplicate"]').forEach(btn => {
    btn.addEventListener('click', async e => {
      e.stopPropagation();
      try {
        const res = await apiFetch(`/api/hinos/${btn.dataset.id}/duplicar`, { method: 'POST' });
        showToast(res.message || 'Hino duplicado!');
        await loadAcervoList();
        await loadHinoToEditor(res.id);
      } catch (err) { showToast(err.message); }
    });
  });

  mount.querySelectorAll('[data-action="delete"]').forEach(btn => {
    btn.addEventListener('click', async e => {
      e.stopPropagation();
      if (!confirm('Excluir este hino permanentemente do SQLite?')) return;
      try {
        await apiFetch(`/api/hinos/${btn.dataset.id}`, { method: 'DELETE' });
        showToast('Hino excluído.');
        if (STATE.activeHinoId === Number(btn.dataset.id)) startNewHino();
        await loadAcervoList();
      } catch (err) { showToast(err.message); }
    });
  });
}

async function duplicateCurrentHino() {
  if (!STATE.activeHinoId) { showToast('Salve o hino antes de duplicá-lo.'); return; }
  try {
    const res = await apiFetch(`/api/hinos/${STATE.activeHinoId}/duplicar`, { method: 'POST' });
    showToast(res.message || 'Cópia criada!');
    await loadAcervoList();
    await loadHinoToEditor(res.id);
  } catch (err) { showToast(err.message); }
}

async function loadHinoToEditor(id) {
  try {
    const data = await apiFetch(`/api/hinos/${id}`);
    const pm = data.config?.paperMode || 'a5-duplo';
    const defM = getDefaultMargins(pm);
    STATE.activeHinoId = data.id;
    STATE.selectedBlockIndex = 0;
    STATE.hino = {
      id: data.id,
      numero_ordem: data.numero_ordem || '',
      titulo: data.titulo || '',
      autor: data.autor || '',
      interprete: data.interprete || '',
      tom_compasso: data.tom_compasso || '',
      tags: data.tags || '',
      estrutura: (data.estrutura || []).map(b => ({
        ...b,
        html: (b.html || '')
          .replace(/<span class="grifo-suico">(.*?)<\/span>/gi, '<u>$1</u>')
          .replace(/<u\b[^>]*>/gi, '<u>')
      })),
      config: {
        paperMode: pm,
        columns: data.config?.columns || 1,
        tituloFontSizePt: data.config?.tituloFontSizePt || 14.0,
        fontSizePt: data.config?.fontSizePt || 11.0,
        lineHeight: data.config?.lineHeight || 1.45,
        letterSpacingPt: data.config?.letterSpacingPt ?? 0.0,
        comentarioEsqSizePt: data.config?.comentarioEsqSizePt ?? 7.0,
        comentarioDirSizePt: data.config?.comentarioDirSizePt ?? 7.0,
        comentarioGapMm: data.config?.comentarioGapMm ?? 2.2,
        blockGapMm: data.config?.blockGapMm || 5.5,
        verticalDist: data.config?.verticalDist || 'top',
        alinhamentoCorpo: data.config?.alinhamentoCorpo || 'left',
        fontFamily: data.config?.fontFamily || "'Cinzel', serif",
        rodapeEsquerdo: data.config?.rodapeEsquerdo || '',
        rodapeCentro: data.config?.rodapeCentro || '',
        rodapeDireito: data.config?.rodapeDireito || '',
        headerCfg: { ...getDefaultHeaderCfg(), ...(data.config?.headerCfg || {}) },
        footerCfg: { ...getDefaultFooterCfg(), ...(data.config?.footerCfg || {}) },
        marginTopMm: data.config?.marginTopMm ?? defM.marginTopMm,
        marginBottomMm: data.config?.marginBottomMm ?? defM.marginBottomMm,
        marginLeftMm: data.config?.marginLeftMm ?? defM.marginLeftMm,
        marginRightMm: data.config?.marginRightMm ?? defM.marginRightMm,
        layers: Array.isArray(data.config?.layers) && data.config.layers.length
          ? JSON.parse(JSON.stringify(data.config.layers))
          : createDefaultLayers()
      }
    };
    ensureDocumentLayers();
    STATE.isDirty = false;
    setWorkspaceClosed(false);
    resetHistory();
    syncAllUI();
    saveDraftToLocalStorage();
    renderAcervoList(STATE.acervo);
    if (window.innerWidth < 960) window._studioSetDrawer?.('left', false);
    showToast(`"${data.titulo}" aberto na mesa de trabalho.`);
  } catch (err) {
    showToast(`Erro ao carregar: ${err.message}`);
  }
}

function startNewHino() {
  const baseCfg = {
    paperMode: 'a5-duplo', columns: 1, tituloFontSizePt: 14.0, fontSizePt: 11.0,
    lineHeight: 1.45, letterSpacingPt: 0.0, comentarioEsqSizePt: 7.0, comentarioDirSizePt: 7.0,
    comentarioGapMm: 2.2, blockGapMm: 5.5, verticalDist: 'top', alinhamentoCorpo: 'left',
    fontFamily: "'Cinzel', serif", rodapeEsquerdo: '', rodapeDireito: '', ...getDefaultMargins('a5-duplo')
  };
  let finalCfg = baseCfg;
  try {
    const saved = localStorage.getItem(STORAGE_KEY_DEFAULT_CFG);
    if (saved) finalCfg = { ...baseCfg, ...JSON.parse(saved), rodapeEsquerdo: '', rodapeDireito: '' };
  } catch (_) {}

  STATE.activeHinoId = null;
  STATE.selectedBlockIndex = 0;
  STATE.hino = {
    id: null,
    numero_ordem: '',
    titulo: 'NOVO HINO',
    autor: '',
    interprete: '',
    tom_compasso: '',
    tags: '',
    estrutura: [{
      id: `b_${Date.now()}_1`,
      tipo: 'estrofe_numerada',
      rotuloCustom: '',
      comentarioEsquerdo: '',
      comentarioDireito: '',
      italico: false,
      recuo: false,
      barraLateral: false,
      quebraColuna: false,
      alinhamento: 'left',
      layerId: 'layer_1',
      zOrder: 1,
      oculto: false,
      travado: false,
      nomeCamada: '',
      html: ''
    }],
    config: { ...finalCfg, rodapeCentro: '', headerCfg: getDefaultHeaderCfg(), footerCfg: getDefaultFooterCfg(), layers: createDefaultLayers() }
  };
  STATE.activeLayerId = 'layer_1';
  STATE.isDirty = false;
  setWorkspaceClosed(false);
  resetHistory();
  syncAllUI();
  selectBlock(0, true);
  saveDraftToLocalStorage();
  renderAcervoList(STATE.acervo);
  showToast('Novo documento pronto — clique em qualquer lugar da folha e digite!');
}

async function saveHinoToSqlite() {
  const h = STATE.hino;
  if (!(h.titulo || '').trim()) {
    showToast('Informe o título da canção clicando no cabeçalho da folha.');
    return false;
  }
  try {
    const res = await apiFetch('/api/hinos', {
      method: 'POST',
      body: JSON.stringify({
        id: STATE.activeHinoId,
        numero_ordem: h.numero_ordem,
        titulo: h.titulo,
        autor: h.autor,
        interprete: h.interprete,
        tom_compasso: h.tom_compasso,
        tags: h.tags,
        estrutura: h.estrutura,
        config: h.config
      })
    });
    STATE.activeHinoId = res.id;
    STATE.isDirty = false;
    updateHeaderDocPill();
    saveDraftToLocalStorage();
    await loadAcervoList();
    showToast(res.message || '💾 Salvo no SQLite!');
    return true;
  } catch (err) {
    showToast(`Erro ao salvar: ${err.message}`);
    return false;
  }
}

function exportBackupJson() {
  window.location.href = `${API_BASE}/api/backup/exportar`;
}

function initBackupModal() {
  const modal = document.getElementById('modal-backup-import');
  const fileInput = document.getElementById('import-file-input');
  const previewBox = document.getElementById('import-preview-box');
  const statCount = document.getElementById('import-stat-count');
  const statDate = document.getElementById('import-stat-date');
  const btnExec = document.getElementById('btn-executar-import');
  let parsed = null;

  const openModal = () => {
    modal.hidden = false; fileInput.value = ''; previewBox.hidden = true; btnExec.disabled = true; parsed = null;
  };
  const closeModal = () => { modal.hidden = true; };
  window._openBackupModal = openModal;

  document.getElementById('btn-cancelar-import')?.addEventListener('click', closeModal);
  modal?.addEventListener('click', e => { if (e.target === modal) closeModal(); });

  fileInput?.addEventListener('change', () => {
    const f = fileInput.files[0];
    if (!f) return;
    const rd = new FileReader();
    rd.onload = e => {
      try {
        const json = JSON.parse(e.target.result);
        const list = Array.isArray(json.acervo) ? json.acervo : (Array.isArray(json) ? json : null);
        if (!list) throw new Error('JSON sem acervo válido.');
        parsed = json;
        statCount.textContent = String(list.length);
        statDate.textContent = json.exportadoEm ? new Date(json.exportadoEm).toLocaleString('pt-BR') : 'Não informada';
        previewBox.hidden = false;
        btnExec.disabled = false;
      } catch (err) {
        showToast(`Arquivo inválido: ${err.message}`);
        fileInput.value = ''; previewBox.hidden = true; btnExec.disabled = true;
      }
    };
    rd.readAsText(f);
  });

  btnExec?.addEventListener('click', async () => {
    if (!parsed) return;
    const modo = document.querySelector('input[name="import_mode_choice"]:checked').value;
    btnExec.disabled = true; btnExec.textContent = 'Importando…';
    try {
      const res = await apiFetch('/api/backup/importar', { method: 'POST', body: JSON.stringify({ modo, backup: parsed }) });
      closeModal();
      await loadAcervoList();
      showToast(res.message || 'Backup importado!');
      if (STATE.acervo.length > 0) await loadHinoToEditor(STATE.acervo[0].id);
    } catch (err) {
      showToast(`Erro: ${err.message}`);
    } finally {
      btnExec.disabled = false; btnExec.textContent = 'Executar Importação';
    }
  });
}

// ------------------------------------------------------------------------------
// 10.5. PROJETOS / LIVROS & FORMATO EXCLUSIVO .HSTUDIO (ASSINATURA SHA-256)
// ------------------------------------------------------------------------------
const HSTUDIO_MAGIC = 'HSTUDIO!V1';
const HSTUDIO_SECRET = 'ML-HinarioStudio-SwissPrecision-2026';

function sanitizeProjectFilename(name) {
  const clean = String(name || 'PROJETO')
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]+/g, '_')
    .replace(/\s+/g, ' ')
    .slice(0, 80) || 'PROJETO';
  return clean.toLowerCase().endsWith('.hstudio') ? clean : `${clean}.hstudio`;
}

function xorKeystreamBytes(bytes, secret) {
  const keyBytes = new TextEncoder().encode(secret);
  const out = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) {
    const k = keyBytes[i % keyBytes.length];
    const mix = ((i * 31 + 17) & 0xff) ^ k;
    out[i] = bytes[i] ^ mix;
  }
  return out;
}

function bytesToBase64(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(b64) {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

async function computeHstudioSignature(blobStr) {
  const input = `${HSTUDIO_MAGIC}::${HSTUDIO_SECRET}::${blobStr}`;
  const data = new TextEncoder().encode(input);
  if (window.crypto && window.crypto.subtle) {
    const digest = await window.crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
  }
  // Fallback determinístico 64-hex se crypto.subtle estiver indisponível (HTTP local)
  let h1 = 0x811c9dc5, h2 = 0x9e3779b9, h3 = 0x85ebca6b, h4 = 0xc2b2ae35;
  for (let i = 0; i < data.length; i++) {
    const c = data[i];
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
    h3 = Math.imul(h3 ^ (c * 7), 0xc2b2ae35) >>> 0;
    h4 = Math.imul(h4 ^ (c ^ 0xa5), 0x27d4eb2d) >>> 0;
  }
  return [h1, h2, h3, h4, (h1 ^ h3) >>> 0, (h2 ^ h4) >>> 0, (h1 + h2) >>> 0, (h3 + h4) >>> 0]
    .map(n => n.toString(16).padStart(8, '0')).join('');
}

async function encodeHstudioFile(projectObj) {
  const payload = {
    format: 'matriz-lirica-studio-project',
    schemaVersion: 1,
    savedAt: new Date().toISOString(),
    projeto: {
      nome: projectObj.nome,
      tipo: projectObj.tipo === 'hino' ? 'hino' : 'livro',
      autor: projectObj.autor || '',
      descricao: projectObj.descricao || '',
      activePageIndex: projectObj.activePageIndex || 0,
      paginas: JSON.parse(JSON.stringify(projectObj.paginas || []))
    }
  };
  const jsonBytes = new TextEncoder().encode(JSON.stringify(payload));
  const obfuscated = xorKeystreamBytes(jsonBytes, HSTUDIO_SECRET);
  const blobStr = bytesToBase64(obfuscated);
  const sig = await computeHstudioSignature(blobStr);
  return `${HSTUDIO_MAGIC}.${sig}.${blobStr}`;
}

async function decodeHstudioFile(rawText) {
  const trimmed = String(rawText || '').trim();
  const parts = trimmed.split('.');
  if (parts.length !== 3 || parts[0] !== HSTUDIO_MAGIC) {
    throw new Error('Formato não reconhecido. Apenas arquivos oficiais .hstudio criados pelo Hinário Studio podem ser abertos.');
  }
  const [, sig, blobStr] = parts;
  const expected = await computeHstudioSignature(blobStr);
  if (sig !== expected) {
    throw new Error('Assinatura de integridade SHA-256 inválida! O arquivo .hstudio foi alterado ou corrompido.');
  }
  let parsed;
  try {
    const obfBytes = base64ToBytes(blobStr);
    const jsonBytes = xorKeystreamBytes(obfBytes, HSTUDIO_SECRET);
    const jsonStr = new TextDecoder().decode(jsonBytes);
    parsed = JSON.parse(jsonStr);
  } catch (_) {
    throw new Error('Não foi possível decodificar os dados internos do arquivo .hstudio.');
  }
  if (!parsed || parsed.format !== 'matriz-lirica-studio-project' || !parsed.projeto || !Array.isArray(parsed.projeto.paginas) || !parsed.projeto.paginas.length) {
    throw new Error('Estrutura de projeto .hstudio inválida ou sem páginas.');
  }
  return parsed.projeto;
}

function makeCleanPageSnapshot(hinoObj) {
  const copy = JSON.parse(JSON.stringify(hinoObj || STATE.hino));
  if (!copy.uid) copy.uid = `pg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const pm = copy.config?.paperMode || 'a5-duplo';
  copy.config = {
    ...getDefaultMargins(pm),
    ...(copy.config || {}),
    headerCfg: { ...getDefaultHeaderCfg(), ...(copy.config?.headerCfg || {}) },
    footerCfg: { ...getDefaultFooterCfg(), ...(copy.config?.footerCfg || {}) },
    layers: Array.isArray(copy.config?.layers) && copy.config.layers.length
      ? copy.config.layers
      : createDefaultLayers()
  };
  return copy;
}

function makeBlankProjectPage(numLabel = '') {
  const pm = STATE.hino.config?.paperMode || 'a5-duplo';
  return {
    uid: `pg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    id: null,
    numero_ordem: numLabel,
    titulo: numLabel ? `HINO ${numLabel}` : 'NOVA PÁGINA',
    autor: STATE.project?.autor || '',
    interprete: '',
    tom_compasso: '',
    tags: '',
    estrutura: [{
      id: `b_${Date.now()}_1`,
      tipo: 'estrofe_numerada',
      rotuloCustom: '',
      comentarioEsquerdo: '',
      comentarioDireito: '',
      italico: false,
      recuo: false,
      barraLateral: false,
      quebraColuna: false,
      alinhamento: 'left',
      layerId: 'layer_1',
      zOrder: 1,
      oculto: false,
      travado: false,
      nomeCamada: '',
      html: ''
    }],
    config: {
      paperMode: pm,
      columns: 1,
      tituloFontSizePt: 14.0,
      fontSizePt: 11.0,
      lineHeight: 1.45,
      letterSpacingPt: 0.0,
      comentarioEsqSizePt: 7.0,
      comentarioDirSizePt: 7.0,
      comentarioGapMm: 2.2,
      blockGapMm: 5.5,
      verticalDist: 'top',
      alinhamentoCorpo: 'left',
      fontFamily: STATE.hino.config?.fontFamily || "'Cinzel', serif",
      rodapeEsquerdo: '',
      rodapeCentro: STATE.project?.nome || '',
      rodapeDireito: '',
      ...getDefaultMargins(pm),
      headerCfg: getDefaultHeaderCfg(),
      footerCfg: getDefaultFooterCfg(),
      layers: createDefaultLayers()
    }
  };
}

function syncCurrentSheetIntoProject() {
  if (!STATE.project || !Array.isArray(STATE.project.paginas)) return;
  const idx = Math.max(0, Math.min(STATE.project.activePageIndex || 0, STATE.project.paginas.length - 1));
  const prevUid = STATE.project.paginas[idx]?.uid;
  const snap = makeCleanPageSnapshot(STATE.hino);
  if (prevUid) snap.uid = prevUid;
  STATE.project.paginas[idx] = snap;
  STATE.project.activePageIndex = idx;
}

function setLeftDrawerTab(tab) {
  const isProj = tab === 'projeto';
  const tA = document.getElementById('tab-left-acervo');
  const tP = document.getElementById('tab-left-projeto');
  const pA = document.getElementById('left-pane-acervo');
  const pP = document.getElementById('left-pane-projeto');
  if (tA) { tA.classList.toggle('is-active', !isProj); tA.setAttribute('aria-selected', String(!isProj)); }
  if (tP) { tP.classList.toggle('is-active', isProj); tP.setAttribute('aria-selected', String(isProj)); }
  if (pA) pA.hidden = isProj;
  if (pP) pP.hidden = !isProj;
}

function renderProjectPanel() {
  const emptyEl = document.getElementById('project-empty-state');
  const activeEl = document.getElementById('project-active-state');
  const proj = STATE.project;

  if (emptyEl) emptyEl.hidden = Boolean(proj);
  if (activeEl) activeEl.hidden = !proj;
  updateHeaderDocPill();

  if (!proj) {
    renderServerProjectsList();
    return;
  }

  const fname = sanitizeProjectFilename(proj.nome);
  const typeBadge = document.getElementById('proj-type-badge');
  const nameEl = document.getElementById('proj-name-display');
  const filePrev = document.getElementById('proj-file-preview');
  const saveFileBtn = document.getElementById('btn-proj-save-file');
  const countEl = document.getElementById('proj-pages-count');
  const mount = document.getElementById('proj-pages-mount');

  if (typeBadge) typeBadge.textContent = proj.tipo === 'hino' ? 'HINO ÚNICO' : 'LIVRO / HINÁRIO';
  if (nameEl) nameEl.textContent = proj.nome;
  if (filePrev) filePrev.textContent = `🔒 ${fname}`;
  if (saveFileBtn) saveFileBtn.textContent = `💾 Salvar ${fname}`;
  if (countEl) countEl.textContent = String(proj.paginas.length);

  if (!mount) return;
  mount.innerHTML = proj.paginas.map((pg, idx) => {
    const isSel = idx === proj.activePageIndex;
    const title = (pg.titulo || `Página ${idx + 1}`).trim();
    const num = (pg.numero_ordem || '').trim();
    return `
      <div class="proj-page-item ${isSel ? 'is-selected' : ''}" data-pg-idx="${idx}">
        <span class="proj-page-num">${idx + 1}</span>
        <span class="proj-page-title" title="${escapeHtml(title)}">${num ? `#${escapeHtml(num)} ` : ''}${escapeHtml(title)}</span>
        <span class="proj-page-acts">
          <button type="button" class="tb-btn tb-xs" data-pg-act="up" data-pg-idx="${idx}" title="Subir página" ${idx === 0 ? 'disabled' : ''}>↑</button>
          <button type="button" class="tb-btn tb-xs" data-pg-act="down" data-pg-idx="${idx}" title="Descer página" ${idx === proj.paginas.length - 1 ? 'disabled' : ''}>↓</button>
          <button type="button" class="tb-btn tb-xs" data-pg-act="dup" data-pg-idx="${idx}" title="Duplicar página">⎘</button>
          <button type="button" class="tb-btn tb-xs tb-danger" data-pg-act="del" data-pg-idx="${idx}" title="Remover página" ${proj.paginas.length <= 1 ? 'disabled' : ''}>×</button>
        </span>
      </div>
    `;
  }).join('');

  mount.querySelectorAll('.proj-page-item').forEach(row => {
    row.addEventListener('click', e => {
      if (e.target.closest('button')) return;
      loadProjectPage(Number(row.dataset.pgIdx));
    });
  });

  mount.querySelectorAll('[data-pg-act]').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      const act = btn.dataset.pgAct;
      const idx = Number(btn.dataset.pgIdx);
      if (act === 'up') moveProjectPage(idx, -1);
      else if (act === 'down') moveProjectPage(idx, 1);
      else if (act === 'dup') duplicateProjectPage(idx);
      else if (act === 'del') deleteProjectPage(idx);
    });
  });
}

function loadProjectPage(pageIdx, skipSyncCurrent = false) {
  if (!STATE.project || !STATE.project.paginas.length) return;
  if (!skipSyncCurrent) syncCurrentSheetIntoProject();
  const safeIdx = Math.max(0, Math.min(pageIdx, STATE.project.paginas.length - 1));
  STATE.project.activePageIndex = safeIdx;
  const pg = makeCleanPageSnapshot(STATE.project.paginas[safeIdx]);
  STATE.activeHinoId = null;
  STATE.selectedBlockIndex = 0;
  STATE.hino = pg;
  setWorkspaceClosed(false);
  ensureDocumentLayers();
  ensureHeaderFooterCfg();
  resetHistory();
  syncAllUI();
  renderProjectPanel();
  saveDraftToLocalStorage();
}

function addBlankPageToProject() {
  if (!STATE.project) return;
  syncCurrentSheetIntoProject();
  const nextNum = String(STATE.project.paginas.length + 1).padStart(2, '0');
  STATE.project.paginas.push(makeBlankProjectPage(nextNum));
  STATE.isDirty = true;
  loadProjectPage(STATE.project.paginas.length - 1, true);
  selectBlock(0, true);
  showToast(`Página ${STATE.project.paginas.length} adicionada ao projeto "${STATE.project.nome}"!`);
}

function moveProjectPage(idx, delta) {
  if (!STATE.project) return;
  syncCurrentSheetIntoProject();
  const arr = STATE.project.paginas;
  const target = idx + delta;
  if (target < 0 || target >= arr.length) return;
  const activeUid = arr[STATE.project.activePageIndex]?.uid;
  [arr[target], arr[idx]] = [arr[idx], arr[target]];
  STATE.project.activePageIndex = Math.max(0, arr.findIndex(p => p.uid === activeUid));
  STATE.isDirty = true;
  renderProjectPanel();
  saveDraftToLocalStorage();
}

function duplicateProjectPage(idx) {
  if (!STATE.project) return;
  syncCurrentSheetIntoProject();
  const orig = STATE.project.paginas[idx];
  if (!orig) return;
  const copy = makeCleanPageSnapshot(orig);
  copy.uid = `pg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  copy.titulo = `${copy.titulo || 'Página'} (Cópia)`;
  STATE.project.paginas.splice(idx + 1, 0, copy);
  STATE.isDirty = true;
  loadProjectPage(idx + 1, true);
  showToast('Página duplicada no projeto!');
}

function deleteProjectPage(idx) {
  if (!STATE.project || STATE.project.paginas.length <= 1) return;
  syncCurrentSheetIntoProject();
  const pg = STATE.project.paginas[idx];
  if (!confirm(`Remover a página "${pg?.titulo || `#${idx + 1}`}" do projeto "${STATE.project.nome}"?`)) return;
  STATE.project.paginas.splice(idx, 1);
  const nextIdx = Math.max(0, Math.min(idx, STATE.project.paginas.length - 1));
  STATE.isDirty = true;
  loadProjectPage(nextIdx, true);
  showToast('Página removida do projeto.');
}

function setWorkspaceClosed(closed) {
  STATE.isClosed = Boolean(closed);
  document.body.dataset.docClosed = STATE.isClosed ? 'true' : 'false';
  const emptyEl = document.getElementById('empty-workspace-screen');
  const stageEl = document.getElementById('stage-scroll-wrapper');
  const overEl = document.getElementById('stage-overflow-alert');
  if (emptyEl) emptyEl.hidden = !STATE.isClosed;
  if (stageEl) stageEl.hidden = STATE.isClosed;
  if (STATE.isClosed) {
    if (overEl) overEl.hidden = true;
    hideFloatingFormatBar();
  }
  updateHeaderDocPill();
}

function finishClosingWork() {
  STATE.project = null;
  STATE.activeHinoId = null;
  STATE.isDirty = false;
  clearTimeout(HISTORY.timer);
  HISTORY.undo = [];
  HISTORY.redo = [];
  HISTORY.lastSnap = '';
  updateHistoryUI();
  try { localStorage.removeItem(STORAGE_KEY_DRAFT); } catch (_) {}
  setWorkspaceClosed(true);
  renderProjectPanel();
  renderAcervoList(STATE.acervo);
  showToast('✕ Fechado — mesa de trabalho livre.');
}

function requestCloseCurrentWork() {
  closeAllMenus();
  if (STATE.isClosed) {
    showToast('Nenhum projeto ou arquivo aberto.');
    return;
  }
  const dlg = document.getElementById('dialog-confirm-close');
  if (!dlg) {
    finishClosingWork();
    return;
  }

  const isProj = Boolean(STATE.project);
  const badge = document.getElementById('cc-badge');
  const titleEl = document.getElementById('cc-dialog-title');
  const subEl = document.getElementById('cc-dialog-subtitle');
  const sumEl = document.getElementById('cc-summary-box');
  const btnPrim = document.getElementById('btn-cc-save-primary');
  const btnSec = document.getElementById('btn-cc-save-secondary');

  if (isProj) {
    const fname = sanitizeProjectFilename(STATE.project.nome);
    const totalPags = STATE.project.paginas?.length || 1;
    if (badge) badge.textContent = 'FECHAR PROJETO';
    if (titleEl) titleEl.textContent = `Fechar "${STATE.project.nome}"?`;
    if (subEl) subEl.textContent = 'Deseja salvar o projeto antes de fechar?';
    if (sumEl) {
      sumEl.innerHTML = `
        <div>📘 Projeto: <strong>${escapeHtml(STATE.project.nome)}</strong> (${totalPags} página${totalPags > 1 ? 's' : ''})</div>
        <div>🔒 Arquivo exclusivo: <code>${escapeHtml(fname)}</code></div>
        <div style="margin-top:4px;color:${STATE.isDirty ? '#fbbf24' : '#4ade80'};font-weight:700;">
          ${STATE.isDirty ? '● Há alterações não salvas' : '✓ Nenhuma alteração pendente detectada'}
        </div>`;
    }
    if (btnPrim) btnPrim.textContent = `💾 Salvar ${fname} e Fechar`;
    if (btnSec) {
      btnSec.textContent = '☁ Salvar no Servidor e Fechar';
      btnSec.hidden = false;
    }
  } else {
    const docTitle = (STATE.hino?.titulo || 'Sem Título').trim();
    const fname = sanitizeProjectFilename(docTitle);
    if (badge) badge.textContent = 'FECHAR ARQUIVO ÚNICO';
    if (titleEl) titleEl.textContent = `Fechar "${docTitle}"?`;
    if (subEl) subEl.textContent = 'Deseja salvar este documento antes de fechar?';
    if (sumEl) {
      sumEl.innerHTML = `
        <div>📄 Documento: <strong>${escapeHtml(docTitle)}</strong></div>
        <div style="margin-top:4px;color:${STATE.isDirty ? '#fbbf24' : '#4ade80'};font-weight:700;">
          ${STATE.isDirty ? '● Há alterações não salvas' : '✓ Nenhuma alteração pendente detectada'}
        </div>`;
    }
    if (btnPrim) btnPrim.textContent = '💾 Salvar no SQLite e Fechar';
    if (btnSec) {
      btnSec.textContent = `📘 Salvar como ${fname} e Fechar`;
      btnSec.hidden = false;
    }
  }

  const onClose = async () => {
    const choice = dlg.returnValue;
    dlg.returnValue = '';
    if (!choice || choice === 'cancel') return;

    if (choice === 'discard') {
      finishClosingWork();
      return;
    }

    if (choice === 'save-primary') {
      const ok = isProj ? await saveProjectToHstudioFile() : await saveHinoToSqlite();
      if (ok) finishClosingWork();
      return;
    }

    if (choice === 'save-secondary') {
      if (isProj) {
        const ok = await saveProjectToServer();
        if (ok) finishClosingWork();
      } else {
        const suggested = (STATE.hino?.titulo || 'DOCUMENTO').trim();
        const chosenName = prompt('Nome do arquivo exclusivo (.hstudio):', suggested);
        if (!chosenName || !chosenName.trim()) return;
        STATE.project = {
          id: null,
          nome: chosenName.trim(),
          tipo: 'hino',
          autor: STATE.hino?.autor || '',
          descricao: '',
          activePageIndex: 0,
          paginas: [makeCleanPageSnapshot(STATE.hino)]
        };
        const ok = await saveProjectToHstudioFile();
        if (ok) finishClosingWork();
        else { STATE.project = null; renderProjectPanel(); }
      }
    }
  };

  dlg.addEventListener('close', onClose, { once: true });
  dlg.returnValue = '';
  if (typeof dlg.showModal === 'function') dlg.showModal();
  else dlg.setAttribute('open', '');
}

function closeActiveProject() {
  requestCloseCurrentWork();
}

async function saveProjectToHstudioFile() {
  if (!STATE.project) {
    openNewProjectDialog();
    showToast('Dê um nome ao seu projeto (ex: ARCA) para salvar o arquivo exclusivo .hstudio!');
    return false;
  }
  syncCurrentSheetIntoProject();
  const filename = sanitizeProjectFilename(STATE.project.nome);
  try {
    const content = await encodeHstudioFile(STATE.project);
    // Ponte nativa Desktop (.exe via pywebview): abre diálogo nativo "Salvar como..." do Windows
    if (window.pywebview && window.pywebview.api && typeof window.pywebview.api.save_hstudio_dialog === 'function') {
      const res = await window.pywebview.api.save_hstudio_dialog(filename, content);
      if (!res || res.cancelled) return false;
      if (res.error) throw new Error(res.error);
      STATE.isDirty = false;
      updateHeaderDocPill();
      saveDraftToLocalStorage();
      showToast(`💾 Projeto salvo com precisão em "${res.filename || filename}"!`);
      return true;
    }
    if (window.showSaveFilePicker) {
      try {
        const handle = await window.showSaveFilePicker({
          suggestedName: filename,
          types: [{
            description: 'Projeto Exclusivo Hinário Studio (.hstudio)',
            accept: { 'application/octet-stream': ['.hstudio'] }
          }]
        });
        const writable = await handle.createWritable();
        await writable.write(content);
        await writable.close();
        STATE.isDirty = false;
        updateHeaderDocPill();
        saveDraftToLocalStorage();
        showToast(`💾 Projeto salvo com precisão em "${handle.name || filename}"!`);
        return true;
      } catch (err) {
        if (err && err.name === 'AbortError') return false;
      }
    }
    // Fallback universal: download direto com o nome exato ARCA.hstudio
    const blob = new Blob([content], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    STATE.isDirty = false;
    updateHeaderDocPill();
    saveDraftToLocalStorage();
    showToast(`💾 Arquivo exclusivo "${filename}" baixado com 100% de precisão!`);
    return true;
  } catch (err) {
    showToast(`Erro ao gerar arquivo .hstudio: ${err.message}`);
    return false;
  }
}

async function openHstudioFileObject(file) {
  if (!file) return;
  if (!file.name.toLowerCase().endsWith('.hstudio')) {
    showToast('⚠️ Apenas arquivos oficiais .hstudio criados por este Studio podem ser abertos.');
    return;
  }
  try {
    const text = await file.text();
    const proj = await decodeHstudioFile(text);
    STATE.project = {
      id: null,
      nome: proj.nome || file.name.replace(/\.hstudio$/i, ''),
      tipo: proj.tipo === 'hino' ? 'hino' : 'livro',
      autor: proj.autor || '',
      descricao: proj.descricao || '',
      activePageIndex: Math.max(0, Math.min(proj.activePageIndex || 0, proj.paginas.length - 1)),
      paginas: proj.paginas.map(pg => makeCleanPageSnapshot(pg))
    };
    STATE.isDirty = false;
    window._studioSetDrawer?.('left', true);
    setLeftDrawerTab('projeto');
    loadProjectPage(STATE.project.activePageIndex, true);
    showToast(`📘 Projeto "${STATE.project.nome}" aberto com precisão (${STATE.project.paginas.length} pág.)!`);
  } catch (err) {
    alert(`Não foi possível abrir "${file.name}":\n\n${err.message}`);
  }
}

async function loadServerProjectsList() {
  try {
    const rows = await apiFetch('/api/projetos');
    STATE.serverProjects = Array.isArray(rows) ? rows : [];
    renderServerProjectsList();
  } catch (_) {}
}

function renderServerProjectsList() {
  const mount = document.getElementById('projetos-servidor-mount');
  const cnt = document.getElementById('projetos-server-count');
  const list = STATE.serverProjects || [];
  if (cnt) cnt.textContent = String(list.length);
  if (!mount) return;
  if (!list.length) {
    mount.innerHTML = `<div style="padding:10px;text-align:center;color:#777;font-size:11px;">Nenhum projeto salvo no servidor ainda.</div>`;
    return;
  }
  mount.innerHTML = list.map(p => `
    <div class="acervo-item" data-sproj-id="${p.id}">
      <div class="acervo-item-top">
        <span class="acervo-num-badge">${p.tipo === 'hino' ? '📄' : '📖'}</span>
        <strong class="acervo-item-titulo">${escapeHtml(p.nome)}</strong>
      </div>
      <div class="acervo-item-bottom">
        <span class="acervo-item-meta">${p.total_paginas} pág. • ${escapeHtml(sanitizeProjectFilename(p.nome))}</span>
        <div class="acervo-item-actions">
          <button type="button" class="tb-btn tb-xs tb-danger" data-sproj-del="${p.id}" title="Excluir projeto do servidor">×</button>
        </div>
      </div>
    </div>
  `).join('');

  mount.querySelectorAll('[data-sproj-id]').forEach(card => {
    card.addEventListener('click', e => {
      if (e.target.closest('button')) return;
      openServerProject(Number(card.dataset.sprojId));
    });
  });
  mount.querySelectorAll('[data-sproj-del]').forEach(btn => {
    btn.addEventListener('click', async e => {
      e.stopPropagation();
      if (!confirm('Excluir este projeto do SQLite do servidor?')) return;
      try {
        await apiFetch(`/api/projetos/${btn.dataset.sprojDel}`, { method: 'DELETE' });
        showToast('Projeto removido do servidor.');
        await loadServerProjectsList();
      } catch (err) { showToast(err.message); }
    });
  });
}

async function saveProjectToServer() {
  if (!STATE.project) {
    openNewProjectDialog();
    return false;
  }
  syncCurrentSheetIntoProject();
  try {
    const res = await apiFetch('/api/projetos', {
      method: 'POST',
      body: JSON.stringify({
        id: STATE.project.id || null,
        nome: STATE.project.nome,
        tipo: STATE.project.tipo,
        autor: STATE.project.autor || '',
        descricao: STATE.project.descricao || '',
        paginas: STATE.project.paginas
      })
    });
    STATE.project.id = res.id;
    STATE.isDirty = false;
    updateHeaderDocPill();
    saveDraftToLocalStorage();
    await loadServerProjectsList();
    showToast(`☁ ${res.message || `Projeto "${STATE.project.nome}" salvo no servidor!`}`);
    return true;
  } catch (err) {
    showToast(`Erro ao salvar projeto: ${err.message}`);
    return false;
  }
}

async function openServerProject(id) {
  try {
    const data = await apiFetch(`/api/projetos/${id}`);
    const paginas = Array.isArray(data.dados?.paginas) && data.dados.paginas.length
      ? data.dados.paginas.map(pg => makeCleanPageSnapshot(pg))
      : [makeBlankProjectPage('01')];
    STATE.project = {
      id: data.id,
      nome: data.nome,
      tipo: data.tipo === 'hino' ? 'hino' : 'livro',
      autor: data.autor || '',
      descricao: data.descricao || '',
      activePageIndex: 0,
      paginas
    };
    STATE.isDirty = false;
    setLeftDrawerTab('projeto');
    loadProjectPage(0, true);
    showToast(`📘 Projeto "${data.nome}" aberto (${paginas.length} página(s))!`);
  } catch (err) {
    showToast(`Erro ao abrir projeto: ${err.message}`);
  }
}

function openNewProjectDialog() {
  closeAllMenus();
  const dlg = document.getElementById('dialog-novo-projeto');
  if (!dlg) return;
  const nameInp = document.getElementById('np-nome-input');
  const prev = document.getElementById('np-filename-preview');
  const autInp = document.getElementById('np-autor-input');
  if (nameInp) nameInp.value = '';
  if (prev) prev.textContent = 'ARCA.hstudio';
  if (autInp) autInp.value = STATE.hino?.autor || '';
  if (typeof dlg.showModal === 'function') dlg.showModal();
  else dlg.setAttribute('open', '');
  setTimeout(() => nameInp?.focus(), 40);
}

async function handleCreateNewProjectSubmit(e) {
  e.preventDefault();
  const dlg = document.getElementById('dialog-novo-projeto');
  const nome = (document.getElementById('np-nome-input')?.value || '').trim();
  if (!nome) { showToast('Informe o nome do projeto (ex: ARCA).'); return; }
  const tipo = document.querySelector('input[name="np_tipo"]:checked')?.value || 'livro';
  const origem = document.getElementById('np-origem-select')?.value || 'atual';
  const autor = (document.getElementById('np-autor-input')?.value || '').trim();

  let paginas = [];
  if (origem === 'atual') {
    paginas = [makeCleanPageSnapshot(STATE.hino)];
  } else if (origem === 'acervo' && STATE.acervo.length > 0) {
    showToast('Importando hinos do Acervo para o projeto…');
    for (const item of STATE.acervo) {
      try {
        const full = await apiFetch(`/api/hinos/${item.id}`);
        paginas.push(makeCleanPageSnapshot(full));
      } catch (_) {}
    }
  }
  if (!paginas.length) {
    paginas = [makeBlankProjectPage('01')];
  }

  STATE.project = {
    id: null,
    nome,
    tipo,
    autor,
    descricao: '',
    activePageIndex: 0,
    paginas
  };
  STATE.isDirty = true;
  if (dlg?.open) dlg.close();
  window._studioSetDrawer?.('left', true);
  setLeftDrawerTab('projeto');
  loadProjectPage(0, true);
  showToast(`📘 Projeto "${nome}" criado! Clique em "Salvar ${sanitizeProjectFilename(nome)}" quando quiser exportar.`);
}

function openAddFromAcervoDialog() {
  if (!STATE.project) return;
  const dlg = document.getElementById('dialog-add-from-acervo');
  const mount = document.getElementById('afa-list-mount');
  if (!dlg || !mount) return;
  if (!STATE.acervo.length) {
    showToast('Nenhum hino encontrado no Acervo SQLite.');
    return;
  }
  mount.innerHTML = STATE.acervo.map(item => `
    <label class="afa-item">
      <input type="checkbox" value="${item.id}">
      <span class="acervo-num-badge">${item.numero_ordem ? `#${escapeHtml(item.numero_ordem)}` : '•'}</span>
      <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(item.titulo)}</span>
    </label>
  `).join('');
  if (typeof dlg.showModal === 'function') dlg.showModal();
  else dlg.setAttribute('open', '');
}

async function confirmAddFromAcervo() {
  const dlg = document.getElementById('dialog-add-from-acervo');
  const checked = Array.from(document.querySelectorAll('#afa-list-mount input:checked')).map(el => Number(el.value));
  if (!checked.length) { showToast('Selecione ao menos 1 hino.'); return; }
  syncCurrentSheetIntoProject();
  let added = 0;
  for (const id of checked) {
    try {
      const full = await apiFetch(`/api/hinos/${id}`);
      STATE.project.paginas.push(makeCleanPageSnapshot(full));
      added++;
    } catch (_) {}
  }
  if (dlg?.open) dlg.close();
  if (added > 0) {
    STATE.isDirty = true;
    loadProjectPage(STATE.project.paginas.length - 1, true);
    showToast(`✓ ${added} página(s) adicionada(s) ao projeto "${STATE.project.nome}"!`);
  }
}

function printFullProjectBook() {
  if (!STATE.project || STATE.project.paginas.length <= 1) {
    window.print();
    return;
  }
  syncCurrentSheetIntoProject();
  const mount = document.getElementById('print-book-mount');
  if (!mount) { window.print(); return; }

  const savedHino = STATE.hino;
  mount.innerHTML = '';

  STATE.project.paginas.forEach(pg => {
    STATE.hino = makeCleanPageSnapshot(pg);
    ensureDocumentLayers();
    ensureHeaderFooterCfg();
    const cfg = STATE.hino.config;
    const defM = getDefaultMargins(cfg.paperMode);

    const folha = document.createElement('div');
    folha.className = 'folha-fisica';
    folha.dataset.paperMode = cfg.paperMode || 'a5-duplo';
    folha.dataset.columns = String(cfg.columns || 1);
    folha.dataset.vDist = cfg.verticalDist || 'top';
    folha.dataset.alignCorpo = cfg.alinhamentoCorpo || 'left';

    folha.style.setProperty('--user-title-size', `${cfg.tituloFontSizePt || 14}pt`);
    folha.style.setProperty('--user-font-pt', `${cfg.fontSizePt || 11}pt`);
    folha.style.setProperty('--user-line-height', String(cfg.lineHeight || 1.45));
    folha.style.setProperty('--user-letter-spacing', `${cfg.letterSpacingPt || 0}pt`);
    folha.style.setProperty('--user-block-gap-mm', `${cfg.blockGapMm || 5.5}mm`);
    folha.style.setProperty('--user-comentario-esq-size', `${cfg.comentarioEsqSizePt || 7.0}pt`);
    folha.style.setProperty('--user-comentario-dir-size', `${cfg.comentarioDirSizePt || 7.0}pt`);
    folha.style.setProperty('--user-comentario-gap-mm', `${cfg.comentarioGapMm || 2.2}mm`);
    folha.style.setProperty('--user-font-family', cfg.fontFamily || "'Cinzel', serif");
    folha.style.setProperty('--user-margin-top-mm', `${cfg.marginTopMm ?? defM.marginTopMm}mm`);
    folha.style.setProperty('--user-margin-bottom-mm', `${cfg.marginBottomMm ?? defM.marginBottomMm}mm`);
    folha.style.setProperty('--user-margin-left-mm', `${cfg.marginLeftMm ?? defM.marginLeftMm}mm`);
    folha.style.setProperty('--user-margin-right-mm', `${cfg.marginRightMm ?? defM.marginRightMm}mm`);

    const makeArticle = cls => {
      const art = document.createElement('article');
      art.className = `matriz-pagina ${cls}`;
      const cab = document.createElement('header');
      cab.className = 'matriz-cabecalho';
      const corpo = document.createElement('div');
      corpo.className = 'corpo-lirico';
      const rod = document.createElement('footer');
      rod.className = 'matriz-rodape';
      const free = document.createElement('div');
      free.className = 'free-layer';

      applyHeaderFooterAttrs(cab, rod);
      cab.innerHTML = buildHeaderHtml(false);
      corpo.innerHTML = buildBlocksHtml(false, false);
      rod.innerHTML = buildFooterHtml(false);
      free.innerHTML = buildBlocksHtml(false, true);

      art.append(cab, corpo, rod, free);
      return art;
    };

    folha.append(makeArticle('copia-esquerda'));
    if (cfg.paperMode === 'a5-duplo') {
      folha.append(makeArticle('copia-direita'));
    }
    mount.append(folha);
  });

  STATE.hino = savedHino;
  updateDynamicPrintPageSize(STATE.project.paginas[0]?.config?.paperMode || 'a5-duplo');
  document.body.classList.add('is-printing-book');

  const cleanup = () => {
    document.body.classList.remove('is-printing-book');
    mount.innerHTML = '';
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  window.print();
}

function initProjectsStudioUI() {
  // Fallback closedby="any" para navegadores sem suporte nativo (Safari)
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const outside = (e, dialog) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    document.querySelectorAll('dialog[closedby="any"]').forEach(dlg => {
      let pressedOutside = false;
      dlg.addEventListener('pointerdown', e => { pressedOutside = outside(e, dlg); });
      dlg.addEventListener('pointerup', e => { if (pressedOutside && outside(e, dlg)) dlg.close(); });
    });
  }

  // Abas do painel esquerdo (Acervo vs Projeto)
  document.querySelectorAll('[data-left-tab]').forEach(btn => {
    btn.addEventListener('click', () => setLeftDrawerTab(btn.dataset.leftTab));
  });
  document.getElementById('project-active-pill')?.addEventListener('click', () => {
    window._studioSetDrawer?.('left', true);
    setLeftDrawerTab('projeto');
  });

  // Menus & botões de Projeto
  document.getElementById('mi-novo-projeto')?.addEventListener('click', openNewProjectDialog);
  document.getElementById('btn-proj-new')?.addEventListener('click', openNewProjectDialog);
  document.getElementById('btn-proj-new-2')?.addEventListener('click', openNewProjectDialog);

  const fileInp = document.getElementById('hstudio-file-input');
  const triggerOpenFile = () => { closeAllMenus(); if (fileInp) { fileInp.value = ''; fileInp.click(); } };
  document.getElementById('mi-abrir-hstudio')?.addEventListener('click', triggerOpenFile);
  document.getElementById('btn-proj-open-file')?.addEventListener('click', triggerOpenFile);
  document.getElementById('btn-proj-open-file-2')?.addEventListener('click', triggerOpenFile);
  fileInp?.addEventListener('change', () => {
    const f = fileInp.files?.[0];
    if (f) openHstudioFileObject(f);
  });

  document.getElementById('mi-salvar-hstudio')?.addEventListener('click', () => { closeAllMenus(); saveProjectToHstudioFile(); });
  document.getElementById('btn-proj-save-file')?.addEventListener('click', saveProjectToHstudioFile);
  document.getElementById('btn-proj-save-server')?.addEventListener('click', saveProjectToServer);
  document.getElementById('btn-proj-print-all')?.addEventListener('click', printFullProjectBook);
  document.getElementById('mi-imprimir-projeto')?.addEventListener('click', () => { closeAllMenus(); printFullProjectBook(); });
  document.getElementById('btn-proj-add-page')?.addEventListener('click', addBlankPageToProject);
  document.getElementById('btn-proj-add-acervo')?.addEventListener('click', openAddFromAcervoDialog);
  document.getElementById('btn-proj-close')?.addEventListener('click', requestCloseCurrentWork);
  document.getElementById('btn-close-active-doc')?.addEventListener('click', requestCloseCurrentWork);
  document.getElementById('mi-fechar-doc')?.addEventListener('click', requestCloseCurrentWork);

  // Botões da tela de Mesa Fechada
  document.getElementById('btn-empty-new-proj')?.addEventListener('click', openNewProjectDialog);
  document.getElementById('btn-empty-open-file')?.addEventListener('click', triggerOpenFile);
  document.getElementById('btn-empty-new-hino')?.addEventListener('click', startNewHino);
  document.getElementById('btn-empty-open-acervo')?.addEventListener('click', () => {
    window._studioSetDrawer?.('left', true);
    setLeftDrawerTab('acervo');
    document.getElementById('acervo-search-input')?.focus();
  });

  // Renomear projeto com duplo clique
  document.getElementById('proj-name-display')?.addEventListener('dblclick', () => {
    if (!STATE.project) return;
    const novo = prompt('Novo nome do projeto:', STATE.project.nome);
    if (novo && novo.trim()) {
      STATE.project.nome = novo.trim();
      STATE.isDirty = true;
      renderProjectPanel();
      saveDraftToLocalStorage();
      showToast(`📘 Projeto renomeado para "${STATE.project.nome}" (${sanitizeProjectFilename(STATE.project.nome)})`);
    }
  });

  // Modal Novo Projeto
  const npInp = document.getElementById('np-nome-input');
  const npPrev = document.getElementById('np-filename-preview');
  npInp?.addEventListener('input', () => {
    if (npPrev) npPrev.textContent = sanitizeProjectFilename(npInp.value || 'ARCA');
  });
  document.getElementById('form-novo-projeto')?.addEventListener('submit', handleCreateNewProjectSubmit);
  document.getElementById('btn-cancelar-novo-projeto')?.addEventListener('click', () => {
    document.getElementById('dialog-novo-projeto')?.close();
  });

  // Modal Adicionar do Acervo
  document.getElementById('btn-afa-cancel')?.addEventListener('click', () => {
    document.getElementById('dialog-add-from-acervo')?.close();
  });
  document.getElementById('btn-afa-confirm')?.addEventListener('click', confirmAddFromAcervo);

  // Arrastar e soltar arquivo .hstudio em qualquer lugar da janela!
  let dragDepth = 0;
  window.addEventListener('dragenter', e => {
    if (Array.from(e.dataTransfer?.types || []).includes('Files')) {
      dragDepth++;
      document.body.classList.add('is-file-drag-over');
    }
  });
  window.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) document.body.classList.remove('is-file-drag-over');
  });
  window.addEventListener('dragover', e => {
    if (Array.from(e.dataTransfer?.types || []).includes('Files')) e.preventDefault();
  });
  window.addEventListener('drop', e => {
    dragDepth = 0;
    document.body.classList.remove('is-file-drag-over');
    const file = e.dataTransfer?.files?.[0];
    if (file && file.name.toLowerCase().endsWith('.hstudio')) {
      e.preventDefault();
      openHstudioFileObject(file);
    }
  });

  renderProjectPanel();
}

function initControlBarPopovers() {
  // Polyfill condicional de Popover apenas se o navegador não tiver suporte nativo
  if (!Object.hasOwn(HTMLElement.prototype, 'popover')) {
    import('https://unpkg.com/@oddbird/popover-polyfill@latest/dist/popover.min.js').catch(() => {});
  }

  // Preserva seleção de texto na folha ao abrir o popover de formatação
  document.getElementById('btn-pop-formatar')?.addEventListener('mousedown', e => e.preventDefault());

  // Sincroniza aria-expanded nos gatilhos + fallback de posicionamento se CSS position-area não existir
  document.querySelectorAll('.cb-popover').forEach(pop => {
    const trigger = document.querySelector(`[popovertarget="${pop.id}"]`);
    pop.addEventListener('toggle', e => {
      const isOpen = e.newState === 'open';
      if (trigger) trigger.setAttribute('aria-expanded', String(isOpen));
      if (isOpen && trigger && !CSS.supports('position-area', 'block-end')) {
        const t = trigger.getBoundingClientRect();
        const m = pop.getBoundingClientRect();
        const below = t.bottom + 4 + m.height <= window.innerHeight;
        pop.style.top = `${Math.max(8, below ? t.bottom + 4 : t.top - m.height - 4)}px`;
        pop.style.left = `${Math.max(8, Math.min(t.left, window.innerWidth - m.width - 8))}px`;
      }
    });
  });

  // Fallback de roving-tabindex para focusgroup="toolbar wrap" quando nativo não existir
  const bar = document.getElementById('studio-controlbar');
  if (bar && !('focusGroup' in HTMLElement.prototype)) {
    const items = Array.from(bar.querySelectorAll('button'));
    if (items.length) {
      items.forEach((b, i) => { b.tabIndex = i === 0 ? 0 : -1; });
      bar.addEventListener('focusin', ({ target }) => {
        if (items.includes(target)) {
          items.forEach(b => { b.tabIndex = b === target ? 0 : -1; });
        }
      });
      bar.addEventListener('keydown', e => {
        const curIdx = items.indexOf(document.activeElement);
        if (curIdx < 0) return;
        const rtl = getComputedStyle(bar).direction === 'rtl';
        let nextIdx = -1;
        if (e.key === 'ArrowRight') nextIdx = (curIdx + (rtl ? -1 : 1) + items.length) % items.length;
        else if (e.key === 'ArrowLeft') nextIdx = (curIdx + (rtl ? 1 : -1) + items.length) % items.length;
        else if (e.key === 'Home') nextIdx = 0;
        else if (e.key === 'End') nextIdx = items.length - 1;
        if (nextIdx >= 0) {
          e.preventDefault();
          items[nextIdx].focus();
        }
      });
    }
  }
}

// ------------------------------------------------------------------------------
// 11. ATALHOS GLOBAIS & BOOTSTRAP DO STUDIO
// ------------------------------------------------------------------------------
document.addEventListener('DOMContentLoaded', async () => {
  initAuthUI();
  initMenusAndDrawers();
  initControlBarPopovers();
  initControlsAndInspector();
  initLayersPanelUI();
  initHeaderFooterDialog();
  initProjectsStudioUI();
  initOpticalScaleLens();
  initFreeboxDrawInteraction();
  initBackupModal();

  // Busca no Acervo
  const searchInp = document.getElementById('acervo-search-input');
  let sTimer;
  searchInp?.addEventListener('input', () => {
    clearTimeout(sTimer);
    sTimer = setTimeout(() => loadAcervoList(searchInp.value), 220);
  });
  document.getElementById('btn-limpar-busca')?.addEventListener('click', () => {
    if (searchInp) searchInp.value = '';
    loadAcervoList('');
  });

  // Atalhos globais estilo InDesign
  document.addEventListener('keydown', e => {
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    const active = document.activeElement;
    const isFormField = active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT');
    const isEditable = active && active.isContentEditable;

    if (e.key === 'Escape') {
      if (STATE.toolMode === 'freebox') setFreeboxTool(false);
      closeAllMenus();
      closeColagemModal();
      hideFloatingFormatBar();
      const hfDlg = document.getElementById('dialog-cabecalho-rodape');
      if (hfDlg && typeof hfDlg.hidePopover === 'function' && hfDlg.matches(':popover-open')) {
        try { hfDlg.hidePopover(); } catch (_) {}
      } else if (hfDlg && hfDlg.open) {
        hfDlg.close();
      }
      return;
    }
    if (e.key === 'F7') {
      e.preventDefault();
      openLayersPanel();
      return;
    }
    if (key === 't' && !mod && !e.altKey && !isFormField && !isEditable) {
      e.preventDefault();
      setFreeboxTool(STATE.toolMode !== 'freebox');
      return;
    }
    // Ajuste fino por setas do teclado para bloco livre selecionado (0.5mm / 2mm com Shift)
    if (!mod && !e.altKey && !isFormField && !isEditable && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
      const b = STATE.hino.estrutura[STATE.selectedBlockIndex];
      if (b && b.livre) {
        if (isBlockEffectivelyLocked(b)) {
          showToast('🔒 Bloco ou camada travada — destrave no painel Camadas (F7).');
          return;
        }
        e.preventDefault();
        const step = e.shiftKey ? 2.0 : 0.5;
        const dims = getPageDimensionsMm();
        if (e.key === 'ArrowLeft') b.xMm = Number(Math.max(0, (b.xMm ?? 12) - step).toFixed(1));
        if (e.key === 'ArrowRight') b.xMm = Number(Math.min(dims.w - 10, (b.xMm ?? 12) + step).toFixed(1));
        if (e.key === 'ArrowUp') b.yMm = Number(Math.max(0, (b.yMm ?? 30) - step).toFixed(1));
        if (e.key === 'ArrowDown') b.yMm = Number(Math.min(dims.h - 8, (b.yMm ?? 30) + step).toFixed(1));
        scheduleHistoryCommit();
        renderPhysicalSheet(false);
        syncInspectorFromSelectedBlock();
        saveDraftToLocalStorage();
        return;
      }
    }
    if (e.key === 'Tab' && !isFormField && !isEditable) {
      e.preventDefault();
      window._studioToggleFocus?.();
      return;
    }
    if (mod && e.shiftKey && key === 's') { e.preventDefault(); saveProjectToHstudioFile(); return; }
    if (mod && key === 's') { e.preventDefault(); if (STATE.project) saveProjectToServer(); else saveHinoToSqlite(); return; }
    if (mod && (key === '=' || key === '+')) { e.preventDefault(); stepStudioZoom(0.15); return; }
    if (mod && key === '-') { e.preventDefault(); stepStudioZoom(-0.15); return; }
    if (mod && key === '0') { e.preventDefault(); applyStudioZoom('auto'); return; }
    if (mod && key === '1') { e.preventDefault(); applyStudioZoom(1); return; }
    if (mod && e.shiftKey && key === 'f') { e.preventDefault(); autoFitSheet(); return; }
    if (mod && e.shiftKey && key === 'v') { e.preventDefault(); openColagemModal(); return; }
    if (e.altKey && key === 'n') { e.preventDefault(); startNewHino(); return; }
    if (e.altKey && key === 'w') { e.preventDefault(); requestCloseCurrentWork(); return; }
    if (mod && key === 'z' && !e.shiftKey && !isFormField) { e.preventDefault(); undoHistory(); return; }
    if (mod && (key === 'y' || (e.shiftKey && key === 'z')) && !isFormField) { e.preventDefault(); redoHistory(); return; }
    if (mod && key === 'b' && isEditable) { e.preventDefault(); applyGrifoFormat('bold'); return; }
    if (mod && key === 'u' && isEditable) { e.preventDefault(); applyGrifoFormat('underline'); return; }
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      moveBlock(STATE.selectedBlockIndex, e.key === 'ArrowUp' ? -1 : 1);
      return;
    }
  });

  window.addEventListener('beforeunload', e => {
    if (_draftSaveTimer) saveDraftToLocalStorage();
    if (STATE.isDirty) { e.preventDefault(); e.returnValue = ''; }
  });

  const isAuth = await checkAuthAndInit();
  if (isAuth) {
    await loadAcervoList();
    await loadServerProjectsList();
    // No app Desktop (.exe), se um arquivo .hstudio foi passado na linha de comando, abre direto!
    let openedInitialHstudio = false;
    try {
      const initFile = await apiFetch('/api/desktop/initial-file');
      if (initFile && initFile.content && initFile.name) {
        const proj = await decodeHstudioFile(initFile.content);
        STATE.project = {
          id: null,
          nome: proj.nome || initFile.name.replace(/\.hstudio$/i, ''),
          tipo: proj.tipo === 'hino' ? 'hino' : 'livro',
          autor: proj.autor || '',
          descricao: proj.descricao || '',
          activePageIndex: Math.max(0, Math.min(proj.activePageIndex || 0, proj.paginas.length - 1)),
          paginas: proj.paginas.map(pg => makeCleanPageSnapshot(pg))
        };
        STATE.isDirty = false;
        window._studioSetDrawer?.('left', true);
        setLeftDrawerTab('projeto');
        loadProjectPage(STATE.project.activePageIndex, true);
        showToast(`📘 Projeto "${STATE.project.nome}" aberto com precisão!`);
        openedInitialHstudio = true;
      }
    } catch (_) {}

    if (!openedInitialHstudio) {
      const restored = loadDraftFromLocalStorage();
      if (restored) {
        resetHistory();
        syncAllUI();
        if (STATE.project) setLeftDrawerTab('projeto');
        renderProjectPanel();
      } else if (STATE.acervo.length > 0) {
        await loadHinoToEditor(STATE.acervo[0].id);
      } else {
        startNewHino();
      }
    }
  }
});
