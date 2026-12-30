import 'package:flutter/material.dart';

import '../../core/api.dart';
import '../../core/config.dart';
import '../../core/country.dart';
import '../../core/format.dart';
import '../../core/i18n.dart';
import '../../core/labels.dart';
import '../../core/realtime.dart';
import '../../core/theme.dart';
import '../../widgets/common.dart';
import 'pro_editors.dart';

typedef _Run = Future<bool> Function(Future<dynamic> Function() fn, [String? ok]);

/// Espace entreprise de dépannage (mêmes opérations que sur le site) : équipe et conducteurs, interventions,
/// encaissements, véhicules, zones, documents et paramètres.
class CompanyScreen extends StatefulWidget {
  /// Écran d'accueil du responsable (sans profil de dépanneur) : déconnexion dans la barre.
  final bool root;
  const CompanyScreen({super.key, this.root = false});
  @override
  State<CompanyScreen> createState() => _CompanyScreenState();
}

class _CompanyScreenState extends State<CompanyScreen> {
  Map<String, dynamic>? co;
  List<Map<String, dynamic>> services = [];
  String? error;
  void Function()? _off;

  @override
  void initState() {
    super.initState();
    _load(first: true);
    _off = Realtime.I.listen({'request:status': (_) => _load(), 'mission:assigned': (_) => _load()}, onResync: _load);
  }

  @override
  void dispose() {
    _off?.call();
    super.dispose();
  }

  Future<void> _load({bool first = false}) async {
    try {
      final r = await Future.wait([Api.I.get('/companies/me'), if (first || services.isEmpty) Api.I.get('/catalog/services')]);
      if (!mounted) return;
      setState(() {
        co = Map<String, dynamic>.from(r[0]);
        if (r.length > 1) services = List<Map<String, dynamic>>.from(r[1]);
        error = null;
      });
    } on ApiException catch (e) {
      if (mounted) setState(() => error = e.message);
    }
  }

  /// Action avec message de réussite ou d'erreur (bloquants détaillés), puis rechargement.
  Future<bool> _run(Future<dynamic> Function() fn, [String? ok]) async {
    final messenger = ScaffoldMessenger.of(context);
    try {
      await fn();
      if (ok != null) messenger..hideCurrentSnackBar()..showSnackBar(SnackBar(content: Text(ok)));
      await _load();
      return true;
    } on ApiException catch (e) {
      final b = e.details is Map ? (e.details['blockers'] as List?) : null;
      messenger..hideCurrentSnackBar()..showSnackBar(SnackBar(backgroundColor: Colors.red.shade700, content: Text(b != null ? '${e.message} : ${b.map((x) => blockerLabel('$x')).join(' · ')}' : e.message)));
      return false;
    }
  }

