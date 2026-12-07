/**
 * Utilidades de formateo, escape XSS y etiquetas en español.
 */
export function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatMoney(amount, currency = 'USD') {
  if (amount === null || amount === undefined || Number.isNaN(Number(amount))) return '—';
  const formatted = new Intl.NumberFormat('es-AR', {
    maximumFractionDigits: 0,
  }).format(Number(amount));
  const prefix = currency === 'USD' ? 'USD ' : currency === 'EUR' ? 'EUR ' : '$ ';
  return `${prefix}${formatted}`;
}

export function formatDate(iso) {
  if (!iso) return '—';
  const str = String(iso);
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const [y, m, d] = str.split('-');
    return `${d}/${m}/${y}`;
  }
  const dt = new Date(str);
  if (Number.isNaN(dt.getTime())) return str;
  return dt.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export function formatDateTime(iso) {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString('es-AR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatBytes(bytes) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Construye el enlace directo a WhatsApp Web limpiando caracteres no numéricos.
 */
export function buildWhatsAppUrl(phoneOrWhatsapp, text = '') {
  const digits = String(phoneOrWhatsapp || '').replace(/\D/g, '');
  if (!digits.length) return null;
  const params = new URLSearchParams({ phone: digits });
  if (text) params.set('text', text);
  return `https://web.whatsapp.com/send?${params.toString()}`;
}

export const LABELS = {
  propertyType: {
    casa: 'Casa',
    departamento: 'Departamento',
    ph: 'PH',
    terreno: 'Terreno',
    local: 'Local comercial',
    oficina: 'Oficina',
    galpon: 'Galpón',
    campo: 'Campo',
    cochera: 'Cochera',
    otro: 'Otro',
  },
  operationType: {
    venta: 'Venta',
    alquiler: 'Alquiler',
    ambas: 'Venta / Alquiler',
  },
  propertyStatus: {
    borrador: 'Borrador',
    disponible: 'Disponible',
    reservada: 'Reservada',
    vendida: 'Vendida',
    alquilada: 'Alquilada',
    suspendida: 'Suspendida',
    retirada: 'Retirada',
  },
  clientRole: {
    propietario: 'Propietario',
    comprador: 'Comprador',
    inquilino: 'Inquilino',
    vendedor: 'Vendedor',
    garante: 'Garante',
    otro: 'Otro',
  },
  operationStatus: {
    nuevo_contacto: 'Nuevo contacto',
    contactado: 'Contactado',
    visita_realizada: 'Visita realizada',
    oferta_presentada: 'Oferta presentada',
    en_negociacion: 'En negociación',
    reservada: 'Reservada',
    concretada: 'Concretada',
    cancelada: 'Cancelada',
  },
  visitStatus: {
    programada: 'Programada',
    realizada: 'Realizada',
    cancelada: 'Cancelada',
    reprogramada: 'Reprogramada',
  },
  eventType: {
    visita: 'Visita',
    reunion: 'Reunión',
    firma: 'Firma',
    tasacion: 'Tasación',
    otro: 'Otro',
  },
  taskPriority: {
    baja: 'Baja',
    media: 'Media',
    alta: 'Alta',
    urgente: 'Urgente',
  },
  taskStatus: {
    pendiente: 'Pendiente',
    en_progreso: 'En progreso',
    completada: 'Completada',
    cancelada: 'Cancelada',
  },
  financeCategory: {
    comision: 'Comisión',
    honorario: 'Honorario',
    alquiler: 'Alquiler',
    gasto_operativo: 'Gasto operativo',
    liquidacion: 'Liquidación',
    impuesto: 'Impuesto',
    otro: 'Otro',
  },
  docCategory: {
    escritura: 'Escritura',
    contrato: 'Contrato',
    reserva: 'Reserva',
    dni: 'DNI / Identificación',
    plano: 'Plano',
    impuesto: 'Impuesto / Servicio',
    tasacion: 'Tasación',
    otro: 'Otro',
  },
};

