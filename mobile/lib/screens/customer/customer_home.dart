import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/api.dart';
import '../../core/config.dart';
import '../../core/format.dart';
import '../../core/i18n.dart';
import '../../core/labels.dart';
import '../../core/order_draft.dart';
import '../../core/theme.dart';
import '../../widgets/common.dart';
import 'order_wizard.dart';
import 'request_screen.dart';
import 'vehicles_screen.dart';

/// Demandes terminées : tout autre statut est une demande en cours, mise en avant sur l'accueil.
const _finished = {'COMPLETED', 'CANCELLED', 'FAILED', 'DRAFT'};

class _HomeData {
  final List<dynamic> requests;
  final int vehicles;
  const _HomeData(this.requests, this.vehicles);
}

class CustomerHome extends StatefulWidget {
  final VoidCallback? onSwitchMode;
  const CustomerHome({super.key, this.onSwitchMode});
  @override
  State<CustomerHome> createState() => _CustomerHomeState();
}

class _CustomerHomeState extends State<CustomerHome> {
  Key reloadKey = UniqueKey();

  @override
  void initState() {
    super.initState();
    _resumeDraft();
  }

  /// L'application a été fermée par le système pendant une prise de photo : on rouvre la demande en cours.
  Future<void> _resumeDraft() async {
    final uid = Api.I.user?.id;
    final draft = uid == null ? null : await OrderDraft.load(uid);
    if (draft == null) return;
    // Effacé tout de suite : la reprise n'a lieu qu'une fois, même si l'application se ferme à nouveau
    await OrderDraft.clear();
    if (mounted) await order(draft: draft);
  }

  void _refresh() {
    if (mounted) setState(() => reloadKey = UniqueKey());
  }

  Future<void> order({Map<String, dynamic>? draft}) async {
    await Navigator.push(context, MaterialPageRoute(builder: (_) => OrderWizard(draft: draft)));
    _refresh();
  }

  Future<void> _open(Widget screen) async {
    await Navigator.push(context, MaterialPageRoute(builder: (_) => screen));
    _refresh();
  }

  Future<_HomeData> _load() async {
    final results = await Future.wait([
      Api.I.get('/requests', query: {'scope': 'all'}),
      // Les véhicules ne servent qu'au raccourci : une erreur ici ne doit pas bloquer l'accueil
      Api.I.get('/customers/vehicles').catchError((_) => <dynamic>[]),
    ]);
    final vehicles = results[1];
    return _HomeData(List<dynamic>.from(results[0]), vehicles is List ? vehicles.length : 0);
  }

  @override
  Widget build(BuildContext context) {
    final u = Api.I.user!;
    return Scaffold(
      appBar: AppBar(title: Text(tr('Bonjour {firstName}', {'firstName': u.firstName})), actions: [
        if (widget.onSwitchMode != null) IconButton(tooltip: tr('Mode professionnel'), icon: const Icon(Icons.local_shipping), onPressed: widget.onSwitchMode),
        PopupMenuButton<String>(onSelected: (v) async {
          if (v == 'vehicles') await _open(const VehiclesScreen());
          if (v == 'delete' && context.mounted) await confirmDeleteAccount(context);
          if (v == 'logout') await Api.I.logout();
        }, itemBuilder: (_) => [
          PopupMenuItem(value: 'vehicles', child: Text(tr('Mes véhicules'))),
          PopupMenuItem(value: 'delete', child: Text(tr('Supprimer mon compte'))),
          PopupMenuItem(value: 'logout', child: Text(tr('Déconnexion'))),
          PopupMenuItem(enabled: false, child: Text('Version ${AppConfig.appVersion}', style: const TextStyle(fontSize: 12))),
        ]),
      ]),
      body: Loader<_HomeData>(
        key: reloadKey,
        load: _load,
        builder: (context, data, reload) {
          final active = data.requests.where((r) => !_finished.contains(r['status'])).toList();
          final recent = data.requests.where((r) => _finished.contains(r['status'])).take(3).toList();
          return RefreshIndicator(
            onRefresh: reload,
            child: ListView(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
              children: [
                _Hero(onOrder: () => order()),
                for (final r in active) ...[const SizedBox(height: 14), _ActiveRequest(r, onTap: () => _open(RequestScreen(id: r['id'])))],
                const SizedBox(height: 22),
                _Shortcuts(
                  vehicles: data.vehicles,
                  requests: data.requests.length,
                  onVehicles: () => _open(const VehiclesScreen()),
                  onRequests: () => _open(MyRequestsScreen(requests: data.requests)),
                ),
                const SizedBox(height: 22),
                if (data.requests.isEmpty) const _HowItWorks() else ...[
                  if (recent.isNotEmpty) ...[
                    Row(children: [
                      Expanded(child: Text(tr('Dernières demandes'), style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: Brand.petrol))),
                      TextButton(onPressed: () => _open(MyRequestsScreen(requests: data.requests)), child: Text(tr('Tout voir'))),
                    ]),
                    for (final r in recent) RequestCard(r, onTap: () => _open(RequestScreen(id: r['id']))),
                  ],
                ],
                const SizedBox(height: 18),
                const _SafetyCard(),
              ],
            ),
          );
        },
      ),
    );
  }
}

