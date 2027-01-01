import { langForCountry } from './i18n';

/**
 * Avertissement affiché à l'inscription dans un pays où le service n'est pas encore ouvert (hors France et Maroc,
 * réglable dans le back-office). Il s'affiche dans la langue de l'utilisateur (langue de son navigateur ou de
 * son téléphone), sinon dans la langue principale du pays, sinon en anglais.
 */
export const NOTICE: Record<string, { title: string; body: string; rtl?: boolean }> = {
  fr: { title: 'Pas encore disponible dans votre pays', body: 'Towzly n’est pas encore configuré pour votre pays : cela arrivera prochainement. Vous pouvez continuer votre inscription sans problème, mais pour le moment vous trouverez peu ou pas de clients ni de dépanneurs dans votre pays.' },
  en: { title: 'Not available in your country yet', body: 'Towzly is not set up for your country yet: it is coming soon. You can complete your registration without any problem, but for now you will find few or no customers or tow trucks in your country.' },
  nl: { title: 'Nog niet beschikbaar in uw land', body: 'Towzly is nog niet ingesteld voor uw land: dat komt binnenkort. U kunt zich gewoon verder registreren, maar voorlopig vindt u in uw land weinig of geen klanten of pechhulpdiensten.' },
  de: { title: 'In Ihrem Land noch nicht verfügbar', body: 'Towzly ist für Ihr Land noch nicht eingerichtet: Das kommt bald. Sie können Ihre Registrierung problemlos abschließen, finden in Ihrem Land vorerst aber nur wenige oder keine Kunden bzw. Pannen- und Abschleppdienste.' },
  es: { title: 'Todavía no disponible en su país', body: 'Towzly todavía no está configurado para su país: llegará próximamente. Puede completar su registro sin problema, pero por ahora encontrará pocos o ningún cliente o servicio de grúa en su país.' },
  it: { title: 'Non ancora disponibile nel tuo paese', body: 'Towzly non è ancora configurato per il tuo paese: arriverà presto. Puoi completare la registrazione senza problemi, ma per ora troverai pochi o nessun cliente o carro attrezzi nel tuo paese.' },
  pt: { title: 'Ainda não disponível no seu país', body: 'A Towzly ainda não está configurada para o seu país: chegará em breve. Pode concluir o registo sem problema, mas por agora encontrará poucos ou nenhuns clientes ou serviços de reboque no seu país.' },
  pl: { title: 'Jeszcze niedostępne w Twoim kraju', body: 'Towzly nie jest jeszcze skonfigurowany dla Twojego kraju: wkrótce się to zmieni. Możesz bez problemu dokończyć rejestrację, ale na razie znajdziesz w swoim kraju niewielu klientów lub pomocy drogowych albo nie znajdziesz ich wcale.' },
  ar: { title: 'غير متوفر بعد في بلدك', body: 'تطبيق Towzly غير مهيأ بعد لبلدك، وسيتوفر قريباً. يمكنك إكمال تسجيلك دون أي مشكلة، لكنك لن تجد حالياً في بلدك إلا عدداً قليلاً من العملاء أو خدمات الإسعاف والقطر، أو قد لا تجد أياً منها.', rtl: true },
};

/** Langue principale par pays (repli quand la langue de l'appareil n'est pas traduite). */
export const COUNTRY_LANG: Record<string, string> = {
  FR: 'fr', BE: 'fr', LU: 'fr', MC: 'fr', CH: 'fr', MA: 'ar', DZ: 'ar', TN: 'ar', NL: 'nl', DE: 'de', AT: 'de', ES: 'es', PT: 'pt', IT: 'it', PL: 'pl', IE: 'en', GB: 'en',
};

/** Langue de l'avertissement : première langue de l'utilisateur traduite, sinon celle du pays, sinon l'anglais. */
export function noticeLang(userLangs: readonly string[], countryCode: string): string {
  // Le français n'est retenu que pour un pays francophone (ailleurs l'interface est en anglais).
  // Site en arabe (Maroc, Algérie, Tunisie) : avertissement en arabe
  if (langForCountry(countryCode) === 'ar') return 'ar';
  const frenchOk = langForCountry(countryCode) === 'fr';
  for (const l of userLangs) {
    const base = l.toLowerCase().split(/[-_]/)[0];
    if (base === 'fr' && !frenchOk) continue;
    if (NOTICE[base]) return base;
  }
  return COUNTRY_LANG[countryCode.toUpperCase()] ?? 'en';
}
