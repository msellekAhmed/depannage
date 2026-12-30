import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:image_picker/image_picker.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:towzly/core/api.dart';
import 'package:towzly/core/format.dart';
import 'package:towzly/core/i18n.dart';
import 'package:towzly/screens/pro/company_screen.dart';
import 'package:towzly/screens/pro/dossier_screen.dart';
import 'package:towzly/screens/pro/pro_editors.dart';

dynamic fx(String name) => jsonDecode(File('test/fixtures/$name.json').readAsStringSync());

/// Espace professionnel dans l'application : dossier du dépanneur et espace entreprise
/// (mêmes opérations que sur le site). Réponses du serveur enregistrées depuis l'API réelle.
void main() {
  final calls = <(String, String, dynamic)>[];
  Response? Function(RequestOptions o)? override;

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
      return null;
    });
  });

  tearDown(() {
    Api.I.dio.interceptors.clear();
    Lang.code = 'fr';
    calls.clear();
    override = null;
  });

  Future<void> start(WidgetTester t, String session, Widget home) async {
    await Api.I.setSession(Map<String, dynamic>.from(fx(session)));
    Api.I.dio.interceptors.add(InterceptorsWrapper(onRequest: (o, h) {
      calls.add((o.method, o.path, o.data));
      final r = override?.call(o);
      if (r != null) {
        if ((r.statusCode ?? 200) >= 400) return h.reject(DioException(requestOptions: o, response: r));
        return h.resolve(r);
      }
      final data = switch (o.path) {
        '/companies/me' when o.method == 'GET' => fx('company_me'),
        '/providers/me' when o.method == 'GET' => fx('provider_dossier'),
        '/catalog/services' => fx('services'),
        '/companies/me/revenue' => {'completedMissions': 12, 'cashCollectedCents': 114000, 'averagePriceCents': 9500, 'platformFeesCents': 0, 'missionsByMember': []},
        '/companies/me/interventions' => <dynamic>[],
        _ => <String, dynamic>{'id': 'ok'},
      };
      h.resolve(Response(requestOptions: o, statusCode: 200, data: data));
    }));
    t.view.devicePixelRatio = 1;
    t.view.physicalSize = const Size(400, 6000);
    addTearDown(t.view.reset);
    await t.pumpWidget(MaterialApp(home: home));
    await settle(t);
  }

  testWidgets('entreprise : équipe affichée, « J’interviens aussi » pour le responsable sans profil dépanneur', (t) async {
    await start(t, 'session_company', const CompanyScreen(root: true));
    expect(find.text('Rapido Dépannage'), findsOneWidget);
    expect(find.text('Eric Entreprise'), findsOneWidget);
    expect(find.text('Tom Lefèvre'), findsOneWidget);
    expect(find.byKey(const Key('me-as-technician')), findsOneWidget);
    expect(find.byKey(const Key('skills-Tom')), findsOneWidget);
    expect(find.byIcon(Icons.logout), findsOneWidget);
  });

  testWidgets('entreprise : ajout d’un conducteur avec ses coordonnées et son rôle', (t) async {
    await start(t, 'session_company', const CompanyScreen(root: true));
    await t.tap(find.byKey(const Key('add-member')));
    await settle(t);
    final save = find.byKey(const Key('member-save'));
    expect(t.widget<FilledButton>(find.descendant(of: save, matching: find.byType(FilledButton))).onPressed, isNull, reason: 'formulaire incomplet');
    await t.enterText(find.byKey(const Key('member-first')), 'Nadia');
    await t.enterText(find.byKey(const Key('member-last')), 'Benali');
    await t.enterText(find.byKey(const Key('member-phone')), '0611223344');
    await t.enterText(find.byKey(const Key('member-email')), 'nadia@exemple.fr');
    await t.pump();
    await t.tap(save);
    await settle(t);
    final post = calls.firstWhere((c) => c.$1 == 'POST' && c.$2 == '/companies/me/members');
    expect(post.$3, {'firstName': 'Nadia', 'lastName': 'Benali', 'phone': '0611223344', 'email': 'nadia@exemple.fr', 'role': 'TECHNICIAN'});
    expect(find.text('Invitation envoyée'), findsOneWidget);
    expect(find.byKey(const Key('add-member')), findsOneWidget, reason: 'retour à l’équipe');
  });

  testWidgets('entreprise : compétences et véhicule attribués à un conducteur', (t) async {
    await start(t, 'session_company', const CompanyScreen(root: true));
    final co = fx('company_me');
    final tom = (co['providers'] as List).first;
    await t.tap(find.byKey(const Key('skills-Tom')));
    await settle(t);
    final first = (fx('services') as List).first;
    await t.tap(find.byKey(Key('skill-${first['code']}')));
    await t.pump();
    await t.tap(find.byKey(const Key('skills-save')));
    await settle(t);
    final patch = calls.firstWhere((c) => c.$1 == 'PATCH' && c.$2 == '/companies/me/members/${tom['id']}');
    final before = {for (final s in tom['services']) s['serviceId']};
    final after = Set.from(patch.$3['serviceIds']);
    expect(after.length, before.contains(first['id']) ? before.length - 1 : before.length + 1);
    expect(patch.$3.containsKey('vehicleId'), isTrue);
    expect(find.text('Collaborateur mis à jour'), findsOneWidget);
  });

  testWidgets('entreprise : refus du serveur expliqué (bloquants listés)', (t) async {
    await start(t, 'session_company', const CompanyScreen(root: true));
    override = (o) => o.method == 'PATCH'
        ? Response(requestOptions: o, statusCode: 409, data: {'message': 'Mise en ligne impossible', 'details': {'blockers': ['NO_ACTIVE_VEHICLE']}})
        : null;
    await t.tap(find.byKey(const Key('active-Tom')));
    await settle(t);
    expect(find.textContaining('Mise en ligne impossible : '), findsOneWidget);
  });

  testWidgets('entreprise : encaissements des 30 derniers jours', (t) async {
    await start(t, 'session_company', const CompanyScreen(root: true));
    await t.ensureVisible(find.text('Encaissements'));
    await settle(t);
    await t.tap(find.text('Encaissements'));
    await settle(t);
    expect(find.text('12'), findsOneWidget);
    expect(find.text(eur(114000, 'EUR')), findsOneWidget);
    expect(find.text('Aucune mission sur la période'), findsOneWidget);
  });

  testWidgets('dossier : sections du dépanneur indépendant et enregistrement des prestations', (t) async {
    await start(t, 'session_pro', const ProDossierScreen());
    expect(find.text('Mon dossier professionnel'), findsOneWidget);
    for (final s in ['Identité de l’entreprise', 'Prestations proposées', 'Véhicules d’intervention', 'Justificatifs', 'Zones d’intervention']) {
      expect(find.text(s), findsOneWidget, reason: s);
    }
    final me = fx('provider_dossier');
    expect(find.byKey(const Key('add-pro-vehicle')), findsOneWidget);
    expect(find.byKey(const Key('add-area')), findsOneWidget);
    expect(find.text((me['serviceAreas'] as List).first['name']), findsOneWidget);
    await t.tap(find.byKey(const Key('dossier-save-services')));
    await settle(t);
    final put = calls.firstWhere((c) => c.$1 == 'PUT' && c.$2 == '/providers/services');
    expect(Set.from(put.$3['serviceIds']), {for (final s in me['services']) s['serviceId']});
  });

  testWidgets('dossier : envoi refusé, éléments manquants listés', (t) async {
    final me = Map<String, dynamic>.from(fx('provider_dossier'))..['verificationStatus'] = 'BROUILLON';
    override = (o) => switch ((o.method, o.path)) {
          ('GET', '/providers/me') => Response(requestOptions: o, statusCode: 200, data: me),
          ('POST', '/providers/submit') => Response(requestOptions: o, statusCode: 422, data: {'message': 'Dossier incomplet', 'details': {'missing': ['areas'], 'missingDocuments': ['KBIS']}}),
          _ => null,
        };
    await start(t, 'session_pro', const ProDossierScreen());
    await t.tap(find.byKey(const Key('dossier-submit')));
    await settle(t);
    expect(find.text('Dossier incomplet : Zones, Extrait Kbis / avis SIRENE'), findsOneWidget);
  });

  testWidgets('justificatif : photo de la galerie envoyée avec son type, pour l’entreprise', (t) async {
    await start(t, 'session_company', Builder(builder: (_) => DocumentUploadScreen(
          types: const ['KBIS', 'INSURANCE_RC_PRO', 'VEHICLE_REGISTRATION'],
          forCompany: true,
          vehicles: (fx('company_me')['vehicles'] as List),
          pick: (_) async => XFile.fromData(Uint8List.fromList([0xFF, 0xD8, 0xFF, 0xE0, 1, 2, 3]), path: '/photos/kbis.jpg'),
        )));
    final send = find.byKey(const Key('doc-send'));
    expect(t.widget<FilledButton>(find.descendant(of: send, matching: find.byType(FilledButton))).onPressed, isNull, reason: 'pas encore de photo');
    await t.tap(find.byKey(const Key('doc-gallery')));
    await settle(t);
    expect(find.text('kbis.jpg'), findsOneWidget);
    await t.tap(send);
    await settle(t);
    final post = calls.firstWhere((c) => c.$2 == '/providers/documents');
    final form = post.$3 as FormData;
    expect(Map.fromEntries(form.fields), {'type': 'KBIS', 'forCompany': 'true'});
    expect(form.files.single.value.filename, 'kbis.jpg');
  });

  testWidgets('justificatif du véhicule : véhicule à choisir, pas rattaché à l’entreprise', (t) async {
    final vehicles = fx('company_me')['vehicles'] as List;
    await start(t, 'session_company', Builder(builder: (_) => DocumentUploadScreen(
          types: const ['VEHICLE_REGISTRATION'],
          forCompany: true,
          vehicles: vehicles,
          pick: (_) async => XFile.fromData(Uint8List.fromList([0xFF, 0xD8, 0xFF]), path: '/photos/carte-grise.jpg'),
        )));
    await t.tap(find.byKey(const Key('doc-gallery')));
    await settle(t);
    final send = find.byKey(const Key('doc-send'));
    expect(t.widget<FilledButton>(find.descendant(of: send, matching: find.byType(FilledButton))).onPressed, isNull, reason: 'véhicule à choisir');
    await t.tap(find.byKey(const Key('doc-vehicle')));
    await settle(t);
    await t.tap(find.textContaining(vehicles.first['plate']).last);
    await settle(t);
    await t.tap(send);
    await settle(t);
    final form = calls.firstWhere((c) => c.$2 == '/providers/documents').$3 as FormData;
    expect(Map.fromEntries(form.fields), {'type': 'VEHICLE_REGISTRATION', 'providerVehicleId': vehicles.first['id']});
  });

  testWidgets('zone d’intervention : un département couvre tout son territoire', (t) async {
    final a = areaFromPlace({'kind': 'department', 'main': 'Gironde (33)', 'label': 'Gironde (33), Nouvelle-Aquitaine', 'lat': 44.8, 'lng': -0.6, 'radiusKm': 89.2});
    expect((a.name, a.radiusKm), ('Gironde (33)', 90));
    final c = areaFromPlace({'kind': 'city', 'city': 'Lyon', 'label': 'Lyon, France', 'lat': 45.7, 'lng': 4.8});
    expect((c.name, c.radiusKm), ('Lyon', null));
    expect(areaFromPlace({'kind': 'region', 'main': 'France', 'label': 'France', 'lat': 46, 'lng': 2, 'radiusKm': 900}).radiusKm, 300);
  });

  testWidgets('petit téléphone, texte agrandi : aucun débordement (équipe, encaissements, dossier, formulaires)', (t) async {
    await start(t, 'session_company', const CompanyScreen(root: true));
    t.view.physicalSize = const Size(320, 640);
    t.platformDispatcher.textScaleFactorTestValue = 1.3;
    addTearDown(t.platformDispatcher.clearTextScaleFactorTestValue);
    await settle(t);
    await t.ensureVisible(find.text('Encaissements'));
    await settle(t);
    await t.tap(find.text('Encaissements'));
    await settle(t);
    expect(find.text('Missions réalisées'), findsOneWidget);
    for (final w in [const ProDossierScreen(), const ProVehicleForm(basePath: '/providers/vehicles'), const AreaForm(basePath: '/providers/areas'), const DocumentUploadScreen(types: ['PROFESSIONAL_CERTIFICATE', 'VEHICLE_REGISTRATION'])]) {
      await t.pumpWidget(MaterialApp(home: w));
      await settle(t);
    }
    expect(find.byType(DocumentUploadScreen), findsOneWidget);
  });

  testWidgets('en anglais pour un pays non francophone', (t) async {
    Lang.code = 'en';
    await start(t, 'session_company', const CompanyScreen(root: true));
    expect(find.text('Team'), findsOneWidget);
    expect(find.text('Add a team member'), findsOneWidget);
    expect(find.text('Owner · +33600000005'), findsOneWidget);
  });
}

Future<void> settle(WidgetTester t) async {
  for (var i = 0; i < 10; i++) {
    await t.pump(const Duration(milliseconds: 120));
  }
}
