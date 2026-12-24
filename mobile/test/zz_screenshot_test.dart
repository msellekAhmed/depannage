// Captures pour relecture visuelle (non exécuté par défaut) :
//   flutter test test/zz_screenshot_test.dart --update-goldens --dart-define=SHOTS=/chemin/dossier
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:towzly/core/theme.dart';
import 'package:towzly/main.dart';

const dir = String.fromEnvironment('SHOTS');

Future<void> loadFont(String family, List<String> files) async {
  final l = FontLoader(family);
  for (final f in files) {
    l.addFont(Future.value(ByteData.sublistView(File(f).readAsBytesSync())));
  }
  await l.load();
}

void main() {
  testWidgets('captures', (t) async {
    const fonts = '/opt/flutter/bin/cache/artifacts/material_fonts';
    await t.runAsync(() async {
      await loadFont('Roboto', ['$fonts/Roboto-Regular.ttf', '$fonts/Roboto-Medium.ttf', '$fonts/Roboto-Bold.ttf', '$fonts/Roboto-Black.ttf']);
      await loadFont('MaterialIcons', ['$fonts/MaterialIcons-Regular.otf']);
    });
    for (final (name, size, scale) in [('accueil-360x780', const Size(360, 780), 1.0), ('accueil-petit-320x568', const Size(320, 568), 1.0), ('accueil-texte-agrandi', const Size(360, 780), 1.3)]) {
      t.view.devicePixelRatio = 3;
      t.view.physicalSize = size * 3;
      t.view.padding = const FakeViewPadding(top: 72, bottom: 72);
      t.platformDispatcher.textScaleFactorTestValue = scale;
      final base = Brand.theme();
      final theme = base.copyWith(
        textTheme: base.textTheme.apply(fontFamily: 'Roboto'),
        filledButtonTheme: FilledButtonThemeData(style: base.filledButtonTheme.style!.copyWith(textStyle: const WidgetStatePropertyAll(TextStyle(fontFamily: 'Roboto', fontWeight: FontWeight.w700)))),
      );
      await t.pumpWidget(MaterialApp(debugShowCheckedModeBanner: false, theme: theme, home: DefaultTextStyle.merge(style: const TextStyle(fontFamily: 'Roboto'), child: const WelcomeScreen())));
      await t.runAsync(() async {
        for (final e in find.byType(Image).evaluate()) {
          await precacheImage((e.widget as Image).image, e);
        }
      });
      await t.pumpAndSettle();
      await expectLater(find.byType(WelcomeScreen), matchesGoldenFile('$dir/$name.png'));
    }
    t.view.reset();
    t.platformDispatcher.clearTextScaleFactorTestValue();
  }, skip: dir.isEmpty);
}
