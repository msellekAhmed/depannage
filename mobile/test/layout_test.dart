// Affichage sur de vrais formats de téléphone : petit écran, texte agrandi (réglage d'accessibilité Android),
// barre d'état et barre de navigation. Un dépassement (« RenderFlex overflowed ») fait échouer le test.
// Les réponses de l'API sont de vraies réponses du serveur (comptes de démonstration), dans test/fixtures.
import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:towzly/core/api.dart';
import 'package:towzly/core/i18n.dart';
import 'package:towzly/core/country.dart';
import 'package:towzly/core/realtime.dart';
import 'package:towzly/core/theme.dart';
import 'package:towzly/main.dart';
import 'package:towzly/screens/auth/login_screen.dart';
import 'package:towzly/screens/auth/register_screen.dart';
import 'package:towzly/screens/customer/customer_home.dart';
import 'package:towzly/screens/customer/order_wizard.dart';
import 'package:towzly/screens/customer/request_screen.dart';
import 'package:towzly/screens/pro/pro_home.dart';

dynamic fx(String name) => jsonDecode(File('test/fixtures/$name.json').readAsStringSync());

/// Formats testés : largeur × hauteur (points), taille du texte.
const formats = <(String, Size, double)>[
  ('petit écran 320×568', Size(320, 568), 1.0),
  ('téléphone courant 360×760', Size(360, 760), 1.0),
  ('texte agrandi ×1,3', Size(360, 760), 1.3),
  ('texte très agrandi ×1,6', Size(360, 760), 1.6),
];

dynamic route(RequestOptions o) {
  final p = o.path, scope = o.queryParameters['scope'];
  if (p == '/requests' && o.method == 'GET') return fx('requests');
  if (p.endsWith('/messages') || p == '/catalog/preset-messages') return <dynamic>[];
  if (p.startsWith('/requests/') && o.method == 'GET') return fx('request_detail');
  if (p == '/customers/vehicles') return fx('vehicles');
  if (p == '/catalog/categories') return fx('categories');
  if (p == '/geo/countries') return fx('countries');
  if (p == '/providers/me') return fx('provider_me');
  if (p == '/providers/missions') {
    return fx(scope == 'offers'
        ? 'offers'
        : scope == 'active'
            ? 'active'
            : 'history');
  }
  if (p == '/providers/earnings') return fx('earnings');
  return <String, dynamic>{};
}

Future<void> setFormat(WidgetTester t, Size size, double scale) async {
  t.view.devicePixelRatio = 1;
  t.view.physicalSize = size;
  t.view.padding = const FakeViewPadding(top: 24, bottom: 48);
  t.view.viewPadding = const FakeViewPadding(top: 24, bottom: 48);
  t.platformDispatcher.textScaleFactorTestValue = scale;
}

Future<void> show(WidgetTester t, Widget w) async {
  await t.pumpWidget(MaterialApp(theme: Brand.theme(), home: w));
  for (var i = 0; i < 6; i++) {
    await t.pump(const Duration(milliseconds: 300));
  }
}

/// Capture les erreurs d'affichage pendant [body] et échoue avec le widget en cause et son fichier.
Future<void> noOverflow(Future<void> Function() body) async {
  final errors = <FlutterErrorDetails>[];
  final previous = FlutterError.onError;
  FlutterError.onError = errors.add;
  try {
    await body();
  } finally {
    FlutterError.onError = previous;
  }
  if (errors.isEmpty) return;
  fail(errors
      .map((d) {
        final text = d.toString();
        final cause = RegExp(r'The relevant error-causing widget was:\s*\n\s*(.+\n.+)').firstMatch(text)?.group(1)?.trim() ?? '';
        return '${d.exceptionAsString().split('\n').first} → $cause';
      })
      .toSet()
      .join('\n'));
}

void main() {
  setUpAll(() async {
    await initializeDateFormatting('fr_FR');
    TestWidgetsFlutterBinding.ensureInitialized();
    // Trousseau et GPS absents en test
    for (final ch in ['plugins.it_nomads.com/flutter_secure_storage', 'flutter.baseflow.com/geolocator_android', 'flutter.baseflow.com/geolocator']) {
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(MethodChannel(ch), (_) async => null);
    }
    CountryStore.I.countries = List<Map<String, dynamic>>.from(fx('countries'));
  });

  setUp(() {
    Api.I.dio.interceptors
      ..clear()
      ..add(InterceptorsWrapper(onRequest: (o, h) => h.resolve(Response(requestOptions: o, statusCode: 200, data: route(o)))));
  });

  tearDown(() {
    Api.I.dio.interceptors.clear();
    Api.I.user = null;
    Api.I.accessToken = null;
  });

  void asUser(String fixture) {
    Api.I.user = SessionUser.fromJson(Map<String, dynamic>.from(fx(fixture)['user']));
    Api.I.accessToken = 'test';
  }

  final screens = <String, (String?, Widget Function())>{
    'accueil': (null, () => const WelcomeScreen()),
    'connexion': (null, () => const LoginScreen()),
    'inscription': (null, () => const RegisterScreen()),
    'demande sans compte': (null, () => const RegisterScreen(guest: true)),
    'client : mes demandes': ('session_client', () => const CustomerHome()),
    'client : nouvelle demande': ('session_client', () => const OrderWizard()),
    'client : suivi de la demande': ('session_client', () => RequestScreen(id: fx('request_detail')['id'])),
    'dépanneur : missions': ('session_pro', () => const ProHome()),
  };

  // Chaque écran en français, puis en anglais (pays non francophone : textes souvent plus longs)
  for (final lang in ['fr', 'en']) {
    for (final (label, size, scale) in formats) {
      group('$label [$lang]', () {
        setUp(() => Lang.code = lang);
        tearDown(() => Lang.code = 'fr');
        screens.forEach((name, s) {
          testWidgets(name, (t) async {
            await setFormat(t, size, scale);
            addTearDown(t.view.reset);
            addTearDown(t.platformDispatcher.clearTextScaleFactorTestValue);
            if (s.$1 != null) asUser(s.$1!);
            await noOverflow(() => show(t, s.$2()));
            // Démonte l'écran (minuteries, flux temps réel) avant la fin du test
            await t.pumpWidget(const SizedBox());
            Realtime.I.disconnect();
            await t.pump(const Duration(seconds: 5));
          });
        });

        testWidgets('dépanneur : historique et revenus', (t) async {
          await setFormat(t, size, scale);
          addTearDown(t.view.reset);
          addTearDown(t.platformDispatcher.clearTextScaleFactorTestValue);
          asUser('session_pro');
          await show(t, const ProHome());
          for (final tab in [tr('Historique'), tr('Revenus')]) {
            await noOverflow(() async {
              await t.tap(find.text(tab).last);
              for (var i = 0; i < 4; i++) {
                await t.pump(const Duration(milliseconds: 300));
              }
            });
          }
          await t.pumpWidget(const SizedBox());
          Realtime.I.disconnect();
          await t.pump(const Duration(seconds: 5));
        });
      });
    }
  }
}
