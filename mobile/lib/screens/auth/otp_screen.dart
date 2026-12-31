import 'package:flutter/material.dart';

import '../../core/api.dart';
import '../../core/theme.dart';
import '../../widgets/common.dart';
import '../../core/i18n.dart';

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
  /// Écran à ouvrir une fois le compte vérifié (ex. : dossier du nouveau dépanneur), par-dessus l'accueil
  final WidgetBuilder? next;
  const OtpScreen({super.key, required this.phone, this.devCode, this.channel, this.sentTo, required this.verifyPath, required this.resendPath, this.resendBody = const {}, this.next});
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
    if (sentTo != null) return tr('Un code à 6 chiffres a été envoyé {v} {sentTo}.', {'v': byEmail ? tr('par e-mail à') : tr('par SMS au'), 'sentTo': sentTo});
    return byEmail ? tr('Un code à 6 chiffres a été envoyé à l’adresse e-mail de votre compte.') : tr('Un code à 6 chiffres a été envoyé par SMS au {phone}.', {'phone': widget.phone});
  }

  Future<void> verify() async {
    setState(() => busy = true);
    final nav = Navigator.of(context);
    final r = await runAction(context, () => Api.I.post(widget.verifyPath, {'phone': widget.phone, 'code': code.text}));
    if (r != null) {
      await Api.I.setSession(Map<String, dynamic>.from(r));
      nav.popUntil((r) => r.isFirst);
      if (widget.next != null) nav.push(MaterialPageRoute(builder: widget.next!));
    }
    if (mounted) setState(() => busy = false);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(tr('Vérification'))),
        body: ListView(padding: const EdgeInsets.all(20), children: [
          Text(sentText, key: const Key('otp-sent')),
          if (byEmail) Padding(padding: EdgeInsets.only(top: 4), child: Text(tr('Pensez à regarder dans vos courriers indésirables.'), style: TextStyle(color: Colors.black54, fontSize: 13))),
          const SizedBox(height: 16),
          TextField(key: const Key('otp-code'), controller: code, keyboardType: TextInputType.number, maxLength: 6, autofillHints: const [AutofillHints.oneTimeCode], textAlign: TextAlign.center, style: const TextStyle(fontSize: 28, letterSpacing: 12), onChanged: (_) => setState(() {})),
          if (hint != null) InfoBanner(tr('Mode développement — code : {hint}', {'hint': hint}), color: Brand.teal),
          BusyButton(tr('Valider'), busy: busy, onPressed: code.text.length == 6 ? verify : null),
          TextButton(
            onPressed: () async {
              final r = await runAction(context, () => Api.I.post(widget.resendPath, {'phone': widget.phone, ...widget.resendBody}), success: tr('Nouveau code envoyé'));
              if (r is Map && mounted) {
                setState(() {
                  hint = r['devCode'];
                  channel = r['channel'] ?? channel;
                  sentTo = r['sentTo'] ?? sentTo;
                });
              }
            },
            child: Text(tr('Renvoyer un code')),
          ),
        ]),
      );
}
