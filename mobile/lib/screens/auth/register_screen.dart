import 'package:flutter/material.dart';
import '../../core/country.dart';
import '../../core/country_notice.dart';
import '../../widgets/address_search.dart';

import '../../core/api.dart';
import '../../widgets/common.dart';
import 'otp_screen.dart';

/// Inscription client, ou commande sans compte (guest = true) : nom, téléphone et e-mail, vérifié par un code envoyé par e-mail.
class RegisterScreen extends StatefulWidget {
  final bool guest;
  const RegisterScreen({super.key, this.guest = false});
  @override
  State<RegisterScreen> createState() => _RegisterScreenState();
}

class _RegisterScreenState extends State<RegisterScreen> {
  final first = TextEditingController(), last = TextEditingController(), phone = TextEditingController(), email = TextEditingController(), city = TextEditingController(), pwd = TextEditingController();
  bool terms = false, privacy = false, busy = false;

  Future<void> submit() async {
    setState(() => busy = true);
    final body = {
      'firstName': first.text.trim(), 'lastName': last.text.trim(), 'phone': phone.text.trim(), 'email': email.text.trim(), 'acceptTerms': terms, 'acceptPrivacy': privacy,
      if (!widget.guest) ...{'password': pwd.text, 'city': city.text.trim()},
    };
    final r = await runAction(context, () => Api.I.post(widget.guest ? '/auth/guest/start' : '/auth/register', body));
    if (mounted) setState(() => busy = false);
    if (r is Map && mounted) {
      Navigator.push(context, MaterialPageRoute(builder: (_) => OtpScreen(
            phone: r['phone'] ?? phone.text.trim(), devCode: r['devCode'], channel: r['channel'], sentTo: r['sentTo'],
            verifyPath: widget.guest ? '/auth/guest/verify' : '/auth/verify-phone',
            resendPath: widget.guest ? '/auth/guest/start' : '/auth/send-otp',
            resendBody: widget.guest ? body : const {},
          )));
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(widget.guest ? 'Commander sans compte' : 'Créer un compte')),
        body: ListView(padding: const EdgeInsets.all(20), children: [
          TextField(controller: first, decoration: const InputDecoration(labelText: 'Prénom')),
          TextField(controller: last, decoration: const InputDecoration(labelText: 'Nom')),
          const SizedBox(height: 12),
          Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
            const Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text('Pays', style: TextStyle(fontSize: 12, color: Colors.black54)), SizedBox(height: 4), CountryPicker(key: Key('register-country'), showName: true)]),
            if (!widget.guest) ...[
              const SizedBox(width: 12),
              Expanded(child: TextField(key: const Key('register-city'), controller: city, decoration: const InputDecoration(labelText: 'Ville'), autofillHints: const [AutofillHints.addressCity], textCapitalization: TextCapitalization.words, onChanged: (_) => setState(() {}))),
            ],
          ]),
          const CountryNotice(),
          ListenableBuilder(listenable: CountryStore.I, builder: (_, __) => TextField(controller: phone, decoration: InputDecoration(labelText: 'Téléphone mobile${CountryStore.I.current != null ? ' (${CountryStore.I.current!['phonePrefix']})' : ''}', hintText: CountryStore.I.phoneHint), keyboardType: TextInputType.phone)),
          TextField(
            key: const Key('register-email'),
            controller: email,
            decoration: InputDecoration(labelText: 'E-mail', helperText: widget.guest ? 'Un code de vérification vous sera envoyé' : null),
            keyboardType: TextInputType.emailAddress,
            autofillHints: const [AutofillHints.email],
          ),
          if (!widget.guest) ...[
            TextField(controller: pwd, decoration: const InputDecoration(labelText: 'Mot de passe', helperText: '10 caractères, majuscule, minuscule, chiffre'), obscureText: true),
          ],
          CheckboxListTile(value: terms, onChanged: (v) => setState(() => terms = v!), title: const Text('J’accepte les conditions générales'), contentPadding: EdgeInsets.zero),
          CheckboxListTile(value: privacy, onChanged: (v) => setState(() => privacy = v!), title: const Text('J’ai lu la politique de confidentialité'), contentPadding: EdgeInsets.zero),
          const SizedBox(height: 12),
          BusyButton(widget.guest ? 'Recevoir le code' : 'Créer mon compte', busy: busy, onPressed: terms && privacy && (widget.guest || city.text.trim().isNotEmpty) ? submit : null),
        ]),
      );
}
