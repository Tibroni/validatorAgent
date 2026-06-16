// App State and Config
const HISTORY_KEY = 'validator_history';
const MAX_HISTORY_ITEMS = 20;

// Flip to true to expose API key field in Settings (for local testing with a personal key)
const ALLOW_USER_API_KEY = false;
// Flip to true to show the settings gear icon and model picker
const SHOW_SETTINGS = false;

function apiUrl(path) {
  const base = (window.APP_CONFIG?.apiBaseUrl || '').replace(/\/$/, '');
  return base ? `${base}${path}` : path;
}

const state = {
  activeTab: 'dashboard',
  isAnalyzing: false,
  progress: 0,
  currentIdea: '',
  apiKey: ALLOW_USER_API_KEY ? (localStorage.getItem('openai_api_key') || '') : '',
  model: localStorage.getItem('openai_model') || 'gpt-4o-mini',
  serverProvidesKey: false,
  history: [],
  activeHistoryId: null,
  currentLogs: []
};

// DOM References
const clockEl = document.getElementById('clock');
const tabViews = document.querySelectorAll('.tab-view');
const runBtn = document.getElementById('run-btn');
const startupInput = document.getElementById('startup-input');
const consoleSection = document.getElementById('console-section');
const consoleLog = document.getElementById('console-log');
const consoleStatus = document.getElementById('console-status');
const consoleLoadingStatus = document.getElementById('console-loading-status');
const thinkingStepText = document.getElementById('thinking-step-text');
const toastEl = document.getElementById('toast');
const historyItemsContainer = document.getElementById('history-items');
// Settings Modal References
const settingsBtn = document.getElementById('settings-btn');
const settingsDialog = document.getElementById('settings-dialog');
const closeSettingsX = document.getElementById('close-settings-x');
const closeSettingsBtn = document.getElementById('close-settings-btn');
const saveSettingsBtn = document.getElementById('save-settings-btn');
const apiKeyInput = document.getElementById('api-key-input');
const modelSelect = document.getElementById('model-select');
const settingsAlert = document.getElementById('settings-alert');
const apiKeyGroup = document.getElementById('api-key-group');
const serverKeyNotice = document.getElementById('server-key-notice');

// Prefill Settings
if (ALLOW_USER_API_KEY && state.apiKey) {
  apiKeyInput.value = state.apiKey;
}
if (state.model) {
  modelSelect.value = state.model;
}

// Clock Functionality
function updateClock() {
  const now = new Date();
  const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
  if (clockEl) clockEl.textContent = timeStr;
}
setInterval(updateClock, 1000);
updateClock();

function switchTab(tabName) {
  state.activeTab = tabName;
}

// Validation History — stored in browser localStorage only (never on the server)
function loadHistoryFromStorage() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    state.history = raw ? JSON.parse(raw) : [];
  } catch {
    state.history = [];
  }
}

function saveHistoryToStorage() {
  localStorage.setItem(HISTORY_KEY, JSON.stringify(state.history));
}

function fetchHistory() {
  loadHistoryFromStorage();
  renderHistory();
}

function renderHistory() {
  if (!historyItemsContainer) return;
  historyItemsContainer.innerHTML = '';
  
  if (state.history.length === 0) {
    historyItemsContainer.innerHTML = `
      <div id="history-empty" style="text-align: center; color: var(--text-secondary); font-size: 0.8rem; padding: 20px 10px; border: 1px dashed rgba(255,255,255,0.05); border-radius: 8px; margin-top: 10px;">
        No previous validations
      </div>
    `;
    return;
  }
  
  state.history.forEach(item => {
    const isActive = item.id === state.activeHistoryId;
    const historyItem = document.createElement('div');
    historyItem.className = `history-item nav-item ${isActive ? 'active' : ''}`;
    historyItem.setAttribute('data-id', item.id);
    historyItem.style.cssText = 'justify-content: space-between; align-items: center; cursor: pointer; padding-right: 8px; display: flex;';
    
    const date = new Date(item.timestamp);
    const dateStr = date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' ' + date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
    
    historyItem.innerHTML = `
      <div class="history-item-click-area" style="display: flex; align-items: center; gap: 8px; min-width: 0; flex-grow: 1; height: 100%;">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="nav-icon" style="flex-shrink: 0; width: 16px; height: 16px;"><path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/></svg>
        <div style="min-width: 0; display: flex; flex-direction: column;">
          <span style="font-weight: 500; font-size: 0.85rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; width: 130px; text-align: left;" title="${item.idea}">${item.idea}</span>
          <span style="font-size: 0.7rem; color: var(--text-secondary); margin-top: 2px; text-align: left;">${dateStr}</span>
        </div>
      </div>
      <button class="delete-history-btn" data-id="${item.id}" style="background: transparent; border: none; color: var(--text-secondary); cursor: pointer; padding: 4px; border-radius: 4px; line-height: 1; font-size: 0.9rem; transition: var(--transition-smooth); display: flex; align-items: center; justify-content: center; opacity: 0.4;" onmouseover="this.style.opacity=1; this.style.color='var(--accent-danger)'" onmouseout="this.style.opacity=0.4; this.style.color='var(--text-secondary)'">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width: 12px; height: 12px;"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
      </button>
    `;
    
    const clickArea = historyItem.querySelector('.history-item-click-area');
    clickArea.addEventListener('click', () => {
      if (state.isAnalyzing) {
        showToast('Please wait until current validation finishes.', 'warning');
        return;
      }
      loadHistoryItem(item.id);
    });
    
    const deleteBtn = historyItem.querySelector('.delete-history-btn');
    deleteBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (state.isAnalyzing) {
        showToast('Cannot delete while validation is in progress.', 'warning');
        return;
      }
      deleteHistoryItem(item.id);
    });
    
    historyItemsContainer.appendChild(historyItem);
  });
}

