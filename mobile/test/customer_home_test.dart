import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:towzly/core/api.dart';
import 'package:towzly/core/i18n.dart';
import 'package:towzly/screens/customer/customer_home.dart';

dynamic fx(String name) => jsonDecode(File('test/fixtures/$name.json').readAsStringSync());

/// Accueil client : bandeau, demande en cours mise en avant, raccourcis, historique, conseils de sécurité.
void main() {
  setUpAll(() async {
    await initializeDateFormatting('fr_FR');
    await initializeDateFormatting('en_GB');
    TestWidgetsFlutterBinding.ensureInitialized();
    final store = <String, String>{};
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(const MethodChannel('plugins.it_nomads.com/flutter_secure_storage'), (c) async {
      final a = Map<String, dynamic>.from((c.arguments as Map?) ?? {});
      if (c.method == 'write') store[a['key']] = a['value'];
      if (c.method == 'read') return store[a['key']];
      if (c.method == 'delete') store.remove(a['key']);
      if (c.method == 'containsKey') return store.containsKey(a['key']);
      return null;
    });
  });

  tearDown(() {
    Api.I.dio.interceptors.clear();
    Lang.code = 'fr';
  });

  Map<String, dynamic> req(String id, String status) => {...Map<String, dynamic>.from((fx('requests') as List).first), 'id': id, 'status': status, 'reference': 'DEP-$id'};

  Future<void> open(WidgetTester t, List<dynamic> requests, {List<dynamic>? vehicles, bool vehiclesFail = false}) async {
    await Api.I.setSession(Map<String, dynamic>.from(fx('session_client')));
    Api.I.dio.interceptors.add(InterceptorsWrapper(onRequest: (o, h) {
      if (o.path == '/requests') return h.resolve(Response(requestOptions: o, statusCode: 200, data: requests));
      if (o.path == '/customers/vehicles') {
        if (vehiclesFail) return h.reject(DioException(requestOptions: o, response: Response(requestOptions: o, statusCode: 500, data: {'message': 'Erreur'})));
        return h.resolve(Response(requestOptions: o, statusCode: 200, data: vehicles ?? fx('vehicles')));
      }
      if (o.path.startsWith('/requests/')) return h.resolve(Response(requestOptions: o, statusCode: 200, data: fx('request_detail')));
      h.resolve(Response(requestOptions: o, statusCode: 200, data: <dynamic>[]));
    }));
    t.view.devicePixelRatio = 1;
    // Écran haut : tout le contenu est construit (la mise en page sur vrais formats est vérifiée par layout_test)
    t.view.physicalSize = const Size(360, 1800);
    addTearDown(t.view.reset);
    await t.pumpWidget(const MaterialApp(home: CustomerHome()));
    for (var i = 0; i < 8; i++) {
      await t.pump(const Duration(milliseconds: 150));
    }
  }

  testWidgets('nouveau client : bandeau, raccourcis et « comment ça marche » au lieu d’une page vide', (t) async {
    await open(t, []);
    expect(find.text('Besoin d’aide sur la route ?'), findsOneWidget);
    expect(find.byKey(const Key('order-button')), findsOneWidget);
    expect(find.text('Demander un dépannage'), findsOneWidget);
    expect(find.byKey(const Key('how-it-works')), findsOneWidget);
    expect(find.text('1 enregistré(s)'), findsOneWidget, reason: 'nombre de véhicules');
    expect(find.text('0 au total'), findsOneWidget);
    expect(find.byKey(const Key('active-request')), findsNothing);
  });

  testWidgets('demande en cours mise en avant, demandes terminées dans « Dernières demandes »', (t) async {
    await open(t, [req('a1', 'EN_ROUTE'), req('b1', 'COMPLETED'), req('b2', 'CANCELLED'), req('b3', 'COMPLETED'), req('b4', 'COMPLETED')]);
    expect(find.byKey(const Key('active-request')), findsOneWidget);
    expect(find.text('Demande en cours'), findsOneWidget);
    expect(find.byKey(const Key('how-it-works')), findsNothing);
    expect(find.text('Dernières demandes'), findsOneWidget);
    expect(find.text('5 au total'), findsOneWidget);
    // Trois dernières seulement sur l'accueil, la liste complète dans « Mes demandes »
    expect(find.textContaining('DEP-b'), findsNWidgets(3));
    expect(find.textContaining('DEP-b4'), findsNothing);
  });

  testWidgets('raccourci « Mes demandes » : historique complet', (t) async {
    await open(t, [req('b1', 'COMPLETED'), req('b2', 'CANCELLED'), req('b3', 'COMPLETED'), req('b4', 'COMPLETED')]);
    await t.tap(find.byKey(const Key('shortcut-requests')));
    for (var i = 0; i < 6; i++) {
      await t.pump(const Duration(milliseconds: 150));
    }
    expect(find.widgetWithText(AppBar, 'Mes demandes'), findsOneWidget);
    expect(find.textContaining('DEP-b'), findsNWidgets(4));
  });

  testWidgets('raccourci « Sécurité » : les bons réflexes', (t) async {
    await open(t, []);
    await t.tap(find.byKey(const Key('shortcut-safety')));
    await t.pumpAndSettle();
    expect(find.text('Les bons réflexes en cas de panne'), findsOneWidget);
    expect(find.textContaining('gilet jaune avant de sortir'), findsOneWidget);
  });

  testWidgets('véhicules indisponibles : l’accueil s’affiche quand même', (t) async {
    await open(t, [req('b1', 'COMPLETED')], vehiclesFail: true);
    expect(find.text('Besoin d’aide sur la route ?'), findsOneWidget);
    expect(find.text('0 enregistré(s)'), findsOneWidget);
  });

  testWidgets('en anglais pour un pays non francophone', (t) async {
    Lang.code = 'en';
    await open(t, [req('a1', 'ARRIVED')]);
    expect(find.text('Need help on the road?'), findsOneWidget);
    expect(find.text('Request roadside help'), findsOneWidget);
    expect(find.text('Request in progress'), findsOneWidget);
    expect(find.text('My vehicles'), findsOneWidget);
  });
}
