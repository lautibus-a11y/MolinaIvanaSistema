/**
 * Errores tipados para manejo centralizado en el Worker.
 */
export class AppError extends Error {
  constructor(message, status = 400, code = 'BAD_REQUEST', details = null) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const Errors = {
  badRequest: (msg, details = null) => new AppError(msg, 400, 'BAD_REQUEST', details),
  unauthorized: (msg = 'No autenticado') => new AppError(msg, 401, 'UNAUTHORIZED'),
  forbidden: (msg = 'No tenés permisos para realizar esta acción') => new AppError(msg, 403, 'FORBIDDEN'),
  notFound: (msg = 'Recurso no encontrado') => new AppError(msg, 404, 'NOT_FOUND'),
  conflict: (msg, details = null) => new AppError(msg, 409, 'CONFLICT', details),
  unprocessable: (msg, details = null) => new AppError(msg, 422, 'VALIDATION_ERROR', details),
  payloadTooLarge: (msg = 'El archivo supera el tamaño máximo permitido') => new AppError(msg, 413, 'PAYLOAD_TOO_LARGE'),
};