function loadHistoryItem(id) {
  const item = state.history.find(h => h.id === id);
  if (!item) return;
  
  state.activeHistoryId = id;
  renderHistory();
  
  startupInput.value = item.idea;
  
  renderResearch(item.competitors);
  renderMarket(item.marketSize);
  renderSentiment(item.sentiment);
  renderProduct(item.prd, item.roadmap, item.gaps);
  renderOrchestration(item.report, item.competitors[0]?.name || item.idea);
  
  consoleLog.innerHTML = '';
  if (item.logs && Array.isArray(item.logs)) {
    item.logs.forEach(line => {
      const div = document.createElement('div');
      div.className = 'console-log-line';
      div.textContent = line;
      consoleLog.appendChild(div);
    });
    consoleLog.scrollTop = consoleLog.scrollHeight;
  } else {
    addConsoleLog(`[ORCHESTRATOR] Loaded validated item: "${item.idea}" from history.`);
  }
  
  showSuccessStatus();
  consoleStatus.style.display = 'inline-block';
  consoleStatus.textContent = 'Analysis Complete';
  switchTab('dashboard');
}

function deleteHistoryItem(id) {
  state.history = state.history.filter(item => item.id !== id);
  if (state.activeHistoryId === id) {
    state.activeHistoryId = null;
    clearDashboard();
  }
  saveHistoryToStorage();
  renderHistory();
  showToast('Record deleted.', 'success');
}

function addHistoryItem(idea, data) {
  const newItem = {
    id: Date.now().toString(),
    idea,
    timestamp: new Date().toISOString(),
    competitors: data.competitors,
    marketSize: data.marketSize,
    sentiment: data.sentiment,
    prd: data.prd,
    roadmap: data.roadmap,
    gaps: data.gaps,
    report: data.report,
    logs: [...state.currentLogs]
  };

  state.history.unshift(newItem);
  if (state.history.length > MAX_HISTORY_ITEMS) {
    state.history = state.history.slice(0, MAX_HISTORY_ITEMS);
  }
  state.activeHistoryId = newItem.id;
  saveHistoryToStorage();
  renderHistory();
}

function showSuccessStatus() {
  consoleLoadingStatus.classList.remove('hidden');
  consoleLoadingStatus.innerHTML = '<span style="color: var(--accent-green); font-weight: bold; margin-right: 8px;">✓</span> <span style="font-weight: 500;">Validation Completed Successfully!</span>';
}

function clearDashboard() {
  startupInput.value = '';
  
  const competitorsTbody = document.querySelector('.comparison-table tbody');
  if (competitorsTbody) {
    competitorsTbody.innerHTML = `
      <tr>
        <td colspan="5" style="text-align: center; color: var(--text-muted); padding: 30px;">
          Awaiting startup validation run...
        </td>
      </tr>
    `;
  }
  
  const labelTam = document.querySelector('.label-tam');
  const labelSam = document.querySelector('.label-sam');
  const labelSom = document.querySelector('.label-som');
  if (labelTam) labelTam.textContent = 'TAM';
  if (labelSam) labelSam.textContent = 'SAM';
  if (labelSom) labelSom.textContent = 'SOM';
  
  const circleTam = document.querySelector('.circle-tam');
  const circleSam = document.querySelector('.circle-sam');
  const circleSom = document.querySelector('.circle-som');
  if (circleTam) circleTam.setAttribute('r', '0');
  if (circleSam) circleSam.setAttribute('r', '0');
  if (circleSom) circleSom.setAttribute('r', '0');
  
  const legendInfoBlocks = document.querySelectorAll('.market-legend .legend-info');
  if (legendInfoBlocks.length >= 3) {
    legendInfoBlocks[0].querySelector('h4').textContent = 'Pending Analysis';
    legendInfoBlocks[0].querySelector('p').textContent = 'Calculated after validation runs.';
    legendInfoBlocks[1].querySelector('h4').textContent = 'Pending Analysis';
    legendInfoBlocks[1].querySelector('p').textContent = 'Calculated after validation runs.';
    legendInfoBlocks[2].querySelector('h4').textContent = 'Pending Analysis';
    legendInfoBlocks[2].querySelector('p').textContent = 'Calculated after validation runs.';
  }
  
  const negVal = document.querySelector('#sentiment-panel .text-danger');
  const posVal = document.querySelector('#sentiment-panel .text-success');
  if (negVal) negVal.textContent = '--%';
  if (posVal) posVal.textContent = '--%';
  
  const quotesScroller = document.querySelector('.quotes-scroller');
  if (quotesScroller) {
    quotesScroller.innerHTML = `
      <div style="text-align: center; color: var(--text-muted); padding: 30px; font-size: 0.8rem;">
        No review sentiments extracted yet.
      </div>
    `;
  }
  
  const gapsContainer = document.querySelector('.gaps-container');
  if (gapsContainer) {
    gapsContainer.innerHTML = `
      <div style="text-align: center; color: var(--text-muted); padding: 30px; font-size: 0.8rem;">
        Gaps analysis will be generated here.
      </div>
    `;
  }
  
  const featuresList = document.getElementById('prd-features');
  if (featuresList) featuresList.innerHTML = '<li style="color: var(--text-muted); list-style: none; padding-left: 0;">Awaiting specifications...</li>';
  
  const archList = document.getElementById('prd-architecture');
  if (archList) archList.innerHTML = '<li style="color: var(--text-muted); list-style: none; padding-left: 0;">Awaiting specifications...</li>';
  
  const timeline = document.querySelector('.roadmap-timeline');
  if (timeline) {
    timeline.innerHTML = `
      <div style="text-align: center; color: var(--text-muted); padding: 30px; font-size: 0.8rem;">
        Roadmap milestones will be generated here.
      </div>
    `;
  }
  
  const reportTitle = document.querySelector('.report-header h2');
  if (reportTitle) {
    reportTitle.textContent = 'Awaiting Validation Report';
  }
  
  const reportContent = document.getElementById('report-markdown-content');
  if (reportContent) {
    reportContent.innerHTML = `
      <div class="empty-report-state" style="text-align: center; padding: 60px 20px; color: var(--text-secondary);">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" style="width: 64px; height: 64px; margin-bottom: 20px; color: var(--text-muted); display: inline-block;">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
          <polyline points="14 2 14 8 20 8"></polyline>
        </svg>
        <h3 style="font-family: var(--font-display); font-size: 1.25rem; font-weight: 600; margin-bottom: 8px;">No Report Generated</h3>
        <p style="font-size: 0.875rem; color: var(--text-muted); max-width: 360px; margin: 0 auto;">
          Enter a startup idea in the search bar above and click "Run Validation" to trigger the autonomous analysis.
        </p>
      </div>
    `;
  }
  
  consoleLog.innerHTML = '';
  consoleStatus.style.display = 'none';
  consoleLoadingStatus.classList.add('hidden');
}

