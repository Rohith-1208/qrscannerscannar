// ==============================================================================
// Admin Common JS (Authentication Guard, Subdirectory Base Path & Sidebar)
// ==============================================================================

// Dynamic Base Path resolution for root or subdirectory deployment (e.g. /service-engineer)
function getAppBasePath() {
  const p = window.location.pathname;
  const match = p.match(/^(\/(?:service-engineer|service_engineer)(?:\/college_maintenance_backend)?)/i);
  if (match) return match[1];

  const generic = p.match(/^(\/[^\/]+)\/(admin|api|public|college_maintenance_backend)/i);
  if (generic && !['/admin', '/api', '/public', '/assets', '/js'].includes(generic[1].toLowerCase())) {
    return generic[1];
  }
  return '';
}

window.APP_BASE_PATH = window.APP_BASE_PATH !== undefined ? window.APP_BASE_PATH : getAppBasePath();
var APP_BASE_PATH = window.APP_BASE_PATH;

var adminToken = localStorage.getItem('admin_token');
var adminUserRaw = localStorage.getItem('admin_user');

if (!adminToken) {
  window.location.href = `${APP_BASE_PATH}/admin/login`;
}

var adminUser = adminUserRaw ? JSON.parse(adminUserRaw) : { name: 'Administrator', email: 'admin@college.edu' };

// Authenticated fetch wrapper (Automatically prepends APP_BASE_PATH)
async function authFetch(url, options = {}) {
  let fullUrl = url;
  var basePath = window.APP_BASE_PATH || (typeof getAppBasePath === 'function' ? getAppBasePath() : '');
  if (basePath && fullUrl.startsWith('/') && !fullUrl.startsWith(basePath)) {
    fullUrl = basePath + fullUrl;
  }

  var token = localStorage.getItem('admin_token');
  options.headers = options.headers || {};
  if (token) {
    options.headers['Authorization'] = `Bearer ${token}`;
  }
  if (!options.headers['Content-Type'] && !(options.body instanceof FormData)) {
    options.headers['Content-Type'] = 'application/json';
  }

  try {
    const res = await fetch(fullUrl, options);
    if (res.status === 401 || res.status === 403) {
      localStorage.removeItem('admin_token');
      localStorage.removeItem('admin_user');
      window.location.href = `${basePath}/admin/login`;
      return null;
    }
    const text = await res.text();
    try {
      return JSON.parse(text);
    } catch (e) {
      console.error('API response is not valid JSON from ' + fullUrl + ':', text);
      return { success: false, error: 'Invalid server response: ' + res.status };
    }
  } catch (netErr) {
    console.error('Network error during authFetch to ' + fullUrl + ':', netErr);
    return { success: false, error: 'Network error reaching server' };
  }
}

// Render dynamic sidebar
function renderSidebar(activePage) {
  const sidebarContainer = document.getElementById('sidebarContainer');
  if (!sidebarContainer) return;

  sidebarContainer.innerHTML = `
    <aside class="sidebar">
      <div class="sidebar-header">
        <div class="logo-badge">QM</div>
        <div>
          <h2>College SysMaint</h2>
          <p>Node.js Express & MySQL</p>
        </div>
      </div>

      <nav class="sidebar-nav">
        <a href="${APP_BASE_PATH}/admin/dashboard" class="nav-link ${activePage === 'dashboard' ? 'active' : ''}">
          <svg class="nav-icon" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6"/>
          </svg>
          Dashboard
        </a>

        <a href="${APP_BASE_PATH}/admin/systems" class="nav-link ${activePage === 'systems' ? 'active' : ''}">
          <svg class="nav-icon" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"/>
          </svg>
          Equipment & QR
        </a>

        <a href="${APP_BASE_PATH}/admin/agents" class="nav-link ${activePage === 'agents' ? 'active' : ''}">
          <svg class="nav-icon" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z"/>
          </svg>
          Service Agents
        </a>

        <a href="${APP_BASE_PATH}/admin/reports" class="nav-link ${activePage === 'reports' ? 'active' : ''}">
          <svg class="nav-icon" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/>
          </svg>
          Maintenance Reports
        </a>

        <a href="${APP_BASE_PATH}/admin/checklists" class="nav-link ${activePage === 'checklists' ? 'active' : ''}">
          <svg class="nav-icon" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4"/>
          </svg>
          Inspection Checklists
        </a>
      </nav>

      <div class="sidebar-footer">
        <div class="admin-info">
          <h4>${adminUser.name}</h4>
          <p>${adminUser.email}</p>
        </div>
        <button onclick="handleLogout()" class="btn-logout">Logout</button>
      </div>
    </aside>
  `;
}

async function handleLogout() {
  try {
    await authFetch('/api/auth/logout', { method: 'POST' });
  } catch (_) {}
  localStorage.removeItem('admin_token');
  localStorage.removeItem('admin_user');
  window.location.href = `${APP_BASE_PATH}/admin/login`;
}

function openModal(modalId) {
  const el = document.getElementById(modalId);
  if (el) el.classList.add('active');
}

function closeModal(modalId) {
  const el = document.getElementById(modalId);
  if (el) el.classList.remove('active');
}

function renderQRCodeOnCanvas(containerId, payloadString) {
  const container = document.getElementById(containerId);
  if (!container) return;
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(payloadString)}`;
  container.innerHTML = `<img src="${qrUrl}" alt="QR Code" style="width: 220px; height: 220px; border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px; background: #fff;">`;
}

// Expose globally on window
window.getAppBasePath = getAppBasePath;
window.authFetch = authFetch;
window.renderSidebar = renderSidebar;
window.handleLogout = handleLogout;
window.openModal = openModal;
window.closeModal = closeModal;
window.renderQRCodeOnCanvas = renderQRCodeOnCanvas;