  @override
  Widget build(BuildContext context) {
    final co = this.co;
    final tabs = [tr('Équipe'), tr('Interventions'), tr('Encaissements'), tr('Véhicules'), tr('Zones'), tr('Documents'), tr('Paramètres')];
    return DefaultTabController(
      length: tabs.length,
      child: Scaffold(
        appBar: AppBar(
          title: Text(co == null ? tr('Mon entreprise') : (co['tradeName'] ?? co['legalName'])),
          actions: [
            if (widget.root) ...[
              IconButton(icon: const Icon(Icons.logout), tooltip: tr('Déconnexion'), onPressed: () => Api.I.logout()),
              PopupMenuButton<String>(
                onSelected: (v) async { if (v == 'delete') await confirmDeleteAccount(context); },
                itemBuilder: (_) => [
                  PopupMenuItem(value: 'delete', child: Text(tr('Supprimer mon compte'))),
                  PopupMenuItem(enabled: false, child: Text('Version ${AppConfig.appVersion}', style: const TextStyle(fontSize: 12))),
                ],
              ),
            ],
          ],
          bottom: TabBar(isScrollable: true, tabAlignment: TabAlignment.start, tabs: [for (final t in tabs) Tab(text: t)]),
        ),
        body: co == null
            ? Center(child: error != null ? Column(mainAxisSize: MainAxisSize.min, children: [Text(error!), TextButton(onPressed: () => _load(first: true), child: Text(tr('Réessayer')))]) : const CircularProgressIndicator())
            : TabBarView(children: [
                _page(_Team(co: co, services: services, run: _run), header: true),
                _Interventions(co: co),
                _Revenue(co: co),
                _page(ProVehicleList(vehicles: List.from(co['vehicles'] ?? const []), basePath: '/companies/me/vehicles', onDone: _load)),
                _page(AreaList(areas: List.from(co['serviceAreas'] ?? const []), basePath: '/companies/me/areas', onDone: _load)),
                _page(Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  DocumentList(docs: List.from(co['documents'] ?? const []), vehicles: List.from(co['vehicles'] ?? const [])),
                  DocumentUploadButton(types: const ['KBIS', 'INSURANCE_RC_PRO', 'HIGHWAY_APPROVAL', 'PROFESSIONAL_CERTIFICATE', 'VEHICLE_REGISTRATION', 'INSURANCE_VEHICLE', 'OTHER'], forCompany: true, vehicles: List.from(co['vehicles'] ?? const []), onDone: _load),
                ])),
                _page(_Settings(co: co, run: _run)),
              ]),
      ),
    );
  }

  Widget _page(Widget child, {bool header = false}) {
    final co = this.co!;
    final status = co['verificationStatus'] as String;
    final docs = List.from(co['documents'] ?? const []);
    final missingCompanyDocs = const ['KBIS', 'INSURANCE_RC_PRO'].any((t) => !docs.any((d) => d['type'] == t && d['status'] != 'REJECTED'));
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(padding: const EdgeInsets.fromLTRB(16, 14, 16, 32), children: [
        if (header) ...[
          Row(children: [
            Expanded(child: Text('${tr('N° d’entreprise')} ${co['siret']}', style: const TextStyle(color: Colors.black54))),
            StatusChip(status, key: const Key('company-status'), info: StatusInfo(verification[status] ?? status, verificationColor(status))),
          ]),
          const SizedBox(height: 12),
          if (status == 'COMPLEMENT_REQUIRED') InfoBanner(tr('Compléments demandés : {rejectionReason}', {'rejectionReason': co['rejectionReason'] ?? ''}), icon: Icons.warning_amber_rounded),
          if (missingCompanyDocs) InfoBanner(tr('Rappel : ajoutez le Kbis et l’attestation d’assurance RC Pro de l’entreprise (onglet « Documents »). Facultatifs pour démarrer, ils rassurent les clients et accélèrent la validation.'), color: Brand.teal, icon: Icons.description_outlined),
        ],
        child,
      ]),
    );
  }
}

// ───────────────────────── Équipe ─────────────────────────

class _Team extends StatelessWidget {
  final Map<String, dynamic> co;
  final List<Map<String, dynamic>> services;
  final _Run run;
  const _Team({required this.co, required this.services, required this.run});