function updateSettingsUI() {
  if (!apiKeyGroup || !serverKeyNotice) return;
  const showUserKeyField = ALLOW_USER_API_KEY && !state.serverProvidesKey;
  apiKeyGroup.classList.toggle('hidden', !showUserKeyField);
  serverKeyNotice.classList.toggle('hidden', showUserKeyField);
}

function applyFeatureFlags() {
  if (settingsBtn) settingsBtn.classList.toggle('hidden', !SHOW_SETTINGS);
  updateSettingsUI();
}

function canRunValidation() {
  if (ALLOW_USER_API_KEY) {
    return Boolean(state.apiKey || state.serverProvidesKey);
  }
  return state.serverProvidesKey;
}

async function fetchServerConfig() {
  try {
    const response = await fetch(apiUrl('/api/config'));
    if (!response.ok) return;
    const config = await response.json();
    state.serverProvidesKey = Boolean(config.hasServerKey);
    if (config.defaultModel && !localStorage.getItem('openai_model')) {
      state.model = config.defaultModel;
      modelSelect.value = config.defaultModel;
    }
    updateSettingsUI();
  } catch {
    // Offline or API unreachable
  }
}

// Settings Modal Handlers
settingsBtn.addEventListener('click', () => {
  settingsAlert.classList.add('hidden');
  settingsAlert.textContent = '';
  if (ALLOW_USER_API_KEY) apiKeyInput.value = state.apiKey;
  modelSelect.value = state.model;
  settingsDialog.showModal();
});

const closeModal = () => {
  settingsDialog.close();
};

closeSettingsX.addEventListener('click', closeModal);
closeSettingsBtn.addEventListener('click', closeModal);

saveSettingsBtn.addEventListener('click', () => {
  const selectedModel = modelSelect.value;

  if (ALLOW_USER_API_KEY) {
    const enteredKey = apiKeyInput.value.trim();

    if (!state.serverProvidesKey) {
      if (!enteredKey) {
        showSettingsAlert('OpenAI API key is required.', 'danger');
        return;
      }
      if (!enteredKey.startsWith('sk-')) {
        showSettingsAlert('OpenAI API keys usually start with "sk-"', 'danger');
        return;
      }
    } else if (enteredKey && !enteredKey.startsWith('sk-')) {
      showSettingsAlert('OpenAI API keys usually start with "sk-"', 'danger');
      return;
    }

    state.apiKey = enteredKey;
    if (enteredKey) {
      localStorage.setItem('openai_api_key', enteredKey);
    } else {
      localStorage.removeItem('openai_api_key');
    }
  }

  state.model = selectedModel;
  localStorage.setItem('openai_model', selectedModel);

  showSettingsAlert('Settings saved successfully!', 'success');

  setTimeout(() => {
    closeModal();
    showToast('Settings saved.', 'success');
  }, 1000);
});

function showSettingsAlert(msg, type) {
  settingsAlert.textContent = msg;
  settingsAlert.className = `modal-alert ${type}`;
  settingsAlert.classList.remove('hidden');
}

function showToast(msg, type = 'info') {
  toastEl.textContent = msg;
  toastEl.className = `toast show toast-${type}`;
  setTimeout(() => {
    toastEl.classList.remove('show');
  }, 3000);
}

// Console Logging Helpers
function addConsoleLog(text) {
  const line = document.createElement('div');
  line.className = 'console-log-line';
  line.textContent = text;
  consoleLog.appendChild(line);
  consoleLog.scrollTop = consoleLog.scrollHeight;
  if (state.isAnalyzing) {
    state.currentLogs.push(text);
  }
}

// Helper to parse numeric values from strings (e.g. "$13.2B" -> 13200, "$240M" -> 240)
function parseVal(str) {
  if (!str) return 0;
  const clean = str.replace(/[^0-9.]/g, '');
  const num = parseFloat(clean);
  if (isNaN(num)) return 1;
  if (str.toUpperCase().includes('B')) return num * 1000;
  if (str.toUpperCase().includes('M')) return num;
  if (str.toUpperCase().includes('T')) return num * 1000000;
  return num;
}

// Renders individual sub-agent elements to the DOM dynamically as they complete
function renderResearch(competitors) {
  const tableBody = document.querySelector('.comparison-table tbody');
  if (tableBody && Array.isArray(competitors)) {
    tableBody.innerHTML = '';
    competitors.forEach((c, index) => {
      const tr = document.createElement('tr');
      if (index === competitors.length - 1) {
        tr.className = 'highlight-row';
      }
      const statusClass = c.status || 'warning';
      tr.innerHTML = `
        <td><strong>${c.name}</strong></td>
        <td><span class="tag-${statusClass}">${c.latency}</span></td>
        <td>${c.pos}</td>
        <td>${c.voice}</td>
        <td>${c.target}</td>
      `;
      tableBody.appendChild(tr);
    });
  }
}