/// Bandeau d'accueil : photo, accroche et bouton principal.
class _Hero extends StatelessWidget {
  final VoidCallback onOrder;
  const _Hero({required this.onOrder});

  @override
  Widget build(BuildContext context) {
    return ClipRRect(
      borderRadius: BorderRadius.circular(24),
      child: Stack(children: [
        Positioned.fill(child: Image.asset('assets/images/accueil.webp', fit: BoxFit.cover, alignment: const Alignment(0.3, 0))),
        Positioned.fill(
          child: DecoratedBox(
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.bottomCenter,
                end: Alignment.topCenter,
                colors: [Brand.petrolDeep.withValues(alpha: .92), Brand.petrolDeep.withValues(alpha: .55), Brand.petrolDeep.withValues(alpha: .15)],
                stops: const [0, .55, 1],
              ),
            ),
          ),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(18, 70, 18, 18),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(tr('Besoin d’aide sur la route ?'), style: const TextStyle(color: Colors.white, fontSize: 24, fontWeight: FontWeight.w800, height: 1.15, letterSpacing: -0.4)),
            const SizedBox(height: 6),
            Text(tr('Un dépanneur près de vous, son prix annoncé avant qu’il parte, réglé sur place.'), style: TextStyle(color: Colors.white.withValues(alpha: .9), fontSize: 14, height: 1.35)),
            const SizedBox(height: 16),
            SizedBox(
              width: double.infinity,
              child: FilledButton.icon(
                key: const Key('order-button'),
                onPressed: onOrder,
                style: FilledButton.styleFrom(backgroundColor: Brand.coral, padding: const EdgeInsets.symmetric(vertical: 15), textStyle: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                icon: const Icon(Icons.car_repair),
                label: Text(tr('Demander un dépannage'), textAlign: TextAlign.center),
              ),
            ),
          ]),
        ),
      ]),
    );
  }
}

/// Demande en cours : mise en avant pour la suivre en un geste.
class _ActiveRequest extends StatelessWidget {
  final dynamic r;
  final VoidCallback onTap;
  const _ActiveRequest(this.r, {required this.onTap});

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Brand.mint,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20), side: const BorderSide(color: Brand.teal, width: 1.5)),
      child: InkWell(
        key: const Key('active-request'),
        borderRadius: BorderRadius.circular(20),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Row(children: [
            Text(categoryIcons[r['category']] ?? '🚗', style: const TextStyle(fontSize: 30)),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(tr('Demande en cours'), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: Brand.teal)),
                Text(trServer(r['service']?['name'] ?? ''), style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: Brand.petrol)),
                const SizedBox(height: 6),
                StatusChip(r['status']),
              ]),
            ),
            const SizedBox(width: 8),
            Text(tr('Suivre'), style: const TextStyle(fontWeight: FontWeight.w800, color: Brand.teal)),
            const Icon(Icons.chevron_right, color: Brand.teal),
          ]),
        ),
      ),
    );
  }
}

