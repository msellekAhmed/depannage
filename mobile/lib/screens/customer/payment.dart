import 'package:flutter/material.dart';
import 'package:flutter_stripe/flutter_stripe.dart';

import '../../core/api.dart';
import '../../core/config.dart';
import '../../core/format.dart';
import '../../widgets/common.dart';

/// Paiement : Stripe PaymentSheet en production ; prestataire simulé en développement.
/// La confirmation définitive vient toujours du serveur (notification signée), on attend donc le statut.
class PaymentPanel extends StatefulWidget {
  final String requestId;
  final int amountCents;
  final VoidCallback onDone;
  const PaymentPanel({super.key, required this.requestId, required this.amountCents, required this.onDone});
  @override
  State<PaymentPanel> createState() => _PaymentPanelState();
}

class _PaymentPanelState extends State<PaymentPanel> {
  Map<String, dynamic>? checkout;
  bool busy = false;
  String? waiting;

  Future<void> _await(String paymentId) async {
    setState(() => waiting = 'Confirmation du paiement en cours…');
    for (var i = 0; i < 30; i++) {
      final p = await Api.I.get('/payments/$paymentId');
      if (p['status'] == 'SUCCEEDED') break;
      if (p['status'] == 'FAILED') {
        if (mounted) {
          setState(() { waiting = null; checkout = null; });
          ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Paiement refusé ${p['failureReason'] ?? ''}')));
        }
        return;
      }
      await Future.delayed(const Duration(seconds: 2));
    }
    widget.onDone();
  }

  Future<void> _start() async {
    setState(() => busy = true);
    final c = await runAction(context, () => Api.I.post('/payments/checkout', {'requestId': widget.requestId}));
    if (!mounted) return;
    setState(() { busy = false; if (c != null) checkout = Map<String, dynamic>.from(c); });
    if (c != null && c['gateway'] == 'stripe' && AppConfig.stripeKey.isNotEmpty) {
      try {
        await Stripe.instance.initPaymentSheet(paymentSheetParameters: SetupPaymentSheetParameters(paymentIntentClientSecret: c['clientSecret'], merchantDisplayName: 'Dépannage Express', applePay: const PaymentSheetApplePay(merchantCountryCode: 'FR'), googlePay: const PaymentSheetGooglePay(merchantCountryCode: 'FR', currencyCode: 'EUR')));
        await Stripe.instance.presentPaymentSheet();
        await _await(c['paymentId']);
      } on StripeException catch (e) {
        if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.error.localizedMessage ?? 'Paiement annulé')));
      }
    }
  }

  Future<void> _simulate(String outcome) async {
    setState(() => busy = true);
    final r = await runAction(context, () => Api.I.post('/payments/${checkout!['paymentId']}/dev-simulate', {'outcome': outcome}));
    if (mounted) setState(() => busy = false);
    if (r != null) await _await(checkout!['paymentId']);
  }

  @override
  Widget build(BuildContext context) {
    if (waiting != null) return Row(children: [const CircularProgressIndicator(), const SizedBox(width: 12), Expanded(child: Text(waiting!))]);
    if (checkout == null || (checkout!['gateway'] == 'stripe' && AppConfig.stripeKey.isNotEmpty)) {
      return BusyButton('Payer ${eur(widget.amountCents)}', busy: busy, onPressed: _start, color: const Color(0xFFF59E0B));
    }
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      const InfoBanner('Environnement de démonstration : prestataire de paiement simulé (notification serveur signée).'),
      BusyButton('Simuler un paiement accepté', busy: busy, onPressed: () => _simulate('succeeded')),
      const SizedBox(height: 8),
      BusyButton('Simuler un refus', outlined: true, onPressed: busy ? null : () => _simulate('failed')),
    ]);
  }
}
