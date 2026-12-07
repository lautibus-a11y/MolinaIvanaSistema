import { api, setCsrfToken } from '../../core/api.js';
import { store } from '../../core/store.js';
import { esc } from '../../utils/format.js';
import { showToast } from '../../components/ui.js';

export function renderAuthScreen(root, onAuthenticated) {
  const isSetup = store.needsSetup;

  root.innerHTML = `
    <div class="auth-screen">
      <div class="auth-card">
        <div class="auth-header">
          <div class="auth-logo">IN</div>
          <h1>${isSetup ? 'Configuración inicial' : esc(store.agency?.name || 'Gestión Inmobiliaria')}</h1>
          <p>${
            isSetup
              ? 'Creá la cuenta del administrador principal para inicializar el sistema.'
              : 'Ingresá tus credenciales para acceder al panel administrativo.'
          }</p>
        </div>
        <form id="auth-form" class="flex" style="flex-direction:column; gap:14px;">
          ${
            isSetup
              ? `
                <div class="form-group">
                  <label class="form-label" for="agencyName">Nombre de la inmobiliaria</label>
                  <input class="form-input" id="agencyName" name="agencyName" required placeholder="Ej. Inmobiliaria Central" />
                </div>
                <div class="form-group">
                  <label class="form-label" for="fullName">Nombre y apellido del administrador</label>
                  <input class="form-input" id="fullName" name="fullName" required placeholder="Ej. Laura Méndez" />
                </div>
              `
              : ''
          }
          <div class="form-group">
            <label class="form-label" for="email">Correo electrónico</label>
            <input class="form-input" id="email" name="email" type="email" required autocomplete="email" placeholder="nombre@inmobiliaria.com" />
          </div>
          <div class="form-group">
            <label class="form-label" for="password">Contraseña</label>
            <input class="form-input" id="password" name="password" type="password" required minlength="${isSetup ? 8 : 1}" autocomplete="${isSetup ? 'new-password' : 'current-password'}" placeholder="${isSetup ? 'Mínimo 8 caracteres' : '••••••••'}" />
          </div>
          <div id="auth-error" class="form-error"></div>
          <button type="submit" class="btn btn-primary w-full" style="height:40px; margin-top:4px;">
            ${isSetup ? 'Inicializar sistema' : 'Iniciar sesión'}
          </button>
        </form>
      </div>
    </div>
  `;

  const form = root.querySelector('#auth-form');
  const errEl = root.querySelector('#auth-error');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errEl.textContent = '';
    const fd = new FormData(form);
    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;

    try {
      const endpoint = isSetup ? '/api/auth/setup' : '/api/auth/login';
      const payload = Object.fromEntries(fd.entries());
      const res = await api.post(endpoint, payload);
      store.user = res.user;
      store.permissions = res.permissions || [];
      store.needsSetup = false;
      setCsrfToken(res.csrfToken);
      showToast(isSetup ? 'Sistema inicializado correctamente' : `Bienvenido, ${res.user.fullName}`);
      await onAuthenticated();
    } catch (err) {
      errEl.textContent = err.message || 'No se pudo autenticar';
      btn.disabled = false;
    }
  });
}

