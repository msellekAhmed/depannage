import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:towzly/core/api.dart';
import 'package:towzly/core/country.dart';
import 'package:towzly/core/country_notice.dart';
import 'package:towzly/core/format.dart';
import 'package:towzly/screens/auth/register_screen.dart';

/// Pays ouverts (France, Maroc) et pays où l'inscription est possible avec un avertissement traduit.
void main() {
  final countries = [
    {'code': 'FR', 'name': 'France', 'phonePrefix': '+33', 'currency': 'EUR', 'launched': true},
    {'code': 'MA', 'name': 'Maroc', 'phonePrefix': '+212', 'currency': 'MAD', 'launched': true},
    {'code': 'NL', 'name': 'Pays-Bas', 'phonePrefix': '+31', 'currency': 'EUR', 'launched': false},
    {'code': 'ES', 'name': 'Espagne', 'phonePrefix': '+34', 'currency': 'EUR', 'launched': false},
  ];
  Map<String, dynamic>? registered;

  setUpAll(() {
    TestWidgetsFlutterBinding.ensureInitialized();
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(const MethodChannel('plugins.it_nomads.com/flutter_secure_storage'), (_) async => null);
  });

  setUp(() {
    CountryStore.I.countries = List<Map<String, dynamic>>.from(countries);
    Api.I.dio.interceptors.add(InterceptorsWrapper(onRequest: (o, h) {
      if (o.path == '/geo/countries') return h.resolve(Response(requestOptions: o, statusCode: 200, data: countries));
      if (o.path == '/auth/register') {
        registered = {...Map<String, dynamic>.from(o.data), 'X-Country': o.headers['x-country']};
        return h.resolve(Response(requestOptions: o, statusCode: 201, data: {'otpSent': true, 'phone': '+31612345678', 'channel': 'email', 'sentTo': 'd***@exemple.nl'}));
      }
      h.resolve(Response(requestOptions: o, statusCode: 200, data: <String, dynamic>{}));
    }));
  });
  tearDown(() async {
    Api.I.dio.interceptors.clear();
    registered = null;
    await CountryStore.I.set('FR');
  });

  test('langue de l’avertissement : téléphone, sinon pays, sinon anglais', () {
    expect(noticeLang(['nl-NL'], 'NL'), 'nl');
    expect(noticeLang(['fr-BE', 'nl-BE'], 'BE'), 'fr');
    expect(noticeLang(['sv-SE'], 'DE'), 'de');
    expect(noticeLang(['sv-SE'], 'SE'), 'en');
    expect(noticeLang(['ar-MA'], 'DZ'), 'ar');
    // Téléphone en français mais pays non francophone : l'interface est en anglais, l'avertissement aussi
    expect(noticeLang(['fr-FR'], 'SE'), 'en');
    expect(noticeLang(['fr-FR', 'es-ES'], 'ES'), 'es');
    expect(noticeLang(['fr-FR'], 'NL'), 'nl');
    expect(noticeLang(['fr-CH'], 'CH'), 'fr');
    expect(countryNotice.keys, containsAll(['fr', 'en', 'nl', 'de', 'es', 'it', 'pt', 'pl', 'ar']));
  });

  test('montants en dirhams et fourchette par dépanneur', () {
    expect(eur(38000, 'MAD'), matches(RegExp(r'^380\sDH$')));
    expect(priceRange({'approxMinCents': 34000, 'approxMaxCents': 47000}, 'MAD'), matches(RegExp(r'^340\sDH – 470\sDH$')));
    expect(priceRange({'approxPriceCents': 14950, 'approxMinCents': 14950, 'approxMaxCents': 14950}), matches(RegExp(r'^149,50\s€$')));
  });

  Future<void> pump(WidgetTester t, Widget w) async {
    t.view.devicePixelRatio = 1;
    t.view.physicalSize = const Size(360, 900);
    addTearDown(t.view.reset);
    await t.pumpWidget(MaterialApp(home: w));
    await t.pump();
  }

  testWidgets('France et Maroc : pas d’avertissement', (t) async {
    await CountryStore.I.set('MA');
    await pump(t, const Scaffold(body: CountryNotice(langs: ['fr-FR'])));
    expect(find.byKey(const Key('country-notice')), findsNothing);
    await CountryStore.I.set('FR');
    await t.pump();
    expect(find.byKey(const Key('country-notice')), findsNothing);
  });

  testWidgets('Pays-Bas : avertissement en néerlandais (téléphone en néerlandais), en arabe de droite à gauche', (t) async {
    await CountryStore.I.set('NL');
    await pump(t, const Scaffold(body: Column(children: [CountryNotice(langs: ['nl-NL']), CountryNotice(langs: ['ar'])])));
    expect(find.textContaining('Nog niet beschikbaar in uw land'), findsOneWidget);
    expect(find.textContaining('U kunt zich gewoon verder registreren'), findsOneWidget);
    final rtl = t.widget<Directionality>(find.descendant(of: find.byKey(const Key('country-notice')).last, matching: find.byType(Directionality)).first);
    expect(rtl.textDirection, TextDirection.rtl);
  });

  testWidgets('inscription aux Pays-Bas : écran en anglais, pays, ville obligatoire, avertissement, envoi', (t) async {
    await CountryStore.I.set('NL');
    await pump(t, const RegisterScreen());
    expect(find.text('🇳🇱 Netherlands ▾'), findsOneWidget);
    expect(find.text('Create an account'), findsOneWidget, reason: 'pays non francophone : interface en anglais');
    expect(find.byKey(const Key('country-notice')), findsOneWidget);
    final fields = find.byType(TextField);
    await t.enterText(fields.at(0), 'Daan');
    await t.enterText(fields.at(1), 'de Vries');
    await t.enterText(find.byKey(const Key('register-email')), 'daan@exemple.nl');
    await t.enterText(find.widgetWithText(TextField, 'Password'), 'Sup3rSecretPass');
    await t.enterText(find.widgetWithText(TextField, 'Mobile phone (+31)'), '0612345678');
    for (final box in [find.byType(CheckboxListTile).at(0), find.byType(CheckboxListTile).at(1)]) {
      await t.ensureVisible(box);
      await t.tap(box);
      await t.pump();
    }
    final button = find.widgetWithText(FilledButton, 'Create my account');
    expect(t.widget<FilledButton>(button).onPressed, isNull, reason: 'ville obligatoire');
    await t.enterText(find.byKey(const Key('register-city')), 'Amsterdam');
    await t.pump();
    expect(t.widget<FilledButton>(button).onPressed, isNotNull);
    await t.ensureVisible(button);
    await t.tap(button);
    for (var i = 0; i < 5; i++) {
      await t.pump(const Duration(milliseconds: 100));
    }
    expect(registered, containsPair('city', 'Amsterdam'));
    expect(registered, containsPair('X-Country', 'NL'));
  });

  testWidgets('choix du pays pendant l’inscription : la langue change aussitôt, la saisie est conservée', (t) async {
    await CountryStore.I.set('FR');
    await pump(t, const RegisterScreen());
    expect(find.text('Créer un compte'), findsOneWidget);
    await t.enterText(find.byType(TextField).at(0), 'Daan');
    // Espagne : anglais
    await CountryStore.I.set('ES');
    await t.pump();
    expect(find.text('Create an account'), findsOneWidget);
    expect(find.text('First name'), findsOneWidget);
    expect(find.text('Créer un compte'), findsNothing);
    expect(find.text('Daan'), findsOneWidget, reason: 'saisie conservée');
    // Maroc : arabe, écrit de droite à gauche
    await CountryStore.I.set('MA');
    await t.pump();
    expect(find.text('إنشاء حساب'), findsOneWidget);
    expect(find.text('الاسم الشخصي'), findsOneWidget);
    expect(find.text('Daan'), findsOneWidget);
    // Belgique : retour au français, de gauche à droite
    await CountryStore.I.set('BE');
    await t.pump();
    expect(find.text('Créer un compte'), findsOneWidget);
    expect(find.text('Prénom'), findsOneWidget);
    expect(find.text('Daan'), findsOneWidget);
  });
}