  @override
  Widget build(BuildContext context) {
    final members = List<Map<String, dynamic>>.from(co['members'] ?? const []);
    final providers = List<Map<String, dynamic>>.from(co['providers'] ?? const []);
    Future<bool> patch(String id, Map<String, dynamic> body, [String? ok]) => run(() => Api.I.patch('/companies/me/members/$id', body), ok);

    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      ProSectionTitle(tr('Collaborateurs ({n})', {'n': members.length})),
      for (final m in members)
        Builder(builder: (context) {
          final u = Map<String, dynamic>.from(m['user']);
          final p = providers.where((x) => x['userId'] == u['id']).firstOrNull;
          final active = m['active'] != false;
          final avail = p?['availability'] as String?;
          return Card(
            key: Key('member-${u['firstName']}'),
            margin: const EdgeInsets.only(bottom: 10),
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  CircleAvatar(backgroundColor: Brand.mint, foregroundColor: Brand.teal, child: Text('${u['firstName']}'.characters.first.toUpperCase())),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text('${u['firstName']} ${u['lastName']}', style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15.5)),
                      Text('${memberRoles[m['role']] ?? m['role']} · ${u['phone']}', style: const TextStyle(color: Colors.black54, fontSize: 12.5)),
                    ]),
                  ),
                  if (p != null) Text('★ ${(p['ratingCount'] ?? 0) > 0 ? (p['ratingAvg'] as num).toStringAsFixed(1) : '—'}', style: const TextStyle(fontWeight: FontWeight.w700)),
                ]),
                const SizedBox(height: 10),
                Wrap(spacing: 6, runSpacing: 6, children: [
                  if (!active) StatusChip('INACTIVE', info: StatusInfo(tr('Inactif'), Colors.grey)),
                  if (p != null) StatusChip(p['verificationStatus'], info: StatusInfo(verification[p['verificationStatus']] ?? '', verificationColor(p['verificationStatus']))),
                  if (avail != null) StatusChip(avail, info: availabilityInfo(avail)),
                  if (p != null && p['authorizedByCompany'] != true) StatusChip('NOT_AUTHORIZED', info: StatusInfo(tr('Non autorisé'), Brand.coralDark)),
                ]),
                if (p != null) ...[
                  const SizedBox(height: 10),
                  Wrap(spacing: 8, runSpacing: 4, children: [
                    OutlinedButton.icon(
                      key: Key('skills-${u['firstName']}'),
                      icon: const Icon(Icons.tune, size: 18),
                      label: Text(tr('Compétences')),
                      onPressed: () => showModalBottomSheet(context: context, isScrollControlled: true, builder: (_) => _SkillsSheet(co: co, provider: p, name: '${u['firstName']}', services: services, run: run)),
                    ),
                    if (avail == 'HORS_LIGNE' && p['authorizedByCompany'] == true && active)
                      FilledButton(key: Key('online-${u['firstName']}'), onPressed: () => patch(p['id'], {'goOnline': true}, tr('{firstName} est en ligne : il reçoit les demandes de sa zone sur son téléphone.', {'firstName': u['firstName']})), child: Text(tr('Mettre en ligne'))),
                    if (avail == 'EN_LIGNE') TextButton(key: Key('offline-${u['firstName']}'), onPressed: () => patch(p['id'], {'forceOffline': true}), child: Text(tr('Mettre hors ligne'))),
                    TextButton(
                      key: Key('authorize-${u['firstName']}'),
                      onPressed: () => patch(p['id'], {'authorized': p['authorizedByCompany'] != true}),
                      child: Text(p['authorizedByCompany'] == true ? tr('Retirer l’autorisation') : tr('Autoriser')),
                    ),
                    TextButton(key: Key('active-${u['firstName']}'), onPressed: () => patch(p['id'], {'active': !active}), child: Text(active ? tr('Désactiver') : tr('Réactiver'))),
                  ]),
                ] else if (u['id'] == Api.I.user?.id) ...[
                  const SizedBox(height: 10),
                  OutlinedButton.icon(
                    key: const Key('me-as-technician'),
                    icon: const Icon(Icons.engineering_outlined),
                    label: Text(tr('J’interviens aussi')),
                    onPressed: () => run(() async {
                      await Api.I.post('/companies/me/me-as-technician', {});
                      await Api.I.refreshSession();
                    }, tr('Vous pouvez maintenant intervenir : passez en ligne depuis votre espace dépanneur.')),
                  ),
                ],
              ]),
            ),
          );
        }),
      const SizedBox(height: 4),
      FilledButton.icon(
        key: const Key('add-member'),
        icon: const Icon(Icons.person_add_alt_1),
        label: Text(tr('Ajouter un collaborateur')),
        onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => _AddMemberScreen(run: run))),
      ),
    ]);
  }
}

class _SkillsSheet extends StatefulWidget {
  final Map<String, dynamic> co, provider;
  final String name;
  final List<Map<String, dynamic>> services;
  final _Run run;
  const _SkillsSheet({required this.co, required this.provider, required this.name, required this.services, required this.run});
  @override
  State<_SkillsSheet> createState() => _SkillsSheetState();
}

