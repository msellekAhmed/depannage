import 'package:flutter/material.dart';

import '../../core/api.dart';
import '../../core/theme.dart';
import '../../widgets/common.dart';

/// Saisie du code de vérification, envoyé par e-mail (par défaut) ou par SMS selon le serveur.
/// Le code est rattaché au téléphone du compte. En développement, l'API renvoie le code (devCode).
class OtpScreen extends StatefulWidget {
  final String phone;
  final String? devCode;
  /// 'email' ou 'sms' (réponse de l'API)
  final String? channel;
  /// Destination masquée, ex. a***@gmail.com
  final String? sentTo;
  final String verifyPath;
  final String resendPath;
  final Map<String, dynamic> resendBody;
  const OtpScreen({super.key, required this.phone, this.devCode, this.channel, this.sentTo, required this.verifyPath, required this.resendPath, this.resendBody = const {}});
  @override
  State<OtpScreen> createState() => _OtpScreenState();
}

class _OtpScreenState extends State<OtpScreen> {
  final code = TextEditingController();
  String? hint, channel, sentTo;
  bool busy = false;
  @override
  void initState() {
    super.initState();
    hint = widget.devCode;
    channel = widget.channel;
    sentTo = widget.sentTo;
  }

  bool get byEmail => (channel ?? 'email') == 'email';

  String get sentText {
    if (sentTo != null) return 'Un code à 6 chiffres a été envoyé ${byEmail ? 'par e-mail à' : 'par SMS au'} $sentTo.';
    return byEmail ? 'Un code à 6 chiffres a été envoyé à l’adresse e-mail de votre compte.' : 'Un code à 6 chiffres a été envoyé par SMS au ${widget.phone}.';
  }

  Future<void> verify() async {
    setState(() => busy = true);
    final r = await runAction(context, () => Api.I.post(widget.verifyPath, {'phone': widget.phone, 'code': code.text}));
    if (r != null) {
      await Api.I.setSession(Map<String, dynamic>.from(r));
      if (mounted) Navigator.of(context).popUntil((r) => r.isFirst);
    }
    if (mounted) setState(() => busy = false);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Vérification')),
        body: ListView(padding: const EdgeInsets.all(20), children: [
          Text(sentText, key: const Key('otp-sent')),
          if (byEmail) const Padding(padding: EdgeInsets.only(top: 4), child: Text('Pensez à regarder dans vos courriers indésirables.', style: TextStyle(color: Colors.black54, fontSize: 13))),
          const SizedBox(height: 16),
          TextField(key: const Key('otp-code'), controller: code, keyboardType: TextInputType.number, maxLength: 6, autofillHints: const [AutofillHints.oneTimeCode], textAlign: TextAlign.center, style: const TextStyle(fontSize: 28, letterSpacing: 12), onChanged: (_) => setState(() {})),
          if (hint != null) InfoBanner('Mode développement — code : $hint', color: Brand.teal),
          BusyButton('Valider', busy: busy, onPressed: code.text.length == 6 ? verify : null),
          TextButton(
            onPressed: () async {
              final r = await runAction(context, () => Api.I.post(widget.resendPath, {'phone': widget.phone, ...widget.resendBody}), success: 'Nouveau code envoyé');
              if (r is Map && mounted) {
                setState(() {
                  hint = r['devCode'];
                  channel = r['channel'] ?? channel;
                  sentTo = r['sentTo'] ?? sentTo;
                });
              }
            },
            child: const Text('Renvoyer un code'),
          ),
        ]),
      );
}