/// Raccourcis : véhicules, demandes, appel d'urgence, conseils de sécurité.
class _Shortcuts extends StatelessWidget {
  final int vehicles, requests;
  final VoidCallback onVehicles, onRequests;
  const _Shortcuts({required this.vehicles, required this.requests, required this.onVehicles, required this.onRequests});

  @override
  Widget build(BuildContext context) {
    final tiles = [
      _Tile(key: const Key('shortcut-vehicles'), icon: Icons.directions_car_filled_outlined, title: tr('Mes véhicules'), subtitle: tr('{n} enregistré(s)', {'n': vehicles}), onTap: onVehicles),
      _Tile(key: const Key('shortcut-requests'), icon: Icons.history, title: tr('Mes demandes'), subtitle: tr('{n} au total', {'n': requests}), onTap: onRequests),
      _Tile(key: const Key('shortcut-safety'), icon: Icons.health_and_safety_outlined, title: tr('Sécurité'), subtitle: tr('Les bons réflexes'), onTap: () => showSafetyTips(context)),
      _Tile(key: const Key('shortcut-emergency'), icon: Icons.emergency_outlined, title: tr('Urgences'), subtitle: tr('Appeler le 112'), color: const Color(0xFFB42318), onTap: () => launchUrl(Uri.parse('tel:112'))),
    ];
    // Deux colonnes ; une seule si le texte est très agrandi
    return LayoutBuilder(builder: (context, c) {
      final cols = c.maxWidth / MediaQuery.textScalerOf(context).scale(1) < 250 ? 1 : 2;
      final w = (c.maxWidth - 12 * (cols - 1)) / cols;
      return Wrap(spacing: 12, runSpacing: 12, children: [for (final t in tiles) SizedBox(width: w, child: t)]);
    });
  }
}

class _Tile extends StatelessWidget {
  final IconData icon;
  final String title, subtitle;
  final Color color;
  final VoidCallback onTap;
  const _Tile({super.key, required this.icon, required this.title, required this.subtitle, required this.onTap, this.color = Brand.teal});

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Colors.white,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18), side: const BorderSide(color: Brand.sandLine)),
      child: InkWell(
        borderRadius: BorderRadius.circular(18),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Container(
              padding: const EdgeInsets.all(8),
              decoration: BoxDecoration(color: color.withValues(alpha: .1), borderRadius: BorderRadius.circular(12)),
              child: Icon(icon, color: color, size: 24),
            ),
            const SizedBox(height: 10),
            Text(title, style: const TextStyle(fontWeight: FontWeight.w800, color: Brand.petrol, fontSize: 15)),
            Text(subtitle, style: const TextStyle(fontSize: 12.5, color: Colors.black54)),
          ]),
        ),
      ),
    );
  }
}

/// Premier usage : comment ça marche, en trois étapes.
class _HowItWorks extends StatelessWidget {
  const _HowItWorks();

  @override
  Widget build(BuildContext context) {
    final steps = [
      ('📍', tr('Signalez votre panne'), tr('Position, véhicule et type de panne : moins d’une minute.')),
      ('🗺️', tr('Choisissez votre dépanneur'), tr('Les pros disponibles autour de vous, avec leur prix indicatif.')),
      ('🛻', tr('Suivez son arrivée'), tr('Il annonce son prix ferme, vous le voyez arriver, vous réglez sur place.')),
    ];
    return Card(
      key: const Key('how-it-works'),
      margin: EdgeInsets.zero,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(tr('Comment ça marche'), style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: Brand.petrol)),
          const SizedBox(height: 4),
          Text(tr('Aucune demande pour le moment.'), style: const TextStyle(color: Colors.black54)),
          for (final (icon, title, text) in steps) ...[
            const SizedBox(height: 14),
            Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Container(
                width: 40, height: 40, alignment: Alignment.center,
                decoration: BoxDecoration(color: Brand.sandDark, borderRadius: BorderRadius.circular(12)),
                child: Text(icon, style: const TextStyle(fontSize: 20)),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(title, style: const TextStyle(fontWeight: FontWeight.w800, color: Brand.petrol)),
                  Text(text, style: const TextStyle(fontSize: 13, color: Colors.black54)),
                ]),
              ),
            ]),
          ],
        ]),
      ),
    );
  }
}

