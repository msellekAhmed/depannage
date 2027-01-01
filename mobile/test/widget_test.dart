import 'package:towzly/core/format.dart';
import 'package:towzly/core/labels.dart';
import 'package:towzly/main.dart';
import 'package:towzly/widgets/common.dart';
import 'package:towzly/widgets/provider_picker.dart';
import 'package:latlong2/latlong.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';

void main() {
  setUpAll(() => initializeDateFormatting('fr_FR'));

  test('formatage des montants en centimes', () {
    expect(eur(10548).replaceAll('\u00a0', ' ').replaceAll('\u202f', ' '), '105,48 €');
    expect(km(12345), '12,3 km');
    expect(minutes(30), '1 min');
    expect(minutes(50460), '14 h 01');
  });

  test('libellés des blocages', () {
    expect(blockerLabel('NO_SERVICES'), 'Aucune prestation déclarée');
    expect(blockerLabel('PROFILE_SUSPENDU'), 'Dossier Suspendu');
  });

  testWidgets('écran d’accueil sans session', (tester) async {
    await tester.pumpWidget(const MaterialApp(home: WelcomeScreen()));
    expect(find.text('Demander un dépannage'), findsOneWidget);
    expect(find.textContaining('112'), findsNothing);
  });

  testWidgets('accueil : « Connexion », plus de bouton « Créer un compte » ; demande de dépannage : se connecter, créer un compte ou commander sans compte', (tester) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(360, 1000);
    addTearDown(tester.view.reset);
    await tester.pumpWidget(const MaterialApp(home: WelcomeScreen()));
    expect(find.byKey(const Key('welcome-register')), findsNothing);
    expect(find.widgetWithText(OutlinedButton, 'Connexion'), findsOneWidget);
    expect(find.text('J’ai déjà un compte'), findsNothing);
    Future<void> settle() async {
      for (var i = 0; i < 10; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
    }
    await tester.tap(find.byKey(const Key('welcome-order')));
    await settle();
    expect(find.text('J’ai un compte'), findsOneWidget);
    expect(find.text('Commander sans compte'), findsOneWidget);
    expect(tester.getRect(find.byKey(const Key('guest-account-card'))).bottom, lessThan(tester.getRect(find.text('Commander sans compte')).top));
    // Créer un compte : inscription client avec mot de passe
    await tester.tap(find.byKey(const Key('guest-register')));
    await settle();
    expect(find.byKey(const Key('register-password')), findsOneWidget);
    Navigator.of(tester.element(find.byKey(const Key('register-password')))).pop();
    await settle();
    // Se connecter : écran de connexion
    await tester.tap(find.byKey(const Key('guest-login')));
    await settle();
    expect(find.byKey(const Key('login-password')), findsOneWidget);
  });

  testWidgets('détail de prix', (tester) async {
    await tester.pumpWidget(const MaterialApp(home: Scaffold(body: PriceBreakdown({'items': [{'label': 'Déplacement', 'totalHtCents': 2000}], 'subtotalHtCents': 2000, 'vatCents': 400, 'totalTtcCents': 2400}))));
    expect(find.text('Déplacement'), findsOneWidget);
    expect(find.text('Total TTC'), findsOneWidget);
  });

  testWidgets('pastille de statut', (tester) async {
    await tester.pumpWidget(const MaterialApp(home: Scaffold(body: StatusChip('EN_ROUTE'))));
    expect(find.text('DÉPANNEUR EN ROUTE'), findsOneWidget);
  });

  testWidgets('estimation : fourchette, espèces, sans frais', (tester) async {
    await tester.pumpWidget(const MaterialApp(home: Scaffold(body: EstimateTicket({'minCents': 7500, 'maxCents': 10500, 'recommendedCents': 9000, 'regulated': false}))));
    expect(find.textContaining(RegExp(r'75\s€')), findsOneWidget);
    expect(find.textContaining('Espèces'), findsOneWidget);
    expect(find.text('0 € de frais'), findsOneWidget);
  });

  testWidgets('estimation : tarif réglementé = prix unique', (tester) async {
    await tester.pumpWidget(const MaterialApp(home: Scaffold(body: EstimateTicket({'minCents': 14950, 'maxCents': 14950, 'recommendedCents': 14950, 'regulated': true}))));
    expect(find.text('TARIF RÉGLEMENTÉ'), findsOneWidget);
    expect(find.textContaining('–'), findsNothing);
  });

  testWidgets('carte des dépanneurs : disponibilité et fourchette de prix par dépanneur', (tester) async {
    Map<String, dynamic> pro(String id, String name, String status, {bool contacted = false}) => {
          // Fourchette propre au dépanneur (une ancienne API n'envoyait que le prix approximatif)
          if (!contacted) ...{'approxMinCents': 8500, 'approxMaxCents': 10500},
          'id': id, 'name': name, 'company': null, 'ratingAvg': 4.8, 'ratingCount': 3, 'status': status, 'selectable': status == 'AVAILABLE' && !contacted, 'alreadyContacted': contacted,
          'position': {'lat': 48.86, 'lng': 2.35, 'source': 'LIVE'}, 'area': {'name': 'Paris', 'centerLat': 48.85, 'centerLng': 2.35, 'radiusKm': 25},
          'distanceMeters': 2400, 'etaSeconds': 600, 'approxPriceCents': 9500, 'priceBasis': 'HISTORY',
        };
    String? picked;
    await tester.pumpWidget(MaterialApp(
      home: Scaffold(
        body: SingleChildScrollView(
          child: ProviderPicker(
            center: const LatLng(48.85, 2.35),
            providers: [pro('a', 'Paul D.', 'AVAILABLE'), pro('b', 'Tom T.', 'BUSY'), pro('c', 'Léa M.', 'AVAILABLE', contacted: true)],
            selectedId: null,
            onSelect: (id) => picked = id,
          ),
        ),
      ),
    ));
    expect(find.text('Paul D.'), findsOneWidget);
    expect(find.text('EN MISSION'), findsOneWidget);
    expect(find.text('DÉJÀ SOLLICITÉ'), findsOneWidget);
    expect(find.textContaining(RegExp(r'^85\s€ – 105\s€$')), findsNWidgets(2));
    expect(find.textContaining(RegExp(r'^95\s€$')), findsOneWidget);
    await tester.tap(find.text('Tom T.'));
    expect(picked, isNull);
    await tester.tap(find.text('Paul D.'));
    expect(picked, 'a');
  });
}
