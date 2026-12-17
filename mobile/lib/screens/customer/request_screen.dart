import 'package:flutter/material.dart';
import 'package:latlong2/latlong.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/api.dart';
import '../../core/format.dart';
import '../../core/labels.dart';
import '../../core/realtime.dart';
import '../../widgets/chat.dart';
import '../../widgets/common.dart';
import '../../widgets/map_view.dart';
import 'payment.dart';

const _live = ['ACCEPTED', 'EN_ROUTE', 'ARRIVED', 'DIAGNOSIS', 'AWAITING_APPROVAL', 'APPROVED', 'IN_PROGRESS'];
const _messages = {
  'PENDING': 'Votre demande est enregistrée.', 'SEARCHING': 'Recherche du dépanneur le plus adapté…', 'OFFERED': 'Un dépanneur examine votre demande…',
  'ACCEPTED': 'Un dépanneur a accepté votre demande.', 'EN_ROUTE': 'Votre dépanneur est en route.', 'ARRIVED': 'Votre dépanneur est arrivé.', 'DIAGNOSIS': 'Diagnostic en cours.',
  'AWAITING_APPROVAL': 'Un nouveau devis attend votre accord.', 'APPROVED': 'Devis accepté.', 'IN_PROGRESS': 'Intervention en cours.', 'COMPLETED': 'Intervention terminée.',
  'PAYMENT_PENDING': 'Intervention terminée — paiement à régler.', 'PAID': 'Paiement reçu. Merci !', 'CANCELLED': 'Demande annulée.', 'FAILED': 'L’intervention n’a pas pu aboutir.', 'DISPUTED': 'Litige en cours de traitement.',
};

/// Suivi de la demande en temps réel (CLI-005/006/007/008).
class RequestScreen extends StatefulWidget {
  final String id;
  const RequestScreen({super.key, required this.id});
  @override
  State<RequestScreen> createState() => _RequestScreenState();
}

class _RequestScreenState extends State<RequestScreen> {
  Map<String, dynamic>? r;
  Map<String, dynamic>? track;
  void Function()? _off;

  @override
  void initState() {
    super.initState();
    _load();
    _off = Realtime.I.listen({
      'request:status': (p) => p is Map && p['requestId'] == widget.id ? _load() : null,
      'tracking:update': (p) => p is Map && p['requestId'] == widget.id && mounted ? setState(() => track = Map<String, dynamic>.from(p)) : null,
    }, requestId: widget.id, onResync: _load);
  }

