import 'package:flutter/material.dart';

import '../../core/api.dart';
import '../../core/theme.dart';
import '../../widgets/common.dart';
import '../../core/i18n.dart';

/// Règle du serveur : 10 caractères minimum, avec une majuscule, une minuscule et un chiffre.
bool strongPassword(String p) => p.length >= 10 && RegExp('[A-Z]').hasMatch(p) && RegExp('[a-z]').hasMatch(p) && RegExp(r'\d').hasMatch(p);

/// Mot de passe oublié : un code est envoyé (e-mail par défaut, SMS selon le serveur), puis on choisit un nouveau mot de passe.
class ForgotPasswordScreen extends StatefulWidget {
  final String initialIdentifier;
  const ForgotPasswordScreen({super.key, this.initialIdentifier = ''});
  @override
  State<ForgotPasswordScreen> createState() => _ForgotPasswordScreenState();
}

class _ForgotPasswordScreenState extends State<ForgotPasswordScreen> {
  late final id = TextEditingController(text: widget.initialIdentifier);
  final code = TextEditingController(), pwd = TextEditingController();
  bool sent = false, busy = false;
  String? devCode, channel;

  Future<void> send() async {
    setState(() => busy = true);
    final r = await runAction(context, () => Api.I.post('/auth/forgot-password', {'phone': id.text.trim()}));
    if (!mounted) return;
    setState(() {
      busy = false;
      if (r is Map) {
        sent = true;
        devCode = r['devCode'];
        channel = r['channel'];
      }
    });
  }

  Future<void> reset() async {
    setState(() => busy = true);
    final r = await runAction(context, () => Api.I.post('/auth/reset-password', {'phone': id.text.trim(), 'code': code.text.trim(), 'newPassword': pwd.text}),
        success: tr('Mot de passe modifié : connectez-vous avec le nouveau mot de passe.'));
    if (!mounted) return;
    setState(() => busy = false);
    if (r != null) Navigator.pop(context, id.text.trim());
  }

  @override
  Widget build(BuildContext context) {
    final byEmail = (channel ?? 'email') == 'email';
    return Scaffold(
      appBar: AppBar(title: Text(tr('Mot de passe oublié'))),
      body: AutofillGroup(
        child: ListView(padding: const EdgeInsets.all(20), children: [
          if (!sent) ...[
            Text(tr('Indiquez l’adresse e-mail ou le téléphone de votre compte : nous vous envoyons un code pour choisir un nouveau mot de passe.')),
            const SizedBox(height: 16),
            TextField(
              key: const Key('forgot-id'), controller: id, autofocus: widget.initialIdentifier.isEmpty,
              decoration: InputDecoration(labelText: tr('E-mail ou téléphone du compte')), keyboardType: TextInputType.emailAddress,
              autofillHints: const [AutofillHints.username], onChanged: (_) => setState(() {}),
            ),
            const SizedBox(height: 20),
            BusyButton(tr('Recevoir un code'), busy: busy, onPressed: id.text.trim().length >= 3 ? send : null),
          ] else ...[
            Text(byEmail
                ? tr('Si un compte existe, un code à 6 chiffres a été envoyé à son adresse e-mail. Pensez à regarder dans vos courriers indésirables.')
                : tr('Si un compte existe, un code à 6 chiffres a été envoyé par SMS.'), key: const Key('forgot-sent')),
            const SizedBox(height: 16),
            TextField(
              key: const Key('forgot-code'), controller: code, keyboardType: TextInputType.number, maxLength: 6, autofillHints: const [AutofillHints.oneTimeCode],
              decoration: InputDecoration(labelText: byEmail ? tr('Code reçu par e-mail') : tr('Code reçu par SMS')), onChanged: (_) => setState(() {}),
            ),
            if (devCode != null) InfoBanner(tr('Mode développement — code : {devCode}', {'devCode': devCode}), color: Brand.teal),
            const SizedBox(height: 8),
            TextField(
              key: const Key('forgot-password'), controller: pwd, obscureText: true, autofillHints: const [AutofillHints.newPassword],
              decoration: InputDecoration(labelText: tr('Nouveau mot de passe'), helperText: tr('10 caractères minimum, avec majuscule, minuscule et chiffre')),
              onChanged: (_) => setState(() {}),
            ),
            const SizedBox(height: 20),
            BusyButton(tr('Modifier le mot de passe'), busy: busy, onPressed: code.text.trim().length == 6 && strongPassword(pwd.text) ? reset : null),
            TextButton(onPressed: busy ? null : send, child: Text(tr('Renvoyer un code'))),
          ],
        ]),
      ),
    );
  }
}