function renderMarket(marketSize) {
  const labelTam = document.querySelector('.label-tam');
  const labelSam = document.querySelector('.label-sam');
  const labelSom = document.querySelector('.label-som');
  if (labelTam && marketSize.tam) labelTam.textContent = `TAM: ${marketSize.tam.value}`;
  if (labelSam && marketSize.sam) labelSam.textContent = `SAM: ${marketSize.sam.value}`;
  if (labelSom && marketSize.som) labelSom.textContent = `SOM: ${marketSize.som.value}`;

  const legendInfoBlocks = document.querySelectorAll('.market-legend .legend-info');
  if (legendInfoBlocks.length >= 3) {
    if (marketSize.tam) {
      legendInfoBlocks[0].querySelector('h4').textContent = `TAM (${marketSize.tam.value})`;
      legendInfoBlocks[0].querySelector('p').textContent = marketSize.tam.description;
    }
    if (marketSize.sam) {
      legendInfoBlocks[1].querySelector('h4').textContent = `SAM (${marketSize.sam.value})`;
      legendInfoBlocks[1].querySelector('p').textContent = marketSize.sam.description;
    }
    if (marketSize.som) {
      legendInfoBlocks[2].querySelector('h4').textContent = `SOM (${marketSize.som.value})`;
      legendInfoBlocks[2].querySelector('p').textContent = marketSize.som.description;
    }
  }

  // Animate SVG circle sizes relative to ratios
  const circleTam = document.querySelector('.circle-tam');
  const circleSam = document.querySelector('.circle-sam');
  const circleSom = document.querySelector('.circle-som');
  
  if (marketSize.tam && marketSize.sam && marketSize.som) {
    const tamVal = parseVal(marketSize.tam.value);
    const samVal = parseVal(marketSize.sam.value);
    const somVal = parseVal(marketSize.som.value);
    
    const tamRadius = 130;
    const samRadius = Math.max(45, Math.min(115, tamVal > 0 ? (samVal / tamVal) * tamRadius : 90));
    const somRadius = Math.max(20, Math.min(samRadius - 15, samVal > 0 ? (somVal / samVal) * samRadius : 50));
    
    if (circleTam) circleTam.setAttribute('r', tamRadius);
    if (circleSam) circleSam.setAttribute('r', samRadius);
    if (circleSom) circleSom.setAttribute('r', somRadius);
  }
}

function renderSentiment(sentiment) {
  const sentimentMetrics = document.querySelectorAll('.sentiment-metrics .metric-value');
  if (sentimentMetrics.length >= 2) {
    sentimentMetrics[0].textContent = `${sentiment.negativePct}%`;
    sentimentMetrics[1].textContent = `${sentiment.positivePct}%`;
  }
  
  const quotesScroller = document.querySelector('.quotes-scroller');
  if (quotesScroller && Array.isArray(sentiment.quotes)) {
    quotesScroller.innerHTML = '';
    sentiment.quotes.forEach(q => {
      const qDiv = document.createElement('div');
      qDiv.className = `quote-card ${q.type || 'negative'}`;
      qDiv.innerHTML = `
        <p>"${q.text}"</p>
        <span>— ${q.source}</span>
      `;
      quotesScroller.appendChild(qDiv);
    });
  }
}

function renderProduct(prd, roadmap, gaps) {
  // PRD Core
  const prdBlocks = document.querySelectorAll('.prd-grid .prd-block');
  if (prdBlocks.length >= 2 && prd) {
    if (prd.architecture && Array.isArray(prd.architecture)) {
      const ul = prdBlocks[0].querySelector('ul');
      ul.innerHTML = '';
      prd.architecture.forEach(item => {
        const li = document.createElement('li');
        li.textContent = item;
        ul.appendChild(li);
      });
    }
    if (prd.successCriteria && Array.isArray(prd.successCriteria)) {
      const ul = prdBlocks[1].querySelector('ul');
      ul.innerHTML = '';
      prd.successCriteria.forEach(item => {
        const li = document.createElement('li');
        li.textContent = item;
        ul.appendChild(li);
      });
    }
  }

  // Roadmap Timeline
  const timeline = document.querySelector('.roadmap-timeline');
  if (timeline && Array.isArray(roadmap)) {
    timeline.innerHTML = '';
    roadmap.forEach(step => {
      const stepDiv = document.createElement('div');
      stepDiv.className = 'timeline-step';
      stepDiv.innerHTML = `
        <div class="step-num">${step.phase || '01'}</div>
        <div class="step-content">
          <h4>${step.title}</h4>
          <p>${step.details}</p>
        </div>
      `;
      timeline.appendChild(stepDiv);
    });
  }

  // Gaps & Solutions
  const gapsContainer = document.querySelector('.gaps-container');
  if (gapsContainer && Array.isArray(gaps)) {
    gapsContainer.innerHTML = '';
    gaps.forEach(g => {
      const gapDiv = document.createElement('div');
      gapDiv.className = 'gap-card';
      gapDiv.innerHTML = `
        <div class="gap-header">
          <span class="gap-icon">${g.icon || '⏱️'}</span>
          <h4>${g.title}</h4>
        </div>
        <p>${g.details}</p>
      `;
      gapsContainer.appendChild(gapDiv);
    });
  }
}

function renderOrchestration(fullReport, lastCompetitorName) {
  const reportTitle = document.querySelector('.report-header h2');
  if (reportTitle) {
    reportTitle.textContent = `${lastCompetitorName || 'Startup'}: Complete Validation Report`;
  }
  
  const reportSubtitle = document.querySelector('.report-header p');
  if (reportSubtitle) {
    const today = new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
    reportSubtitle.textContent = `Analyzed and generated by Autonomous Startup Validator on ${today}`;
  }
  
  const reportContent = document.getElementById('report-markdown-content');
  if (reportContent) {
    reportContent.innerHTML = parseMarkdownToHtml(fullReport);
  }
}

