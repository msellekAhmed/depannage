import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:geolocator/geolocator.dart';

import '../../core/api.dart';
import '../../core/config.dart';
import '../../core/format.dart';
import '../../core/labels.dart';
import '../../core/theme.dart';
import '../../core/realtime.dart';
import '../../widgets/common.dart';
import '../../core/push.dart';
import 'company_screen.dart';
import 'dossier_screen.dart';
import 'mission_screen.dart';
import '../../core/i18n.dart';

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
      // Dossier validé (ou autre décision) pendant que l'application est ouverte : message et mise à jour immédiate
      'notification': (n) {
        if (n is! Map || !mounted || !'${n['type']}'.endsWith('_VERIFICATION')) return;
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(duration: const Duration(seconds: 6), content: Text('${n['title']}\n${n['body']}')));
        _refresh();
      },
      'request:status': (_) => _refresh(),
    }, onResync: _refresh);
  }

  @override
  void dispose() {
    _off?.call();
    _gps?.cancel();
    _beat?.cancel();
    super.dispose();
  }

  Future<void> _refresh() async {
    Push.I.refreshAllowed();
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

  /// Position transmise tant que le professionnel est en ligne ou en mission :
  /// en ligne, il reçoit les demandes autour de lui (si activé) ; en mission, le client suit son arrivée.
  /// + signal de présence chaque minute même à l'arrêt (sinon mise hors ligne automatique après 15 min
  /// et le pro n'apparaît plus « disponible » sur la carte des clients).
  void _syncGps() {
    final online = me != null && me!['availability'] != 'HORS_LIGNE';
    if (online && _gps == null) {
      _gps = Geolocator.getPositionStream(locationSettings: const LocationSettings(accuracy: LocationAccuracy.high, distanceFilter: 100)).listen(_sendPos, onError: (_) {
        if (mounted) setState(() => _gpsError = tr('Localisation indisponible ou refusée : autorisez-la pour recevoir les demandes autour de vous.'));
      });
      _beat = Timer.periodic(const Duration(minutes: 1), (_) async {
        try {
          _sendPos(await Geolocator.getCurrentPosition(locationSettings: const LocationSettings(accuracy: LocationAccuracy.medium, timeLimit: Duration(seconds: 15))));
        } catch (_) {
          // GPS indisponible : position de repli côté serveur, simple signal de présence
          if (_last != null) { _sendPos(_last!); } else { Api.I.post('/providers/heartbeat', {}).catchError((_) => null); }
        }
      });
    } else if (!online && _gps != null) {
      _gps!.cancel();
      _gps = null;
      _beat?.cancel();
      _beat = null;
    }
  }

  Position? _last;
  Timer? _beat;
  DateTime? _lastSent;
  String? _gpsError;
  bool _savingLive = false;
  void _sendPos(Position p) {
    _last = p;
    Api.I.post('/providers/location', {'lat': p.latitude, 'lng': p.longitude}).then((_) {
      final first = _lastSent == null;
      if (mounted) setState(() { _lastSent = DateTime.now(); _gpsError = null; });
      if (first) _refresh();
    }).catchError((_) => null);
  }

  /// Réglage « recevoir les demandes autour de ma position » (mise à jour optimiste, rétablie en cas d'erreur).
  Future<void> _saveLive(Map<String, dynamic> body) async {
    final live = Map<String, dynamic>.from(me!['liveLocation'] as Map);
    final previous = Map<String, dynamic>.from(live);
    setState(() { _savingLive = true; me!['liveLocation'] = {...live, ...body}; });
    try {
      await Api.I.patch('/providers/live-location', body);
    } on ApiException catch (e) {
      if (mounted) {
        setState(() => me!['liveLocation'] = previous);
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message)));
      }
    } finally {
      if (mounted) setState(() => _savingLive = false);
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

  Future<void> _respond(Map<String, dynamic> o, bool accept, [int? priceCents]) async {
    setState(() => busyOffer = o['offerId']);
    final r = await runAction(context, () => accept ? Api.I.post('/providers/missions/${o['offerId']}/accept', {if (priceCents != null) 'priceCents': priceCents}) : Api.I.post('/providers/missions/${o['offerId']}/reject', {}));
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
      appBar: AppBar(title: Text(tr('Espace professionnel')), actions: [
        if (widget.onSwitchMode != null) IconButton(tooltip: tr('Mode client'), icon: const Icon(Icons.person), onPressed: widget.onSwitchMode),
        IconButton(icon: const Icon(Icons.logout), tooltip: tr('Déconnexion'), onPressed: () async {
          if (me?['availability'] == 'EN_LIGNE') await Api.I.patch('/providers/availability', {'status': 'HORS_LIGNE'}).catchError((_) => null);
          await Api.I.logout();
        }),
        PopupMenuButton<String>(
          key: const Key('pro-menu'),
          onSelected: (v) async { if (v == 'delete') await confirmDeleteAccount(context); },
          itemBuilder: (_) => [
            PopupMenuItem(value: 'delete', child: Text(tr('Supprimer mon compte'))),
            PopupMenuItem(enabled: false, child: Text('Version ${AppConfig.appVersion}', style: TextStyle(fontSize: 12))),
          ],
        ),
      ]),
      bottomNavigationBar: NavigationBar(selectedIndex: tab, onDestinationSelected: (i) => setState(() => tab = i), destinations: [
        NavigationDestination(icon: Icon(Icons.dashboard), label: tr('Missions')),
        NavigationDestination(icon: Icon(Icons.history), label: tr('Historique')),
        NavigationDestination(icon: Icon(Icons.euro), label: tr('Revenus')),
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
        ValueListenableBuilder<bool?>(
          valueListenable: Push.I.allowed,
          builder: (_, allowed, __) => allowed == false
              ? InfoBanner(tr('Notifications désactivées : vous ne serez pas prévenu des nouvelles missions quand l’application est fermée. Activez-les dans les réglages du téléphone (Applications › Towzly › Notifications).'), icon: Icons.notifications_off_outlined)
              : const SizedBox.shrink(),
        ),
        if (Api.I.user?.has('COMPANY_ADMIN') == true)
          _ShortcutCard(
            key: const Key('open-company'),
            icon: Icons.business_outlined,
            title: tr('Mon entreprise'),
            subtitle: tr('Équipe et conducteurs, interventions, véhicules, zones, documents'),
            onTap: () async {
              await Navigator.push(context, MaterialPageRoute(builder: (_) => const CompanyScreen()));
              _refresh();
            },
          ),
        _ShortcutCard(
          key: const Key('open-dossier'),
          icon: Icons.badge_outlined,
          title: tr('Mon dossier professionnel'),
          subtitle: approved
              ? tr('Prestations, véhicules, justificatifs, zones')
              : tr('Dossier {v} : complétez-le pour recevoir des missions.', {'v': verification[me['verificationStatus']]?.toLowerCase()}),
          warn: !approved || ((me['missingDocuments'] as List?) ?? const []).isNotEmpty || ((me['serviceDocumentGaps'] as List?) ?? const []).isNotEmpty,
          onTap: () async {
            await Navigator.push(context, MaterialPageRoute(builder: (_) => const ProDossierScreen()));
            _refresh();
          },
        ),
        if (approved && (me['blockers'] as List).isNotEmpty) InfoBanner((me['blockers'] as List).map((b) => blockerLabel(b)).join(' · ')),
        if (((me['serviceDocumentGaps'] as List?) ?? const []).isNotEmpty)
          InfoBanner(
            me['documentsRequired'] == true
                ? tr('Vous n’apparaissez pas comme disponible pour : {v}. Justificatif exigé par la réglementation : ajoutez-le dans « Mon dossier professionnel ».', {'v': (me['serviceDocumentGaps'] as List).map((g) => '${trServer(g['name'])} (${(g['missing'] as List).map((d) => docTypes[d] ?? d).join(', ')})').join(' · ')})
                : tr('Rappel : certificat à ajouter pour {v}, dans « Mon dossier professionnel ». Vous restez visible et recevez ces demandes, mais il pourra devenir obligatoire.', {'v': (me['serviceDocumentGaps'] as List).map((g) => '${trServer(g['name'])} (${(g['missing'] as List).map((d) => docTypes[d] ?? d).join(', ')})').join(' · ')}),
            icon: me['documentsRequired'] == true ? Icons.warning_amber_rounded : Icons.description_outlined,
          ),
        if (((me['missingDocuments'] as List?) ?? const []).isNotEmpty)
          InfoBanner(
            tr('Rappel : pensez à ajouter vos justificatifs ({v}) dans « Mon dossier professionnel ». Ils rassurent les clients et accélèrent la validation.', {'v': (me['missingDocuments'] as List).map((d) => docTypes[d] ?? d).join(', ')}),
            color: Brand.teal,
            icon: Icons.description_outlined,
          ),
        Section(children: [
          Row(children: [
            Icon(Icons.circle, color: color, size: 16),
            const SizedBox(width: 8),
            Expanded(child: Text(availability == 'EN_LIGNE' ? tr('En ligne') : availability == 'OCCUPE' ? tr('Occupé — mission en cours') : tr('Hors ligne'), style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold))),
            if (availability != 'OCCUPE') Switch(value: availability == 'EN_LIGNE', onChanged: approved ? (_) => _toggle() : null),
          ]),
          Text(tr('★ {v} ({v2} avis)', {'v': me['ratingCount'] > 0 ? (me['ratingAvg'] as num).toStringAsFixed(1) : '—', 'v2': me['ratingCount']}), style: const TextStyle(color: Colors.grey)),
        ]),
        if (me['liveLocation'] is Map) _liveSection(Map<String, dynamic>.from(me['liveLocation'] as Map), availability),
        for (final o in offers) _OfferCard(offer: o, busy: busyOffer == o['offerId'], onAccept: (price) => _respond(o, true, price), onReject: () => _respond(o, false)),
        const SizedBox(height: 8),
        Text(tr('Missions en cours'), style: Theme.of(context).textTheme.titleMedium),
        if (active.isEmpty) Padding(padding: const EdgeInsets.all(24), child: Text(availability == 'EN_LIGNE' ? tr('En attente de missions…') : tr('Aucune mission en cours'), textAlign: TextAlign.center)),
        for (final m in active)
          Card(
            child: ListTile(
              leading: Text(categoryIcons[m['category']] ?? '', style: const TextStyle(fontSize: 26)),
              title: Text(trServer(m['service']['name'])),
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

/// Accès rapide (dossier, entreprise) en haut de l'espace dépanneur.
class _ShortcutCard extends StatelessWidget {
  final IconData icon;
  final String title, subtitle;
  final bool warn;
  final VoidCallback onTap;
  const _ShortcutCard({super.key, required this.icon, required this.title, required this.subtitle, required this.onTap, this.warn = false});
  @override
  Widget build(BuildContext context) => Card(
        margin: const EdgeInsets.only(bottom: 10),
        child: ListTile(
          onTap: onTap,
          leading: CircleAvatar(backgroundColor: warn ? Brand.coral.withValues(alpha: .12) : Brand.mint, foregroundColor: warn ? Brand.coralDark : Brand.teal, child: Icon(icon)),
          title: Text(title, style: const TextStyle(fontWeight: FontWeight.w800)),
          subtitle: Text(subtitle, style: TextStyle(color: warn ? Brand.coralDark : Colors.black54, fontSize: 12.5)),
          trailing: const Icon(Icons.chevron_right),
        ),
      );
}

const _radii = [5, 10, 20, 30, 50, 80, 100, 150];

/// État de la réception des demandes autour de la position en direct.
({Color color, String text}) liveLocationStatus({required Map<String, dynamic> live, required String availability, DateTime? lastSent, String? gpsError, DateTime? now}) {
  now ??= DateTime.now();
  final server = live['source'] == 'GPS' && live['lastLocationAt'] != null ? DateTime.tryParse(live['lastLocationAt'] as String)?.toLocal() : null;
  final last = [lastSent, server].whereType<DateTime>().fold<DateTime?>(null, (a, b) => a == null || b.isAfter(a) ? b : a);
  final maxAge = (live['maxAgeSec'] as num?)?.toInt() ?? 300;
  final fresh = last != null && now.difference(last).inSeconds <= maxAge;
  final ago = last == null ? '' : now.difference(last).inMinutes < 1 ? tr('à l’instant') : tr('il y a {v} min', {'v': now.difference(last).inMinutes});
  if (live['enabled'] != true) return (color: Colors.grey, text: tr('Désactivé : vous recevez uniquement les demandes situées dans vos zones d’intervention.'));
  if (availability == 'HORS_LIGNE') return (color: Colors.grey, text: tr('S’appliquera dès que vous passerez en ligne (position partagée uniquement en ligne).'));
  if (gpsError != null && !fresh) return (color: Colors.orange.shade800, text: tr('{gpsError} En attendant, seules vos zones d’intervention comptent.', {'gpsError': gpsError}));
  if (fresh && availability == 'OCCUPE') return (color: Colors.green.shade700, text: tr('Position GPS active — votre client suit votre arrivée (mise à jour {ago}).', {'ago': ago}));
  if (fresh) return (color: Colors.green.shade700, text: tr('Position GPS active — demandes à moins de {v} km de vous (mise à jour {ago}).', {'v': live['radiusKm'], 'ago': ago}));
  return (color: Colors.orange.shade800, text: tr('En attente de votre position GPS… En attendant, seules vos zones d’intervention comptent.'));
}

extension on _ProHomeState {
  Widget _liveSection(Map<String, dynamic> live, String availability) {
    final st = liveLocationStatus(live: live, availability: availability, lastSent: _lastSent, gpsError: _gpsError);
    final radius = (live['radiusKm'] as num).toInt();
    final radii = _radii.contains(radius) ? _radii : ([..._radii, radius]..sort());
    return Section(children: [
      SwitchListTile(
        key: const Key('live-location-switch'),
        contentPadding: EdgeInsets.zero,
        value: live['enabled'] == true,
        onChanged: _savingLive ? null : (v) => _saveLive({'enabled': v}),
        title: Text(tr('Recevoir les demandes autour de ma position actuelle'), style: TextStyle(fontWeight: FontWeight.w600)),
        secondary: const Icon(Icons.my_location),
      ),
      Wrap(crossAxisAlignment: WrapCrossAlignment.center, children: [
        Text(tr('Jusqu’à ')),
        DropdownButton<int>(
          key: const Key('live-location-radius'),
          value: radius,
          items: [for (final r in radii) DropdownMenuItem(value: r, child: Text('$r km'))],
          onChanged: _savingLive || live['enabled'] != true ? null : (v) => v == null ? null : _saveLive({'radiusKm': v}),
        ),
      ]),
      Text(st.text, style: TextStyle(color: st.color)),
      const SizedBox(height: 4),
      Text(tr('Vos zones d’intervention restent prises en compte. Avant d’accepter une mission, les clients ne voient qu’une position approximative.'), style: TextStyle(fontSize: 12, color: Colors.grey)),
    ]);
  }
}

class _OfferCard extends StatefulWidget {
  final Map<String, dynamic> offer;
  final bool busy;
  final void Function(int priceCents) onAccept;
  final VoidCallback onReject;
  const _OfferCard({required this.offer, required this.busy, required this.onAccept, required this.onReject});
  @override
  State<_OfferCard> createState() => _OfferCardState();
}

class _OfferCardState extends State<_OfferCard> {
  late Timer _t;
  int left = 0;
  late final price = TextEditingController(text: widget.offer['recommendedPriceCents'] != null ? ((widget.offer['recommendedPriceCents'] as int) / 100).round().toString() : '');
  int? get cents {
    final v = double.tryParse(price.text.replaceAll(',', '.'));
    return v == null ? null : (v * 100).round();
  }

  bool get invalid {
    final c = cents, max = widget.offer['maxAllowedCents'];
    return c == null || c < 100 || (max != null && c > max);
  }

  @override
  void initState() {
    super.initState();
    price.addListener(() => setState(() {}));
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
      color: Colors.white,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(22), side: const BorderSide(color: Brand.coral, width: 2)),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Expanded(child: Text('${categoryIcons[o['category']]} ${trServer(o['service']['name'])}', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold))),
            CircleAvatar(backgroundColor: left <= 10 ? Colors.red : Brand.teal, child: Text('$left', style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold))),
          ]),
          const SizedBox(height: 6),
          Text(tr('📍 {v} {v2} (approx.) · {v3} · {v4}', {'v': o['approxLocation']['city'] ?? tr('Secteur'), 'v2': o['approxLocation']['postalCode'] ?? '', 'v3': km(o['distanceMeters']), 'v4': minutes(o['etaSeconds'])})),
          Text('🚗 ${v['brand']} ${v['model']} · ${vehicleTypes[v['type']]} · ${motorisations[v['motorisation']]}'),
          Text('🅿️ ${locationTypes[o['locationType']]}${o['vehicleAccessible'] == false ? tr(' · accès difficile') : ''}'),
          if (o['destination'] != null) Text('🏁 ${o['destination']['address']} (${km(o['destination']['distanceMeters'])})'),
          if (o['description'] != null) Padding(padding: const EdgeInsets.only(top: 4), child: Text(o['description'], style: const TextStyle(fontStyle: FontStyle.italic))),
          if (o['dangerReported'] == true) Text(tr('⚠️ Situation dangereuse signalée'), style: TextStyle(color: Colors.red)),
          const SizedBox(height: 10),
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: Brand.sandDark, borderRadius: BorderRadius.circular(16)),
            child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(o['regulated'] == true ? tr('TARIF RÉGLEMENTÉ') : tr('PRIX RECOMMANDÉ'), style: const TextStyle(color: Brand.coralDark, fontSize: 11, fontWeight: FontWeight.w800, letterSpacing: 1.2)),
                Text(eur(o['recommendedPriceCents'], o['currency']), style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w900, color: Brand.petrol)),
                if (o['estimate'] != null && o['regulated'] != true) Text(tr('Client : {v} – {v2}', {'v': eur(o['estimate']['minCents'], o['currency']), 'v2': eur(o['estimate']['maxCents'], o['currency'])}), style: const TextStyle(fontSize: 12, color: Colors.black54)),
                Text(tr('Espèces · 0 % commission{v}', {'v': o['maxAllowedCents'] != null ? tr(' · max {v}', {'v': eur(o['maxAllowedCents'], o['currency'])}) : ''}), style: const TextStyle(fontSize: 12, color: Colors.black54)),
              ])),
              SizedBox(width: 110, child: TextField(controller: price, keyboardType: const TextInputType.numberWithOptions(decimal: true), textAlign: TextAlign.right, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 18), decoration: InputDecoration(labelText: tr('Votre prix €'), isDense: true))),
            ]),
          ),
          const SizedBox(height: 10),
          Row(children: [
            Expanded(child: BusyButton(tr('Refuser'), outlined: true, onPressed: widget.busy || left == 0 ? null : () async => widget.onReject())),
            const SizedBox(width: 8),
            Expanded(flex: 2, child: BusyButton(cents != null ? tr('Accepter à {v}', {'v': eur(cents, o['currency'])}) : tr('Accepter'), busy: widget.busy, onPressed: left == 0 || invalid ? null : () async => widget.onAccept(cents!))),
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
          if (list.isEmpty) Padding(padding: EdgeInsets.all(40), child: Text(tr('Aucune mission passée'), textAlign: TextAlign.center)),
          for (final m in list)
            Card(child: ListTile(title: Text(trServer(m['service']['name'])), subtitle: Text('${m['reference']} · ${dateTime(m['createdAt'])}${m['intervention']?['finalPriceCents'] != null ? tr(' · {v} encaissés', {'v': eur(m['intervention']['finalPriceCents'], m['currency'])}) : ''}'), trailing: StatusChip(m['status']))),
        ]),
      );
}

