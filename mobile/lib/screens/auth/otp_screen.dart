import 'package:flutter/material.dart';

import '../../core/api.dart';
import '../../core/theme.dart';
import '../../widgets/common.dart';

/// Saisie du code SMS. En développement, l'API renvoie le code (devCode) pour faciliter les tests.
class OtpScreen extends StatefulWidget {
  final String phone;
  final String? devCode;
  final String verifyPath;
  final String resendPath;
  final Map<String, dynamic> resendBody;
  const OtpScreen({super.key, required this.phone, this.devCode, required this.verifyPath, required this.resendPath, this.resendBody = const {}});
  @override
  State<OtpScreen> createState() => _OtpScreenState();
}

class _OtpScreenState extends State<OtpScreen> {
  final code = TextEditingController();
  String? hint;
  bool busy = false;
  @override
  void initState() {
    super.initState();
    hint = widget.devCode;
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
          Text('Un code à 6 chiffres a été envoyé au ${widget.phone}.'),
          const SizedBox(height: 16),
          TextField(controller: code, keyboardType: TextInputType.number, maxLength: 6, autofillHints: const [AutofillHints.oneTimeCode], textAlign: TextAlign.center, style: const TextStyle(fontSize: 28, letterSpacing: 12), onChanged: (_) => setState(() {})),
          if (hint != null) InfoBanner('Mode développement — code : $hint', color: Brand.teal),
          BusyButton('Valider', busy: busy, onPressed: code.text.length == 6 ? verify : null),
          TextButton(
            onPressed: () async {
              final r = await runAction(context, () => Api.I.post(widget.resendPath, {'phone': widget.phone, ...widget.resendBody}), success: 'Nouveau code envoyé');
              if (r is Map && mounted) setState(() => hint = r['devCode']);
            },
            child: const Text('Renvoyer un code'),
          ),
        ]),
      );
}
