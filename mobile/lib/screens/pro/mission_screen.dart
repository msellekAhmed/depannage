import 'dart:async';

import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';
import 'package:image_picker/image_picker.dart';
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
import '../../core/i18n.dart';

const _active = ['ACCEPTED', 'EN_ROUTE', 'ARRIVED', 'DIAGNOSIS', 'AWAITING_APPROVAL', 'APPROVED', 'IN_PROGRESS'];

/// Mission en cours (DEP-006/007) : étapes, partage GPS, nouveau devis, signalements, clôture avec preuve.
/// Point de suivi : cap et vitesse seulement s'ils sont valides (le GPS renvoie -1 ou NaN à l'arrêt).
Map<String, dynamic> trackingPayload(double lat, double lng, {double? heading, double? speed}) => {
      'lat': lat,
      'lng': lng,
      if (heading != null && heading.isFinite && heading >= 0) 'heading': heading,
      if (speed != null && speed.isFinite && speed >= 0) 'speed': speed,
    };

class MissionScreen extends StatefulWidget {
  final String requestId;
  const MissionScreen({super.key, required this.requestId});
  @override
  State<MissionScreen> createState() => _MissionScreenState();
}

class _MissionScreenState extends State<MissionScreen> {
  Map<String, dynamic>? r;
  LatLng? me;
  StreamSubscription<Position>? _gps;
  void Function()? _off;
  bool busy = false;
  int? eta;

  String get id => widget.requestId;

  @override
  void initState() {
    super.initState();
    _load();
    _off = Realtime.I.listen({'request:status': (p) => p is Map && p['requestId'] == id ? _load() : null}, requestId: id, onResync: _load);
  }

  @override
  void dispose() {
    _off?.call();
    _gps?.cancel();
    _beat?.cancel();
    super.dispose();
  }

  Future<void> _load() async {
    final d = Map<String, dynamic>.from(await Api.I.get('/requests/$id'));
    if (!mounted) return;
    setState(() => r = d);
    // Partage de position limité à la durée de la mission (REG-043)
    if (_active.contains(d['status']) && _gps == null) {
      _gps = Geolocator.getPositionStream(locationSettings: const LocationSettings(accuracy: LocationAccuracy.high, distanceFilter: 15)).listen(_send, onError: (_) {});
      // À l'arrêt, le GPS n'émet plus : position renvoyée toutes les 30 s pour que le client la sache à jour
      _beat = Timer.periodic(const Duration(seconds: 30), (_) async {
        try {
          _send(await Geolocator.getCurrentPosition(locationSettings: const LocationSettings(accuracy: LocationAccuracy.high, timeLimit: Duration(seconds: 15))));
        } catch (_) {}
      });
    } else if (!_active.contains(d['status'])) {
      _gps?.cancel();
      _gps = null;
      _beat?.cancel();
      _beat = null;
    }
  }

  Timer? _beat;
  Future<void> _send(Position p) async {
    if (mounted) setState(() => me = LatLng(p.latitude, p.longitude));
    try {
      final res = await Api.I.post('/interventions/$id/location', trackingPayload(p.latitude, p.longitude, heading: p.heading, speed: p.speed));
      if (mounted && res is Map && res['etaSeconds'] != null) setState(() => eta = res['etaSeconds']);
    } catch (_) {}
  }

  Future<void> _act(String path, [Map<String, dynamic> body = const {}]) async {
    setState(() => busy = true);
    await runAction(context, () => Api.I.post('/interventions/$id/$path', body));
    if (mounted) setState(() => busy = false);
    _load();
  }

  Future<void> _call() async {
    final c = await runAction(context, () => Api.I.get('/requests/$id/contact'));
    if (c != null) await launchUrl(Uri.parse('tel:${c['phone']}'));
  }

  Future<void> _navigate() => launchUrl(Uri.parse('https://www.google.com/maps/dir/?api=1&destination=${r!['lat']},${r!['lng']}'), mode: LaunchMode.externalApplication);