class _Earnings extends StatelessWidget {
  @override
  Widget build(BuildContext context) => Loader<Map<String, dynamic>>(
        load: () async => Map<String, dynamic>.from(await Api.I.get('/providers/earnings')),
        builder: (context, e, _) => ListView(padding: const EdgeInsets.all(16), children: [
          InfoBanner(tr('Aucune commission : vous encaissez 100 % du prix, directement auprès du client, en espèces.'), color: Colors.green),
          Text(tr('30 derniers jours'), style: TextStyle(color: Colors.grey)),
          for (final (l, v) in [
            (tr('Missions réalisées'), '${e['completedMissions']} / ${e['missions']} reçues'),
            (tr('Encaissé (espèces)'), eur(e['cashCollectedCents'], e['currency'])),
            (tr('Prix moyen'), eur(e['averagePriceCents'], e['currency'])),
            (tr('Frais plateforme'), eur(e['platformFeesCents'], e['currency'])),
            (tr('Note moyenne'), '★ ${e['rating']['avg'] ?? '—'} (${e['rating']['count']})'),
          ])
            Card(
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
                child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Expanded(child: Text(l)),
                  const SizedBox(width: 12),
                  Flexible(child: Text(v, textAlign: TextAlign.end, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16))),
                ]),
              ),
            ),
        ]),
      );
}