class _SkillsSheetState extends State<_SkillsSheet> {
  late final Set<String> ids = {for (final s in widget.provider['services'] as List) s['serviceId'] as String};
  late String? vehicleId = widget.provider['activeVehicleId'];
  bool busy = false;
  @override
  Widget build(BuildContext context) {
    final vehicles = List.from(widget.co['vehicles'] ?? const []).where((v) => v['active'] != false).toList();
    if (vehicleId != null && !vehicles.any((v) => v['id'] == vehicleId)) vehicleId = null;
    return DraggableScrollableSheet(
      expand: false,
      initialChildSize: .8,
      builder: (context, scroll) => ListView(controller: scroll, padding: const EdgeInsets.fromLTRB(20, 16, 20, 24), children: [
        Text(tr('Compétences et véhicule — {v}', {'v': widget.name}), style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800)),
        const SizedBox(height: 8),
        for (final s in widget.services)
          CheckboxListTile(
            key: Key('skill-${s['code']}'),
            dense: true,
            contentPadding: EdgeInsets.zero,
            value: ids.contains(s['id']),
            onChanged: (v) => setState(() => v == true ? ids.add(s['id']) : ids.remove(s['id'])),
            title: Text(trServer(s['name'])),
          ),
        const SizedBox(height: 8),
        DropdownButtonFormField<String?>(
          key: const Key('skill-vehicle'),
          value: vehicleId,
          isExpanded: true,
          decoration: InputDecoration(labelText: tr('Véhicule attribué')),
          items: [
            DropdownMenuItem(value: null, child: Text(tr('Aucun'))),
            for (final v in vehicles) DropdownMenuItem(value: v['id'] as String, child: Text('${providerVehicles[v['type']] ?? ''} ${v['plate']}', overflow: TextOverflow.ellipsis)),
          ],
          onChanged: (v) => setState(() => vehicleId = v),
        ),
        const SizedBox(height: 18),
        BusyButton(tr('Enregistrer'), key: const Key('skills-save'), busy: busy, onPressed: () async {
          setState(() => busy = true);
          final nav = Navigator.of(context);
          final ok = await widget.run(() => Api.I.patch('/companies/me/members/${widget.provider['id']}', {'serviceIds': ids.toList(), 'vehicleId': vehicleId}), tr('Collaborateur mis à jour'));
          if (!mounted) return;
          setState(() => busy = false);
          if (ok) nav.pop();
        }),
      ]),
    );
  }
}

class _AddMemberScreen extends StatefulWidget {
  final _Run run;
  const _AddMemberScreen({required this.run});
  @override
  State<_AddMemberScreen> createState() => _AddMemberScreenState();
}

class _AddMemberScreenState extends State<_AddMemberScreen> {
  final first = TextEditingController(), last = TextEditingController(), phone = TextEditingController(), email = TextEditingController();
  String role = 'TECHNICIAN';
  bool busy = false;

  @override
  void dispose() {
    for (final c in [first, last, phone, email]) {
      c.dispose();
    }
    super.dispose();
  }

  bool get valid => first.text.trim().isNotEmpty && last.text.trim().isNotEmpty && phone.text.trim().length >= 6 && email.text.contains('@');

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(tr('Nouveau collaborateur'))),
        body: ListView(padding: const EdgeInsets.all(20), children: [
          TextField(key: const Key('member-first'), controller: first, textCapitalization: TextCapitalization.words, decoration: InputDecoration(labelText: tr('Prénom')), onChanged: (_) => setState(() {})),
          const SizedBox(height: 12),
          TextField(key: const Key('member-last'), controller: last, textCapitalization: TextCapitalization.words, decoration: InputDecoration(labelText: tr('Nom')), onChanged: (_) => setState(() {})),
          const SizedBox(height: 12),
          TextField(key: const Key('member-phone'), controller: phone, keyboardType: TextInputType.phone, decoration: InputDecoration(labelText: tr('Téléphone'), hintText: CountryStore.I.phoneHint), onChanged: (_) => setState(() {})),
          const SizedBox(height: 12),
          TextField(key: const Key('member-email'), controller: email, keyboardType: TextInputType.emailAddress, decoration: const InputDecoration(labelText: 'E-mail'), onChanged: (_) => setState(() {})),
          const SizedBox(height: 12),
          DropdownButtonFormField(key: const Key('member-role'), value: role, isExpanded: true, decoration: InputDecoration(labelText: tr('Rôle')), items: [for (final e in memberRoles.entries) DropdownMenuItem(value: e.key, child: Text(e.value))], onChanged: (v) => setState(() => role = v!)),
          const SizedBox(height: 12),
          Text(tr('Le collaborateur reçoit un e-mail pour activer son compte. Il est autorisé d’office (véhicule libre et prestations courantes attribués, modifiables via « Compétences ») ; sa pièce d’identité et son permis peuvent être ajoutés plus tard.'), style: const TextStyle(color: Colors.black54, fontSize: 12.5)),
          const SizedBox(height: 20),
          BusyButton(tr('Créer et inviter'), key: const Key('member-save'), busy: busy, onPressed: !valid ? null : () async {
            setState(() => busy = true);
            final nav = Navigator.of(context);
            final ok = await widget.run(() => Api.I.post('/companies/me/members', {'firstName': first.text.trim(), 'lastName': last.text.trim(), 'phone': phone.text.trim(), 'email': email.text.trim(), 'role': role}), tr('Invitation envoyée'));
            if (!mounted) return;
            setState(() => busy = false);
            if (ok) nav.pop();
          }),
        ]),
      );
}

