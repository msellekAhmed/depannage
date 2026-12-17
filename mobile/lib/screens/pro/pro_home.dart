import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:geolocator/geolocator.dart';

import '../../core/api.dart';
import '../../core/format.dart';
import '../../core/labels.dart';
import '../../core/realtime.dart';
import '../../widgets/common.dart';
import 'mission_screen.dart';

/// Espace dépanneur (DEP-004/005/008) : disponibilité, propositions avec compte à rebours, missions, revenus.
class ProHome extends StatefulWidget {
  final VoidCallback? onSwitchMode;
  const ProHome({super.key, this.onSwitchMode});
  @override
  State<ProHome> createState() => _ProHomeState();
}

class _ProHomeState extends State<ProHome> {
  Map<String, dynamic>? me;
  List<Map<String, dynamic>> offers = [];
  List<dynamic> active = [];
  int tab = 0;
  void Function()? _off;
  StreamSubscription<Position>? _gps;
  String? busyOffer;

  @override
  void initState() {
    super.initState();
    _refresh();
    _off = Realtime.I.listen({
      'offer:new': (o) {
        if (o is! Map || !mounted) return;
        HapticFeedback.heavyImpact();
        SystemSound.play(SystemSoundType.alert);
        setState(() => offers = [Map<String, dynamic>.from(o), ...offers.where((x) => x['offerId'] != o['offerId'])]);
      },
      'offer:expired': (p) => mounted ? setState(() => offers.removeWhere((x) => x['offerId'] == (p as Map)['offerId'])) : null,
      'mission:assigned': (_) => _refresh(),
      'request:status': (_) => _refresh(),
    }, onResync: _refresh);
  }

  @override
  void dispose() {
    _off?.call();
    _gps?.cancel();
    super.dispose();
  }

