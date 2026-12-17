import 'package:depannage_mobile/core/format.dart';
import 'package:depannage_mobile/core/labels.dart';
import 'package:depannage_mobile/main.dart';
import 'package:depannage_mobile/widgets/common.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';

void main() {
  setUpAll(() => initializeDateFormatting('fr_FR'));

  test('formatage des montants en centimes', () {
    expect(eur(10548).replaceAll('\u00a0', ' ').replaceAll('\u202f', ' '), '105,48 €');
    expect(km(12345), '12,3 km');
    expect(minutes(30), '1 min');
  });

  test('libellés des blocages', () {
    expect(blockerLabel('NO_SERVICES'), 'Aucune prestation déclarée');
    expect(blockerLabel('PROFILE_SUSPENDU'), 'Dossier Suspendu');
  });

  testWidgets('écran d’accueil sans session', (tester) async {
    await tester.pumpWidget(const MaterialApp(home: WelcomeScreen()));
    expect(find.text('Demander un dépannage'), findsOneWidget);
    expect(find.textContaining('112'), findsOneWidget);
  });

  testWidgets('détail de prix', (tester) async {
    await tester.pumpWidget(const MaterialApp(home: Scaffold(body: PriceBreakdown({'items': [{'label': 'Déplacement', 'totalHtCents': 2000}], 'subtotalHtCents': 2000, 'vatCents': 400, 'totalTtcCents': 2400}))));
    expect(find.text('Déplacement'), findsOneWidget);
    expect(find.text('Total TTC'), findsOneWidget);
  });

  testWidgets('pastille de statut', (tester) async {
    await tester.pumpWidget(const MaterialApp(home: Scaffold(body: StatusChip('EN_ROUTE'))));
    expect(find.text('Dépanneur en route'), findsOneWidget);
  });
}