String _memberName(Map<String, dynamic> co, String? providerId) {
  final p = List.from(co['providers'] ?? const []).where((x) => x['id'] == providerId).firstOrNull;
  final m = p == null ? null : List.from(co['members'] ?? const []).where((x) => x['user']['id'] == p['userId']).firstOrNull;
  return m == null ? '—' : '${m['user']['firstName']} ${m['user']['lastName']}';
}

// ───────────────────────── Interventions ─────────────────────────

class _Interventions extends StatefulWidget {
  final Map<String, dynamic> co;
  const _Interventions({required this.co});
  @override
  State<_Interventions> createState() => _InterventionsState();
}

class _InterventionsState extends State<_Interventions> {
  String scope = 'active';
  @override
  Widget build(BuildContext context) => Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 14, 16, 4),
          child: SegmentedButton(
            segments: [ButtonSegment(value: 'active', label: Text(tr('En cours'))), ButtonSegment(value: 'all', label: Text(tr('Toutes')))],
            selected: {scope},
            onSelectionChanged: (s) => setState(() => scope = s.first),
          ),
        ),
        Expanded(
          child: Loader<List<dynamic>>(
            key: ValueKey('${scope}_${widget.co.hashCode}'),
            load: () async => List<dynamic>.from(await Api.I.get('/companies/me/interventions', query: {'scope': scope})),
            builder: (context, list, _) => ListView(padding: const EdgeInsets.fromLTRB(16, 10, 16, 32), children: [
              if (list.isEmpty) Padding(padding: const EdgeInsets.all(30), child: Text(tr('Aucune intervention'), textAlign: TextAlign.center, style: const TextStyle(color: Colors.black54))),
              for (final r in list)
                Card(
                  margin: const EdgeInsets.only(bottom: 8),
                  child: Padding(
                    padding: const EdgeInsets.all(14),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Row(children: [
                        Expanded(child: Text(trServer(r['service']['name']), style: const TextStyle(fontWeight: FontWeight.w800))),
                        StatusChip(r['status']),
                      ]),
                      const SizedBox(height: 4),
                      Text(r['address'] ?? '', style: const TextStyle(color: Colors.black87)),
                      const SizedBox(height: 4),
                      Text([r['reference'], dateTime(r['createdAt']), '👷 ${_memberName(widget.co, r['intervention']?['providerId'])}'].join(' · '), style: const TextStyle(color: Colors.black54, fontSize: 12.5)),
                      if ((r['quotes'] as List? ?? []).isNotEmpty) Padding(padding: const EdgeInsets.only(top: 4), child: Text(eur((r['quotes'] as List).last['totalTtcCents'], r['currency']), style: const TextStyle(fontWeight: FontWeight.w800, color: Brand.teal))),
                    ]),
                  ),
                ),
            ]),
          ),
        ),
      ]);
}

// ───────────────────────── Encaissements ─────────────────────────