// Regex-based lightweight Markdown to HTML converter (with marked.js fallback)
function parseMarkdownToHtml(md) {
  if (typeof marked !== 'undefined' && marked.parse) {
    return marked.parse(md);
  }

  let html = md.replace(/\r\n/g, '\n');
  
  // Replace headers (###, ##, #)
  html = html.replace(/^### (.*$)/gim, '<h3>$1</h3>');
  html = html.replace(/^## (.*$)/gim, '<h2>$1</h2>');
  html = html.replace(/^# (.*$)/gim, '<h1>$1</h1>');
  
  // Replace bold (**text**)
  html = html.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
  
  // Replace blockquotes (> quote)
  html = html.replace(/^\> (.*$)/gim, '<blockquote>$1</blockquote>');
  
  // Replace horizontal rules (---)
  html = html.replace(/^---$/gim, '<hr>');

  // Format list items (simple list parser)
  const lines = html.split('\n');
  let inList = false;
  
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line.startsWith('* ') || line.startsWith('- ')) {
      const content = line.substring(2);
      if (!inList) {
        lines[i] = '<ul>\n<li>' + content + '</li>';
        inList = true;
      } else {
        lines[i] = '<li>' + content + '</li>';
      }
    } else {
      if (inList) {
        lines[i - 1] = lines[i - 1] + '\n</ul>';
        inList = false;
      }
    }
  }
  if (inList) {
    lines[lines.length - 1] = lines[lines.length - 1] + '\n</ul>';
  }
  html = lines.join('\n');

  // Simple Markdown Table parser
  const parsedLines = html.split('\n');
  let inTable = false;
  let tableRows = [];
  
  for (let i = 0; i < parsedLines.length; i++) {
    const line = parsedLines[i].trim();
    if (line.startsWith('|') && line.endsWith('|')) {
      if (line.includes(':---') || line.includes('---:')) {
        parsedLines[i] = '';
        continue;
      }
      const cols = line.split('|').slice(1, -1).map(c => c.trim());
      tableRows.push(cols);
      parsedLines[i] = '';
      if (!inTable) inTable = true;
    } else {
      if (inTable) {
        let tableHtml = '<table>\n';
        tableRows.forEach((row, rowIndex) => {
          tableHtml += '  <tr>\n';
          row.forEach(cell => {
            const tag = rowIndex === 0 ? 'th' : 'td';
            tableHtml += `    <${tag}>${cell}</${tag}>\n`;
          });
          tableHtml += '  </tr>\n';
        });
        tableHtml += '</table>';
        parsedLines[i - 1] = tableHtml;
        inTable = false;
        tableRows = [];
      }
    }
  }
  html = parsedLines.join('\n');

  // Wrap sections in paragraph tags
  html = html.split('\n\n').map(p => {
    p = p.trim();
    if (!p) return '';
    if (p.startsWith('<h') || p.startsWith('<ul') || p.startsWith('<li') || p.startsWith('<tab') || p.startsWith('<block') || p.startsWith('<hr')) {
      return p;
    }
    return `<p>${p}</p>`;
  }).join('\n');

  return html;
}

// Post helper for cleaner async requests
async function postAgentRequest(endpoint, body) {
  const response = await fetch(apiUrl(endpoint), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });

  const payload = await response.json();

  if (!response.ok) {
    const errorMessage = payload.error?.message || `HTTP ${response.status}`;
    throw new Error(errorMessage);
  }
  return payload;
}

let thinkingInterval = null;
const loggedThoughtsForAgent = new Set();
function startThinkingLoop(agentTag, thoughtsList) {
  if (thinkingInterval) clearInterval(thinkingInterval);
  loggedThoughtsForAgent.clear();
  if (!thoughtsList || thoughtsList.length === 0) return;

  let index = 0;
  const textEl = document.getElementById('thinking-step-text');
  if (textEl) {
    textEl.textContent = `${agentTag}: ${thoughtsList[0]}`;
  }

  // Log the first thought immediately
  addConsoleLog(`[${agentTag}] [THINKING] ${thoughtsList[0]}`);
  loggedThoughtsForAgent.add(thoughtsList[0]);
  index = 1;

  thinkingInterval = setInterval(() => {
    if (index >= thoughtsList.length) {
      index = 0;
    }
    const currentThought = thoughtsList[index];
    if (!loggedThoughtsForAgent.has(currentThought)) {
      addConsoleLog(`[${agentTag}] [THINKING] ${currentThought}`);
      loggedThoughtsForAgent.add(currentThought);
    }
    const textElUpdate = document.getElementById('thinking-step-text');
    if (textElUpdate) textElUpdate.textContent = `${agentTag}: ${currentThought}`;
    index++;
  }, 1600);
}

function stopThinkingLoop() {
  if (thinkingInterval) {
    clearInterval(thinkingInterval);
    thinkingInterval = null;
  }
}

