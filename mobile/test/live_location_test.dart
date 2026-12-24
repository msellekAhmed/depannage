import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:latlong2/latlong.dart';
import 'package:towzly/core/api.dart';
import 'package:towzly/screens/customer/request_screen.dart';
import 'package:towzly/screens/pro/mission_screen.dart';
import 'package:towzly/screens/pro/pro_home.dart';
import 'package:towzly/widgets/address_search.dart';
import 'package:towzly/widgets/map_view.dart';

void main() {
  group('Position en direct du dépanneur', () {
    final now = DateTime(2026, 12, 24, 10, 0);
    Map<String, dynamic> live({bool enabled = true, String? source = 'GPS', DateTime? at}) =>
        {'enabled': enabled, 'radiusKm': 30, 'source': source, 'lastLocationAt': at?.toUtc().toIso8601String(), 'active': false, 'maxAgeSec': 300};

    test('statut : actif, en mission, en attente, désactivé, hors ligne, refusé', () {
      expect(liveLocationStatus(live: live(at: now.subtract(const Duration(seconds: 30))), availability: 'EN_LIGNE', now: now).text, contains('demandes à moins de 30 km'));
      expect(liveLocationStatus(live: live(at: now), availability: 'OCCUPE', now: now).text, contains('votre client suit votre arrivée'));
      expect(liveLocationStatus(live: live(at: now.subtract(const Duration(minutes: 10))), availability: 'EN_LIGNE', now: now).text, contains('En attente de votre position'));
      expect(liveLocationStatus(live: live(source: 'AREA', at: now), availability: 'EN_LIGNE', now: now).text, contains('En attente'));
      // Point envoyé par l'appareil, pas encore relu depuis le serveur
      expect(liveLocationStatus(live: live(source: null), availability: 'EN_LIGNE', lastSent: now, now: now).text, contains('à l’instant'));
      expect(liveLocationStatus(live: live(enabled: false, at: now), availability: 'EN_LIGNE', now: now).text, startsWith('Désactivé'));
      expect(liveLocationStatus(live: live(at: now), availability: 'HORS_LIGNE', now: now).text, contains('dès que vous passerez en ligne'));
      expect(liveLocationStatus(live: live(source: null), availability: 'EN_LIGNE', gpsError: 'Localisation refusée.', now: now).text, startsWith('Localisation refusée.'));
      expect(liveLocationStatus(live: live(at: now.subtract(const Duration(minutes: 3))), availability: 'EN_LIGNE', now: now).text, contains('il y a 3 min'));
    });

    test('point de suivi : cap et vitesse invalides non envoyés', () {
      expect(trackingPayload(45.7, 4.8, heading: double.nan, speed: -1), {'lat': 45.7, 'lng': 4.8});
      expect(trackingPayload(45.7, 4.8, heading: 90, speed: 12.5), {'lat': 45.7, 'lng': 4.8, 'heading': 90, 'speed': 12.5});
    });
  });

  group('Suivi du dépanneur par le client', () {
    test('trajet : ajout sans doublon, 300 points au plus', () {
      var t = <LatLng>[];
      t = appendTrail(t, const LatLng(45.75, 4.85));
      t = appendTrail(t, const LatLng(45.75, 4.85));
      t = appendTrail(t, const LatLng(45.76, 4.84));
      expect(t, [const LatLng(45.75, 4.85), const LatLng(45.76, 4.84)]);
      for (var i = 0; i < 400; i++) { t = appendTrail(t, LatLng(45 + i / 1000, 4)); }
      expect(t.length, 300);
      expect(t.last, LatLng(45 + 399 / 1000, 4));
    });

    test('position la plus récente entre temps réel et rechargement ; fin de mission', () {
      final a = {'lat': 1.0, 'lng': 1.0, 'at': '2026-12-24T10:00:10Z'};
      final b = {'lat': 2.0, 'lng': 2.0, 'at': '2026-12-24T10:00:00Z'};
      expect(newerTrack(a, b), a);
      expect(newerTrack(b, a), a);
      expect(newerTrack(null, b), b);
      expect(newerTrack(a, null), isNull);
    });

    test('indication « mise à jour il y a … »', () {
      final now = DateTime.utc(2026, 12, 24, 10);
      expect(sinceLabel('2026-12-24T09:59:55Z', now: now), 'à l’instant');
      expect(sinceLabel('2026-12-24T09:59:15Z', now: now), 'il y a 45 s');
      expect(sinceLabel('2026-12-24T09:55:00Z', now: now), 'il y a 5 min');
      expect(sinceLabel(null, now: now), 'récemment');
    });

    testWidgets('carte : dépanneur, véhicule et trajet parcouru', (tester) async {
      await tester.pumpWidget(const MaterialApp(
        home: Scaffold(
          body: MapView(
            center: LatLng(45.76, 4.84),
            zoom: 13,
            pins: [MapPin(LatLng(45.764, 4.8357), '🚗', Colors.red), MapPin(LatLng(45.76, 4.84), '🛻', Colors.teal)],
            trail: [LatLng(45.74, 4.86), LatLng(45.75, 4.85), LatLng(45.76, 4.84)],
            line: [LatLng(45.76, 4.84), LatLng(45.764, 4.8357)],
          ),
        ),
      ));
      expect(find.text('🛻'), findsOneWidget);
      expect(find.text('🚗'), findsOneWidget);
    });
  });

  group('Recherche d’adresse : régions et départements', () {
    final results = [
      {'label': 'Île-de-France, France', 'main': 'Île-de-France', 'secondary': 'Région, France', 'kind': 'region', 'lat': 48.7, 'lng': 2.5, 'radiusKm': 87},
      {'label': "Rue de l'Île-de-France, 75015 Paris", 'main': "Rue de l'Île-de-France", 'secondary': '75015 Paris, France', 'kind': 'street', 'lat': 48.84, 'lng': 2.29},
    ];
    setUp(() {
      Api.I.dio.interceptors.clear();
      Api.I.dio.interceptors.add(InterceptorsWrapper(onRequest: (o, h) => h.resolve(Response(requestOptions: o, statusCode: 200, data: results))));
    });
    tearDown(() => Api.I.dio.interceptors.clear());

    testWidgets('région proposée et sélectionnable', (tester) async {
      Map<String, dynamic>? picked;
      await tester.pumpWidget(MaterialApp(home: Scaffold(body: AddressSearch(onPick: (p) => picked = p))));
      await tester.enterText(find.byType(TextField), 'ile de france');
      await tester.pump(const Duration(milliseconds: 300));
      await tester.pumpAndSettle();
      expect(find.text('Île-de-France'), findsOneWidget);
      expect(find.text('Région, France'), findsOneWidget);
      expect(find.byIcon(Icons.map_outlined), findsOneWidget);
      await tester.tap(find.text('Île-de-France'));
      await tester.pumpAndSettle();
      expect(picked?['kind'], 'region');
      expect(isAdminArea(picked!), isTrue);
    });

    testWidgets('lieu précis attendu (destination) : régions exclues', (tester) async {
      await tester.pumpWidget(const MaterialApp(home: Scaffold(body: AddressSearch(onPick: _noop, precise: true))));
      await tester.enterText(find.byType(TextField), 'ile de france');
      await tester.pump(const Duration(milliseconds: 300));
      await tester.pumpAndSettle();
      expect(find.text('Île-de-France'), findsNothing);
      expect(find.text("Rue de l'Île-de-France"), findsOneWidget);
    });
  });
}

void _noop(Map<String, dynamic> _) {}
