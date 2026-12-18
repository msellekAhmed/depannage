import 'package:flutter/material.dart';
import 'package:latlong2/latlong.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/api.dart';
import '../../core/format.dart';
import '../../core/labels.dart';
import '../../core/theme.dart';
import '../../core/realtime.dart';
import '../../widgets/chat.dart';
import '../../widgets/common.dart';
import '../../widgets/map_view.dart';

const _live = ['ACCEPTED', 'EN_ROUTE', 'ARRIVED', 'DIAGNOSIS', 'AWAITING_APPROVAL', 'APPROVED', 'IN_PROGRESS'];
const _messages = {
  'PENDING': 'Votre demande est enregistrée.', 'SEARCHING': 'Recherche du dépanneur le plus adapté…', 'OFFERED': 'Un dépanneur examine votre demande…',
  'ACCEPTED': 'Un dépanneur a accepté et vous a annoncé son prix.', 'EN_ROUTE': 'Votre dépanneur est en route.', 'ARRIVED': 'Votre dépanneur est arrivé.', 'DIAGNOSIS': 'Diagnostic en cours.',
  'AWAITING_APPROVAL': 'Un nouveau devis attend votre accord.', 'APPROVED': 'Devis accepté.', 'IN_PROGRESS': 'Intervention en cours.', 'COMPLETED': 'Intervention terminée — réglez le dépanneur en espèces.',
  'CANCELLED': 'Demande annulée.', 'FAILED': 'L’intervention n’a pas pu aboutir.', 'DISPUTED': 'Litige en cours de traitement.',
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

  Future<void> _cancel() async {
    final reason = TextEditingController();
    final ok = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (c) => StatefulBuilder(builder: (c, set) => Padding(
            padding: EdgeInsets.fromLTRB(20, 20, 20, MediaQuery.of(c).viewInsets.bottom + 20),
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              const Text('Annuler la demande', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
              const SizedBox(height: 12),
              const InfoBanner('L’annulation est gratuite. Prévenez si possible votre dépanneur via la messagerie.', color: Colors.green),
              TextField(controller: reason, decoration: const InputDecoration(labelText: 'Motif')),
              const SizedBox(height: 12),
              FilledButton(style: FilledButton.styleFrom(backgroundColor: Colors.red), onPressed: () => Navigator.pop(c, true), child: const Text('Confirmer l’annulation')),
            ]),
          )),
    );
    if (ok == true && mounted) {
      await runAction(context, () => Api.I.post('/requests/${widget.id}/cancel', {'reason': reason.text.trim().isEmpty ? 'Annulation client' : reason.text.trim()}));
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
    final pay = Map<String, dynamic>.from(r['payment'] ?? {});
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
            if (status == 'EN_ROUTE' && track?['etaSeconds'] != null) Text('Arrivée dans ~${minutes(track!['etaSeconds'])}', style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w900, color: Brand.coral)),
            if (status == 'CANCELLED') Text(r['cancellationReason'] == 'NO_PROVIDER_AVAILABLE' ? 'Aucun professionnel disponible. Vous n’avez rien à régler.' : 'Motif : ${r['cancellationReason'] ?? '—'} · annulation gratuite'),
          ]),
          if (r['dangerReported'] == true && live) const InfoBanner('Restez en sécurité, à l’écart de la circulation. Urgence : 112.', color: Colors.red),
          MapView(center: pro ?? me, zoom: pro != null ? 13 : 15, pins: [MapPin(me, '🚗', Colors.red), if (pro != null) MapPin(pro, '🛻', Brand.teal)], line: pro != null ? [pro, me] : null),
          const SizedBox(height: 12),
          if (proposed != null)
            Section(title: 'Nouveau devis — votre accord est nécessaire', color: const Color(0xFFFFF2EE), children: [
              if (proposed['reason'] != null) Text('Motif : « ${proposed['reason']} »'),
              PriceBreakdown(proposed),
              if (accepted.isNotEmpty) Text('Prix convenu jusqu’ici : ${eur(accepted['totalTtcCents'])} TTC · réglé en espèces', style: const TextStyle(color: Colors.grey)),
              const SizedBox(height: 8),
              Row(children: [
                Expanded(child: BusyButton('Refuser', outlined: true, onPressed: () async { await runAction(context, () => Api.I.post('/quotes/${proposed['id']}/reject')); _load(); })),
                const SizedBox(width: 8),
                Expanded(child: BusyButton('Accepter', onPressed: () async { await runAction(context, () => Api.I.post('/quotes/${proposed['id']}/approve')); _load(); })),
              ]),
            ]),
          _PriceCard(r: r, pay: pay),
          if (status == 'COMPLETED' && r['intervention']?['customerConfirmedAt'] == null)
            BusyButton('Je confirme la fin de l’intervention', outlined: true, onPressed: () async { await runAction(context, () => Api.I.post('/interventions/${widget.id}/confirm')); _load(); }),
          if (status == 'COMPLETED' && r['review'] == null) ReviewForm(requestId: widget.id, onDone: _load),
          if (provider != null)
            Section(title: 'Votre dépanneur', children: [
              Text('${provider['firstName']} ${provider['lastName']}', style: const TextStyle(fontSize: 17, fontWeight: FontWeight.bold)),
              if (provider['company'] != null) Text(provider['company']),
              Text('★ ${provider['ratingCount'] > 0 ? (provider['ratingAvg'] as num).toStringAsFixed(1) : 'Nouveau'} (${provider['ratingCount']} avis)'),
              if (r['intervention']?['providerVehicle'] != null) Text('${r['intervention']['providerVehicle']['brand'] ?? ''} ${r['intervention']['providerVehicle']['model'] ?? ''} · ${r['intervention']['providerVehicle']['plate']}'),
              if (live) Padding(padding: const EdgeInsets.only(top: 8), child: BusyButton('Appeler le dépanneur', onPressed: _call, color: Colors.green.shade700)),
            ]),
          if (provider != null)
            Section(title: 'Messages', children: [ChatPanel(requestId: widget.id, enabled: live || status == 'COMPLETED', presets: const ['WAITING_ENTRANCE', 'IN_PARKING', 'BREAKDOWN_DETAILS', 'CANNOT_FIND_VEHICLE'])]),
          Section(title: 'Détails', children: [
            Text('📍 ${r['address']}'),
            if (r['destAddress'] != null) Text('🏁 ${r['destAddress']}'),
            Text('🚗 ${r['vehicle']['brand']} ${r['vehicle']['model']}'),
          ]),
          if (r['cancellationPreview']['allowed'] == true) TextButton(onPressed: _cancel, child: const Text('Annuler la demande', style: TextStyle(color: Colors.red))),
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

