import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:towzly/core/i18n.dart';
import 'package:towzly/core/i18n_en.dart';
import 'package:towzly/core/format.dart';

/// Interface en anglais pour les pays non francophones.
void main() {
  tearDown(() => Lang.code = 'fr');

  test('langue selon le pays : français pour les pays francophones, anglais ailleurs', () {
    for (final c in ['FR', 'BE', 'LU', 'CH', 'MC', 'MA', 'DZ', 'TN', 'ma']) {
      expect(langForCountry(c), 'fr', reason: c);
    }
    for (final c in ['NL', 'DE', 'ES', 'IT', 'PT', 'GB', 'PL', 'AT', 'IE']) {
      expect(langForCountry(c), 'en', reason: c);
    }
  });

  test('traduction, valeurs variables, texte inconnu laissé tel quel', () {
    expect(tr('Bonjour {firstName}', {'firstName': 'Daan'}), 'Bonjour Daan');
    Lang.code = 'en';
    expect(tr('Bonjour {firstName}', {'firstName': 'Daan'}), 'Hello Daan');
    expect(tr('Texte sans traduction'), 'Texte sans traduction');
    expect(trServer('Batterie déchargée'), 'Flat battery');
    expect(trServer('Demande introuvable'), 'Request not found');
    expect(trServer('Proposition introuvable'), 'Offer not found');
    expect(trServer('Paul Durand'), 'Paul Durand');
    expect(trServer(null), '');
  });

  test('montants et distances au format de la langue', () {
    expect(eur(8500), '85\u00a0€');
    expect(km(3400), '3,4 km');
    Lang.code = 'en';
    expect(eur(8500), '€85');
    expect(km(3400), '3.4 km');
    expect(eur(38000, 'MAD'), contains('DH'));
  });

  test('chaque texte de l’application a sa traduction anglaise, avec les mêmes valeurs variables', () {
    final single = RegExp(r"\btr\(\s*'((?:[^'\\]|\\.)*)'");
    final double = RegExp(r'\btr\(\s*"((?:[^"\\]|\\.)*)"');
    final missing = <String>[];
    var count = 0;
    for (final f in Directory('lib').listSync(recursive: true).whereType<File>().where((f) => f.path.endsWith('.dart') && !f.path.endsWith('i18n.dart'))) {
      for (final m in [...single.allMatches(f.readAsStringSync()), ...double.allMatches(f.readAsStringSync())]) {
        final key = m.group(1)!.replaceAll(r"\'", "'").replaceAll(r'\n', '\n').replaceAll(r'\$', r'$');
        count++;
        if (!enStrings.containsKey(key)) missing.add('${f.path}: $key');
      }
    }
    expect(count, greaterThan(300));
    expect(missing, isEmpty);
    final ph = RegExp(r'\{\w+\}');
    for (final e in enStrings.entries) {
      expect(ph.allMatches(e.value).map((m) => m[0]).toSet(), ph.allMatches(e.key).map((m) => m[0]).toSet(), reason: e.key);
      expect(e.value.trim(), isNotEmpty, reason: e.key);
    }
  });
}
