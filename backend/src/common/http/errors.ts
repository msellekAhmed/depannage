import { HttpException, HttpStatus } from '@nestjs/common';

/** Erreur métier normalisée : { code, message, details } — documentée dans l'OpenAPI. */
export class DomainError extends HttpException {
  constructor(code: string, message: string, status: HttpStatus = HttpStatus.UNPROCESSABLE_ENTITY, details?: unknown) {
    super({ code, message, details }, status);
  }
}

export const Errors = {
  notFound: (what: string) => new DomainError('NOT_FOUND', `${what} introuvable`, HttpStatus.NOT_FOUND),
  forbidden: (msg = 'Accès refusé') => new DomainError('FORBIDDEN', msg, HttpStatus.FORBIDDEN),
  conflict: (code: string, msg: string, details?: unknown) => new DomainError(code, msg, HttpStatus.CONFLICT, details),
  invalid: (code: string, msg: string, details?: unknown) => new DomainError(code, msg, HttpStatus.UNPROCESSABLE_ENTITY, details),
};
