import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:towzly/core/api.dart';
import 'package:towzly/core/country.dart';
import 'package:towzly/core/i18n.dart';
import 'package:towzly/core/realtime.dart';
import 'package:towzly/main.dart';
import 'package:towzly/screens/pro/company_screen.dart';
import 'package:towzly/screens/pro/dossier_screen.dart';
import 'package:towzly/screens/pro/pro_home.dart';

dynamic fx(String name) => jsonDecode(File('test/fixtures/$name.json').readAsStringSync());

/// Inscription des professionnels dans l'application (comme sur le site), animation de lancement et
/// message de validation du dossier.
void main() {
  final calls = <(String, String, dynamic)>[];
  List<String> roles = ['PROVIDER'];
  Map<String, dynamic>? registerError;

  setUpAll(() async {
    await initializeDateFormatting('fr_FR');
    await initializeDateFormatting('en_GB');
    TestWidgetsFlutterBinding.ensureInitialized();
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(const MethodChannel('plugins.it_nomads.com/flutter_secure_storage'), (_) async => null);
  });

  setUp(() {
    CountryStore.I.countries = List<Map<String, dynamic>>.from(fx('countries'));
    CountryStore.I.code = 'FR';
    Api.I.country = 'FR';
    Lang.set('fr');
    Api.I.dio.interceptors.add(InterceptorsWrapper(onRequest: (o, h) {
      calls.add((o.method, o.path, o.data));
      final p = o.path, scope = o.queryParameters['scope'];
      Response ok(dynamic d) => Response(requestOptions: o, statusCode: 200, data: d);
      if (p == '/providers/register' && registerError != null) {
        return h.reject(DioException(requestOptions: o, response: Response(requestOptions: o, statusCode: 409, data: registerError)));
      }
      final data = switch (p) {
        '/providers/register' => {'providerId': 'p1', 'phone': '0612345678', 'channel': 'email', 'sentTo': 'l***@exemple.fr', 'devCode': '123456'},
        '/auth/verify-phone' => {'accessToken': 'a', 'refreshToken': 'r', 'user': {'id': 'new-pro', 'firstName': 'Léo', 'lastName': 'Léger', 'roles': roles}},
        '/geo/countries' => fx('countries'),
        '/providers/me' => fx('provider_dossier'),
        '/companies/me' => fx('company_me'),
        '/catalog/services' => fx('services'),
        '/providers/missions' => fx(scope == 'offers' ? 'offers' : scope == 'active' ? 'active' : 'history'),
        '/providers/earnings' => fx('earnings'),
        '/companies/me/revenue' => {'completedMissions': 0, 'cashCollectedCents': 0, 'averagePriceCents': 0, 'platformFeesCents': 0, 'missionsByMember': []},
        '/companies/me/interventions' => <dynamic>[],
        _ => <String, dynamic>{},
      };
      h.resolve(ok(data));
    }));
  });

  tearDown(() {
    Api.I.dio.interceptors.clear();
    Api.I.user = null;
    Api.I.accessToken = null;
    Realtime.I.disconnect();
    calls.clear();
    roles = ['PROVIDER'];
    registerError = null;
    Lang.set('fr');
  });

  Future<void> settle(WidgetTester t, [int n = 8]) async {
    for (var i = 0; i < n; i++) {
      await t.pump(const Duration(milliseconds: 200));
    }
  }

  Future<void> openRegister(WidgetTester t) async {
    t.view.devicePixelRatio = 1;
    t.view.physicalSize = const Size(360, 2400);
    addTearDown(t.view.reset);
    await t.pumpWidget(const DepannageApp(splash: false));
    await settle(t, 2);
    await t.tap(find.byKey(const Key('welcome-pro')));
    await settle(t, 3);
  }

  Future<void> tapKey(WidgetTester t, String key) async {
    await t.ensureVisible(find.byKey(Key(key)));
    await t.tap(find.byKey(Key(key)));
    await t.pump();
  }

  Future<void> fillAccount(WidgetTester t) async {
    await t.enterText(find.byKey(const Key('pro-city')), 'Lyon');
    await t.enterText(find.byKey(const Key('pro-first')), 'Léo');
    await t.enterText(find.byKey(const Key('pro-last')), 'Léger');
    await t.enterText(find.byKey(const Key('pro-phone')), '0612345678');
    await t.enterText(find.byKey(const Key('pro-email')), 'leo@exemple.fr');
    await t.enterText(find.byKey(const Key('pro-password')), 'Sup3rSecretPass');
  }

  /// Ferme l'application (minuteries de l'espace dépanneur arrêtées).
  Future<void> close(WidgetTester t) async {
    await t.pumpWidget(const SizedBox());
    Realtime.I.disconnect();
    await t.pump(const Duration(seconds: 25));
  }

  Map<String, dynamic> registerBody() => Map<String, dynamic>.from(calls.lastWhere((c) => c.$2 == '/providers/register').$3);

  testWidgets('indépendant : contrôles du formulaire, envoi, code puis dossier ouvert', (t) async {
    await openRegister(t);
    expect(find.text('Devenir dépanneur partenaire'), findsOneWidget);
    await t.tap(find.byKey(const Key('pro-kind-independent')));
    await settle(t, 2);
    final submit = find.descendant(of: find.byKey(const Key('pro-submit')), matching: find.byType(FilledButton));
    expect(t.widget<FilledButton>(submit).onPressed, isNull, reason: 'conditions non acceptées');

    await fillAccount(t);
    await t.enterText(find.byKey(const Key('pro-password')), 'faible');
    await t.enterText(find.byKey(const Key('pro-siret')), '1234');
    await tapKey(t, 'pro-terms');
    await tapKey(t, 'pro-privacy');
    await tapKey(t, 'pro-submit');
    await settle(t, 2);
    expect(calls.where((c) => c.$2 == '/providers/register'), isEmpty, reason: 'formulaire invalide : rien n’est envoyé');
    expect(find.text('14 chiffres'), findsWidgets);
    expect(find.text('10 caractères, majuscule, minuscule, chiffre'), findsWidgets);

    await t.enterText(find.byKey(const Key('pro-password')), 'Sup3rSecretPass');
    await t.enterText(find.byKey(const Key('pro-siret')), '123 456 789 00012');
    await tapKey(t, 'pro-submit');
    await settle(t);
    final b = registerBody();
    expect(b['accountType'], 'INDEPENDENT');
    expect(b['siret'], '12345678900012', reason: 'espaces retirés en France');
    expect(b['legalStatus'], 'Micro-entreprise');
    expect(b.containsKey('address'), isFalse);
    expect(b['account'], {'firstName': 'Léo', 'lastName': 'Léger', 'phone': '0612345678', 'email': 'leo@exemple.fr', 'city': 'Lyon', 'password': 'Sup3rSecretPass', 'acceptTerms': true, 'acceptPrivacy': true});

    // Code de vérification, puis le dossier à compléter s'ouvre par-dessus l'espace dépanneur
    expect(find.textContaining('l***@exemple.fr'), findsOneWidget);
    await t.enterText(find.byKey(const Key('otp-code')), '123456');
    await t.pump();
    await t.tap(find.text('Valider'));
    await settle(t, 10);
    expect(calls.any((c) => c.$2 == '/auth/verify-phone' && (c.$3 as Map)['code'] == '123456'), isTrue);
    expect(find.byType(ProDossierScreen), findsOneWidget);
    expect(find.byType(ProHome, skipOffstage: false), findsOneWidget);
    t.state<NavigatorState>(find.byType(Navigator).first).pop();
    await settle(t, 4);
    expect(find.byType(ProHome), findsOneWidget);
    await close(t);
  });

  testWidgets('entreprise : valeurs par défaut comme sur le site, espace entreprise ouvert', (t) async {
    roles = ['PROVIDER', 'COMPANY_ADMIN'];
    await openRegister(t);
    await t.tap(find.byKey(const Key('pro-kind-company')));
    await settle(t, 2);
    await fillAccount(t);
    await t.enterText(find.byKey(const Key('pro-legal-name')), 'Remorquage Rapide SAS');
    await t.enterText(find.byKey(const Key('pro-siret')), '98765432100019');
    await t.enterText(find.byKey(const Key('pro-head-office')), '2 rue des Lilas, 69003 Lyon');
    await tapKey(t, 'pro-terms');
    await tapKey(t, 'pro-privacy');
    await tapKey(t, 'pro-submit');
    await settle(t);
    final b = registerBody();
    expect(b['accountType'], 'COMPANY');
    expect(b['ownerIsTechnician'], isTrue);
    expect(b['company'], {
      'legalName': 'Remorquage Rapide SAS', 'siret': '98765432100019', 'headOfficeAddress': '2 rue des Lilas, 69003 Lyon', 'billingAddress': '2 rue des Lilas, 69003 Lyon',
      'legalRepresentative': 'Léo Léger', 'billingEmail': 'leo@exemple.fr',
    });
    await t.enterText(find.byKey(const Key('otp-code')), '123456');
    await t.pump();
    await t.tap(find.text('Valider'));
    await settle(t, 10);
    expect(find.byType(CompanyScreen), findsOneWidget);
    await close(t);
  });

  testWidgets('entreprise dont le responsable n’intervient pas : espace entreprise comme accueil', (t) async {
    roles = ['COMPANY_ADMIN'];
    await openRegister(t);
    await t.tap(find.byKey(const Key('pro-kind-company')));
    await settle(t, 2);
    await fillAccount(t);
    await t.enterText(find.byKey(const Key('pro-legal-name')), 'Remorquage Rapide SAS');
    await t.enterText(find.byKey(const Key('pro-siret')), '98765432100019');
    await t.enterText(find.byKey(const Key('pro-head-office')), '2 rue des Lilas, 69003 Lyon');
    await tapKey(t, 'pro-owner-technician');
    await tapKey(t, 'pro-terms');
    await tapKey(t, 'pro-privacy');
    await tapKey(t, 'pro-submit');
    await settle(t);
    expect(registerBody()['ownerIsTechnician'], isFalse);
    await t.enterText(find.byKey(const Key('otp-code')), '123456');
    await t.pump();
    await t.tap(find.text('Valider'));
    await settle(t, 10);
    final company = t.widget<CompanyScreen>(find.byType(CompanyScreen));
    expect(company.root, isTrue, reason: 'pas d’écran en double par-dessus');
    expect(find.byType(CompanyScreen), findsOneWidget);
    await close(t);
  });

  testWidgets('erreur du serveur affichée (téléphone déjà utilisé), on reste sur le formulaire', (t) async {
    registerError = {'code': 'PHONE_TAKEN', 'message': 'Ce numéro est déjà utilisé'};
    await openRegister(t);
    await t.tap(find.byKey(const Key('pro-kind-independent')));
    await settle(t, 2);
    await fillAccount(t);
    await t.enterText(find.byKey(const Key('pro-siret')), '12345678900012');
    await tapKey(t, 'pro-terms');
    await tapKey(t, 'pro-privacy');
    await tapKey(t, 'pro-submit');
    await settle(t, 3);
    expect(find.text('Ce numéro est déjà utilisé'), findsOneWidget);
    expect(find.byKey(const Key('pro-submit')), findsOneWidget);
  });

  testWidgets('pays anglophone : formulaire en anglais, numéro local accepté', (t) async {
    await openRegister(t);
    await CountryStore.I.set('GB');
    await settle(t, 2);
    await t.tap(find.byKey(const Key('pro-kind-independent')));
    await settle(t, 2);
    expect(find.text('Your account'), findsOneWidget);
    expect(find.text('Company number'), findsOneWidget);
    await fillAccount(t);
    await t.enterText(find.byKey(const Key('pro-siret')), 'SC 123456');
    await tapKey(t, 'pro-terms');
    await tapKey(t, 'pro-privacy');
    await tapKey(t, 'pro-submit');
    await settle(t);
    expect(registerBody()['siret'], 'SC 123456');
  });

  testWidgets('Maroc : toute l’application en arabe, de droite à gauche ; mot de passe visible à la demande', (t) async {
    t.view.devicePixelRatio = 1;
    t.view.physicalSize = const Size(360, 1200);
    addTearDown(t.view.reset);
    await t.pumpWidget(const DepannageApp(splash: false));
    await settle(t, 2);
    await CountryStore.I.set('MA');
    await settle(t, 2);
    expect(find.text('طلب مساعدة على الطريق'), findsOneWidget);
    expect(find.text('هل أنت مُصلِح؟ كن شريكاً'), findsOneWidget);
    expect(Directionality.of(t.element(find.text('طلب مساعدة على الطريق'))), TextDirection.rtl);
    // Logo de la dépanneuse au-dessus du texte « Vous êtes dépanneur ? »
    final logo = find.descendant(of: find.byKey(const Key('welcome-pro')), matching: find.byType(Image));
    expect(logo, findsOneWidget);
    expect(t.getRect(logo).bottom, lessThanOrEqualTo(t.getRect(find.text('هل أنت مُصلِح؟ كن شريكاً')).top));
    await t.tap(find.byKey(const Key('welcome-login')));
    await settle(t, 3);
    expect(find.text('تسجيل الدخول'), findsWidgets);
    await t.enterText(find.byKey(const Key('login-password')), 'Secret123abc');
    await t.pump();
    EditableText field() => t.widget<EditableText>(find.descendant(of: find.byKey(const Key('login-password')), matching: find.byType(EditableText)));
    expect(field().obscureText, isTrue, reason: 'masqué par défaut');
    await t.tap(find.byKey(const Key('toggle-password')));
    await t.pump();
    expect(field().obscureText, isFalse, reason: 'affiché après appui sur l’œil');
    expect(find.byTooltip('إخفاء كلمة المرور'), findsOneWidget);
    await t.tap(find.byKey(const Key('toggle-password')));
    await t.pump();
    expect(field().obscureText, isTrue);
    await CountryStore.I.set('FR');
    await settle(t, 2);
    expect(find.text('Connexion'), findsWidgets);
    expect(Directionality.of(t.element(find.text('Connexion').first)), TextDirection.ltr);
  });

  testWidgets('connexion : lien vers l’inscription professionnelle', (t) async {
    t.view.devicePixelRatio = 1;
    t.view.physicalSize = const Size(360, 1200);
    addTearDown(t.view.reset);
    await t.pumpWidget(const DepannageApp(splash: false));
    await settle(t, 2);
    await t.tap(find.byKey(const Key('welcome-login')));
    await settle(t, 3);
    await t.tap(find.byKey(const Key('login-pro-register')));
    await settle(t, 3);
    expect(find.byKey(const Key('pro-kind-company')), findsOneWidget);
  });

  testWidgets('lancement : animation du logo puis accueil, sans erreur d’affichage', (t) async {
    t.view.devicePixelRatio = 1;
    t.view.physicalSize = const Size(360, 640);
    addTearDown(t.view.reset);
    await t.pumpWidget(const DepannageApp());
    expect(find.byKey(const Key('splash-mark')), findsOneWidget);
    expect(find.byKey(const Key('welcome-login')), findsNothing);
    // Au départ, le camion est centré à 145 dp de large, comme sur l'écran natif
    expect(t.getSize(find.byKey(const Key('splash-mark'))).width, 145);
    expect(t.getCenter(find.byKey(const Key('splash-mark'))), const Offset(180, 320));
    Future<void> run(int ms) async {
      for (var i = 0; i < ms ~/ 100; i++) {
        await t.pump(const Duration(milliseconds: 100));
      }
    }
    // Attente des images : 800 ms au plus (ici le délai de secours, les images ne se chargent pas en test)
    await run(2000);
    expect(find.byKey(const Key('splash-word')), findsOneWidget);
    expect(find.byKey(const Key('welcome-login')), findsNothing);
    await run(1900);
    expect(find.byKey(const Key('splash-mark')), findsNothing);
    expect(find.byKey(const Key('welcome-login')), findsOneWidget);
  });

  testWidgets('lancement : un appui passe l’animation', (t) async {
    await t.pumpWidget(const DepannageApp());
    await t.pump(const Duration(milliseconds: 300));
    await t.tap(find.byKey(const Key('splash-mark')));
    await t.pump(const Duration(milliseconds: 500));
    expect(find.byKey(const Key('welcome-login')), findsOneWidget);
    await t.pump(const Duration(seconds: 3));
  });

  testWidgets('lancement : « animations réduites » respecté', (t) async {
    await t.pumpWidget(const MediaQuery(data: MediaQueryData(disableAnimations: true), child: DepannageApp()));
    await t.pump(const Duration(milliseconds: 850));
    expect(find.byKey(const Key('splash-word')), findsOneWidget, reason: 'logo complet affiché immédiatement');
    await t.pump(const Duration(milliseconds: 700));
    await t.pump(const Duration(milliseconds: 500));
    expect(find.byKey(const Key('welcome-login')), findsOneWidget);
  });

  testWidgets('dossier validé pendant que l’application est ouverte : message et espace mis à jour', (t) async {
    t.view.devicePixelRatio = 1;
    t.view.physicalSize = const Size(400, 1600);
    addTearDown(t.view.reset);
    await Api.I.setSession({...Map<String, dynamic>.from(fx('session_pro')), 'accessToken': 'a', 'refreshToken': 'r'});
    await t.pumpWidget(const MaterialApp(home: ProHome()));
    await settle(t, 4);
    final before = calls.where((c) => c.$2 == '/providers/me').length;
    Realtime.I.emitForTest('notification', {'type': 'PROVIDER_VERIFICATION', 'title': 'Votre compte dépanneur est validé ✅', 'body': 'Bonne nouvelle Léo ! Votre dossier est approuvé.'});
    await settle(t, 3);
    expect(find.textContaining('Votre compte dépanneur est validé'), findsOneWidget);
    expect(calls.where((c) => c.$2 == '/providers/me').length, greaterThan(before));
    // Une autre notification (message du client…) ne déclenche pas ce bandeau
    Realtime.I.emitForTest('notification', {'type': 'MESSAGE', 'title': 'Nouveau message', 'body': 'Bonjour'});
    await settle(t, 2);
    expect(find.text('Nouveau message\nBonjour'), findsNothing);
    await close(t);
  });
}
