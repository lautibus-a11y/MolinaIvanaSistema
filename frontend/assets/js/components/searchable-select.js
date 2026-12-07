import { esc } from '../utils/format.js';
import { icons } from '../utils/icons.js';

/**
 * Combobox buscable reutilizable para Clientes y Propiedades (con soporte opcional de thumbnail).
 * Mantiene un <input type="hidden" name="..."> para integrarse de forma transparente con FormData.
 */
export function mountSearchableSelect(
  container,
  {
    name,
    items = [],
    value = '',
    placeholder = 'Escribí para buscar...',
    required = false,
    showThumbnail = false,
    onChange = null,
  }
) {
  let currentItems = [...items];
  let selectedId = value || '';

  container.innerHTML = `
    <div class="combo-wrap">
      <input type="hidden" name="${esc(name)}" value="${esc(selectedId)}" />
      <div class="combo-input-row">
        <input type="text" class="form-input combo-search" autocomplete="off" placeholder="${esc(placeholder)}" ${required ? 'data-combo-required="1"' : ''} />
        <button type="button" class="combo-clear" title="Limpiar selección" style="display:none;">${icons.close}</button>
      </div>
      <div class="combo-dropdown" style="display:none;"></div>
      <div class="combo-selected-preview" style="display:none;"></div>
    </div>
  `;

  const hidden = container.querySelector(`input[name="${name}"]`);
  const input = container.querySelector('.combo-search');
  const clearBtn = container.querySelector('.combo-clear');
  const dropdown = container.querySelector('.combo-dropdown');
  const preview = container.querySelector('.combo-selected-preview');

  const getItem = (id) => currentItems.find((x) => x.id === id) || null;

  const updatePreview = (item) => {
    if (!item || !showThumbnail) {
      preview.style.display = 'none';
      preview.innerHTML = '';
      return;
    }
    preview.style.display = 'flex';
    preview.innerHTML = `
      <div class="combo-preview-thumb">
        ${item.thumbUrl ? `<img src="${esc(item.thumbUrl)}" alt="${esc(item.label)}" />` : icons.image}
      </div>
      <div style="min-width:0; flex:1;">
        <div class="font-semibold text-sm truncate">${esc(item.label)}</div>
        ${item.sub ? `<div class="text-xs text-muted truncate">${esc(item.sub)}</div>` : ''}
      </div>
    `;
  };

  const syncDisplay = () => {
    const item = getItem(selectedId);
    hidden.value = item ? item.id : '';
    input.value = item ? item.label : '';
    clearBtn.style.display = item ? 'inline-flex' : 'none';
    updatePreview(item);
  };

  const renderDropdown = (query = '') => {
    const q = query.trim().toLowerCase();
    const matches = currentItems
      .filter((it) => {
        if (!q) return true;
        const hay = `${it.label || ''} ${it.sub || ''} ${it.searchText || ''}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 30);

    if (!matches.length) {
      dropdown.innerHTML = `<div class="combo-empty">Sin coincidencias para "${esc(query)}"</div>`;
    } else {
      dropdown.innerHTML = matches
        .map(
          (it) => `
            <button type="button" class="combo-option ${it.id === selectedId ? 'selected' : ''}" data-combo-id="${esc(it.id)}">
              ${
                showThumbnail
                  ? `<span class="combo-opt-thumb">${it.thumbUrl ? `<img src="${esc(it.thumbUrl)}" alt="" />` : icons.image}</span>`
                  : ''
              }
              <span class="combo-opt-text">
                <span class="combo-opt-label">${esc(it.label)}</span>
                ${it.sub ? `<span class="combo-opt-sub">${esc(it.sub)}</span>` : ''}
              </span>
            </button>
          `
        )
        .join('');

      dropdown.querySelectorAll('[data-combo-id]').forEach((btn) => {
        btn.addEventListener('mousedown', (e) => {
          e.preventDefault();
          selectedId = btn.dataset.comboId;
          syncDisplay();
          dropdown.style.display = 'none';
          if (onChange) onChange(getItem(selectedId));
        });
      });
    }
    dropdown.style.display = 'block';
  };

  input.addEventListener('focus', () => renderDropdown(''));
  input.addEventListener('input', () => {
    selectedId = '';
    hidden.value = '';
    clearBtn.style.display = input.value ? 'inline-flex' : 'none';
    updatePreview(null);
    renderDropdown(input.value);
  });
  input.addEventListener('blur', () => {
    setTimeout(() => {
      dropdown.style.display = 'none';
      if (!selectedId) input.value = '';
    }, 150);
  });

  clearBtn.addEventListener('click', () => {
    selectedId = '';
    syncDisplay();
    if (onChange) onChange(null);
    input.focus();
  });

  syncDisplay();

  return {
    getValue: () => hidden.value,
    setValue: (id) => {
      selectedId = id || '';
      syncDisplay();
      if (onChange) onChange(getItem(selectedId));
    },
    addItem: (item, select = true) => {
      currentItems.unshift(item);
      if (select) {
        selectedId = item.id;
        syncDisplay();
        if (onChange) onChange(item);
      }
    },
  };
}