// Run Sequential Multi-Agent Workflow
async function runValidationSimulation() {
  const idea = startupInput.value.trim();
  if (!idea) {
    showToast('Please enter a startup idea.', 'error');
    return;
  }

  if (!canRunValidation()) {
    const msg = ALLOW_USER_API_KEY
      ? 'OpenAI API key is required. Set it in Settings or configure OPENAI_API_KEY on the server.'
      : 'Server API key not configured. Set OPENAI_API_KEY in the server environment.';
    showToast(msg, 'error');
    if (ALLOW_USER_API_KEY && SHOW_SETTINGS) settingsDialog.showModal();
    return;
  }

  // Switch to dashboard tab to see real-time agent console logs
  switchTab('dashboard');

  const researchThoughts = [
    "Drafting search queries for competitors...",
    "Querying DuckDuckGo HTML search results...",
    "Analyzing competitor landing pages and metadata...",
    "Extracting system latencies and POS integration details...",
    "Formulating startup differentiator options..."
  ];

  const marketThoughts = [
    "Drafting search queries for industry size statistics...",
    "Ingesting Statista and industry report snippets...",
    "Calculating Total Addressable Market (TAM) math...",
    "Refining Serviceable Addressable Market (SAM) scopes...",
    "Projecting Serviceable Obtainable Market (SOM) contract captures..."
  ];

  const sentimentThoughts = [
    "Scouring Reddit threads and Twitter complaints...",
    "Inspecting G2 and Trustpilot rating profiles...",
    "Identifying common software friction points...",
    "Extracting positive customer testimonials...",
    "Synthesizing consumer review polarity indices..."
  ];

  const productThoughts = [
    "Ingesting gap mapping and market size variables...",
    "Designing API backend architecture constraints...",
    "Detailing voice brokerage and LLM pipeline specifications...",
    "Establishing KPI performance metrics and success standards...",
    "Scheduling MVP development roadmap milestones..."
  ];

  const orchestratorThoughts = [
    "Aggregating sub-agent details and matrices...",
    "Drafting detailed executive summaries...",
    "Writing long-form market size and sentiment segments...",
    "Structuring full PRD core documentation...",
    "Compiling final long-form Markdown validation report..."
  ];

  // Reset active history selection and bring all elements into empty state on dashboard
  state.activeHistoryId = null;
  renderHistory();
  initEmptyState();

  state.isAnalyzing = true;
  state.currentLogs = [];
  runBtn.disabled = true;
  runBtn.style.opacity = '0.6';
  
  // showReportBtn removed
  
  consoleLog.innerHTML = '';
  
  // Reset console loading status bar
  consoleLoadingStatus.classList.remove('hidden');
  consoleLoadingStatus.innerHTML = '<div class="spinner"></div><span id="thinking-step-text">Orchestrating...</span>';
  consoleStatus.style.display = 'inline-block';
  consoleStatus.textContent = 'Orchestrating...';

  addConsoleLog(`[ORCHESTRATOR] Initializing real-time validation node. Idea: "${idea}"`);
  addConsoleLog(`[ORCHESTRATOR] Target LLM: ${state.model}. Enforcing sequential multi-agent execution pipeline.`);

  // Accumulated data storage
  let competitors = null;
  let marketSize = null;
  let sentiment = null;
  let prd = null;
  let roadmap = null;
  let gaps = null;

  try {
    const payloadBase = { idea, model: state.model };
    if (ALLOW_USER_API_KEY && state.apiKey) payloadBase.apiKey = state.apiKey;

    // --- AGENT 1: RESEARCH ---
    consoleStatus.textContent = 'Agent 1: Competitors Research...';
    addConsoleLog(`[RESEARCH_AGENT] Ingested Target Idea: "${idea}"`);
    addConsoleLog(`[RESEARCH_AGENT] Querying live search index and scraping competitors...`);
    startThinkingLoop('RESEARCH_AGENT', researchThoughts);
    
    const researchResult = await postAgentRequest('/api/agents/research', payloadBase);
    stopThinkingLoop();
    competitors = researchResult.data.competitors;
    if (researchResult.toolLogs && Array.isArray(researchResult.toolLogs)) {
      researchResult.toolLogs.forEach(log => addConsoleLog(`[TOOL] ${log}`));
    }
    
    addConsoleLog(`[RESEARCH_AGENT] Analysis Complete. Competitors Identified: ${competitors.map(c => c.name).join(', ')}`);
    renderResearch(competitors);

    // --- AGENT 2: MARKET SIZING ---
    consoleStatus.textContent = 'Agent 2: Market Analysis...';
    addConsoleLog(`[MARKET_AGENT] Ingested Target Idea: "${idea}"`);
    addConsoleLog(`[MARKET_AGENT] Running TAM/SAM/SOM demographic sizing algorithms...`);
    startThinkingLoop('MARKET_AGENT', marketThoughts);

    const marketResult = await postAgentRequest('/api/agents/market', payloadBase);
    stopThinkingLoop();
    marketSize = marketResult.data.marketSize;
    if (marketResult.toolLogs && Array.isArray(marketResult.toolLogs)) {
      marketResult.toolLogs.forEach(log => addConsoleLog(`[TOOL] ${log}`));
    }

    addConsoleLog(`[MARKET_AGENT] Analysis Complete. Calculated TAM: ${marketSize.tam.value}, SAM: ${marketSize.sam.value}, SOM: ${marketSize.som.value}`);
    renderMarket(marketSize);

    // --- AGENT 3: CUSTOMER SENTIMENT ---
    consoleStatus.textContent = 'Agent 3: Sentiment Auditing...';
    addConsoleLog(`[ANALYTICS_AGENT] Ingested Competitors List: ${JSON.stringify(competitors.map(c => c.name))}`);
    addConsoleLog(`[ANALYTICS_AGENT] Processing consumer reviews, Reddit threads, and G2 ratings...`);
    startThinkingLoop('ANALYTICS_AGENT', sentimentThoughts);

    const sentimentResult = await postAgentRequest('/api/agents/sentiment', { ...payloadBase, competitors });
    stopThinkingLoop();
    sentiment = sentimentResult.data.sentiment;
    if (sentimentResult.toolLogs && Array.isArray(sentimentResult.toolLogs)) {
      sentimentResult.toolLogs.forEach(log => addConsoleLog(`[TOOL] ${log}`));
    }

    addConsoleLog(`[ANALYTICS_AGENT] Analysis Complete. Extracted Negative Sentiment: ${sentiment.negativePct}%, Positive: ${sentiment.positivePct}%`);
    renderSentiment(sentiment);

    // --- AGENT 4: PRODUCT DEVELOPMENT ---
    consoleStatus.textContent = 'Agent 4: Product Specifications...';
    addConsoleLog(`[PRODUCT_AGENT] Ingesting Gaps, Competitor Specs, and Market Sizing data...`);
    addConsoleLog(`[PRODUCT_AGENT] Drafting functional PRD architecture metrics & MVP roadmap...`);
    startThinkingLoop('PRODUCT_AGENT', productThoughts);

    const productResult = await postAgentRequest('/api/agents/product', { ...payloadBase, competitors, marketSize });
    stopThinkingLoop();
    prd = productResult.data.prd;
    roadmap = productResult.data.roadmap;
    gaps = productResult.data.gaps;
    if (productResult.toolLogs && Array.isArray(productResult.toolLogs)) {
      productResult.toolLogs.forEach(log => addConsoleLog(`[TOOL] ${log}`));
    }

    addConsoleLog(`[PRODUCT_AGENT] Analysis Complete. PRD architecture constraints established. 3 roadmap phases generated.`);
    renderProduct(prd, roadmap, gaps);

    // --- AGENT 5: ORCHESTRATION / EDITOR ---
    consoleStatus.textContent = 'Agent 5: Report Synthesis...';
    addConsoleLog(`[ORCHESTRATOR] Ingesting accumulated results from Research, Market, Analytics, and Product sub-agents...`);
    addConsoleLog(`[ORCHESTRATOR] Generating consolidated long-form (800-1200 words) Markdown validation report...`);
    startThinkingLoop('ORCHESTRATOR', orchestratorThoughts);

    const finalResult = await postAgentRequest('/api/agents/orchestrate', {
      ...payloadBase,
      competitors,
      marketSize,
      sentiment,
      prd,
      roadmap,
      gaps
    });
    stopThinkingLoop();
    
    if (finalResult.toolLogs && Array.isArray(finalResult.toolLogs)) {
      finalResult.toolLogs.forEach(log => addConsoleLog(`[TOOL] ${log}`));
    }

    addConsoleLog(`[ORCHESTRATOR] Final Report compilation complete. Formatting document styles.`);
    renderOrchestration(finalResult.data.fullReport, competitors[competitors.length - 1]?.name);
    
    consoleStatus.textContent = 'Analysis Complete';
    showSuccessStatus();
    showToast('Validation Complete!', 'success');

    // Add validation run to history!
    addHistoryItem(idea, {
      competitors,
      marketSize,
      sentiment,
      prd,
      roadmap,
      gaps,
      report: finalResult.data.fullReport
    });

    // showReportBtn removed

  } catch (err) {
    stopThinkingLoop();
    consoleStatus.textContent = 'Error Occurred';
    addConsoleLog(`[ERROR] Workflow failed: ${err.message}`);
    addConsoleLog("[SYSTEM] Validation halted. Check your OpenAI API Key, credits, and model permissions.");
    consoleLoadingStatus.innerHTML = '<span style="color: var(--accent-danger); font-weight: bold; margin-right: 8px;">✗</span> <span style="font-weight: 500;">Validation Failed</span>';
    showToast(`Validation Failed: ${err.message}`, 'error');
  } finally {
    state.isAnalyzing = false;
    runBtn.disabled = false;
    runBtn.style.opacity = '1';
  }
}

