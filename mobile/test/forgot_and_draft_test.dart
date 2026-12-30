import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:towzly/core/api.dart';
import 'package:towzly/core/order_draft.dart';
import 'package:towzly/screens/auth/forgot_password_screen.dart';
import 'package:towzly/screens/auth/login_screen.dart';
import 'package:towzly/screens/customer/customer_home.dart';

dynamic fx(String name) => jsonDecode(File('test/fixtures/$name.json').readAsStringSync());

/// Mot de passe oublié (mobile) et reprise de la demande quand Android ferme l'application pendant la prise de photo.
void main() {
  final store = <String, String>{};
  final calls = <String, List<dynamic>>{};

  setUpAll(() async {
    await initializeDateFormatting('fr_FR');
    TestWidgetsFlutterBinding.ensureInitialized();
    // Trousseau simulé en mémoire (session, brouillon de demande)
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(const MethodChannel('plugins.it_nomads.com/flutter_secure_storage'), (c) async {
      final a = Map<String, dynamic>.from((c.arguments as Map?) ?? {});
      switch (c.method) {
        case 'write':
          store[a['key']] = a['value'];
          return null;
        case 'read':
          return store[a['key']];
        case 'delete':
          store.remove(a['key']);
          return null;
        case 'containsKey':
          return store.containsKey(a['key']);
      }
      return null;
    });
  });

  tearDown(() {
    Api.I.dio.interceptors.clear();
    Api.I.user = null;
    Api.I.accessToken = null;
    store.clear();
    calls.clear();
  });

  void server(Response<dynamic>? Function(RequestOptions o) handler) {
    Api.I.dio.interceptors.add(InterceptorsWrapper(onRequest: (o, h) {
      calls.putIfAbsent(o.path, () => []).add(o.data);
      final r = handler(o);
      if (r == null) return h.resolve(Response(requestOptions: o, statusCode: 200, data: <String, dynamic>{}));
      if ((r.statusCode ?? 200) >= 400) return h.reject(DioException(requestOptions: o, response: r));
      h.resolve(r);
    }));
  }

  Future<void> settle(WidgetTester t) async {
    for (var i = 0; i < 8; i++) {
      await t.pump(const Duration(milliseconds: 150));
    }
  }

  Future<void> pump(WidgetTester t, Widget w) async {
    t.view.devicePixelRatio = 1;
    t.view.physicalSize = const Size(360, 760);
    addTearDown(t.view.reset);
    await t.pumpWidget(MaterialApp(home: w));
    await settle(t);
  }

  test('règle du mot de passe identique au serveur', () {
    expect(strongPassword('Sup3rSecretPass'), isTrue);
    expect(strongPassword('court1A'), isFalse);
    expect(strongPassword('sansmajuscule1'), isFalse);
    expect(strongPassword('SANSMINUSCULE1'), isFalse);
    expect(strongPassword('SansChiffreIci'), isFalse);
  });

  testWidgets('mot de passe oublié : depuis la connexion, code puis nouveau mot de passe', (t) async {
    server((o) {
      if (o.path == '/auth/forgot-password') return Response(requestOptions: o, statusCode: 200, data: {'otpSent': true, 'channel': 'email', 'devCode': '482913'});
      if (o.path == '/auth/reset-password') {
        final b = Map<String, dynamic>.from(o.data);
        if (b['code'] != '482913') return Response(requestOptions: o, statusCode: 400, data: {'code': 'OTP_INVALID', 'message': 'Code incorrect'});
        return Response(requestOptions: o, statusCode: 200, data: {'ok': true});
      }
      return null;
    });
    await pump(t, const LoginScreen());
    await t.enterText(find.widgetWithText(TextField, 'Téléphone ou e-mail'), 'claire@exemple.fr');
    await t.tap(find.byKey(const Key('forgot-password-link')));
    await settle(t);
    expect(find.text('Mot de passe oublié'), findsOneWidget);
    // L'identifiant saisi sur l'écran de connexion est repris
    expect(t.widget<TextField>(find.byKey(const Key('forgot-id'))).controller!.text, 'claire@exemple.fr');
    await t.tap(find.text('Recevoir un code'));
    await settle(t);
    expect(calls['/auth/forgot-password'], [{'phone': 'claire@exemple.fr'}]);
    expect(find.byKey(const Key('forgot-sent')), findsOneWidget);
    expect(find.textContaining('482913'), findsOneWidget);

    final button = find.widgetWithText(FilledButton, 'Modifier le mot de passe');
    await t.enterText(find.byKey(const Key('forgot-code')), '000000');
    await t.enterText(find.byKey(const Key('forgot-password')), 'faible');
    await t.pump();
    expect(t.widget<FilledButton>(button).onPressed, isNull, reason: 'mot de passe trop faible');
    await t.enterText(find.byKey(const Key('forgot-password')), 'Nouv3auMotDePasse');
    await t.pump();
    await t.tap(button);
    await settle(t);
    expect(find.text('Code incorrect'), findsOneWidget, reason: 'erreur du serveur affichée');
    expect(find.text('Mot de passe oublié'), findsOneWidget, reason: 'on reste sur l’écran');

    await t.enterText(find.byKey(const Key('forgot-code')), '482913');
    await t.pump();
    await t.tap(button);
    await settle(t);
    expect(calls['/auth/reset-password']!.last, {'phone': 'claire@exemple.fr', 'code': '482913', 'newPassword': 'Nouv3auMotDePasse'});
    expect(find.text('Connexion'), findsOneWidget, reason: 'retour à la connexion');
    expect(find.textContaining('Mot de passe modifié'), findsOneWidget);
    expect(find.text('claire@exemple.fr'), findsOneWidget);
  });

  test('brouillon de demande : propre à l’utilisateur, périmé après 2 h, effacé', () async {
    await OrderDraft.save('u1', {'step': 3, 'description': 'Phares restés allumés'});
    expect(await OrderDraft.load('autre'), isNull, reason: 'un autre compte ne reprend pas la demande');
    await OrderDraft.save('u1', {'step': 3, 'description': 'Phares restés allumés'});
    expect((await OrderDraft.load('u1'))!['description'], 'Phares restés allumés');
    await OrderDraft.clear();
    expect(await OrderDraft.load('u1'), isNull);
    store['order-draft'] = jsonEncode({'userId': 'u1', 'savedAt': DateTime.now().subtract(const Duration(hours: 3)).toIso8601String(), 'data': {'step': 3}});
    expect(await OrderDraft.load('u1'), isNull, reason: 'brouillon trop ancien');
    expect(store.containsKey('order-draft'), isFalse);
  });

  testWidgets('application fermée par Android pendant la photo : la demande rouvre à l’étape Description, intacte', (t) async {
    await Api.I.setSession(Map<String, dynamic>.from(fx('session_client')));
    server((o) {
      if (o.path == '/requests') return Response(requestOptions: o, statusCode: 200, data: fx('requests'));
      if (o.path == '/customers/vehicles') return Response(requestOptions: o, statusCode: 200, data: fx('vehicles'));
      if (o.path == '/catalog/categories') return Response(requestOptions: o, statusCode: 200, data: fx('categories'));
      return null;
    });
    final vehicleId = (fx('vehicles') as List).last['id'];
    final category = (fx('categories') as List).first['code'];
    // État enregistré juste avant d'ouvrir l'appareil photo, puis l'application est « tuée » : au redémarrage, l'accueil client s'ouvre.
    await OrderDraft.save(Api.I.user!.id, {
      'step': 3, 'lat': 48.8556, 'lng': 2.3601, 'located': true, 'countryCode': 'FR', 'address': 'Rue Pavée, 75004 Paris', 'city': 'Paris', 'postalCode': '75004',
      'locationType': 'PARKING', 'complement': 'Niveau -2', 'description': 'Phares restés allumés', 'accessNotes': 'Code 1234', 'accessible': true, 'danger': false,
      'vehicleId': vehicleId, 'category': category, 'answers': {'engine_cranks': false}, 'photos': [{'id': 'p1', 'path': '/tmp/a.jpg'}],
    });
    await pump(t, const CustomerHome());
    expect(find.text('4/7 · Description'), findsOneWidget);
    expect(find.text('Phares restés allumés'), findsOneWidget);
    expect(find.text('Code 1234'), findsOneWidget);
    expect(find.text('Photo 1'), findsOneWidget, reason: 'photo déjà envoyée conservée');
    expect(store.containsKey('order-draft'), isFalse, reason: 'brouillon effacé une fois repris');
    // Retour à l'étape précédente : la panne choisie est conservée
    await t.tap(find.widgetWithText(OutlinedButton, 'Retour'));
    await settle(t);
    expect(find.text('3/7 · Panne'), findsOneWidget);
    // Fermer la demande : retour à l'accueil, sans reprise en boucle
    await t.pageBack();
    await settle(t);
    expect(find.textContaining('Bonjour'), findsOneWidget);
    expect(find.text('4/7 · Description'), findsNothing);
  });

  testWidgets('pas de brouillon : l’accueil client s’affiche normalement', (t) async {
    await Api.I.setSession(Map<String, dynamic>.from(fx('session_client')));
    server((o) => o.path == '/requests' ? Response(requestOptions: o, statusCode: 200, data: fx('requests')) : null);
    await pump(t, const CustomerHome());
    expect(find.textContaining('Bonjour'), findsOneWidget);
    expect(find.textContaining('/7 ·'), findsNothing);
  });

  test('envoi de photo : la session expirée est renouvelée et le fichier renvoyé', () async {
    final f = File('${Directory.systemTemp.path}/towzly-photo.jpg')..writeAsBytesSync(List.filled(64, 1));
    Api.I.accessToken = 'expire';
    await Api.I.setSession({'accessToken': 'expire', 'refreshToken': 'r1', 'user': {'id': 'u1', 'firstName': 'C', 'roles': ['CUSTOMER']}});
    var uploads = 0;
    server((o) {
      if (o.path == '/auth/refresh') return Response(requestOptions: o, statusCode: 200, data: {'accessToken': 'neuf', 'refreshToken': 'r2', 'user': {'id': 'u1', 'firstName': 'C', 'roles': ['CUSTOMER']}});
      if (o.path == '/requests/photos') {
        uploads++;
        expect(o.data, isA<FormData>());
        if (o.headers['authorization'] == 'Bearer expire') return Response(requestOptions: o, statusCode: 401, data: {'code': 'UNAUTHORIZED', 'message': 'Session expirée'});
        return Response(requestOptions: o, statusCode: 201, data: {'id': 'photo-9'});
      }
      return null;
    });
    final r = await Api.I.upload('/requests/photos', f.path);
    expect(r['id'], 'photo-9');
    expect(uploads, 2);
    expect(Api.I.accessToken, 'neuf');
  });
}
