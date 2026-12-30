import 'dart:async';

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
import '../../widgets/provider_picker.dart';
import '../../core/i18n.dart';

const _live = ['ACCEPTED', 'EN_ROUTE', 'ARRIVED', 'DIAGNOSIS', 'AWAITING_APPROVAL', 'APPROVED', 'IN_PROGRESS'];
const _messagesFr = {
  'PENDING': 'Votre demande est enregistrée.', 'SEARCHING': 'Recherche du dépanneur le plus adapté…', 'OFFERED': 'Un dépanneur examine votre demande…',
  'ACCEPTED': 'Un dépanneur a accepté et vous a annoncé son prix.', 'EN_ROUTE': 'Votre dépanneur est en route.', 'ARRIVED': 'Votre dépanneur est arrivé.', 'DIAGNOSIS': 'Diagnostic en cours.',
  'AWAITING_APPROVAL': 'Un nouveau devis attend votre accord.', 'APPROVED': 'Devis accepté.', 'IN_PROGRESS': 'Intervention en cours.', 'COMPLETED': 'Intervention terminée — réglez le dépanneur en espèces.',
  'CANCELLED': 'Demande annulée.', 'FAILED': 'L’intervention n’a pas pu aboutir.', 'DISPUTED': 'Litige en cours de traitement.',
};

/// Suivi de la demande en temps réel (CLI-005/006/007/008).
/// Ajoute un point au trajet (sans doublon consécutif, 300 points au plus).
List<LatLng> appendTrail(List<LatLng> trail, LatLng p) {
  if (trail.isNotEmpty && (trail.last.latitude - p.latitude).abs() < 1e-6 && (trail.last.longitude - p.longitude).abs() < 1e-6) return trail;
  final out = [...trail, p];
  return out.length > 300 ? out.sublist(out.length - 300) : out;
}

/// Position la plus récente entre le temps réel et le rechargement de la demande.
Map<String, dynamic>? newerTrack(Map<String, dynamic>? current, Map<String, dynamic>? loaded) {
  if (current == null) return loaded;
  if (loaded == null) return null; // suivi terminé (mission close)
  final a = DateTime.tryParse('${current['at']}'), b = DateTime.tryParse('${loaded['at']}');
  return a != null && b != null && a.isAfter(b) ? current : loaded;
}

String sinceLabel(String? at, {DateTime? now}) {
  final t = at == null ? null : DateTime.tryParse(at);
  if (t == null) return tr('récemment');
  final s = (now ?? DateTime.now()).difference(t).inSeconds;
  if (s < 20) return tr('à l’instant');
  if (s < 90) return tr('il y a {s} s', {'s': s});
  return tr('il y a {v} min', {'v': (s / 60).round()});
}

class RequestScreen extends StatefulWidget {
  final String id;
  const RequestScreen({super.key, required this.id});
  @override
  State<RequestScreen> createState() => _RequestScreenState();
}

class _RequestScreenState extends State<RequestScreen> {
  Map<String, dynamic>? r;
  Map<String, dynamic>? track;
  /// Trajet parcouru par le dépanneur depuis l'acceptation
  List<LatLng> trail = [];
  void Function()? _off;
  Timer? _tick;

  @override
  void initState() {
    super.initState();
    _load();
    _off = Realtime.I.listen({
      'request:status': (p) => p is Map && p['requestId'] == widget.id ? _load() : null,
      'request:choose_provider': (p) => p is Map && p['requestId'] == widget.id ? _load() : null,
      'tracking:update': (p) {
        if (p is! Map || p['requestId'] != widget.id || !mounted) return;
        setState(() {
          track = Map<String, dynamic>.from(p);
          trail = appendTrail(trail, LatLng((p['lat'] as num).toDouble(), (p['lng'] as num).toDouble()));
        });
      },
    }, requestId: widget.id, onResync: _load);
    // Rafraîchit l'indication « mise à jour il y a … »
    _tick = Timer.periodic(const Duration(seconds: 15), (_) => mounted ? setState(() {}) : null);
  }

