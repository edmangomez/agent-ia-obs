(function () {
  const state = {
    history: [],
    pendingActions: [],
    sessionByProvider: {},
    projectRoot: '',
    loading: false,
  };

  const els = {
    obsBadge: document.getElementById('obs-badge'),
    studioValue: document.getElementById('studio-value'),
    previewValue: document.getElementById('preview-value'),
    programValue: document.getElementById('program-value'),
    refreshBtn: document.getElementById('refresh-btn'),
    settingsBtn: document.getElementById('settings-btn'),
    providerSelect: document.getElementById('provider-select'),
    providerHealth: document.getElementById('provider-health'),
    chatFeed: document.getElementById('chat-feed'),
    emptyState: document.getElementById('empty-state'),
    proposalPanel: document.getElementById('proposal-panel'),
    proposalCount: document.getElementById('proposal-count'),
    proposalList: document.getElementById('proposal-list'),
    proposalAlerts: document.getElementById('proposal-alerts'),
    programOverrideWrap: document.getElementById('program-override-wrap'),
    programOverrideCheck: document.getElementById('program-override-check'),
    applyBtn: document.getElementById('apply-btn'),
    discardBtn: document.getElementById('discard-btn'),
    previewDrawer: document.getElementById('preview-drawer'),
    previewTitle: document.getElementById('preview-title'),
    previewImg: document.getElementById('preview-img'),
    closePreviewBtn: document.getElementById('close-preview-btn'),
    includePreviewCheck: document.getElementById('include-preview-check'),
    snapBtn: document.getElementById('snap-btn'),
    chatForm: document.getElementById('chat-form'),
    promptInput: document.getElementById('prompt-input'),
    sendBtn: document.getElementById('send-btn'),
    settingsModal: document.getElementById('settings-modal'),
    closeSettingsBtn: document.getElementById('close-settings-btn'),
    cancelSettingsBtn: document.getElementById('cancel-settings-btn'),
    settingsForm: document.getElementById('settings-form'),
    settingsFeedback: document.getElementById('settings-feedback'),
    cfgObsHost: document.getElementById('cfg-obs-host'),
    cfgObsPort: document.getElementById('cfg-obs-port'),
    cfgObsPassword: document.getElementById('cfg-obs-password'),
    cfgOcBinary: document.getElementById('cfg-oc-binary'),
    cfgOcAttach: document.getElementById('cfg-oc-attach'),
    cfgOcModel: document.getElementById('cfg-oc-model'),
    cfgOaiUrl: document.getElementById('cfg-oai-url'),
    cfgOaiModel: document.getElementById('cfg-oai-model'),
    cfgOaiKey: document.getElementById('cfg-oai-key'),
    cfgAgAddress: document.getElementById('cfg-ag-address'),
    cfgAgToken: document.getElementById('cfg-ag-token'),
    mcpSnippet: document.getElementById('mcp-snippet'),
    copyMcpBtn: document.getElementById('copy-mcp-btn'),
  };

  let lastHealth = null;

  async function api(url, options) {
    const res = await fetch(url, {
      headers: { 'Content-Type': 'application/json' },
      ...options,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Error HTTP ${res.status}`);
    }
    return data;
  }

  function updateProviderHealthText() {
    if (!lastHealth || !Array.isArray(lastHealth.providers)) return;
    const selected = els.providerSelect.value;
    const info = lastHealth.providers.find((p) => p.id === selected);
    if (!info) {
      els.providerHealth.textContent = '';
      return;
    }
    els.providerHealth.textContent = `${info.available ? 'Listo' : 'Configurar'}: ${info.detail}`;
  }

  function updateTelemetryFromObs(obs) {
    if (obs && obs.connected) {
      els.obsBadge.textContent = 'OBS: conectado';
      els.obsBadge.className = 'status-pill status-ok';
      els.studioValue.textContent = obs.studioModeEnabled ? 'Activo' : 'Desactivado';
      els.previewValue.textContent = obs.preview || 'No aplica';
      els.programValue.textContent = obs.program || 'Sin escena';
    } else {
      els.obsBadge.textContent = 'OBS: desconectado';
      els.obsBadge.className = 'status-pill status-err';
      els.studioValue.textContent = 'Sin conexion';
      els.previewValue.textContent = 'Sin conexion';
      els.programValue.textContent = 'Sin conexion';
    }
  }

  function updateTelemetryFromInventory(inv) {
    if (!inv) return;
    updateTelemetryFromObs({
      connected: true,
      studioModeEnabled: inv.studioModeEnabled,
      preview: inv.currentPreviewSceneName,
      program: inv.currentProgramSceneName,
    });
  }

  async function refreshHealth() {
    els.refreshBtn.disabled = true;
    try {
      const data = await api('/api/health');
      lastHealth = data;
      state.projectRoot = data.projectRoot || '';
      if (data.activeProvider && !els.providerSelect.dataset.userChanged) {
        els.providerSelect.value = data.activeProvider;
      }
      updateTelemetryFromObs(data.obs);
      updateProviderHealthText();
    } catch (err) {
      els.obsBadge.textContent = 'Backend: error';
      els.obsBadge.className = 'status-pill status-err';
      appendMessage('error', 'Sistema', err.message);
    } finally {
      els.refreshBtn.disabled = false;
    }
  }

  function appendMessage(type, label, text) {
    if (els.emptyState) {
      els.emptyState.classList.add('hidden');
    }
    const card = document.createElement('div');
    card.className = `msg msg-${type}`;
    const meta = document.createElement('span');
    meta.className = 'msg-meta';
    meta.textContent = label;
    const body = document.createElement('div');
    body.textContent = text;
    card.appendChild(meta);
    card.appendChild(body);
    els.chatFeed.appendChild(card);
    els.chatFeed.scrollTop = els.chatFeed.scrollHeight;
    return card;
  }

  function formatActionSummary(action) {
    switch (action.kind) {
      case 'create_scene':
        return `create_scene -> "${action.scene}"`;
      case 'set_studio_mode':
        return `set_studio_mode -> ${action.enabled ? 'activar' : 'desactivar'}`;
      case 'set_preview_scene':
        return `set_preview_scene -> "${action.scene}"`;
      case 'set_program_scene':
        return `set_program_scene -> "${action.scene}"`;
      case 'add_existing_source':
        return `add_existing_source -> "${action.source}" en "${action.scene}"`;
      case 'create_text':
        return `create_text -> "${action.source}" ("${action.text}") en "${action.scene}"`;
      case 'create_color':
        return `create_color -> "${action.source}" (${action.color}) en "${action.scene}"`;
      case 'create_browser_source':
        return `create_browser_source -> "${action.source}" (${action.url})`;
      case 'set_transform':
        return `set_transform -> "${action.source}" en "${action.scene}"`;
      case 'set_visibility':
        return `set_visibility -> "${action.source}" = ${action.visible}`;
      case 'set_audio_volume':
        return `set_audio_volume -> "${action.source}" = ${action.volumeDb} dB`;
      case 'set_audio_mute':
        return `set_audio_mute -> "${action.source}" muted=${action.muted}`;
      case 'set_video_settings':
        return `set_video_settings -> ${action.outputWidth || '?'}x${action.outputHeight || '?'}`;
      case 'upsert_graphic':
        return `upsert_graphic -> "${action.graphicId}" ("${action.title}") en "${action.scene}"`;
      case 'restore_graphic':
        return `restore_graphic -> "${action.graphicId}" en "${action.scene}"`;
      case 'output_control':
        return `output_control -> ${action.target}: ${action.action}`;
      case 'set_bitrate':
        return `set_bitrate -> video=${action.videoBitrateKbps ?? '-'} kbps, audio=${action.audioBitrateKbps ?? '-'} kbps`;
      case 'set_profile':
        return `set_profile -> "${action.profileName}"`;
      case 'set_scene_collection':
        return `set_scene_collection -> "${action.collectionName}"`;
      case 'set_transition':
        return `set_transition -> "${action.transitionName || 'actual'}" (${action.durationMs ?? '-'} ms)`;
      case 'set_record_directory':
        return `set_record_directory -> "${action.directory}"`;
      case 'set_audio_monitor':
        return `set_audio_monitor -> "${action.source}" = ${action.monitorType}`;
      case 'set_audio_sync_offset':
        return `set_audio_sync_offset -> "${action.source}" = ${action.offsetMs} ms`;
      case 'create_input':
        return `create_input -> "${action.source}" (${action.inputKind}) en "${action.scene}"`;
      case 'set_input_settings':
        return `set_input_settings -> "${action.source}"`;
      case 'upsert_tracker':
        return `upsert_tracker -> "${action.trackerId}" (${action.type}) en "${action.scene}"`;
      case 'update_tracker':
        return `update_tracker -> "${action.trackerId}"${action.delta !== undefined ? ` (delta ${action.delta})` : ''}`;
      case 'upsert_filter':
        return `upsert_filter -> "${action.filterName}" (${action.filterKind}) en "${action.source}"`;
      case 'set_filter_enabled':
        return `set_filter_enabled -> "${action.filterName}" en "${action.source}" = ${action.enabled}`;
      case 'remove_filter':
        return `remove_filter -> "${action.filterName}" de "${action.source}"`;
      default:
        return JSON.stringify(action);
    }
  }

  function renderProposal(actions, validation) {
    state.pendingActions = Array.isArray(actions) ? actions : [];
    els.proposalList.innerHTML = '';
    els.proposalAlerts.innerHTML = '';
    els.proposalAlerts.classList.add('hidden');
    els.programOverrideWrap.classList.add('hidden');
    els.programOverrideCheck.checked = false;

    if (state.pendingActions.length === 0) {
      els.proposalPanel.classList.add('hidden');
      return;
    }

    els.proposalCount.textContent = String(state.pendingActions.length);
    for (const action of state.pendingActions) {
      const li = document.createElement('li');
      li.textContent = formatActionSummary(action);
      els.proposalList.appendChild(li);
    }

    const messages = [
      ...(validation && Array.isArray(validation.errors) ? validation.errors : []),
      ...(validation && Array.isArray(validation.warnings) ? validation.warnings : []),
    ];
    if (messages.length > 0) {
      els.proposalAlerts.textContent = messages.join(' ');
      els.proposalAlerts.classList.remove('hidden');
    }
    if (validation && validation.requiresProgramOverride) {
      els.programOverrideWrap.classList.remove('hidden');
    }

    els.proposalPanel.classList.remove('hidden');
  }

  async function sendPrompt(promptText) {
    const prompt = promptText.trim();
    if (!prompt || state.loading) return;

    state.loading = true;
    els.sendBtn.disabled = true;
    els.promptInput.value = '';
    appendMessage('user', 'Operador', prompt);
    const loadingCard = appendMessage('system', 'Estado', 'Consultando al agente e inventario de OBS...');

    const provider = els.providerSelect.value;
    try {
      const data = await api('/api/chat', {
        method: 'POST',
        body: JSON.stringify({
          prompt,
          provider,
          includePreview: els.includePreviewCheck.checked,
          sessionId: state.sessionByProvider[provider],
          history: state.history.slice(-10),
        }),
      });

      loadingCard.remove();
      if (data.sessionId) {
        state.sessionByProvider[provider] = data.sessionId;
      }
      state.history.push({ role: 'user', content: prompt });
      state.history.push({ role: 'assistant', content: data.message });

      const metaLabel = data.previewCaptured
        ? `${provider} (con captura de ${data.previewCaptured})`
        : provider;
      appendMessage('assistant', metaLabel, data.message);
      if (data.obsWarning) {
        appendMessage('system', 'Aviso OBS', data.obsWarning);
      }
      renderProposal(data.actions, data.validation);
    } catch (err) {
      loadingCard.remove();
      appendMessage('error', 'Error', err.message);
    } finally {
      state.loading = false;
      els.sendBtn.disabled = false;
      els.promptInput.focus();
    }
  }

  async function applyProposal() {
    if (state.pendingActions.length === 0) return;
    els.applyBtn.disabled = true;
    try {
      const data = await api('/api/apply', {
        method: 'POST',
        body: JSON.stringify({
          actions: state.pendingActions,
          allowProgramMutation: els.programOverrideCheck.checked,
        }),
      });
      const summary = (data.applied || []).map((a) => a.summary).join(' | ');
      appendMessage('system', 'Aplicado en OBS', summary || 'Cambios ejecutados correctamente.');
      updateTelemetryFromInventory(data.inventory);
      renderProposal([], null);
    } catch (err) {
      appendMessage('error', 'Bloqueado o error al aplicar', err.message);
    } finally {
      els.applyBtn.disabled = false;
    }
  }

  async function showPreviewSnapshot() {
    els.snapBtn.disabled = true;
    try {
      const shot = await api('/api/obs/preview');
      els.previewTitle.textContent = `Captura actual: ${shot.sourceName}`;
      els.previewImg.src = shot.dataUrl;
      els.previewDrawer.classList.remove('hidden');
    } catch (err) {
      appendMessage('error', 'Captura', err.message);
    } finally {
      els.snapBtn.disabled = false;
    }
  }

  function buildMcpSnippet() {
    const mcpPath = state.projectRoot
      ? `${state.projectRoot.replace(/\\/g, '/')}/dist/src/mcp/server.js`
      : 'c:/proyectos/live agent/dist/src/mcp/server.js';
    return JSON.stringify(
      {
        mcpServers: {
          'agent-ia-obs': {
            command: 'node',
            args: [mcpPath],
          },
        },
      },
      null,
      2,
    );
  }

  async function openSettings() {
    els.settingsFeedback.classList.add('hidden');
    try {
      const cfg = await api('/api/config');
      els.cfgObsHost.value = cfg.obs.host || '127.0.0.1';
      els.cfgObsPort.value = String(cfg.obs.port || 4455);
      els.cfgObsPassword.value = cfg.obs.password || '';
      els.cfgOcBinary.value = !cfg.opencode.binary || /^opencode(\.exe)?$/i.test(cfg.opencode.binary) ? '' : cfg.opencode.binary;
      els.cfgOcAttach.value = cfg.opencode.attachUrl || '';
      els.cfgOcModel.value = cfg.opencode.model || '';
      els.cfgOaiUrl.value = cfg.openaiCompat.baseUrl || '';
      els.cfgOaiModel.value = cfg.openaiCompat.model || '';
      els.cfgOaiKey.value = cfg.openaiCompat.apiKey || '';
      els.cfgAgAddress.value = cfg.antigravity.lsAddress || '';
      els.cfgAgToken.value = cfg.antigravity.csrfToken || '';
      els.mcpSnippet.textContent = buildMcpSnippet();
      els.settingsModal.classList.remove('hidden');
      els.cfgObsHost.focus();
    } catch (err) {
      appendMessage('error', 'Ajustes', err.message);
    }
  }

  function closeSettings() {
    els.settingsModal.classList.add('hidden');
    els.settingsBtn.focus();
  }

  async function saveSettings(event) {
    event.preventDefault();
    try {
      await api('/api/config', {
        method: 'POST',
        body: JSON.stringify({
          provider: els.providerSelect.value,
          obs: {
            host: els.cfgObsHost.value.trim(),
            port: Number(els.cfgObsPort.value),
            password: els.cfgObsPassword.value,
          },
          opencode: {
            binary: els.cfgOcBinary.value.trim(),
            attachUrl: els.cfgOcAttach.value.trim(),
            model: els.cfgOcModel.value.trim(),
          },
          openaiCompat: {
            baseUrl: els.cfgOaiUrl.value.trim(),
            model: els.cfgOaiModel.value.trim(),
            apiKey: els.cfgOaiKey.value,
          },
          antigravity: {
            lsAddress: els.cfgAgAddress.value.trim(),
            csrfToken: els.cfgAgToken.value,
          },
        }),
      });
      els.settingsFeedback.textContent = 'Ajustes guardados.';
      els.settingsFeedback.classList.remove('hidden');
      await refreshHealth();
    } catch (err) {
      appendMessage('error', 'Guardar ajustes', err.message);
    }
  }

  els.refreshBtn.addEventListener('click', refreshHealth);
  els.providerSelect.addEventListener('change', () => {
    els.providerSelect.dataset.userChanged = '1';
    updateProviderHealthText();
  });

  els.chatForm.addEventListener('submit', (e) => {
    e.preventDefault();
    sendPrompt(els.promptInput.value);
  });

  els.promptInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendPrompt(els.promptInput.value);
    }
  });

  document.querySelectorAll('.chip-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const prompt = btn.getAttribute('data-prompt') || '';
      sendPrompt(prompt);
    });
  });

  els.applyBtn.addEventListener('click', applyProposal);
  els.discardBtn.addEventListener('click', () => renderProposal([], null));
  els.snapBtn.addEventListener('click', showPreviewSnapshot);
  els.closePreviewBtn.addEventListener('click', () => els.previewDrawer.classList.add('hidden'));

  els.settingsBtn.addEventListener('click', openSettings);
  els.closeSettingsBtn.addEventListener('click', closeSettings);
  els.cancelSettingsBtn.addEventListener('click', closeSettings);
  els.settingsForm.addEventListener('submit', saveSettings);
  els.settingsModal.addEventListener('click', (e) => {
    if (e.target === els.settingsModal) closeSettings();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !els.settingsModal.classList.contains('hidden')) {
      closeSettings();
    }
  });

  els.copyMcpBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(els.mcpSnippet.textContent || '');
      els.copyMcpBtn.textContent = 'Copiado';
      setTimeout(() => {
        els.copyMcpBtn.textContent = 'Copiar JSON MCP';
      }, 1500);
    } catch {
      els.copyMcpBtn.textContent = 'Selecciona y copia';
    }
  });

  refreshHealth();
})();
