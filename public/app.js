document.addEventListener('DOMContentLoaded', () => {
  // Theme Toggle Elements
  const themeToggleBtn = document.getElementById('theme-toggle');
  const themeIconDark = document.getElementById('theme-icon-dark');
  const themeIconLight = document.getElementById('theme-icon-light');

  // Config Elements
  const mockModeToggle = document.getElementById('mock-mode-toggle');
  const clientIdInput = document.getElementById('client-id');
  const clientSecretInput = document.getElementById('client-secret');
  const orgIdInput = document.getElementById('org-id');
  const configForm = document.getElementById('config-form');
  const modeBadge = document.getElementById('mode-badge');
  const badgeText = modeBadge.querySelector('.badge-text');

  // Control Buttons
  const btnResetSession = document.getElementById('btn-reset-session');
  const btnRunFullFlow = document.getElementById('btn-run-full-flow');
  const btnDownloadPostman = document.getElementById('btn-download-postman');
  const btnClearLogs = document.getElementById('btn-clear-logs');
  const btnCopyJson = document.getElementById('btn-copy-json');

  // Step Action Buttons
  const actionButtons = document.querySelectorAll('.btn-action-step');
  
  // State Labels/Values
  const tokenDisplay = document.getElementById('token-display-container').querySelector('.detail-value');
  const patientIhsVal = document.getElementById('val-patient-ihs');
  const practitionerIhsVal = document.getElementById('val-practitioner-ihs');
  const locationIdVal = document.getElementById('val-location-id');
  const encounterIdVal = document.getElementById('val-encounter-id');

  // Tab Elements
  const tabButtons = document.querySelectorAll('.tab-btn');
  const jsonViewer = document.getElementById('json-viewer');
  const visualizerEndpoint = document.getElementById('visualizer-endpoint');
  const logsContainer = document.getElementById('logs-container');

  // Core App Variables
  let currentActiveTab = 'response'; // 'response' | 'request'
  let selectedStep = null; // 'auth' | 'reference' | 'location' | 'encounter'
  
  // Store responses locally to display
  let stepsData = {
    auth: { request: null, response: null, endpoint: 'POST /oauth2/v1/accesstoken' },
    reference: { request: null, response: null, endpoint: 'GET /Patient & /Practitioner NIK' },
    location: { request: null, response: null, endpoint: 'POST /fhir-r4/v1/Location' },
    encounter: { request: null, response: null, endpoint: 'POST /fhir-r4/v1/Encounter' }
  };

  /* ==========================================================================
     Theme management
     ========================================================================== */
  function updateThemeUI(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('color-scheme', theme);
    
    if (theme === 'dark') {
      themeIconDark.classList.add('hidden');
      themeIconLight.classList.remove('hidden');
    } else {
      themeIconDark.classList.remove('hidden');
      themeIconLight.classList.add('hidden');
    }
  }

  // Initial Theme Load
  const savedTheme = localStorage.getItem('color-scheme') || 'dark';
  updateThemeUI(savedTheme);

  themeToggleBtn.addEventListener('click', () => {
    const currentTheme = document.documentElement.getAttribute('data-theme');
    const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
    updateThemeUI(newTheme);
    appendLog(`Theme diubah menjadi ${newTheme === 'dark' ? 'Dark Mode' : 'Light Mode'}.`, 'info');
  });


  /* ==========================================================================
     Log Console helpers
     ========================================================================== */
  function appendLog(message, type = 'info') {
    const time = new Date().toLocaleTimeString();
    const logLine = document.createElement('div');
    logLine.className = `log-line ${type}`;
    
    const timeSpan = document.createElement('span');
    timeSpan.className = 'log-time';
    timeSpan.textContent = `[${time}]`;
    
    logLine.appendChild(timeSpan);
    logLine.append(` ${message}`);
    
    logsContainer.appendChild(logLine);
    logsContainer.scrollTop = logsContainer.scrollHeight;
  }

  btnClearLogs.addEventListener('click', () => {
    logsContainer.innerHTML = '';
    appendLog('System Log cleared.', 'info');
  });

  /* ==========================================================================
     Synchronize configuration with backend
     ========================================================================== */
  async function syncState() {
    try {
      const res = await fetch('/api/state');
      const data = await res.json();

      // Set mock switch & inputs
      mockModeToggle.checked = data.mockMode;
      orgIdInput.value = data.orgId;
      
      toggleConfigInputs(data.mockMode);
      updateModeBadge(data.mockMode);

      // Restore values in timeline UI if they exist in state
      if (data.hasToken) {
        tokenDisplay.textContent = 'Token aktif (tersimpan di server)';
        tokenDisplay.classList.add('text-green');
        setStepCardStatus('auth', 'success', 'Aktif');
      } else {
        tokenDisplay.textContent = 'Tidak ada token';
        tokenDisplay.classList.remove('text-green');
        setStepCardStatus('auth', 'idle', 'Belum Berjalan');
      }

      if (data.patientIhs) {
        patientIhsVal.textContent = data.patientIhs;
        practitionerIhsVal.textContent = data.practitionerIhs;
        setStepCardStatus('reference', 'success', 'Selesai');
      }

      if (data.locationId) {
        locationIdVal.textContent = data.locationId;
        setStepCardStatus('location', 'success', '201 Created');
      }

      if (data.encounterId) {
        encounterIdVal.textContent = data.encounterId;
        encounterIdVal.classList.add('text-green');
        setStepCardStatus('encounter', 'success', '201 Created');
      }

      // Sync local stepsData logs if they exist
      if (data.logs && data.logs.length > 0) {
        // Map logs from server to local stepsData to allow showing JSON on reload
        data.logs.forEach(log => {
          if (log.action.includes('OAuth2')) {
            stepsData.auth.request = log.requestPayload ? JSON.parse(log.requestPayload) : null;
            stepsData.auth.response = log.responsePayload ? JSON.parse(log.responsePayload) : null;
          } else if (log.action.includes('Fetch Patient')) {
            stepsData.reference.response = log.responsePayload ? JSON.parse(log.responsePayload) : null;
          } else if (log.action.includes('Location')) {
            stepsData.location.request = log.requestPayload ? JSON.parse(log.requestPayload) : null;
            stepsData.location.response = log.responsePayload ? JSON.parse(log.responsePayload) : null;
          } else if (log.action.includes('Encounter')) {
            stepsData.encounter.request = log.requestPayload ? JSON.parse(log.requestPayload) : null;
            stepsData.encounter.response = log.responsePayload ? JSON.parse(log.responsePayload) : null;
          }
        });
      }

      // Set active cards based on current progress
      updateActiveTimelineCards(data);

    } catch (err) {
      appendLog(`Gagal sinkronisasi state dari server: ${err.message}`, 'error');
    }
  }

  function toggleConfigInputs(isMock) {
    clientIdInput.disabled = isMock;
    clientSecretInput.disabled = isMock;
    
    if (isMock) {
      clientIdInput.placeholder = 'Kredensial tidak diperlukan (Simulasi)';
      clientSecretInput.placeholder = 'Kredensial tidak diperlukan (Simulasi)';
      clientIdInput.value = '';
      clientSecretInput.value = '';
    } else {
      clientIdInput.placeholder = 'Masukkan Client ID SATUSEHAT';
      clientSecretInput.placeholder = 'Masukkan Client Secret SATUSEHAT';
    }
  }

  function updateModeBadge(isMock) {
    if (isMock) {
      modeBadge.className = 'mode-badge simulation';
      badgeText.textContent = 'MODE SIMULASI';
    } else {
      modeBadge.className = 'mode-badge live';
      badgeText.textContent = 'LIVE SATUSEHAT';
    }
  }

  function setStepCardStatus(stepKey, statusClass, statusText) {
    const card = document.getElementById(`step-card-${stepKey}`);
    const badge = card.querySelector('.step-status');
    badge.className = `step-status status-${statusClass}`;
    badge.textContent = statusText;
    
    card.classList.remove('success', 'error', 'active');
    if (statusClass === 'success') card.classList.add('success');
    if (statusClass === 'error') card.classList.add('error');
  }

  function updateActiveTimelineCards(state) {
    // Reset active
    document.querySelectorAll('.step-card').forEach(c => c.classList.remove('active'));

    if (!state.hasToken) {
      document.getElementById('step-card-auth').classList.add('active');
    } else if (!state.patientIhs) {
      document.getElementById('step-card-reference').classList.add('active');
    } else if (!state.locationId) {
      document.getElementById('step-card-location').classList.add('active');
    } else if (!state.encounterId) {
      document.getElementById('step-card-encounter').classList.add('active');
    }
  }

  // Toggle simulation mode switches
  mockModeToggle.addEventListener('change', async (e) => {
    const isMock = e.target.checked;
    toggleConfigInputs(isMock);
    
    await saveConfig(isMock);
  });

  async function saveConfig(isMockOverride) {
    const isMock = isMockOverride !== undefined ? isMockOverride : mockModeToggle.checked;
    const payload = {
      mockMode: isMock,
      orgId: orgIdInput.value,
      clientId: clientIdInput.value,
      clientSecret: clientSecretInput.value
    };

    try {
      const res = await fetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      
      if (data.success) {
        appendLog(`Sistem diatur ke ${isMock ? 'MODE SIMULASI' : 'MODE LIVE STG'} dengan Organisasi ID: ${payload.orgId}`, 'success');
        updateModeBadge(isMock);
        await syncState();
      }
    } catch (err) {
      appendLog(`Gagal menyimpan konfigurasi: ${err.message}`, 'error');
    }
  }

  configForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    await saveConfig();
    appendLog('Konfigurasi berhasil disimpan dan session di-reset!', 'success');
  });

  btnResetSession.addEventListener('click', async () => {
    if (!confirm('Apakah Bang Jan yakin ingin mereset state integrasi di server?')) return;
    try {
      const res = await fetch('/api/reset', { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        appendLog('Session state di server berhasil direset.', 'warning');
        
        // Clear UI states
        tokenDisplay.textContent = 'Tidak ada token';
        tokenDisplay.classList.remove('text-green');
        patientIhsVal.textContent = '-';
        practitionerIhsVal.textContent = '-';
        locationIdVal.textContent = '-';
        encounterIdVal.textContent = '-';
        encounterIdVal.classList.remove('text-green');
        
        // Clear local cache
        Object.keys(stepsData).forEach(k => {
          stepsData[k].request = null;
          stepsData[k].response = null;
        });

        // Reset step badges
        setStepCardStatus('auth', 'idle', 'Belum Berjalan');
        setStepCardStatus('reference', 'idle', 'Belum Berjalan');
        setStepCardStatus('location', 'idle', 'Belum Berjalan');
        setStepCardStatus('encounter', 'idle', 'Belum Berjalan');
        
        jsonViewer.textContent = '{}';
        visualizerEndpoint.textContent = 'Pilih langkah di sebelah kiri untuk melihat payload JSON';
        
        await syncState();
      }
    } catch (err) {
      appendLog(`Reset gagal: ${err.message}`, 'error');
    }
  });


  /* ==========================================================================
     Step Executions
     ========================================================================== */
  
  // Generic Step Button Event Handlers
  actionButtons.forEach(btn => {
    btn.addEventListener('click', async (e) => {
      const action = e.target.getAttribute('data-action');
      await executeStep(action);
    });
  });

  async function executeStep(step) {
    selectedStep = step;
    setStepCardStatus(step, 'pending', 'Memproses...');
    appendLog(`Memulai Langkah: ${getStepTitle(step)}...`, 'request');

    try {
      let res, data;
      switch (step) {
        case 'auth':
          res = await fetch('/api/auth', { method: 'POST' });
          data = await res.json();
          
          if (!res.ok) throw new Error(data.details?.message || data.error || 'Authentication failed');
          
          stepsData.auth.request = { grant_type: 'client_credentials', client_id: clientIdInput.value || '***' };
          stepsData.auth.response = data;
          
          tokenDisplay.textContent = 'Token aktif (tersimpan di server)';
          tokenDisplay.classList.add('text-green');
          setStepCardStatus('auth', 'success', 'Aktif');
          appendLog('OAuth2 Token berhasil didapatkan!', 'success');
          break;

        case 'reference':
          res = await fetch('/api/patient');
          const patientData = await res.json();
          if (!res.ok) throw new Error(patientData.error || 'Patient lookup failed');
          
          res = await fetch('/api/practitioner');
          const practitionerData = await res.json();
          if (!res.ok) throw new Error(practitionerData.error || 'Practitioner lookup failed');

          stepsData.reference.request = {
            patientQuery: 'GET /Patient?identifier=https://fhir.kemkes.go.id/id/nik|100000000000001',
            practitionerQuery: 'GET /Practitioner?identifier=https://fhir.kemkes.go.id/id/nik|100000000000002'
          };
          stepsData.reference.response = {
            patientSearchBundle: patientData,
            practitionerSearchBundle: practitionerData
          };

          const pIhs = patientData.entry?.[0]?.resource?.id || '';
          const drIhs = practitionerData.entry?.[0]?.resource?.id || '';

          patientIhsVal.textContent = pIhs;
          practitionerIhsVal.textContent = drIhs;
          setStepCardStatus('reference', 'success', 'Selesai');
          appendLog(`Data referensi ditemukan. Pasien IHS: ${pIhs}, Dokter IHS: ${drIhs}`, 'success');
          break;

        case 'location':
          res = await fetch('/api/location', { method: 'POST' });
          data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Location creation failed');

          stepsData.location.request = {
            resourceType: "Location",
            name: "Ruang Poli Umum",
            managingOrganization: { reference: `Organization/${orgIdInput.value}` }
          };
          stepsData.location.response = data;

          locationIdVal.textContent = data.id;
          setStepCardStatus('location', 'success', '201 Created');
          appendLog(`Resource Location berhasil dibuat dengan ID: ${data.id}`, 'success');
          break;

        case 'encounter':
          res = await fetch('/api/encounter', { method: 'POST' });
          data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Encounter creation failed');

          stepsData.encounter.request = {
            resourceType: "Encounter",
            status: "arrived",
            class: "AMB"
          };
          stepsData.encounter.response = data;

          encounterIdVal.textContent = data.id;
          encounterIdVal.classList.add('text-green');
          setStepCardStatus('encounter', 'success', '201 Created');
          appendLog(`Resource Encounter Berhasil Dibuat! ID: ${data.id}`, 'success');
          break;
      }
      
      // Update visualizer with newly fetched data
      displayJson();
      await syncState();

    } catch (err) {
      setStepCardStatus(step, 'error', 'Error');
      appendLog(`Langkah ${getStepTitle(step)} Gagal: ${err.message}`, 'error');
      
      // Clear visualizer or display error
      jsonViewer.textContent = JSON.stringify({ error: err.message }, null, 2);
      visualizerEndpoint.textContent = `Error on step ${step}`;
    }
  }

  function getStepTitle(step) {
    const titles = { auth: '1. Otentikasi', reference: '2. Cari Referensi', location: '3. Buat Lokasi', encounter: '4. Buat Encounter' };
    return titles[step] || step;
  }

  // Master automatic flow execution (Steps 1 to 4 in order)
  btnRunFullFlow.addEventListener('click', async () => {
    appendLog('=== MEMULAI ALUR INTEGRASI OTOMATIS (LANGKAH 1 HINGGA 4) ===', 'info');
    btnRunFullFlow.disabled = true;
    
    try {
      // Direct call to single chain endpoint on the backend
      const res = await fetch('/api/flow/run', { method: 'POST' });
      const data = await res.json();
      
      if (res.ok && data.success) {
        appendLog('=== ALUR INTEGRASI OTOMATIS BERHASIL DISELESAIKAN ===', 'success');
        appendLog(`Encounter sukses didaftarkan dengan ID: ${data.results.encounter.id}`, 'success');
        
        // Sync local cache
        stepsData.auth.response = data.results.auth;
        stepsData.reference.response = {
          patientSearchBundle: data.results.patient,
          practitionerSearchBundle: data.results.practitioner
        };
        stepsData.location.response = data.results.location;
        stepsData.encounter.response = data.results.encounter;
        
        selectedStep = 'encounter';
        displayJson();
        await syncState();
      } else {
        throw new Error(data.details || data.error || 'Execution failed');
      }
    } catch (err) {
      appendLog(`Alur otomatis patah di tengah jalan: ${err.message}`, 'error');
    } finally {
      btnRunFullFlow.disabled = false;
    }
  });


  /* ==========================================================================
     JSON Visualizer Display Logic
     ========================================================================== */
  function displayJson() {
    if (!selectedStep) return;

    const dataObj = stepsData[selectedStep];
    visualizerEndpoint.textContent = dataObj.endpoint;

    const displayObj = currentActiveTab === 'response' ? dataObj.response : dataObj.request;
    
    if (displayObj) {
      jsonViewer.textContent = JSON.stringify(displayObj, null, 2);
    } else {
      jsonViewer.textContent = `// Tidak ada data ${currentActiveTab} untuk langkah ini.\n// Silakan jalankan langkah ini terlebih dahulu.`;
    }
  }

  // Add click listener on step card to view its JSON response
  document.querySelectorAll('.step-card').forEach(card => {
    card.addEventListener('click', (e) => {
      // Don't trigger if clicking the button inside
      if (e.target.tagName === 'BUTTON') return;
      
      const stepKey = card.getAttribute('data-step');
      const stepMapper = { '1': 'auth', '2': 'reference', '3': 'location', '4': 'encounter' };
      
      selectedStep = stepMapper[stepKey];
      
      // Visually highlight selected card
      document.querySelectorAll('.step-card').forEach(c => c.style.borderColor = '');
      card.style.borderColor = 'var(--accent-secondary)';
      
      displayJson();
    });
  });

  // Tab switching
  tabButtons.forEach(btn => {
    btn.addEventListener('click', (e) => {
      tabButtons.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentActiveTab = btn.getAttribute('data-tab');
      displayJson();
    });
  });

  // Copy JSON Text helper
  btnCopyJson.addEventListener('click', () => {
    const text = jsonViewer.textContent;
    if (text === '{}' || text.startsWith('//')) {
      alert('Tidak ada JSON untuk disalin.');
      return;
    }
    
    navigator.clipboard.writeText(text).then(() => {
      const originalText = btnCopyJson.innerHTML;
      btnCopyJson.innerHTML = `
        <svg viewBox="0 0 24 24" width="14" height="14" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="20 6 9 17 4 12" />
        </svg> Berhasil
      `;
      setTimeout(() => {
        btnCopyJson.innerHTML = originalText;
      }, 2000);
    }).catch(err => {
      appendLog(`Gagal menyalin teks: ${err.message}`, 'error');
    });
  });


  /* ==========================================================================
     Postman Collection Download triggers
     ========================================================================== */
  btnDownloadPostman.addEventListener('click', () => {
    appendLog('Mengekspor Postman Collection SATUSEHAT...', 'info');
    // We trigger download of postman file
    const downloadAnchor = document.createElement('a');
    downloadAnchor.href = '/satusehat_collection.postman_collection.json';
    downloadAnchor.download = 'satusehat_fhir_r4.postman_collection.json';
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    document.body.removeChild(downloadAnchor);
    appendLog('Postman Collection berhasil diunduh. Impor ke Postman untuk pengujian API mandiri!', 'success');
  });

  // Run initial state synchronization
  syncState();
});
