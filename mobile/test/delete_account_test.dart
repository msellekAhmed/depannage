import 'package:towzly/widgets/common.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('la suppression du compte demande une confirmation et peut être annulée', (t) async {
    await t.pumpWidget(MaterialApp(home: Builder(builder: (c) => TextButton(onPressed: () => confirmDeleteAccount(c), child: const Text('go')))));
    await t.tap(find.text('go'));
    await t.pumpAndSettle();
    expect(find.text('Supprimer mon compte ?'), findsOneWidget);
    expect(find.textContaining('définitive'), findsOneWidget);
    expect(find.byKey(const Key('confirm-delete-account')), findsOneWidget);
    await t.tap(find.text('Annuler'));
    await t.pumpAndSettle();
    expect(find.text('Supprimer mon compte ?'), findsNothing);
  });
}
