import 'dart:ui' show PlatformDispatcher;

import 'package:flutter/material.dart';

import 'country.dart';
import 'i18n.dart';

/// Avertissement affiché à l'inscription dans un pays où le service n'est pas encore ouvert (hors France et Maroc,
/// réglable dans le back-office), dans la langue du téléphone, sinon celle du pays, sinon en anglais.
const countryNotice = <String, (String, String)>{
  'fr': ('Pas encore disponible dans votre pays', 'Towzly n’est pas encore configuré pour votre pays : cela arrivera prochainement. Vous pouvez continuer votre inscription sans problème, mais pour le moment vous trouverez peu ou pas de clients ni de dépanneurs dans votre pays.'),
  'en': ('Not available in your country yet', 'Towzly is not set up for your country yet: it is coming soon. You can complete your registration without any problem, but for now you will find few or no customers or tow trucks in your country.'),
  'nl': ('Nog niet beschikbaar in uw land', 'Towzly is nog niet ingesteld voor uw land: dat komt binnenkort. U kunt zich gewoon verder registreren, maar voorlopig vindt u in uw land weinig of geen klanten of pechhulpdiensten.'),
  'de': ('In Ihrem Land noch nicht verfügbar', 'Towzly ist für Ihr Land noch nicht eingerichtet: Das kommt bald. Sie können Ihre Registrierung problemlos abschließen, finden in Ihrem Land vorerst aber nur wenige oder keine Kunden bzw. Pannen- und Abschleppdienste.'),
  'es': ('Todavía no disponible en su país', 'Towzly todavía no está configurado para su país: llegará próximamente. Puede completar su registro sin problema, pero por ahora encontrará pocos o ningún cliente o servicio de grúa en su país.'),
  'it': ('Non ancora disponibile nel tuo paese', 'Towzly non è ancora configurato per il tuo paese: arriverà presto. Puoi completare la registrazione senza problemi, ma per ora troverai pochi o nessun cliente o carro attrezzi nel tuo paese.'),
  'pt': ('Ainda não disponível no seu país', 'A Towzly ainda não está configurada para o seu país: chegará em breve. Pode concluir o registo sem problema, mas por agora encontrará poucos ou nenhuns clientes ou serviços de reboque no seu país.'),
  'pl': ('Jeszcze niedostępne w Twoim kraju', 'Towzly nie jest jeszcze skonfigurowany dla Twojego kraju: wkrótce się to zmieni. Możesz bez problemu dokończyć rejestrację, ale na razie znajdziesz w swoim kraju niewielu klientów lub pomocy drogowych albo nie znajdziesz ich wcale.'),
  'ar': ('غير متوفر بعد في بلدك', 'تطبيق Towzly غير مهيأ بعد لبلدك، وسيتوفر قريباً. يمكنك إكمال تسجيلك دون أي مشكلة، لكنك لن تجد حالياً في بلدك إلا عدداً قليلاً من العملاء أو خدمات الإسعاف والقطر، أو قد لا تجد أياً منها.'),
};

/// Langue principale par pays (repli quand la langue du téléphone n'est pas traduite).
const countryLang = <String, String>{
  'FR': 'fr', 'BE': 'fr', 'LU': 'fr', 'MC': 'fr', 'CH': 'fr', 'MA': 'ar', 'DZ': 'ar', 'TN': 'ar', 'NL': 'nl', 'DE': 'de', 'AT': 'de',
  'ES': 'es', 'PT': 'pt', 'IT': 'it', 'PL': 'pl', 'IE': 'en', 'GB': 'en',
};

/// Langue de l'avertissement : première langue du téléphone traduite, sinon celle du pays, sinon l'anglais.
/// Le français n'est retenu que pour un pays francophone (ailleurs l'interface est en anglais).
String noticeLang(List<String> deviceLangs, String country) {
  // Interface en arabe (Maroc, Algérie, Tunisie) : avertissement en arabe
  if (langForCountry(country) == 'ar') return 'ar';
  final frenchOk = langForCountry(country) == 'fr';
  for (final l in deviceLangs) {
    final base = l.toLowerCase().split(RegExp('[-_]')).first;
    if (base == 'fr' && !frenchOk) continue;
    if (countryNotice.containsKey(base)) return base;
  }
  return countryLang[country.toUpperCase()] ?? 'en';
}

/// Avertissement quand le pays choisi n'est pas encore ouvert (champ « launched » de l'API).
class CountryNotice extends StatelessWidget {
  /// Langues à utiliser (tests) ; par défaut celles du téléphone.
  final List<String>? langs;
  const CountryNotice({super.key, this.langs});

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: CountryStore.I,
        builder: (context, _) {
          final c = CountryStore.I.current;
          if (c == null || c['launched'] != false) return const SizedBox.shrink();
          final lang = noticeLang(langs ?? PlatformDispatcher.instance.locales.map((l) => l.toLanguageTag()).toList(), CountryStore.I.code);
          final (title, body) = countryNotice[lang]!;
          return Container(
            key: const Key('country-notice'),
            margin: const EdgeInsets.symmetric(vertical: 8),
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: const Color(0xFFFFF7E6),
              borderRadius: BorderRadius.circular(12),
              border: lang == 'ar' ? const Border(right: BorderSide(color: Color(0xFFF5A524), width: 4)) : const Border(left: BorderSide(color: Color(0xFFF5A524), width: 4)),
            ),
            child: Directionality(
              textDirection: lang == 'ar' ? TextDirection.rtl : TextDirection.ltr,
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('🌍 $title', style: const TextStyle(fontWeight: FontWeight.w800, color: Color(0xFF7A4B00))),
                const SizedBox(height: 4),
                Text(body, style: const TextStyle(color: Color(0xFF7A4B00), height: 1.35)),
              ]),
            ),
          );
        },
      );
}
