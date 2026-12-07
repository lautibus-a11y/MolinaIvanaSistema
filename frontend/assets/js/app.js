import { hydrateBootstrap } from './core/api.js';
import { getLastSyncAt } from './core/localStore.js';
import { can, store } from './core/store.js';
import { esc } from './utils/format.js';
import { icons } from './utils/icons.js';

import { renderDashboard } from './modules/dashboard/index.js';
import { renderProperties } from './modules/properties/index.js';
import { renderClients } from './modules/clients/index.js';
import { renderInterested } from './modules/interested/index.js';
import { renderOperations } from './modules/operations/index.js';
import { renderCalendar } from './modules/calendar/index.js';
import { renderTasks } from './modules/tasks/index.js';
import { renderFinances } from './modules/finances/index.js';
import { renderDocuments } from './modules/documents/index.js';
import { renderReports } from './modules/reports/index.js';
import { renderSettings } from './modules/settings/index.js';

const NAV_GROUPS = [
  {
    label: 'Inicio',
    items: [{ id: 'dashboard', label: 'Dashboard', icon: 'dashboard', perm: 'dashboard:read' }],
  },
  {
    label: 'Comercial',
    items: [
      { id: 'properties', label: 'Propiedades', icon: 'properties', perm: 'properties:read' },
      { id: 'clients', label: 'Clientes', icon: 'clients', perm: 'clients:read' },
      { id: 'interested', label: 'Interesados', icon: 'interested', perm: 'interested:read' },
      { id: 'operations', label: 'Operaciones', icon: 'operations', perm: 'operations:read' },
    ],
  },
  {
    label: 'Organización',
    items: [
      { id: 'calendar', label: 'Calendario', icon: 'calendar', perm: 'visits:read' },
      { id: 'visits', label: 'Visitas', icon: 'visits', perm: 'visits:read' },
      { id: 'tasks', label: 'Tareas', icon: 'tasks', perm: 'tasks:read' },
    ],
  },
  {
    label: 'Administración',
    items: [
      { id: 'finances', label: 'Finanzas', icon: 'finances', perm: 'finances:read' },
      { id: 'documents', label: 'Documentación', icon: 'documents', perm: 'documents:read' },
      { id: 'reports', label: 'Reportes', icon: 'reports', perm: 'reports:read' },
    ],
  },
  {
    label: 'Configuración',
    items: [
      { id: 'users', label: 'Usuarios', icon: 'users', perm: 'users:read' },
      { id: 'permissions', label: 'Permisos', icon: 'shield', perm: 'settings:read' },
      { id: 'settings', label: 'Ajustes', icon: 'settings', perm: 'settings:read' },
    ],
  },
];

const ROUTE_TITLES = {
  dashboard: 'Dashboard',
  properties: 'Propiedades',
  clients: 'Clientes',
  interested: 'Interesados',
  operations: 'Operaciones',
  calendar: 'Calendario',
  visits: 'Visitas',
  tasks: 'Tareas',
  finances: 'Finanzas',
  documents: 'Documentación',
  reports: 'Reportes',
  users: 'Usuarios',
  permissions: 'Permisos',
  settings: 'Ajustes',
};

const appRoot = document.getElementById('app');

async function bootstrap() {
  try {
    const data = await hydrateBootstrap();
    const status = data.auth || {};
    store.agency = status.agency || store.agency;
    store.user = status.user;
    store.permissions = status.permissions || ['*'];
    renderShell();
    await navigate();

    // Sincronización silenciosa en segundo plano al volver a la pestaña tras >30s
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && Date.now() - getLastSyncAt() > 30_000) {
        hydrateBootstrap()
          .then((fresh) => {
            if (fresh?.auth?.agency) store.agency = fresh.auth.agency;
          })
          .catch(() => {});
      }
    });
  } catch (err) {
    appRoot.innerHTML = `
      <div class="auth-screen">
        <div class="auth-card">
          <div class="auth-logo">!</div>
          <h1>No se pudo conectar con la API</h1>
          <p class="text-sm text-muted mt-2">${esc(err.message)}</p>
          <p class="text-xs text-muted mt-4">Verificá que el Cloudflare Worker esté ejecutándose correctamente.</p>
          <button class="btn btn-primary w-full mt-4" onclick="location.reload()">Reintentar</button>
        </div>
      </div>
    `;
  }
}

function getInitials(name = '') {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('') || 'US';
}

