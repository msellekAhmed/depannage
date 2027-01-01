import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:towzly/core/api.dart';
import 'package:towzly/core/realtime.dart';
import 'package:towzly/main.dart';

Map<String, dynamic> session(List<String> roles) => {
      'accessToken': 'a',
      'refreshToken': 'r',
      'user': {'id': 'u-${roles.join()}', 'firstName': 'Ahmed', 'lastName': 'Test', 'roles': roles},
    };

void main() {
  final calls = <Map<String, dynamic>>[];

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

  /// Serveur simulé : le compte admin exige le code à 6 chiffres (comme en production).
  void server({required List<String> roles, bool mfa = false}) {
    Api.I.dio.interceptors.add(InterceptorsWrapper(onRequest: (o, h) {
      if (o.path == '/auth/login') {
        final body = Map<String, dynamic>.from(o.data);
        calls.add(body);
        if (mfa && body['mfaCode'] == null) {
          return h.reject(DioException(requestOptions: o, response: Response(requestOptions: o, statusCode: 401, data: {'code': 'MFA_CODE_REQUIRED', 'message': 'Code d’authentification requis'})));
        }
        return h.resolve(Response(requestOptions: o, statusCode: 200, data: session(roles)));
      }
      if (o.path == '/requests') return h.resolve(Response(requestOptions: o, statusCode: 200, data: <dynamic>[]));
      h.resolve(Response(requestOptions: o, statusCode: 200, data: <String, dynamic>{}));
    }));
  }

  Future<void> settle(WidgetTester t) async {
    for (var i = 0; i < 8; i++) {
      await t.pump(const Duration(milliseconds: 200));
    }
  }

  Future<void> openLogin(WidgetTester t) async {
    t.view.devicePixelRatio = 1;
    t.view.physicalSize = const Size(360, 760);
    addTearDown(t.view.reset);
    await t.pumpWidget(const DepannageApp(splash: false));
    final open = find.byKey(const Key('welcome-login'));
    await t.ensureVisible(open);
    await t.tap(open);
    await settle(t);
    await t.enterText(find.byType(TextField).at(0), 'admin@towzly.com');
    await t.enterText(find.byType(TextField).at(1), 'motdepasse');
    await t.tap(find.text('Se connecter'));
    await settle(t);
  }

  Future<void> finish(WidgetTester t) async {
    await t.pumpWidget(const SizedBox());
    Realtime.I.disconnect();
    await t.pump(const Duration(seconds: 5));
  }

  testWidgets('client : après connexion, l’écran de connexion se ferme et l’accueil client s’affiche', (t) async {
    server(roles: ['CUSTOMER']);
    await openLogin(t);
    expect(find.text('Se connecter'), findsNothing);
    expect(find.text('Bonjour Ahmed'), findsOneWidget);
    await finish(t);
  });

  testWidgets('admin : code à 6 chiffres demandé, puis écran dédié avec lien vers le back-office', (t) async {
    server(roles: ['ADMIN'], mfa: true);
    await openLogin(t);
    expect(find.byKey(const Key('mfa-code')), findsOneWidget, reason: 'le champ du code doit apparaître');
    await t.enterText(find.byKey(const Key('mfa-code')), '123456');
    await t.tap(find.text('Se connecter'));
    await settle(t);
    expect(calls.last['mfaCode'], '123456');
    expect(find.text('Se connecter'), findsNothing);
    expect(find.text('Compte d’administration'), findsOneWidget);
    expect(find.byKey(const Key('open-admin')), findsOneWidget);
    // Déconnexion : retour à l'accueil
    Api.I.dio.interceptors.clear();
    Api.I.dio.interceptors.add(InterceptorsWrapper(onRequest: (o, h) => h.resolve(Response(requestOptions: o, statusCode: 200, data: {}))));
    await t.tap(find.text('Se déconnecter'));
    await settle(t);
    expect(find.text('Demander un dépannage'), findsOneWidget);
    await finish(t);
  });

  testWidgets('erreur inattendue : un message s’affiche au lieu de ne rien faire', (t) async {
    Api.I.dio.interceptors.add(InterceptorsWrapper(onRequest: (o, h) => h.resolve(Response(requestOptions: o, statusCode: 200, data: 'pas du JSON'))));
    await openLogin(t);
    expect(find.text('Connexion impossible, réessayez dans un instant.'), findsOneWidget);
    await finish(t);
  });

  Future<void> startWith(WidgetTester t, List<String> roles) async {
    t.view.devicePixelRatio = 1;
    t.view.physicalSize = const Size(360, 760);
    addTearDown(t.view.reset);
    Api.I.user = SessionUser.fromJson(Map<String, dynamic>.from(session(roles)['user'] as Map));
    Api.I.accessToken = 'a';
    Api.I.dio.interceptors.add(InterceptorsWrapper(onRequest: (o, h) => h.resolve(Response(requestOptions: o, statusCode: 200, data: o.path == '/requests' ? <dynamic>[] : <String, dynamic>{}))));
    await t.pumpWidget(const DepannageApp(splash: false));
    await settle(t);
  }

  testWidgets('session admin déjà enregistrée (mise à jour de l’appli) : écran admin, déconnexion possible', (t) async {
    await startWith(t, ['ADMIN']);
    expect(find.text('Compte d’administration'), findsOneWidget);
    expect(find.text('Bonjour Ahmed'), findsNothing, reason: 'un admin ne doit pas arriver sur l’accueil client');
    await t.tap(find.text('Se déconnecter'));
    await settle(t);
    expect(find.byKey(const Key('welcome-login')), findsOneWidget);
    expect(Api.I.user, isNull);
    await finish(t);
  });

  testWidgets('session client enregistrée : déconnexion depuis le menu', (t) async {
    await startWith(t, ['CUSTOMER']);
    expect(find.text('Bonjour Ahmed'), findsOneWidget);
    await t.tap(find.byType(PopupMenuButton<String>));
    await settle(t);
    await t.tap(find.text('Déconnexion'));
    await settle(t);
    expect(find.byKey(const Key('welcome-login')), findsOneWidget);
    await finish(t);
  });
}