  Future<void> _refresh() async {
    try {
      final r = await Future.wait([Api.I.get('/providers/me'), Api.I.get('/providers/missions', query: {'scope': 'offers'}), Api.I.get('/providers/missions', query: {'scope': 'active'})]);
      if (!mounted) return;
      setState(() {
        me = Map<String, dynamic>.from(r[0]);
        offers = List<Map<String, dynamic>>.from(r[1]);
        active = List.from(r[2]);
      });
      _syncGps();
    } on ApiException catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message)));
    }
  }

  /// Position transmise tant que le professionnel est en ligne (nécessaire au matching).
  void _syncGps() {
    final online = me?['availability'] == 'EN_LIGNE';
    if (online && _gps == null) {
      _gps = Geolocator.getPositionStream(locationSettings: const LocationSettings(accuracy: LocationAccuracy.high, distanceFilter: 100))
          .listen((p) => Api.I.post('/providers/location', {'lat': p.latitude, 'lng': p.longitude}).catchError((_) => null));
    } else if (!online && _gps != null) {
      _gps!.cancel();
      _gps = null;
    }
  }

  Future<void> _toggle() async {
    final goOnline = me!['availability'] == 'HORS_LIGNE';
    Position? p;
    if (goOnline) {
      var perm = await Geolocator.checkPermission();
      if (perm == LocationPermission.denied) perm = await Geolocator.requestPermission();
      try {
        p = await Geolocator.getCurrentPosition(locationSettings: const LocationSettings(accuracy: LocationAccuracy.high, timeLimit: Duration(seconds: 15)));
      } catch (_) {}
    }
    try {
      final vehicles = [...?me!['ownedVehicles'], ...?me!['companyVehicles']];
      await Api.I.patch('/providers/availability', {
        'status': goOnline ? 'EN_LIGNE' : 'HORS_LIGNE',
        if (p != null) ...{'lat': p.latitude, 'lng': p.longitude},
        if (goOnline && vehicles.isNotEmpty) 'vehicleId': me!['activeVehicleId'] ?? vehicles.first['id'],
      });
      _refresh();
    } on ApiException catch (e) {
      final b = e.details is Map ? (e.details['blockers'] as List?) : null;
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(b != null ? '${e.message} : ${b.map((x) => blockerLabel(x)).join(', ')}' : e.message)));
    }
  }

  Future<void> _respond(Map<String, dynamic> o, bool accept) async {
    setState(() => busyOffer = o['offerId']);
    final r = await runAction(context, () => accept ? Api.I.post('/providers/missions/${o['offerId']}/accept') : Api.I.post('/providers/missions/${o['offerId']}/reject', {}));
    if (!mounted) return;
    setState(() { busyOffer = null; offers.removeWhere((x) => x['offerId'] == o['offerId']); });
    if (accept && r != null) {
      await Navigator.push(context, MaterialPageRoute(builder: (_) => MissionScreen(requestId: r['requestId'])));
      _refresh();
    }
  }

  @override
  Widget build(BuildContext context) {
    final me = this.me;
    return Scaffold(
      appBar: AppBar(title: const Text('Espace professionnel'), actions: [
        if (widget.onSwitchMode != null) IconButton(tooltip: 'Mode client', icon: const Icon(Icons.person), onPressed: widget.onSwitchMode),
        IconButton(icon: const Icon(Icons.logout), onPressed: () async {
          if (me?['availability'] == 'EN_LIGNE') await Api.I.patch('/providers/availability', {'status': 'HORS_LIGNE'}).catchError((_) => null);
          await Api.I.logout();
        }),
      ]),
      bottomNavigationBar: NavigationBar(selectedIndex: tab, onDestinationSelected: (i) => setState(() => tab = i), destinations: const [
        NavigationDestination(icon: Icon(Icons.dashboard), label: 'Missions'),
        NavigationDestination(icon: Icon(Icons.history), label: 'Historique'),
        NavigationDestination(icon: Icon(Icons.euro), label: 'Revenus'),
      ]),
      body: me == null
          ? const Center(child: CircularProgressIndicator())
          : [_missions(me), _History(), _Earnings()][tab],
    );
  }

  Widget _missions(Map<String, dynamic> me) {
    final availability = me['availability'] as String;
    final approved = me['verificationStatus'] == 'APPROUVE';
    final color = {'EN_LIGNE': Colors.green, 'OCCUPE': Colors.orange}[availability] ?? Colors.grey;
    return RefreshIndicator(
      onRefresh: _refresh,
      child: ListView(padding: const EdgeInsets.all(16), children: [
        if (!approved) InfoBanner('Dossier ${verification[me['verificationStatus']]?.toLowerCase()} : complétez-le depuis l’espace web pour recevoir des missions.'),
        if (approved && (me['blockers'] as List).isNotEmpty) InfoBanner((me['blockers'] as List).map((b) => blockerLabel(b)).join(' · ')),
        Section(children: [
          Row(children: [
            Icon(Icons.circle, color: color, size: 16),
            const SizedBox(width: 8),
            Expanded(child: Text(availability == 'EN_LIGNE' ? 'En ligne' : availability == 'OCCUPE' ? 'Occupé — mission en cours' : 'Hors ligne', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold))),
            if (availability != 'OCCUPE') Switch(value: availability == 'EN_LIGNE', onChanged: approved ? (_) => _toggle() : null),
          ]),
          Text('★ ${me['ratingCount'] > 0 ? (me['ratingAvg'] as num).toStringAsFixed(1) : '—'} (${me['ratingCount']} avis)', style: const TextStyle(color: Colors.grey)),
        ]),
        for (final o in offers) _OfferCard(offer: o, busy: busyOffer == o['offerId'], onAccept: () => _respond(o, true), onReject: () => _respond(o, false)),
        const SizedBox(height: 8),
        Text('Missions en cours', style: Theme.of(context).textTheme.titleMedium),
        if (active.isEmpty) Padding(padding: const EdgeInsets.all(24), child: Text(availability == 'EN_LIGNE' ? 'En attente de missions…' : 'Aucune mission en cours', textAlign: TextAlign.center)),
        for (final m in active)
          Card(
            child: ListTile(
              leading: Text(categoryIcons[m['category']] ?? '', style: const TextStyle(fontSize: 26)),
              title: Text(m['service']['name']),
              subtitle: Text(m['address']),
              trailing: StatusChip(m['status']),
              onTap: () async {
                await Navigator.push(context, MaterialPageRoute(builder: (_) => MissionScreen(requestId: m['id'])));
                _refresh();
              },
            ),
          ),
      ]),
    );
  }
}

class _OfferCard extends StatefulWidget {
  final Map<String, dynamic> offer;
  final bool busy;
  final VoidCallback onAccept, onReject;
  const _OfferCard({required this.offer, required this.busy, required this.onAccept, required this.onReject});
  @override
  State<_OfferCard> createState() => _OfferCardState();
}