function renderShell() {
  const navHtml = NAV_GROUPS.map((group) => {
    const visible = group.items.filter((i) => can(i.perm));
    if (!visible.length) return '';
    return `
      <div class="nav-group">
        <div class="nav-group-label">${esc(group.label)}</div>
        ${visible
          .map(
            (i) => `
              <a class="nav-item" href="#/${i.id}" data-nav="${i.id}">
                ${icons[i.icon]}
                <span>${esc(i.label)}</span>
              </a>
            `
          )
          .join('')}
      </div>
    `;
  }).join('');

  appRoot.innerHTML = `
    <div class="app-shell">
      <div class="sidebar-backdrop" id="sidebar-backdrop"></div>
      <aside class="sidebar" id="sidebar">
        <div class="sidebar-brand">
          <div class="brand-mark">IN</div>
          <div class="brand-info">
            <div class="brand-name truncate">${esc(store.agency?.name || 'Inmobiliaria')}</div>
            <div class="brand-sub">Gestión Integral</div>
          </div>
          <button class="sidebar-close" id="sidebar-close" type="button" aria-label="Cerrar menú">${icons.close}</button>
        </div>
        <nav class="sidebar-nav">${navHtml}</nav>
        <div class="sidebar-footer">
          <div class="truncate">${esc(store.user?.email || '')}</div>
        </div>
      </aside>

      <div class="main-wrapper">
        <header class="topbar">
          <div class="topbar-left">
            <button class="menu-toggle" id="menu-toggle" aria-label="Abrir menú">${icons.menu}</button>
            <span class="topbar-title" id="topbar-title">Dashboard</span>
          </div>
          <div class="topbar-right">
            <div class="user-pill">
              <div class="user-avatar">${esc(getInitials(store.user?.fullName))}</div>
              <div class="user-meta">
                <div class="user-name">${esc(store.user?.fullName)}</div>
                <div class="user-role">${esc(store.user?.role)}</div>
              </div>
            </div>
          </div>
        </header>

        <main class="page-content" id="page-content"></main>
      </div>
    </div>
  `;

  const sidebar = document.getElementById('sidebar');
  const backdrop = document.getElementById('sidebar-backdrop');
  const closeMenu = () => {
    sidebar.classList.remove('open');
    backdrop.classList.remove('open');
    document.body.style.overflow = '';
  };

  document.getElementById('menu-toggle').addEventListener('click', () => {
    const isOpen = sidebar.classList.toggle('open');
    backdrop.classList.toggle('open', isOpen);
    document.body.style.overflow = isOpen ? 'hidden' : '';
  });
  document.getElementById('sidebar-close')?.addEventListener('click', closeMenu);
  backdrop.addEventListener('click', closeMenu);
  sidebar.querySelectorAll('.nav-item').forEach((a) => a.addEventListener('click', closeMenu));
}

async function navigate() {
  if (!store.user) return;
  const raw = (window.location.hash || '#/dashboard').replace(/^#\/?/, '');
  const [route, param] = raw.split('/');
  const activeRoute = route || 'dashboard';

  document.querySelectorAll('.nav-item').forEach((el) => {
    el.classList.toggle('active', el.dataset.nav === activeRoute);
  });

  const titleEl = document.getElementById('topbar-title');
  if (titleEl) titleEl.textContent = ROUTE_TITLES[activeRoute] || 'Gestión Inmobiliaria';

  const content = document.getElementById('page-content');
  if (!content) return;

  try {
    switch (activeRoute) {
      case 'dashboard':
        await renderDashboard(content);
        break;
      case 'properties':
        await renderProperties(content, param || null);
        break;
      case 'clients':
        await renderClients(content);
        break;
      case 'interested':
        await renderInterested(content);
        break;
      case 'operations':
        await renderOperations(content);
        break;
      case 'calendar':
        await renderCalendar(content, false);
        break;
      case 'visits':
        await renderCalendar(content, true);
        break;
      case 'tasks':
        await renderTasks(content);
        break;
      case 'finances':
        await renderFinances(content);
        break;
      case 'documents':
        await renderDocuments(content);
        break;
      case 'reports':
        await renderReports(content);
        break;
      case 'users':
        await renderSettings(content, 'users');
        break;
      case 'permissions':
        await renderSettings(content, 'permissions');
        break;
      case 'settings':
        await renderSettings(content, 'agency');
        break;
      default:
        await renderDashboard(content);
    }
  } catch (err) {
    content.innerHTML = `
      <div class="card card-body">
        <h2>Ocurrió un error al cargar el módulo</h2>
        <p class="text-sm text-muted mt-2">${esc(err.message)}</p>
      </div>
    `;
  }
}

window.addEventListener('hashchange', navigate);
bootstrap();

