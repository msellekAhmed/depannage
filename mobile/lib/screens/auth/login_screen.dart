import 'package:flutter/material.dart';

import '../../core/api.dart';
import '../../widgets/common.dart';
import 'forgot_password_screen.dart';
import 'otp_screen.dart';
import 'register_screen.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});
  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final id = TextEditingController(), pwd = TextEditingController(), mfa = TextEditingController();
  bool needMfa = false, busy = false;

  Future<void> login() async {
    setState(() => busy = true);
    try {
      final r = await Api.I.post('/auth/login', {'identifier': id.text.trim(), 'password': pwd.text, if (needMfa) 'mfaCode': mfa.text});
      await Api.I.setSession(Map<String, dynamic>.from(r));
    } on ApiException catch (e) {
      if (!mounted) return;
      if (e.code == 'MFA_CODE_REQUIRED') {
        setState(() => needMfa = true);
      } else if (e.code == 'PHONE_NOT_VERIFIED') {
        // L'identifiant saisi peut être l'e-mail : le code est rattaché au téléphone du compte, renvoyé par l'API
        final d = e.details is Map ? e.details as Map : const {};
        Navigator.push(context, MaterialPageRoute(builder: (_) => OtpScreen(
              phone: d['phone'] ?? id.text.trim(), devCode: d['devCode'], channel: d['channel'], sentTo: d['sentTo'],
              verifyPath: '/auth/verify-phone', resendPath: '/auth/send-otp',
            )));
      } else {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message)));
      }
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Connexion impossible, réessayez dans un instant.')));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Connexion')),
        body: AutofillGroup(
          child: ListView(padding: const EdgeInsets.all(20), children: [
            TextField(controller: id, decoration: const InputDecoration(labelText: 'Téléphone ou e-mail'), autofillHints: const [AutofillHints.username]),
            const SizedBox(height: 12),
            TextField(controller: pwd, decoration: const InputDecoration(labelText: 'Mot de passe'), obscureText: true, autofillHints: const [AutofillHints.password]),
            Align(
              alignment: Alignment.centerRight,
              child: TextButton(
                key: const Key('forgot-password-link'),
                onPressed: () async {
                  final used = await Navigator.push<String>(context, MaterialPageRoute(builder: (_) => ForgotPasswordScreen(initialIdentifier: id.text.trim())));
                  if (used != null && mounted) setState(() { id.text = used; pwd.clear(); });
                },
                child: const Text('Mot de passe oublié ?'),
              ),
            ),
            if (needMfa) ...[const SizedBox(height: 4), TextField(key: const Key('mfa-code'), controller: mfa, autofocus: true, decoration: const InputDecoration(labelText: 'Code d’authentification (6 chiffres)', helperText: 'Code affiché par votre application d’authentification'), keyboardType: TextInputType.number, maxLength: 6, onSubmitted: (_) => login())],
            const SizedBox(height: 20),
            BusyButton('Se connecter', busy: busy, onPressed: login),
            TextButton(onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const RegisterScreen())), child: const Text('Créer un compte')),
          ]),
        ),
      );
}