class _OfferCardState extends State<_OfferCard> {
  late Timer _t;
  int left = 0;
  @override
  void initState() {
    super.initState();
    _tick();
    _t = Timer.periodic(const Duration(milliseconds: 500), (_) => _tick());
  }

  void _tick() => setState(() => left = DateTime.parse(widget.offer['expiresAt']).difference(DateTime.now()).inSeconds.clamp(0, 999));
  @override
  void dispose() {
    _t.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final o = widget.offer;
    final v = o['vehicle'];
    return Card(
      color: const Color(0xFFEEF3FF),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16), side: const BorderSide(color: Color(0xFF2F5BEA), width: 2)),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Expanded(child: Text('${categoryIcons[o['category']]} ${o['service']['name']}', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold))),
            CircleAvatar(backgroundColor: left <= 10 ? Colors.red : const Color(0xFF1F45D1), child: Text('$left', style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold))),
          ]),
          const SizedBox(height: 6),
          Text('📍 ${o['approxLocation']['city'] ?? 'Secteur'} ${o['approxLocation']['postalCode'] ?? ''} (approx.) · ${km(o['distanceMeters'])} · ${minutes(o['etaSeconds'])}'),
          Text('🚗 ${v['brand']} ${v['model']} · ${vehicleTypes[v['type']]} · ${motorisations[v['motorisation']]}'),
          Text('🅿️ ${locationTypes[o['locationType']]}${o['vehicleAccessible'] == false ? ' · accès difficile' : ''}'),
          if (o['destination'] != null) Text('🏁 ${o['destination']['address']} (${km(o['destination']['distanceMeters'])})'),
          if (o['description'] != null) Padding(padding: const EdgeInsets.only(top: 4), child: Text(o['description'], style: const TextStyle(fontStyle: FontStyle.italic))),
          if (o['dangerReported'] == true) const Text('⚠️ Situation dangereuse signalée', style: TextStyle(color: Colors.red)),
          if (o['estimatedTotalCents'] != null) Text('Montant client ${eur(o['estimatedTotalCents'])} TTC · versement estimé ${eur(o['estimatedPayoutCents'])}', style: const TextStyle(fontWeight: FontWeight.w600)),
          const SizedBox(height: 10),
          Row(children: [
            Expanded(child: BusyButton('Refuser', outlined: true, onPressed: widget.busy || left == 0 ? null : () async => widget.onReject())),
            const SizedBox(width: 8),
            Expanded(flex: 2, child: BusyButton('Accepter', busy: widget.busy, onPressed: left == 0 ? null : () async => widget.onAccept())),
          ]),
        ]),
      ),
    );
  }
}

class _History extends StatelessWidget {
  @override
  Widget build(BuildContext context) => Loader<List<dynamic>>(
        load: () async => List.from(await Api.I.get('/providers/missions', query: {'scope': 'history'})),
        builder: (context, list, _) => ListView(padding: const EdgeInsets.all(12), children: [
          if (list.isEmpty) const Padding(padding: EdgeInsets.all(40), child: Text('Aucune mission passée', textAlign: TextAlign.center)),
          for (final m in list)
            Card(child: ListTile(title: Text(m['service']['name']), subtitle: Text('${m['reference']} · ${dateTime(m['createdAt'])}'), trailing: StatusChip(m['status']))),
        ]),
      );
}

class _Earnings extends StatelessWidget {
  @override
  Widget build(BuildContext context) => Loader<Map<String, dynamic>>(
        load: () async => Map<String, dynamic>.from(await Api.I.get('/providers/earnings')),
        builder: (context, e, _) => ListView(padding: const EdgeInsets.all(16), children: [
          const Text('30 derniers jours', style: TextStyle(color: Colors.grey)),
          for (final (l, v) in [
            ('Missions réalisées', '${e['completedMissions']} / ${e['missions']} reçues'),
            ('Chiffre d’affaires HT', eur(e['revenueHtCents'])),
            ('TVA collectée', eur(e['vatCollectedCents'])),
            ('Commission plateforme HT', eur(e['commissionHtCents'])),
            ('Versements reçus', eur(e['payoutsPaidCents'])),
            ('Versements en attente', eur(e['payoutsPendingCents'])),
            ('Note moyenne', '★ ${e['rating']['avg'] ?? '—'} (${e['rating']['count']})'),
          ])
            Card(child: ListTile(title: Text(l), trailing: Text(v, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16)))),
        ]),
      );
}