  @override
  void dispose() {
    _tick?.cancel();
    _off?.call();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final d = Map<String, dynamic>.from(await Api.I.get('/requests/${widget.id}'));
      if (mounted) {
        setState(() {
          r = d;
          track = newerTrack(track, d['tracking'] is Map ? Map<String, dynamic>.from(d['tracking']) : null);
          trail = [for (final p in (d['trail'] as List? ?? const [])) LatLng((p[0] as num).toDouble(), (p[1] as num).toDouble())];
          if (track == null) trail = [];
        });
      }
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
              Text(tr('Annuler la demande'), style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
              const SizedBox(height: 12),
              InfoBanner(tr('L’annulation est gratuite. Prévenez si possible votre dépanneur via la messagerie.'), color: Colors.green),
              TextField(controller: reason, decoration: InputDecoration(labelText: tr('Motif'))),
              const SizedBox(height: 12),
              FilledButton(style: FilledButton.styleFrom(backgroundColor: Colors.red), onPressed: () => Navigator.pop(c, true), child: Text(tr('Confirmer l’annulation'))),
            ]),
          )),
    );
    if (ok == true && mounted) {
      await runAction(context, () => Api.I.post('/requests/${widget.id}/cancel', {'reason': reason.text.trim().isEmpty ? tr('Annulation client') : reason.text.trim()}));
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
    final sel = r['selection'] as Map<String, dynamic>?;
    final waitingFor = sel != null && sel['awaitingChoice'] != true ? sel['provider'] as Map<String, dynamic>? : null;

    return Scaffold(
      appBar: AppBar(title: Text(r['reference'])),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(padding: const EdgeInsets.all(16), children: [
          Row(children: [Expanded(child: Text('${categoryIcons[r['category']]} ${trServer(r['service']['name'])}', style: const TextStyle(fontSize: 20, fontWeight: FontWeight.bold))), StatusChip(status)]),
          const SizedBox(height: 12),
          Section(children: [
            Text(sel?['awaitingChoice'] == true ? tr('Choisissez un autre dépanneur pour continuer.') : waitingFor != null ? tr('Votre dépanneur examine votre demande…') : tr(_messagesFr[status] ?? ''), style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
            if (waitingFor != null) Padding(padding: const EdgeInsets.only(top: 10), child: _WaitingFor(provider: waitingFor, expiresAt: sel!['responseExpiresAt'])),
            if (['SEARCHING', 'OFFERED', 'PENDING'].contains(status) && sel?['awaitingChoice'] != true) const Padding(padding: EdgeInsets.only(top: 12), child: LinearProgressIndicator()),
            if (status == 'EN_ROUTE' && track?['etaSeconds'] != null) Text(tr('Arrivée dans ~{v}', {'v': minutes(track!['etaSeconds'])}), style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w900, color: Brand.coral)),
            if (status == 'CANCELLED') Text(r['cancellationReason'] == 'NO_PROVIDER_AVAILABLE' ? tr('Aucun professionnel disponible. Vous n’avez rien à régler.') : tr('Motif : {v} · annulation gratuite', {'v': r['cancellationReason'] ?? '—'})),
          ]),
          if (sel?['awaitingChoice'] == true) _ChooseAgain(id: widget.id, currency: r['currency'], center: me, declined: sel!['declinedCount'] ?? 0, onDone: _load),
          if (r['dangerReported'] == true && live) InfoBanner(tr('Restez en sécurité, à l’écart de la circulation.'), color: Colors.red),
          MapView(
            center: pro ?? me,
            zoom: pro != null ? 13 : 15,
            pins: [MapPin(me, '🚗', Colors.red), if (pro != null) MapPin(pro, '🛻', Brand.teal)],
            trail: pro != null ? [...trail, pro] : null,
            line: pro != null && ['ACCEPTED', 'EN_ROUTE'].contains(status) ? [pro, me] : null,
            fit: pro != null ? [pro, me] : null,
          ),
          if (live)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Text(
                pro != null ? tr('🛻 Position de votre dépanneur en direct · mise à jour {v}', {'v': sinceLabel(track!['at'] as String?)}) : tr('La position de votre dépanneur s’affichera dès qu’il partagera sa localisation.'),
                style: const TextStyle(fontSize: 13, color: Colors.grey),
              ),
            ),
          const SizedBox(height: 12),
          if (proposed != null)
            Section(title: tr('Nouveau devis — votre accord est nécessaire'), color: const Color(0xFFFFF2EE), children: [
              if (proposed['reason'] != null) Text(tr('Motif : « {v} »', {'v': proposed['reason']})),
              PriceBreakdown(proposed, currency: r['currency']),
              if (accepted.isNotEmpty) Text(tr('Prix convenu jusqu’ici : {v} TTC · réglé en espèces', {'v': eur(accepted['totalTtcCents'], r['currency'])}), style: const TextStyle(color: Colors.grey)),
              const SizedBox(height: 8),
              Row(children: [
                Expanded(child: BusyButton(tr('Refuser'), outlined: true, onPressed: () async { await runAction(context, () => Api.I.post('/quotes/${proposed['id']}/reject')); _load(); })),
                const SizedBox(width: 8),
                Expanded(child: BusyButton(tr('Accepter'), onPressed: () async { await runAction(context, () => Api.I.post('/quotes/${proposed['id']}/approve')); _load(); })),
              ]),
            ]),
          _PriceCard(r: r, pay: pay),
          if (status == 'COMPLETED' && r['intervention']?['customerConfirmedAt'] == null)
            BusyButton(tr('Je confirme la fin de l’intervention'), outlined: true, onPressed: () async { await runAction(context, () => Api.I.post('/interventions/${widget.id}/confirm')); _load(); }),
          if (status == 'COMPLETED' && r['review'] == null) ReviewForm(requestId: widget.id, onDone: _load),
          if (provider != null)
            Section(title: tr('Votre dépanneur'), children: [
              Text('${provider['firstName']} ${provider['lastName']}', style: const TextStyle(fontSize: 17, fontWeight: FontWeight.bold)),
              if (provider['company'] != null) Text(provider['company']),
              Text(tr('★ {v} ({v2} avis)', {'v': provider['ratingCount'] > 0 ? (provider['ratingAvg'] as num).toStringAsFixed(1) : tr('Nouveau'), 'v2': provider['ratingCount']})),
              if (r['intervention']?['providerVehicle'] != null) Text('${r['intervention']['providerVehicle']['brand'] ?? ''} ${r['intervention']['providerVehicle']['model'] ?? ''} · ${r['intervention']['providerVehicle']['plate']}'),
              if (live) Padding(padding: const EdgeInsets.only(top: 8), child: BusyButton(tr('Appeler le dépanneur'), onPressed: _call, color: Colors.green.shade700)),
            ]),
          if (provider != null)
            Section(title: tr('Messages'), children: [ChatPanel(requestId: widget.id, enabled: live || status == 'COMPLETED', presets: const ['WAITING_ENTRANCE', 'IN_PARKING', 'BREAKDOWN_DETAILS', 'CANNOT_FIND_VEHICLE'])]),
          Section(title: tr('Détails'), children: [
            Text('📍 ${r['address']}'),
            if (r['destAddress'] != null) Text('🏁 ${r['destAddress']}'),
            Text('🚗 ${r['vehicle']['brand']} ${r['vehicle']['model']}'),
          ]),
          if (r['cancellationPreview']['allowed'] == true) TextButton(onPressed: _cancel, child: Text(tr('Annuler la demande'), style: TextStyle(color: Colors.red))),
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
  final labelsFr = {'punctuality': 'Ponctualité', 'professionalism': 'Professionnalisme', 'quality': 'Qualité', 'communication': 'Communication'};
  final comment = TextEditingController();
  @override
  Widget build(BuildContext context) => Section(title: tr('Notez votre dépanneur'), children: [
        for (final k in scores.keys)
          Row(children: [
            Expanded(child: Text(tr(labelsFr[k]!))),
            for (var n = 1; n <= 5; n++)
              IconButton(visualDensity: VisualDensity.compact, onPressed: () => setState(() => scores[k] = n), icon: Icon(n <= scores[k]! ? Icons.star : Icons.star_border, color: Colors.amber)),
          ]),
        TextField(controller: comment, decoration: InputDecoration(hintText: tr('Commentaire (facultatif)')), maxLines: 2),
        const SizedBox(height: 8),
        BusyButton(tr('Publier mon avis'), onPressed: scores.values.any((v) => v == 0) ? null : () async {
          final r = await runAction(context, () => Api.I.post('/requests/${widget.requestId}/review', {...scores, if (comment.text.isNotEmpty) 'comment': comment.text}), success: tr('Merci pour votre avis'));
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
    final title = finalPrice != null ? tr('MONTANT À RÉGLER AU DÉPANNEUR') : agreed != null ? tr('PRIX ANNONCÉ PAR VOTRE DÉPANNEUR') : tr('ESTIMATION');
    final value = finalPrice != null ? eur(finalPrice, r['currency']) : agreed != null ? eur(agreed, r['currency']) : min != null ? (min == max ? eur(min, r['currency']) : '${eur(min, r['currency'])} – ${eur(max, r['currency'])}') : '—';
    final text = finalPrice != null
        ? tr('Réglez ce montant directement au dépanneur, en espèces. Aucun paiement ne transite par l’application.')
        : agreed != null
            ? tr('Prix ferme TTC, à régler en espèces à la fin de l’intervention. Tout supplément nécessitera votre accord.')
            : tr('Le dépanneur qui accepte vous annoncera son prix ferme avant de partir.');
    return Section(children: [
      Text(title, style: const TextStyle(color: Brand.coralDark, fontSize: 11, fontWeight: FontWeight.w800, letterSpacing: 1.4)),
      const SizedBox(height: 4),
      Text(value, style: const TextStyle(fontSize: 28, fontWeight: FontWeight.w900, color: Brand.petrol)),
      const SizedBox(height: 4),
      Text(text, style: const TextStyle(color: Colors.black54)),
      const SizedBox(height: 8),
      Wrap(spacing: 6, children: [Chip(label: Text(tr('💶 Espèces'))), Chip(label: Text(tr('0 € de frais')))]),
    ]);
  }
}

/// Demande envoyée au dépanneur choisi : compte à rebours de sa réponse.
class _WaitingFor extends StatefulWidget {
  final Map<String, dynamic> provider;
  final String? expiresAt;
  const _WaitingFor({required this.provider, this.expiresAt});
  @override
  State<_WaitingFor> createState() => _WaitingForState();
}

class _WaitingForState extends State<_WaitingFor> {
  Timer? _t;
  @override
  void initState() {
    super.initState();
    _t = Timer.periodic(const Duration(seconds: 1), (_) => mounted ? setState(() {}) : null);
  }

  @override
  void dispose() {
    _t?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final exp = DateTime.tryParse(widget.expiresAt ?? '');
    final left = exp?.difference(DateTime.now()).inSeconds.clamp(0, 9999);
    final p = widget.provider;
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(color: Brand.mint, borderRadius: BorderRadius.circular(14)),
      child: Row(children: [
        Expanded(child: Text(tr('Demande envoyée à {v}{v2} — en attente de sa réponse…', {'v': p['name'], 'v2': p['company'] != null ? ' (${p['company']})' : ''}))),
        if (left != null) Text('${left ~/ 60}:${(left % 60).toString().padLeft(2, '0')}', style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 16, color: Brand.teal)),
      ]),
    );
  }
}

/// Le dépanneur choisi a refusé ou n'a pas répondu : nouveau choix sur la carte, ou attribution automatique.
class _ChooseAgain extends StatefulWidget {
  final String id;
  final LatLng center;
  final String? currency;
  final int declined;
  final VoidCallback onDone;
  const _ChooseAgain({required this.id, this.currency, required this.center, required this.declined, required this.onDone});
  @override
  State<_ChooseAgain> createState() => _ChooseAgainState();
}

class _ChooseAgainState extends State<_ChooseAgain> {
  List<Map<String, dynamic>>? providers;
  String? pick;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final m = await Api.I.get('/requests/${widget.id}/providers-map');
      if (!mounted) return;
      setState(() {
        providers = (m['providers'] as List).cast<Map<String, dynamic>>();
        if (!providers!.any((p) => p['id'] == pick && p['selectable'] == true)) pick = providers!.where((p) => p['selectable'] == true).firstOrNull?['id'];
      });
    } on ApiException catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message)));
    }
  }

  @override
  Widget build(BuildContext context) {
    final chosen = providers?.where((p) => p['id'] == pick).firstOrNull;
    return Section(title: tr('Choisissez un autre dépanneur'), color: const Color(0xFFFFF2EE), children: [
      Text(widget.declined > 0 ? tr('Le dépanneur choisi n’a pas pu prendre votre demande. Elle reste active : choisissez-en un autre ou laissez-nous trouver le plus proche.') : tr('Le dépanneur choisi n’est plus disponible. Choisissez-en un autre.')),
      const SizedBox(height: 10),
      if (providers == null) const Center(child: CircularProgressIndicator()) else ProviderPicker(center: widget.center, currency: widget.currency, providers: providers!, selectedId: pick, onSelect: (id) => setState(() => pick = id)),
      const SizedBox(height: 8),
      BusyButton(chosen != null ? tr('Envoyer à {v}', {'v': chosen['name']}) : tr('Choisir un dépanneur'), color: Brand.coral, onPressed: chosen?['selectable'] == true
          ? () async {
              final r = await runAction(context, () => Api.I.post('/requests/${widget.id}/select-provider', {'providerId': pick}));
              if (r != null) {
                widget.onDone();
              } else {
                await _load();
              }
            }
          : null),
      const SizedBox(height: 6),
      BusyButton(tr('Laisser la plateforme choisir'), outlined: true, onPressed: () async {
        final r = await runAction(context, () => Api.I.post('/requests/${widget.id}/auto-dispatch'));
        if (r != null) widget.onDone();
      }),
      TextButton.icon(onPressed: _load, icon: const Icon(Icons.refresh), label: Text(tr('Actualiser'))),
    ]);
  }
}