class _Revenue extends StatelessWidget {
  final Map<String, dynamic> co;
  const _Revenue({required this.co});
  @override
  Widget build(BuildContext context) {
    final cur = CountryStore.I.countries.where((c) => c['code'] == (co['countryCode'] ?? 'FR')).map((c) => c['currency'] as String?).firstOrNull ?? 'EUR';
    Widget stat(String label, String value, [String? hint]) => Expanded(
          child: Card(
            margin: const EdgeInsets.all(4),
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(label, style: const TextStyle(color: Colors.black54, fontSize: 12.5)),
                const SizedBox(height: 4),
                FittedBox(fit: BoxFit.scaleDown, child: Text(value, style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 20, color: Brand.petrol))),
                if (hint != null) Text(hint, style: const TextStyle(color: Colors.black45, fontSize: 11)),
              ]),
            ),
          ),
        );
    return Loader<Map<String, dynamic>>(
      key: ValueKey(co.hashCode),
      load: () async => Map<String, dynamic>.from(await Api.I.get('/companies/me/revenue')),
      builder: (context, d, _) => ListView(padding: const EdgeInsets.fromLTRB(12, 14, 12, 32), children: [
        Padding(padding: const EdgeInsets.only(left: 4, bottom: 6), child: Text(tr('30 derniers jours'), style: const TextStyle(color: Colors.black54))),
        Row(children: [stat(tr('Missions réalisées'), '${d['completedMissions']}'), stat(tr('Encaissé (espèces)'), eur(d['cashCollectedCents'], cur), tr('Déclaré par vos techniciens'))]),
        Row(children: [stat(tr('Prix moyen'), eur(d['averagePriceCents'], cur)), stat(tr('Frais plateforme'), eur(d['platformFeesCents'], cur), tr('0 % de commission'))]),
        const SizedBox(height: 8),
        ProSectionTitle(tr('Par collaborateur')),
        if ((d['missionsByMember'] as List).isEmpty) Padding(padding: const EdgeInsets.all(20), child: Text(tr('Aucune mission sur la période'), textAlign: TextAlign.center, style: const TextStyle(color: Colors.black54))),
        for (final m in d['missionsByMember'] as List)
          Card(
            margin: const EdgeInsets.only(bottom: 8),
            child: ListTile(
              title: Text(_memberName(co, m['providerId'])),
              subtitle: Text(tr('{n} mission(s)', {'n': m['count']})),
              trailing: Text(eur(m['cashCollectedCents'], cur), style: const TextStyle(fontWeight: FontWeight.w800)),
            ),
          ),
      ]),
    );
  }
}

// ───────────────────────── Paramètres ─────────────────────────

class _Settings extends StatefulWidget {
  final Map<String, dynamic> co;
  final _Run run;
  const _Settings({required this.co, required this.run});
  @override
  State<_Settings> createState() => _SettingsState();
}

class _SettingsState extends State<_Settings> {
  late final trade = TextEditingController(text: widget.co['tradeName'] ?? '');
  late final vat = TextEditingController(text: widget.co['vatNumber'] ?? '');
  late final billingEmail = TextEditingController(text: widget.co['billingEmail'] ?? '');
  late final billingAddress = TextEditingController(text: widget.co['billingAddress'] ?? '');

  @override
  void dispose() {
    for (final c in [trade, vat, billingEmail, billingAddress]) {
      c.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final status = widget.co['verificationStatus'];
    return Section(children: [
      TextField(key: const Key('co-trade'), controller: trade, decoration: InputDecoration(labelText: tr('Nom commercial'))),
      const SizedBox(height: 10),
      TextField(controller: vat, decoration: InputDecoration(labelText: tr('N° TVA'))),
      const SizedBox(height: 10),
      TextField(controller: billingEmail, keyboardType: TextInputType.emailAddress, decoration: InputDecoration(labelText: tr('E-mail de facturation'))),
      const SizedBox(height: 10),
      TextField(controller: billingAddress, decoration: InputDecoration(labelText: tr('Adresse de facturation'))),
      const SizedBox(height: 14),
      FilledButton(
        key: const Key('co-save'),
        onPressed: () => widget.run(() => Api.I.patch('/companies/me', {
              'billingEmail': billingEmail.text.trim(), 'billingAddress': billingAddress.text.trim(),
              if (trade.text.trim().isNotEmpty) 'tradeName': trade.text.trim(),
              if (vat.text.trim().isNotEmpty) 'vatNumber': vat.text.trim(),
            }), tr('Enregistré')),
        child: Text(tr('Enregistrer')),
      ),
      if (const ['BROUILLON', 'COMPLEMENT_REQUIRED', 'REFUSE'].contains(status)) ...[
        const SizedBox(height: 10),
        FilledButton(
          key: const Key('co-submit'),
          style: FilledButton.styleFrom(backgroundColor: Brand.coral),
          onPressed: () => widget.run(() => Api.I.post('/companies/me/submit'), tr('Dossier envoyé pour vérification')),
          child: Text(tr('Envoyer le dossier entreprise')),
        ),
      ],
    ]);
  }
}
