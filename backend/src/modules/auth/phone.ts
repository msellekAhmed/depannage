/** Indicatifs des pays desservis (repli si le pays n'est pas fourni : France). */
export const DIAL_PREFIX: Record<string, string> = {
  FR: '33', BE: '32', LU: '352', CH: '41', MC: '377', DE: '49', NL: '31', AT: '43', ES: '34', PT: '351', IT: '39', IE: '353', GB: '44', PL: '48',
  MA: '212', DZ: '213', TN: '216',
};
/** Pays sans « 0 » de préfixe national (le numéro national s'écrit sans 0 ou le 0 fait partie du numéro). */
const NO_TRUNK_ZERO = new Set(['39', '34', '351', '48', '352', '377']);

/**
 * Normalise un numéro vers E.164. Accepte « +… », « 00… », ou un numéro national du pays indiqué
 * (France par défaut : 06 12 34 56 78 → +33612345678 ; Maroc : 06 12 34 56 78 → +212612345678).
 */
export function normalizePhone(raw: string, countryCode?: string | null): string | null {
  let s = raw.replace(/[\s.\-()/]/g, '');
  if (s.startsWith('00')) s = `+${s.slice(2)}`;
  if (!s.startsWith('+')) {
    if (!/^\d{6,14}$/.test(s)) return null;
    const cc = DIAL_PREFIX[(countryCode ?? 'FR').toUpperCase()] ?? '33';
    if (cc === '33' && !/^0[1-9]\d{8}$/.test(s)) return null; // France : 10 chiffres commençant par 0
    s = `+${cc}${s.startsWith('0') && !NO_TRUNK_ZERO.has(cc) ? s.slice(1) : s}`;
  }
  if (/^\+33/.test(s) && !/^\+33[1-9]\d{8}$/.test(s)) return null;
  return /^\+[1-9]\d{7,14}$/.test(s) ? s : null;
}