// Bind click event to Run Validation button
runBtn.addEventListener('click', () => {
  if (state.isAnalyzing) return;
  runValidationSimulation();
});

// Bind keydown event to startup input to run validation on pressing Enter
startupInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    if (state.isAnalyzing) return;
    runValidationSimulation();
  }
});

// Initialize clean empty placeholders on load
document.addEventListener('DOMContentLoaded', () => {
  applyFeatureFlags();
  initEmptyState();
  fetchServerConfig();
  fetchHistory();
  setupNavigation();
  setupDownloads();
});

function initEmptyState() {
  // 1. Market Sizing SVG & Legend placeholders
  const labelTam = document.querySelector('.label-tam');
  const labelSam = document.querySelector('.label-sam');
  const labelSom = document.querySelector('.label-som');
  if (labelTam) labelTam.textContent = 'TAM';
  if (labelSam) labelSam.textContent = 'SAM';
  if (labelSom) labelSom.textContent = 'SOM';

  const circleTam = document.querySelector('.circle-tam');
  const circleSam = document.querySelector('.circle-sam');
  const circleSom = document.querySelector('.circle-som');
  if (circleTam) circleTam.setAttribute('r', '0');
  if (circleSam) circleSam.setAttribute('r', '0');
  if (circleSom) circleSom.setAttribute('r', '0');

  const legendInfoBlocks = document.querySelectorAll('.market-legend .legend-info');
  legendInfoBlocks.forEach(block => {
    block.querySelector('h4').textContent = 'Pending Analysis';
    block.querySelector('p').textContent = 'Calculated after validation runs.';
  });

  // 2. Competitors Comparison Table
  const tableBody = document.querySelector('.comparison-table tbody');
  if (tableBody) {
    tableBody.innerHTML = `
      <tr>
        <td colspan="5" style="text-align: center; color: var(--text-muted); padding: 30px;">
          Awaiting startup validation run...
        </td>
      </tr>
    `;
  }

  // 3. Sentiment & Pain Points
  const sentimentMetrics = document.querySelectorAll('.sentiment-metrics .metric-value');
  sentimentMetrics.forEach(metric => metric.textContent = '--%');
  
  const quotesScroller = document.querySelector('.quotes-scroller');
  if (quotesScroller) {
    quotesScroller.innerHTML = `
      <div style="text-align: center; color: var(--text-muted); padding: 30px; font-size: 0.8rem;">
        No review sentiments extracted yet.
      </div>
    `;
  }

  // 4. Gaps & Solutions
  const gapsContainer = document.querySelector('.gaps-container');
  if (gapsContainer) {
    gapsContainer.innerHTML = `
      <div style="text-align: center; color: var(--text-muted); padding: 30px; font-size: 0.8rem;">
        Gaps analysis will be generated here.
      </div>
    `;
  }

  // 5. PRD Preview
  const prdBlocks = document.querySelectorAll('.prd-grid .prd-block');
  prdBlocks.forEach(block => {
    const ul = block.querySelector('ul');
    if (ul) {
      ul.innerHTML = '<li style="color: var(--text-muted); list-style: none; padding-left: 0;">Awaiting specifications...</li>';
    }
  });

  // 6. MVP Roadmap Timeline
  const timeline = document.querySelector('.roadmap-timeline');
  if (timeline) {
    timeline.innerHTML = `
      <div style="text-align: center; color: var(--text-muted); padding: 30px; font-size: 0.8rem;">
        Roadmap milestones will be generated here.
      </div>
    `;
  }

  // 7. Full Detailed Report Placeholder
  const reportTitle = document.querySelector('.report-header h2');
  if (reportTitle) {
    reportTitle.textContent = 'Awaiting Validation Report';
  }
  
  const reportContent = document.getElementById('report-markdown-content');
  if (reportContent) {
    reportContent.innerHTML = `
      <div class="empty-report-state" style="text-align: center; padding: 60px 20px; color: var(--text-secondary);">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" style="width: 64px; height: 64px; margin-bottom: 20px; color: var(--text-muted); display: inline-block;">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
          <polyline points="14 2 14 8 20 8"></polyline>
        </svg>
        <h3 style="font-family: var(--font-display); font-size: 1.25rem; font-weight: 600; margin-bottom: 8px;">No Report Generated</h3>
        <p style="font-size: 0.875rem; color: var(--text-muted); max-width: 360px; margin: 0 auto;">
          Enter a startup idea in the search bar above and click "Run Validation" to trigger the autonomous analysis.
        </p>
      </div>
    `;
  }
}

