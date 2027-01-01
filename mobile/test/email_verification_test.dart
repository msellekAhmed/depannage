import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:towzly/core/api.dart';
import 'package:towzly/core/realtime.dart';
import 'package:towzly/main.dart';
import 'package:towzly/screens/auth/register_screen.dart';

/// Vérification des comptes par un code envoyé par e-mail.
void main() {
  final calls = <String, Map<String, dynamic>>{};

  setUpAll(() async {
    await initializeDateFormatting('fr_FR');
    TestWidgetsFlutterBinding.ensureInitialized();
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(const MethodChannel('plugins.it_nomads.com/flutter_secure_storage'), (_) async => null);
  });

  tearDown(() {
    Api.I.dio.interceptors.clear();
    Api.I.user = null;
    Api.I.accessToken = null;
    Realtime.I.disconnect();
    calls.clear();
  });

  Response<dynamic> ok(RequestOptions o, dynamic data, [int status = 200]) => Response(requestOptions: o, statusCode: status, data: data);

  void server() {
    Api.I.dio.interceptors.add(InterceptorsWrapper(onRequest: (o, h) {
      if (o.data is Map) calls[o.path] = Map<String, dynamic>.from(o.data);
      switch (o.path) {
        case '/auth/login':
          // Identifiants corrects mais compte non vérifié : l'API renvoie le téléphone du compte et l'adresse masquée
          return h.reject(DioException(requestOptions: o, response: ok(o, {
            'code': 'PHONE_NOT_VERIFIED',
            'message': 'Compte non vérifié : un code vient de vous être envoyé par e-mail',
            'details': {'phone': '+33612345678', 'channel': 'email', 'sentTo': 'l***@exemple.fr', 'devCode': '424242'},
          }, 403)));
        case '/auth/verify-phone':
        case '/auth/guest/verify':
          return h.resolve(ok(o, {
            'accessToken': 'a', 'refreshToken': 'r',
            'user': {'id': 'u1', 'firstName': 'Léa', 'lastName': 'Test', 'roles': ['CUSTOMER']},
          }));
        case '/auth/guest/start':
          return h.resolve(ok(o, {'otpSent': true, 'channel': 'email', 'sentTo': 'i***@exemple.fr', 'devCode': '135790'}, 201));
        case '/auth/send-otp':
          return h.resolve(ok(o, {'otpSent': true, 'channel': 'email', 'sentTo': 'l***@exemple.fr', 'devCode': '999888'}));
        case '/geo/countries':
          return h.resolve(ok(o, <dynamic>[]));
        case '/requests':
          return h.resolve(ok(o, <dynamic>[]));
      }
      h.resolve(ok(o, <String, dynamic>{}));
    }));
  }

  Future<void> settle(WidgetTester t) async {
    for (var i = 0; i < 8; i++) {
      await t.pump(const Duration(milliseconds: 200));
    }
  }

  void phoneView(WidgetTester t) {
    t.view.devicePixelRatio = 1;
    t.view.physicalSize = const Size(360, 760);
    addTearDown(t.view.reset);
  }

  Future<void> finish(WidgetTester t) async {
    await t.pumpWidget(const SizedBox());
    Realtime.I.disconnect();
    await t.pump(const Duration(seconds: 5));
  }

  testWidgets('connexion par e-mail d’un compte non vérifié : code reçu par e-mail, validé avec le téléphone du compte', (t) async {
    phoneView(t);
    server();
    await t.pumpWidget(const DepannageApp(splash: false));
    final open = find.byKey(const Key('welcome-login'));
    await t.ensureVisible(open);
    await t.tap(open);
    await settle(t);
    await t.enterText(find.byType(TextField).at(0), 'lea@exemple.fr');
    await t.enterText(find.byType(TextField).at(1), 'Sup3rSecretPass');
    await t.tap(find.text('Se connecter'));
    await settle(t);

    expect(find.text('Un code à 6 chiffres a été envoyé par e-mail à l***@exemple.fr.'), findsOneWidget);
    expect(find.textContaining('courriers indésirables'), findsOneWidget);
    expect(find.textContaining('424242'), findsOneWidget);

    await t.tap(find.text('Renvoyer un code'));
    await settle(t);
    expect(calls['/auth/send-otp'], {'phone': '+33612345678'});
    expect(find.textContaining('999888'), findsOneWidget);

    await t.enterText(find.byKey(const Key('otp-code')), '999888');
    await t.pump();
    await t.tap(find.text('Valider'));
    await settle(t);
    expect(calls['/auth/verify-phone'], {'phone': '+33612345678', 'code': '999888'});
    expect(find.byKey(const Key('otp-code')), findsNothing);
    expect(Api.I.user?.firstName, 'Léa');
    await finish(t);
  });

  testWidgets('commande sans compte : l’e-mail est demandé et reçoit le code', (t) async {
    phoneView(t);
    server();
    await t.pumpWidget(const MaterialApp(home: RegisterScreen(guest: true)));
    await settle(t);
    expect(find.text('Un code de vérification vous sera envoyé'), findsOneWidget);
    expect(find.text('Mot de passe'), findsNothing);
    final fields = find.byType(TextField);
    await t.enterText(fields.at(0), 'Ivan');
    await t.enterText(fields.at(1), 'Vité');
    await t.enterText(fields.at(2), '0612345678');
    await t.enterText(find.byKey(const Key('register-email')), 'ivan@exemple.fr');
    for (final box in [find.byType(CheckboxListTile).at(0), find.byType(CheckboxListTile).at(1)]) {
      await t.ensureVisible(box);
      await t.tap(box);
      await t.pump();
    }
    final send = find.text('Recevoir le code');
    await t.ensureVisible(send);
    await t.tap(send);
    await settle(t);
    expect(calls['/auth/guest/start'], containsPair('email', 'ivan@exemple.fr'));
    expect(calls['/auth/guest/start']!.containsKey('password'), isFalse);
    expect(find.text('Un code à 6 chiffres a été envoyé par e-mail à i***@exemple.fr.'), findsOneWidget);

    await t.enterText(find.byKey(const Key('otp-code')), '135790');
    await t.pump();
    await t.tap(find.text('Valider'));
    await settle(t);
    expect(calls['/auth/guest/verify'], {'phone': '0612345678', 'code': '135790'});
    await finish(t);
  });
}
