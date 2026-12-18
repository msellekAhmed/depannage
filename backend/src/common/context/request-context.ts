import { AsyncLocalStorage } from 'async_hooks';

/** Contexte de la requête HTTP : pays choisi dans l'application (en-tête X-Country). */
export const requestContext = new AsyncLocalStorage<{ country?: string }>();

export const currentCountry = (): string | undefined => requestContext.getStore()?.country;

export function countryMiddleware(req: { headers: Record<string, string | string[] | undefined> }, _res: unknown, next: () => void) {
  const h = req.headers['x-country'];
  const v = (Array.isArray(h) ? h[0] : h)?.trim().toUpperCase();
  requestContext.run({ country: v && /^[A-Z]{2}$/.test(v) ? v : undefined }, next);
}