  @override
  void dispose() {
    _off?.call();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final d = Map<String, dynamic>.from(await Api.I.get('/requests/${widget.id}'));
      if (mounted) setState(() { r = d; if (d['tracking'] != null) track ??= Map<String, dynamic>.from(d['tracking']); });
    } on ApiException catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message)));
    }
  }

  Future<void> _call() async {
    final c = await runAction(context, () => Api.I.get('/requests/${widget.id}/contact'));
    if (c != null) await launchUrl(Uri.parse('tel:${c['phone']}'));
  }

  Future<void> _cancel(int fee) async {
    final reason = TextEditingController();
    var accept = false;
    final ok = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (c) => StatefulBuilder(builder: (c, set) => Padding(
            padding: EdgeInsets.fromLTRB(20, 20, 20, MediaQuery.of(c).viewInsets.bottom + 20),
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              const Text('Annuler la demande', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
              const SizedBox(height: 12),
              fee > 0 ? InfoBanner('Le dépanneur s’est déjà déplacé : frais d’annulation de ${eur(fee)}.') : const InfoBanner('Annulation gratuite à ce stade.', color: Colors.green),
              TextField(controller: reason, decoration: const InputDecoration(labelText: 'Motif')),
              if (fee > 0) CheckboxListTile(value: accept, onChanged: (v) => set(() => accept = v!), title: const Text('J’accepte les frais d’annulation'), contentPadding: EdgeInsets.zero),
              const SizedBox(height: 12),
              FilledButton(style: FilledButton.styleFrom(backgroundColor: Colors.red), onPressed: () => Navigator.pop(c, true), child: const Text('Confirmer l’annulation')),
            ]),
          )),
    );
    if (ok == true && mounted) {
      await runAction(context, () => Api.I.post('/requests/${widget.id}/cancel', {'reason': reason.text.trim().isEmpty ? 'Annulation client' : reason.text.trim(), if (fee > 0) 'acceptFee': accept}));
      _load();
    }
  }

  @override
  Widget build(BuildContext context) {
    final r = this.r;
    if (r == null) return Scaffold(appBar: AppBar(), body: const Center(child: CircularProgressIndicator()));
    final status = r['status'] as String;
    final quotes = List<Map<String, dynamic>>.from(r['quotes']);
    final proposed = quotes.where((q) => q['status'] == 'PROPOSED').firstOrNull;
    final accepted = quotes.lastWhere((q) => q['status'] == 'ACCEPTED', orElse: () => <String, dynamic>{});
    final due = List<Map<String, dynamic>>.from(r['payments']).where((p) => ['REQUIRES_PAYMENT', 'PROCESSING', 'FAILED'].contains(p['status'])).firstOrNull;
    final live = _live.contains(status);
    final provider = r['provider'];
    final me = LatLng(r['lat'], r['lng']);
    final pro = track != null && live ? LatLng(track!['lat'], track!['lng']) : null;

    return Scaffold(
      appBar: AppBar(title: Text(r['reference'])),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(padding: const EdgeInsets.all(16), children: [
          Row(children: [Expanded(child: Text('${categoryIcons[r['category']]} ${r['service']['name']}', style: const TextStyle(fontSize: 20, fontWeight: FontWeight.bold))), StatusChip(status)]),
          const SizedBox(height: 12),
          Section(children: [
            Text(_messages[status] ?? '', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
            if (['SEARCHING', 'OFFERED', 'PENDING'].contains(status)) const Padding(padding: EdgeInsets.only(top: 12), child: LinearProgressIndicator()),
            if (status == 'EN_ROUTE' && track?['etaSeconds'] != null) Text('Arrivée dans ~${minutes(track!['etaSeconds'])}', style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w900, color: Color(0xFF1F45D1))),
            if (status == 'CANCELLED') Text(r['cancellationReason'] == 'NO_PROVIDER_AVAILABLE' ? 'Aucun professionnel disponible. Aucun montant facturé.' : 'Motif : ${r['cancellationReason'] ?? '—'}'),
          ]),
          if (r['dangerReported'] == true && live) const InfoBanner('Restez en sécurité, à l’écart de la circulation. Urgence : 112.', color: Colors.red),
          MapView(center: pro ?? me, zoom: pro != null ? 13 : 15, pins: [MapPin(me, '🚗', Colors.red), if (pro != null) MapPin(pro, '🛻', const Color(0xFF1F45D1))], line: pro != null ? [pro, me] : null),
          const SizedBox(height: 12),
          if (proposed != null)
            Section(title: 'Nouveau devis — votre accord est nécessaire', color: Colors.amber.shade50, children: [
              if (proposed['reason'] != null) Text('Motif : « ${proposed['reason']} »'),
              PriceBreakdown(proposed),
              if (accepted.isNotEmpty) Text('Devis précédent : ${eur(accepted['totalTtcCents'])} TTC', style: const TextStyle(color: Colors.grey)),
              const SizedBox(height: 8),
              Row(children: [
                Expanded(child: BusyButton('Refuser', outlined: true, onPressed: () async { await runAction(context, () => Api.I.post('/quotes/${proposed['id']}/reject')); _load(); })),
                const SizedBox(width: 8),
                Expanded(child: BusyButton('Accepter', onPressed: () async { await runAction(context, () => Api.I.post('/quotes/${proposed['id']}/approve')); _load(); })),
              ]),
            ]),
          if (due != null) Section(title: status == 'CANCELLED' ? 'Frais d’annulation' : 'Règlement', children: [PaymentPanel(requestId: widget.id, amountCents: due['amountCents'], onDone: _load)]),
          if (['COMPLETED', 'PAYMENT_PENDING', 'PAID'].contains(status) && r['intervention']?['customerConfirmedAt'] == null)
            BusyButton('Je confirme la fin de l’intervention', outlined: true, onPressed: () async { await runAction(context, () => Api.I.post('/interventions/${widget.id}/confirm')); _load(); }),
          if (status == 'PAID' && r['review'] == null) ReviewForm(requestId: widget.id, onDone: _load),
          if (provider != null)
            Section(title: 'Votre dépanneur', children: [
              Text('${provider['firstName']} ${provider['lastName']}', style: const TextStyle(fontSize: 17, fontWeight: FontWeight.bold)),
              if (provider['company'] != null) Text(provider['company']),
              Text('★ ${provider['ratingCount'] > 0 ? (provider['ratingAvg'] as num).toStringAsFixed(1) : 'Nouveau'} (${provider['ratingCount']} avis)'),
              if (r['intervention']?['providerVehicle'] != null) Text('${r['intervention']['providerVehicle']['brand'] ?? ''} ${r['intervention']['providerVehicle']['model'] ?? ''} · ${r['intervention']['providerVehicle']['plate']}'),
              if (live) Padding(padding: const EdgeInsets.only(top: 8), child: BusyButton('Appeler le dépanneur', onPressed: _call, color: Colors.green.shade700)),
            ]),
          if (provider != null)
            Section(title: 'Messages', children: [ChatPanel(requestId: widget.id, enabled: live || ['COMPLETED', 'PAYMENT_PENDING'].contains(status), presets: const ['WAITING_ENTRANCE', 'IN_PARKING', 'BREAKDOWN_DETAILS', 'CANNOT_FIND_VEHICLE'])]),
          Section(title: 'Détails', children: [
            Text('📍 ${r['address']}'),
            if (r['destAddress'] != null) Text('🏁 ${r['destAddress']}'),
            Text('🚗 ${r['vehicle']['brand']} ${r['vehicle']['model']}'),
            if (accepted.isNotEmpty) Text('${accepted['priceType'] == 'FIXED' ? 'Prix ferme' : 'Prix estimatif'} : ${eur(accepted['totalTtcCents'])} TTC', style: const TextStyle(fontWeight: FontWeight.bold)),
          ]),
          if ((r['invoices'] as List).isNotEmpty)
            Section(title: 'Factures', children: [
              for (final i in r['invoices']) ListTile(dense: true, contentPadding: EdgeInsets.zero, leading: const Icon(Icons.receipt_long), title: Text(i['number']), trailing: Text(eur(i['totalTtcCents']))),
              const Text('Les factures PDF sont disponibles dans votre espace web.', style: TextStyle(fontSize: 12, color: Colors.grey)),
            ]),
          if (r['cancellationPreview']['allowed'] == true) TextButton(onPressed: () => _cancel(r['cancellationPreview']['feeCents']), child: const Text('Annuler la demande', style: TextStyle(color: Colors.red))),
        ]),
      ),
    );
  }
}

