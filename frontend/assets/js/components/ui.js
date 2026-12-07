import { esc } from '../utils/format.js';
import { icons } from '../utils/icons.js';

/**
 * Toast notifications
 */
export function showToast(message, type = 'success') {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.textContent = message;
  root.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 3600);
}

/**
 * Modal reutilizable
 */
export function openModal({ title, bodyHtml, footerHtml = '', size = '', onMount = null }) {
  const root = document.getElementById('modal-root');
  if (!root) return null;

  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `
    <div class="modal-dialog ${size}" role="dialog" aria-modal="true">
      <div class="modal-header">
        <h2 class="modal-title">${esc(title)}</h2>
        <button type="button" class="btn btn-ghost btn-icon" data-close-modal aria-label="Cerrar">
          ${icons.close}
        </button>
      </div>
      <div class="modal-body">${bodyHtml}</div>
      ${footerHtml ? `<div class="modal-footer">${footerHtml}</div>` : ''}
    </div>
  `;

  const close = () => {
    overlay.remove();
    document.removeEventListener('keydown', onEsc);
  };

  const onEsc = (e) => {
    if (e.key === 'Escape') close();
  };

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay || e.target.closest('[data-close-modal]')) {
      close();
    }
  });
  document.addEventListener('keydown', onEsc);

  root.appendChild(overlay);

  // Protección global contra doble clic y estado "Guardando..." en cualquier formulario de modal
  overlay.querySelectorAll('form').forEach((form) => {
    const submitBtn =
      overlay.querySelector(`button[type="submit"][form="${form.id}"]`) ||
      form.querySelector('button[type="submit"]');
    const originalText = submitBtn ? submitBtn.textContent : '';

    const unlock = () => {
      form.dataset.submitting = '';
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = originalText;
      }
    };

    // Si aparece un error de validación en .form-error, rehabilitar el botón automáticamente
    const errEl = form.querySelector('.form-error');
    if (errEl) {
      const obs = new MutationObserver(() => {
        if (errEl.textContent.trim()) unlock();
      });
      obs.observe(errEl, { childList: true, characterData: true, subtree: true });
    }

    form.addEventListener(
      'submit',
      (e) => {
        if (form.dataset.submitting === '1') {
          e.preventDefault();
          e.stopImmediatePropagation();
          return;
        }
        form.dataset.submitting = '1';
        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.textContent = 'Guardando...';
        }
      },
      true
    );
  });

  if (onMount) onMount(overlay, close);
  return { overlay, close };
}

/**
 * Confirmación de acciones destructivas
 */
export function confirmAction({ title, message, confirmLabel = 'Confirmar', danger = true }) {
  return new Promise((resolve) => {
    openModal({
      title,
      size: 'modal-sm',
      bodyHtml: `<p class="text-secondary">${esc(message)}</p>`,
      footerHtml: `
        <button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button>
        <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-confirm-yes>${esc(confirmLabel)}</button>
      `,
      onMount: (overlay, close) => {
        let resolved = false;
        overlay.querySelector('[data-confirm-yes]')?.addEventListener('click', () => {
          resolved = true;
          close();
          resolve(true);
        });
        overlay.addEventListener('click', (e) => {
          if (!resolved && (e.target === overlay || e.target.closest('[data-close-modal]'))) {
            resolved = true;
            resolve(false);
          }
        });
      },
    });
  });
}

/**
 * Badges de estado
 */
const STATUS_TONES = {
  disponible: 'success',
  activo: 'success',
  concretada: 'success',
  realizada: 'success',
  completada: 'success',
  confirmado: 'success',
  ingreso: 'success',
  reservada: 'warning',
  en_negociacion: 'warning',
  oferta_presentada: 'warning',
  en_seguimiento: 'warning',
  en_progreso: 'warning',
  reprogramada: 'warning',
  alta: 'warning',
  pendiente: 'neutral',
  programada: 'neutral',
  nuevo_contacto: 'neutral',
  contactado: 'neutral',
  visita_realizada: 'neutral',
  borrador: 'neutral',
  media: 'neutral',
  baja: 'neutral',
  vendida: 'dark',
  alquilada: 'dark',
  convertido: 'dark',
  cancelada: 'danger',
  descartado: 'danger',
  retirada: 'danger',
  suspendida: 'danger',
  anulado: 'danger',
  egreso: 'danger',
  urgente: 'danger',
};

export function statusBadge(status, labelMap = null) {
  const tone = STATUS_TONES[status] || 'neutral';
  const label = (labelMap && labelMap[status]) || String(status || '').replace(/_/g, ' ');
  return `<span class="badge badge-${tone}">${esc(label)}</span>`;
}

/**
 * Estado vacío reutilizable
 */
export function emptyState({ title, description, actionHtml = '' }) {
  return `
    <div class="empty-state">
      <div class="text-muted">${icons.properties}</div>
      <h3>${esc(title)}</h3>
      <p>${esc(description)}</p>
      ${actionHtml}
    </div>
  `;
}

/**
 * Skeleton loader
 */
export function skeletonCards(count = 4) {
  return `<div class="property-grid">${Array.from({ length: count })
    .map(() => `<div class="skeleton" style="height: 310px;"></div>`)
    .join('')}</div>`;
}