/// Prix : estimation → prix annoncé par le dépanneur → montant réglé en espèces (aucun frais de service).
class _PriceCard extends StatelessWidget {
  final Map<String, dynamic> r, pay;
  const _PriceCard({required this.r, required this.pay});
  @override
  Widget build(BuildContext context) {
    final status = r['status'];
    final agreed = pay['agreedPriceCents'], finalPrice = pay['finalPriceCents'];
    if (['CANCELLED', 'FAILED'].contains(status) && finalPrice == null) return const SizedBox.shrink();
    final min = r['estimateMinCents'], max = r['estimateMaxCents'];
    final title = finalPrice != null ? 'MONTANT À RÉGLER AU DÉPANNEUR' : agreed != null ? 'PRIX ANNONCÉ PAR VOTRE DÉPANNEUR' : 'ESTIMATION';
    final value = finalPrice != null ? eur(finalPrice) : agreed != null ? eur(agreed) : min != null ? (min == max ? eur(min) : '${eur(min)} – ${eur(max)}') : '—';
    final text = finalPrice != null
        ? 'Réglez ce montant directement au dépanneur, en espèces. Aucun paiement ne transite par l’application.'
        : agreed != null
            ? 'Prix ferme TTC, à régler en espèces à la fin de l’intervention. Tout supplément nécessitera votre accord.'
            : 'Le dépanneur qui accepte vous annoncera son prix ferme avant de partir.';
    return Section(children: [
      Text(title, style: const TextStyle(color: Brand.coralDark, fontSize: 11, fontWeight: FontWeight.w800, letterSpacing: 1.4)),
      const SizedBox(height: 4),
      Text(value, style: const TextStyle(fontSize: 28, fontWeight: FontWeight.w900, color: Brand.petrol)),
      const SizedBox(height: 4),
      Text(text, style: const TextStyle(color: Colors.black54)),
      const SizedBox(height: 8),
      const Wrap(spacing: 6, children: [Chip(label: Text('💶 Espèces')), Chip(label: Text('0 € de frais'))]),
    ]);
  }
}