class ReviewForm extends StatefulWidget {
  final String requestId;
  final VoidCallback onDone;
  const ReviewForm({super.key, required this.requestId, required this.onDone});
  @override
  State<ReviewForm> createState() => _ReviewFormState();
}

class _ReviewFormState extends State<ReviewForm> {
  final scores = {'punctuality': 0, 'professionalism': 0, 'quality': 0, 'communication': 0};
  final labels = {'punctuality': 'Ponctualité', 'professionalism': 'Professionnalisme', 'quality': 'Qualité', 'communication': 'Communication'};
  final comment = TextEditingController();
  @override
  Widget build(BuildContext context) => Section(title: 'Notez votre dépanneur', children: [
        for (final k in scores.keys)
          Row(children: [
            Expanded(child: Text(labels[k]!)),
            for (var n = 1; n <= 5; n++)
              IconButton(visualDensity: VisualDensity.compact, onPressed: () => setState(() => scores[k] = n), icon: Icon(n <= scores[k]! ? Icons.star : Icons.star_border, color: Colors.amber)),
          ]),
        TextField(controller: comment, decoration: const InputDecoration(hintText: 'Commentaire (facultatif)'), maxLines: 2),
        const SizedBox(height: 8),
        BusyButton('Publier mon avis', onPressed: scores.values.any((v) => v == 0) ? null : () async {
          final r = await runAction(context, () => Api.I.post('/requests/${widget.requestId}/review', {...scores, if (comment.text.isNotEmpty) 'comment': comment.text}), success: 'Merci pour votre avis');
          if (r != null) widget.onDone();
        }),
      ]);
}
