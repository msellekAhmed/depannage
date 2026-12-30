import 'package:flutter/widgets.dart';

import 'i18n_en.dart';

/// Pays où l'application reste en français (langue officielle ou deuxième langue courante).
/// Ailleurs, toute l'interface passe en anglais.
const frenchSpeakingCountries = {
  'FR', 'BE', 'LU', 'MC', 'CH', 'MA', 'DZ', 'TN', 'CA', 'SN', 'CI', 'CM', 'ML', 'BF', 'NE', 'TG', 'BJ', 'GA', 'CG', 'CD', 'GN', 'MG', 'MR', 'HT', 'RE', 'GP', 'MQ', 'GF', 'YT', 'NC', 'PF',
};

String langForCountry(String country) => frenchSpeakingCountries.contains(country.toUpperCase()) ? 'fr' : 'en';

/// Langue de l'interface, suivant le pays choisi (CountryStore).
class Lang {
  static String code = 'fr';
  static bool get en => code == 'en';

  /// Change la langue et redessine tous les écrans ouverts, sans perdre ce qui a été saisi.
  static void set(String c) {
    if (c == code) return;
    code = c;
    final root = WidgetsBinding.instance.rootElement;
    if (root == null) return;
    void dirty(Element e) {
      e.markNeedsBuild();
      e.visitChildren(dirty);
    }
    root.visitChildren(dirty);
  }
}

/// Texte de l'interface : le français sert de clé ; traduction anglaise si le pays n'est pas francophone.
/// Les valeurs variables s'écrivent {nom} : tr('Bonjour {name}', {'name': prénom}).
String tr(String fr, [Map<String, Object?> args = const {}]) {
  var s = Lang.en ? (enStrings[fr] ?? fr) : fr;
  args.forEach((k, v) => s = s.replaceAll('{$k}', '${v ?? ''}'));
  return s;
}

/// Texte venant du serveur (pannes, prestations, questions, messages d'erreur) : traduit s'il est connu.
String trServer(Object? fr) {
  final s = '${fr ?? ''}';
  if (!Lang.en) return s;
  final known = enStrings[s];
  if (known != null) return known;
  // « Demande introuvable », « Proposition introuvable »… (message générique du serveur)
  final m = RegExp(r'^(.+) introuvable$').firstMatch(s);
  if (m != null) return '${enStrings[m.group(1)] ?? m.group(1)} not found';
  return s;
}