/// Rappel de sécurité permanent en bas de l'accueil.
class _SafetyCard extends StatelessWidget {
  const _SafetyCard();

  @override
  Widget build(BuildContext context) {
    return Material(
      color: const Color(0xFFFFF4E5),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18), side: const BorderSide(color: Color(0xFFFFD8A8))),
      child: InkWell(
        borderRadius: BorderRadius.circular(18),
        onTap: () => showSafetyTips(context),
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Row(children: [
            const Text('⚠️', style: TextStyle(fontSize: 24)),
            const SizedBox(width: 12),
            Expanded(child: Text(tr('En panne sur une route rapide : mettez-vous d’abord en sécurité derrière la glissière, gilet jaune sur vous.'), style: const TextStyle(fontSize: 13, color: Color(0xFF7A4A00)))),
          ]),
        ),
      ),
    );
  }
}

/// Fiche « bons réflexes » en cas de panne.
Future<void> showSafetyTips(BuildContext context) {
  final tips = [
    tr('Allumez vos feux de détresse et garez-vous le plus à droite possible.'),
    tr('Enfilez votre gilet jaune avant de sortir, et faites sortir les passagers côté accotement.'),
    tr('Placez le triangle à environ 30 m en amont, si cela ne vous met pas en danger.'),
    tr('Sur autoroute ou voie rapide : attendez derrière la glissière, jamais dans le véhicule.'),
    tr('Blessé, incendie ou danger immédiat : appelez le 112.'),
  ];
  return showModalBottomSheet(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    builder: (_) => SafeArea(
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(tr('Les bons réflexes en cas de panne'), style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w800, color: Brand.petrol)),
          for (final (i, tip) in tips.indexed) ...[
            const SizedBox(height: 12),
            Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              CircleAvatar(radius: 12, backgroundColor: Brand.coral, child: Text('${i + 1}', style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w800))),
              const SizedBox(width: 10),
              Expanded(child: Text(tip, style: const TextStyle(height: 1.35))),
            ]),
          ],
          const SizedBox(height: 18),
          SizedBox(
            width: double.infinity,
            child: OutlinedButton.icon(
              onPressed: () => launchUrl(Uri.parse('tel:112')),
              icon: const Icon(Icons.phone, color: Color(0xFFB42318)),
              label: Text(tr('Appeler le 112'), style: const TextStyle(color: Color(0xFFB42318))),
            ),
          ),
        ]),
      ),
    ),
  );
}

/// Carte d'une demande (accueil et historique).
class RequestCard extends StatelessWidget {
  final dynamic r;
  final VoidCallback onTap;
  const RequestCard(this.r, {super.key, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final quotes = List.from(r['quotes'] ?? []);
    final price = r['intervention']?['finalPriceCents'] ?? (quotes.isNotEmpty ? quotes.last['totalTtcCents'] : null);
    return Card(
      margin: const EdgeInsets.symmetric(vertical: 5),
      child: ListTile(
        leading: Text(categoryIcons[r['category']] ?? '🚗', style: const TextStyle(fontSize: 28)),
        title: Text(trServer(r['service']?['name'] ?? '')),
        subtitle: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('${r['reference']} · ${dateTime(r['createdAt'])}'),
          const SizedBox(height: 4),
          Wrap(spacing: 8, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
            StatusChip(r['status']),
            if (price != null) Text(eur(price, r['currency']), style: const TextStyle(fontWeight: FontWeight.w700)),
          ]),
        ]),
        isThreeLine: true,
        onTap: onTap,
      ),
    );
  }
}

/// Historique complet des demandes.
class MyRequestsScreen extends StatelessWidget {
  final List<dynamic> requests;
  const MyRequestsScreen({super.key, required this.requests});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(tr('Mes demandes'))),
      body: requests.isEmpty
          ? Center(child: Padding(padding: const EdgeInsets.all(24), child: Text(tr('Aucune demande pour le moment.'))))
          : ListView(
              padding: const EdgeInsets.fromLTRB(12, 12, 12, 24),
              children: [for (final r in requests) RequestCard(r, onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => RequestScreen(id: r['id']))))],
            ),
    );
  }
}