// Navigation & Tab setup
function setupNavigation() {
  const mobileMenuBtn = document.getElementById('mobile-menu-btn');
  const sidebarOverlay = document.getElementById('sidebar-overlay');
  const appContainer = document.querySelector('.app-container');

  // Hamburger drawer menu toggles on mobile viewports
  if (mobileMenuBtn && sidebarOverlay && appContainer) {
    mobileMenuBtn.addEventListener('click', () => {
      appContainer.classList.toggle('sidebar-open');
      sidebarOverlay.classList.toggle('hidden');
    });

    sidebarOverlay.addEventListener('click', () => {
      appContainer.classList.remove('sidebar-open');
      sidebarOverlay.classList.add('hidden');
    });
  }
}

// Download Dropdown setup
function setupDownloads() {
  const downloadBtn = document.getElementById('download-btn');
  const dropdownMenu = document.getElementById('download-dropdown-menu');
  const downloadPdfOpt = document.getElementById('download-pdf-opt');
  const downloadTxtOpt = document.getElementById('download-txt-opt');

  if (downloadBtn && dropdownMenu) {
    downloadBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      dropdownMenu.classList.toggle('hidden');
    });
  }

  if (downloadPdfOpt) {
    downloadPdfOpt.addEventListener('click', () => {
      if (dropdownMenu) dropdownMenu.classList.add('hidden');
      downloadPdf();
    });
  }

  if (downloadTxtOpt) {
    downloadTxtOpt.addEventListener('click', () => {
      if (dropdownMenu) dropdownMenu.classList.add('hidden');
      downloadTxt();
    });
  }

  // Close the dropdown when clicking outside
  document.addEventListener('click', (e) => {
    if (dropdownMenu && !dropdownMenu.classList.contains('hidden')) {
      const container = document.getElementById('download-dropdown-container');
      if (container && !container.contains(e.target)) {
        dropdownMenu.classList.add('hidden');
      }
    }
  });
}

// Get the active history item containing the report
function getActiveReport() {
  if (!state.activeHistoryId) return null;
  return state.history.find(h => h.id === state.activeHistoryId);
}

// Download report as .txt file
function downloadTxt() {
  const activeReport = getActiveReport();
  if (!activeReport) {
    showToast('No validation report available to download.', 'warning');
    return;
  }
  
  const text = activeReport.report;
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  
  const safeIdea = activeReport.idea.toLowerCase().replace(/[^a-z0-9]+/g, '_');
  a.download = `${safeIdea}_validation_report.txt`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast('TXT report downloaded successfully.', 'success');
}

// Download report as PDF via native browser print window
function downloadPdf() {
  const activeReport = getActiveReport();
  if (!activeReport) {
    showToast('No validation report available to download.', 'warning');
    return;
  }
  
  const reportHtml = parseMarkdownToHtml(activeReport.report);
  const printWindow = window.open('', '_blank', 'width=850,height=700');
  
  if (!printWindow) {
    showToast('Popup blocked! Please allow popups to export PDF.', 'error');
    return;
  }
  
  const safeTitle = activeReport.idea.replace(/["']/g, '');
  
  printWindow.document.write(`
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <title>\${safeTitle} - Validation Report</title>
      <style>
        body {
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
          color: #1c1c1e;
          background-color: #ffffff;
          padding: 40px;
          line-height: 1.6;
        }
        .header {
          border-bottom: 2px solid #0071e3;
          padding-bottom: 18px;
          margin-bottom: 28px;
        }
        .header h1 {
          font-size: 26px;
          margin: 0 0 8px 0;
          color: #000000;
        }
        .header p {
          color: #86868b;
          font-size: 14px;
          margin: 0;
        }
        h1, h2, h3, h4 {
          font-weight: 600;
          color: #000000;
          margin-top: 24px;
          margin-bottom: 12px;
        }
        h1 {
          font-size: 20px;
          border-bottom: 1px solid #e5e5ea;
          padding-bottom: 6px;
        }
        h2 { font-size: 17px; }
        h3 { font-size: 15px; }
        p { margin-bottom: 14px; font-size: 14px; }
        ul, ol { margin-bottom: 16px; padding-left: 20px; font-size: 14px; }
        li { margin-bottom: 6px; }
        table {
          width: 100%;
          border-collapse: collapse;
          margin: 20px 0;
          font-size: 13px;
        }
        th, td {
          padding: 8px 10px;
          border: 1px solid #d1d1d6;
          text-align: left;
        }
        th {
          background-color: #f2f2f7;
          font-weight: 600;
        }
        blockquote {
          border-left: 3.5px solid #0071e3;
          background-color: #f2f2f7;
          padding: 10px 14px;
          margin: 16px 0;
          font-style: italic;
        }
        pre {
          background-color: #f2f2f7;
          border: 1px solid #d1d1d6;
          border-radius: 6px;
          padding: 10px;
          overflow-x: auto;
          font-family: monospace;
          font-size: 12px;
          margin: 16px 0;
        }
        @media print {
          body { padding: 0; }
          @page { margin: 1.5cm; }
        }
      </style>
    </head>
    <body>
      <div class="header">
        <h1>validatorAgent Startup Validation Report</h1>
        <p><strong>Target Idea:</strong> "\${activeReport.idea}"</p>
        <p><strong>Date Generated:</strong> \${new Date(activeReport.timestamp).toLocaleString()}</p>
      </div>
      <div>
        \${reportHtml}
      </div>
      <script>
        window.onload = function() {
          window.print();
          setTimeout(function() { window.close(); }, 500);
        };
      </script>
    </body>
    </html>
  `);
  printWindow.document.close();
}