  @override
  Widget build(BuildContext context) {
    final r = this.r;
    if (r == null) return Scaffold(appBar: AppBar(), body: const Center(child: CircularProgressIndicator()));
    final status = r['status'] as String;
    final quotes = List<Map<String, dynamic>>.from(r['quotes']);
    final current = quotes.lastWhere((q) => q['status'] == 'ACCEPTED', orElse: () => <String, dynamic>{});
    final proposed = quotes.where((q) => q['status'] == 'PROPOSED').firstOrNull;
    final active = _active.contains(status);
    final client = LatLng(r['lat'], r['lng']);
    final v = r['vehicle'];

    return Scaffold(
      appBar: AppBar(title: Text(tr('Mission {v}', {'v': r['reference']}))),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(padding: const EdgeInsets.all(16), children: [
          Row(children: [Expanded(child: Text('${categoryIcons[r['category']]} ${trServer(r['service']['name'])}', style: const TextStyle(fontSize: 20, fontWeight: FontWeight.bold))), StatusChip(status)]),
          const SizedBox(height: 12),
          if (r['dangerReported'] == true) InfoBanner(tr('Le client a signalé une situation dangereuse. Respectez les consignes de sécurité.'), color: Colors.red),
          Section(title: tr('Étape suivante'), children: [
            if (status == 'ACCEPTED') BusyButton(tr('🚚 Je pars vers le client'), busy: busy, onPressed: () => _act('departure')),
            if (status == 'EN_ROUTE') BusyButton(tr('📍 Je suis arrivé'), busy: busy, onPressed: () => _act('arrival')),
            if (status == 'ARRIVED') BusyButton(tr('🔍 Commencer le diagnostic'), busy: busy, onPressed: () => _act('diagnosis')),
            if (status == 'DIAGNOSIS' || status == 'APPROVED') BusyButton(tr('🔧 Démarrer l’intervention ({v})', {'v': eur(current['totalTtcCents'], r['currency'])}), busy: busy, onPressed: () => _act('start')),
            if (status == 'AWAITING_APPROVAL') InfoBanner(tr('Devis v{v} ({v2}) en attente d’accord du client. Aucun travail supplémentaire avant acceptation.', {'v': proposed?['version'], 'v2': eur(proposed?['totalTtcCents'], r['currency'])})),
            if (status == 'IN_PROGRESS') BusyButton(tr('✅ Terminer l’intervention'), busy: busy, color: Brand.coral, onPressed: () => _complete(r['service']['requiresDestination'] == true, r['destAddress'], current['totalTtcCents'] as int?)),
            if (['ARRIVED', 'DIAGNOSIS', 'IN_PROGRESS'].contains(status)) ...[const SizedBox(height: 8), BusyButton(tr('📝 Proposer un nouveau devis'), outlined: true, onPressed: _quote)],
            if (!active) Text(tr('Mission clôturée.')),
            if (status == 'EN_ROUTE' && eta != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(tr('Arrivée estimée transmise au client : {v}', {'v': minutes(eta)}))),
          ]),
          MapView(center: client, zoom: 14, pins: [MapPin(client, '🚗', Colors.red), if (me != null) MapPin(me!, '🛻', Brand.teal), if (r['destLat'] != null) MapPin(LatLng(r['destLat'], r['destLng']), '🏁', Colors.green)]),
          if (active)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 8),
              child: Row(children: [
                Expanded(child: OutlinedButton.icon(onPressed: _navigate, icon: const Icon(Icons.navigation), label: Text(tr('Itinéraire')))),
                const SizedBox(width: 8),
                Expanded(child: OutlinedButton.icon(onPressed: _call, icon: const Icon(Icons.phone), label: Text(tr('Appeler')))),
                const SizedBox(width: 8),
                IconButton.outlined(onPressed: _incident, icon: const Icon(Icons.report_problem, color: Colors.red), tooltip: tr('Signaler un problème')),
              ]),
            ),
          Section(title: tr('Intervention'), children: [
            Text('📍 ${r['address']}${r['addressComplement'] != null ? ' — ${r['addressComplement']}' : ''}'),
            Text('${locationTypes[r['locationType']]}${r['vehicleAccessible'] == false ? tr(' · accès difficile') : ''}'),
            if (r['accessNotes'] != null) Text('🔑 ${r['accessNotes']}'),
            if (r['destAddress'] != null) Text('🏁 ${r['destAddress']}'),
            Text('🚗 ${v['brand']} ${v['model']} ${v['plate'] ?? ''} · ${motorisations[v['motorisation']]}'),
            if (r['description'] != null) Text(r['description'], style: const TextStyle(fontStyle: FontStyle.italic)),
          ]),
          if (current.isNotEmpty)
            Section(title: tr('Prix convenu avec le client (v{v})', {'v': current['version']}), children: [
              Text(eur(r['payment']?['finalPriceCents'] ?? current['totalTtcCents'], r['currency']), style: const TextStyle(fontSize: 28, fontWeight: FontWeight.w900, color: Brand.petrol)),
              Text(r['payment']?['finalPriceCents'] != null ? tr('Encaissé en espèces') : tr('TTC à encaisser en espèces sur place · 0 % commission'), style: const TextStyle(color: Colors.black54)),
              if ((current['items'] as List).length > 1) ...[const SizedBox(height: 8), PriceBreakdown(current, currency: r['currency'])],
            ]),
          Section(title: tr('Messages'), children: [ChatPanel(requestId: id, enabled: active || status == 'COMPLETED', presets: const ['ON_MY_WAY', 'ARRIVING_SOON', 'CANNOT_FIND_VEHICLE'])]),
        ]),
      ),
    );
  }

  Future<void> _incident() async {
    String type = 'CUSTOMER_ABSENT';
    final note = TextEditingController();
    final ok = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (c) => StatefulBuilder(builder: (c, set) => Padding(
            padding: EdgeInsets.fromLTRB(20, 20, 20, MediaQuery.of(c).viewInsets.bottom + 20),
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Text(tr('Signaler un problème'), style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
              for (final e in incidents.entries) RadioListTile(value: e.key, groupValue: type, onChanged: (x) => set(() => type = x!), title: Text(e.value), dense: true),
              if (type == 'DANGEROUS_SITUATION') InfoBanner(tr('L’intervention sera suspendue jusqu’à validation du support.'), color: Colors.red),
              TextField(controller: note, decoration: InputDecoration(labelText: tr('Précisions'))),
              const SizedBox(height: 12),
              FilledButton(style: FilledButton.styleFrom(backgroundColor: Colors.red), onPressed: () => Navigator.pop(c, true), child: Text(tr('Envoyer'))),
            ]),
          )),
    );
    if (ok == true) await _act('incidents', {'type': type, if (note.text.isNotEmpty) 'note': note.text});
  }

  Future<void> _quote() async {
    final reason = TextEditingController();
    final lines = <Map<String, dynamic>>[{'kind': 'PARTS', 'label': TextEditingController(), 'price': TextEditingController(), 'qty': 1}];
    final ok = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (c) => StatefulBuilder(builder: (c, set) => Padding(
            padding: EdgeInsets.fromLTRB(20, 20, 20, MediaQuery.of(c).viewInsets.bottom + 20),
            child: SingleChildScrollView(
              child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Text(tr('Nouveau devis'), style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
                InfoBanner(tr('Montants TTC, ajoutés au prix convenu. Le client doit accepter avant toute réalisation.'), color: Brand.teal),
                TextField(controller: reason, decoration: InputDecoration(labelText: tr('Justification (obligatoire)'))),
                for (final l in lines)
                  Row(children: [
                    DropdownButton<String>(value: l['kind'], items: [DropdownMenuItem(value: 'PARTS', child: Text(tr('Pièce'))), DropdownMenuItem(value: 'SERVICE', child: Text(tr('Main-d’œuvre'))), DropdownMenuItem(value: 'EXTRA', child: Text(tr('Supplément')))], onChanged: (v) => set(() => l['kind'] = v)),
                    const SizedBox(width: 6),
                    Expanded(child: TextField(controller: l['label'], decoration: InputDecoration(hintText: tr('Libellé')))),
                    const SizedBox(width: 6),
                    SizedBox(width: 90, child: TextField(controller: l['price'], decoration: InputDecoration(hintText: tr('€ TTC')), keyboardType: const TextInputType.numberWithOptions(decimal: true))),
                  ]),
                TextButton(onPressed: () => set(() => lines.add({'kind': 'SERVICE', 'label': TextEditingController(), 'price': TextEditingController(), 'qty': 1})), child: Text(tr('+ Ajouter une ligne'))),
                FilledButton(onPressed: () => Navigator.pop(c, true), child: Text(tr('Envoyer au client'))),
              ]),
            ),
          )),
    );
    if (ok != true) return;
    await _act('quotes', {
      'reason': reason.text.trim(),
      'priceType': 'FIXED',
      'items': [
        for (final l in lines)
          {'kind': l['kind'], 'label': (l['label'] as TextEditingController).text.trim(), 'quantity': 1, 'unitPriceCents': ((double.tryParse((l['price'] as TextEditingController).text.replaceAll(',', '.')) ?? 0) * 100).round()},
      ],
    });
  }

  Future<void> _complete(bool towing, String? dest, int? agreedCents) async {
    final currency = r?['currency'] as String?;
    final cash = TextEditingController(text: agreedCents != null ? (agreedCents / 100).toStringAsFixed(2).replaceAll('.', ',') : '');
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: Text(tr('Montant encaissé')),
        content: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          if (agreedCents != null) Text(tr('Prix convenu : {v}. Vous pouvez encaisser moins, jamais plus.', {'v': eur(agreedCents, currency)})),
          const SizedBox(height: 8),
          TextField(controller: cash, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: InputDecoration(labelText: tr('Montant en espèces (€ TTC)'))),
        ]),
        actions: [TextButton(onPressed: () => Navigator.pop(c, false), child: Text(tr('Annuler'))), FilledButton(onPressed: () => Navigator.pop(c, true), child: Text(tr('Valider')))],
      ),
    );
    if (confirmed != true || !mounted) return;
    final finalCents = ((double.tryParse(cash.text.replaceAll(',', '.')) ?? -1) * 100).round();
    if (finalCents < 0) return;
    final photoIds = <String>[];
    if (towing) {
      final ok = await showDialog<bool>(context: context, builder: (c) => AlertDialog(title: Text(tr('Preuve de livraison')), content: Text(tr('Prenez une photo du véhicule déposé{v}.', {'v': dest != null ? tr(' à {dest}', {'dest': dest}) : ''})), actions: [TextButton(onPressed: () => Navigator.pop(c, false), child: Text(tr('Annuler'))), FilledButton(onPressed: () => Navigator.pop(c, true), child: Text(tr('Prendre la photo')))]));
      if (ok != true) return;
      final f = await ImagePicker().pickImage(source: ImageSource.camera, maxWidth: 1920, imageQuality: 80);
      if (f == null || !mounted) return;
      final up = await runAction(context, () => Api.I.upload('/interventions/proof-photos', f.path));
      if (up == null) return;
      photoIds.add(up['id']);
    }
    Position? p;
    try {
      p = await Geolocator.getLastKnownPosition();
    } catch (_) {}
    await _act('complete', {'finalPriceCents': finalCents, if (towing) 'delivery': {'photoIds': photoIds, if (dest != null) 'address': dest, if (p != null) ...{'lat': p.latitude, 'lng': p.longitude}}});
  }
}
