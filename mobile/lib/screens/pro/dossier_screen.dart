import 'package:flutter/material.dart';

import '../../core/api.dart';
import '../../core/i18n.dart';
import '../../core/labels.dart';
import '../../core/theme.dart';
import '../../widgets/common.dart';
import 'pro_editors.dart';

const _stepsFr = [('identity', 'Identité'), ('documents', 'Justificatifs'), ('services', 'Prestations'), ('vehicles', 'Véhicules'), ('areas', 'Zones')];

/// Dossier professionnel du dépanneur (mêmes opérations que « Mon dossier » sur le site) :
/// identité de l'entreprise, prestations, véhicules, justificatifs, zones, envoi pour vérification.
class ProDossierScreen extends StatefulWidget {
  const ProDossierScreen({super.key});
  @override
  State<ProDossierScreen> createState() => _ProDossierScreenState();
}

class _ProDossierScreenState extends State<ProDossierScreen> {
  Map<String, dynamic>? me;
  List<Map<String, dynamic>> services = [];
  Set<String> selected = {};
  String? error;
  bool busy = false;
  final siret = TextEditingController(), legalStatus = TextEditingController(), address = TextEditingController();

  @override
  void initState() {
    super.initState();
    _load(first: true);
  }

  @override
  void dispose() {
    for (final c in [siret, legalStatus, address]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _load({bool first = false}) async {
    try {
      final r = await Future.wait([Api.I.get('/providers/me'), if (first) Api.I.get('/catalog/services')]);
      if (!mounted) return;
      setState(() {
        me = Map<String, dynamic>.from(r[0]);
        if (first) {
          services = List<Map<String, dynamic>>.from(r[1]);
          selected = {for (final s in me!['services'] as List) s['serviceId'] as String};
          siret.text = me!['siret'] ?? '';
          legalStatus.text = me!['legalStatus'] ?? '';
          address.text = me!['address'] ?? '';
        }
        error = null;
      });
    } on ApiException catch (e) {
      if (mounted) setState(() => error = e.message);
    }
  }

  Future<void> _submit() async {
    setState(() => busy = true);
    final messenger = ScaffoldMessenger.of(context);
    try {
      await Api.I.post('/providers/submit');
      messenger.showSnackBar(SnackBar(content: Text(tr('Dossier envoyé pour vérification'))));
      await _load();
    } on ApiException catch (e) {
      final d = e.details is Map ? e.details as Map : const {};
      final missing = [
        ...((d['missing'] as List?) ?? const []).map((m) => tr(_stepsFr.where((s) => s.$1 == m).map((s) => s.$2).firstOrNull ?? '$m')),
        ...((d['missingDocuments'] as List?) ?? const []).map((x) => docTypes[x] ?? '$x'),
      ];
      messenger.showSnackBar(SnackBar(backgroundColor: Colors.red.shade700, content: Text(missing.isEmpty ? e.message : '${e.message} : ${missing.join(', ')}')));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = me;
    return Scaffold(
      appBar: AppBar(title: Text(tr('Mon dossier professionnel'))),
      body: p == null
          ? Center(child: error != null ? Column(mainAxisSize: MainAxisSize.min, children: [Text(error!), TextButton(onPressed: () => _load(first: true), child: Text(tr('Réessayer')))]) : const CircularProgressIndicator())
          : RefreshIndicator(onRefresh: _load, child: _body(p)),
    );
  }

  Widget _body(Map<String, dynamic> p) {
    final member = p['kind'] == 'COMPANY_MEMBER';
    final status = p['verificationStatus'] as String;
    final checklist = Map<String, dynamic>.from(p['checklist'] ?? const {});
    final docsRequired = p['documentsRequired'] == true;
    final missingDocs = List<String>.from(p['missingDocuments'] ?? const []);
    final editable = const ['BROUILLON', 'COMPLEMENT_REQUIRED', 'REFUSE', 'EXPIRE'].contains(status);
    final ownedVehicles = List.from(p['ownedVehicles'] ?? const []);
    final requiredDocs = <String>{
      ...(member ? ['ID_CARD', 'DRIVING_LICENSE'] : ['ID_CARD', 'DRIVING_LICENSE', 'KBIS', 'INSURANCE_RC_PRO', 'VEHICLE_REGISTRATION', 'INSURANCE_VEHICLE']),
      for (final s in services.where((s) => selected.contains(s['id']))) ...List<String>.from(s['requiredDocuments'] ?? const []),
      'HIGHWAY_APPROVAL', 'PROFESSIONAL_CERTIFICATE', 'OTHER',
    }.toList();

    return ListView(padding: const EdgeInsets.fromLTRB(16, 12, 16, 32), children: [
      Section(children: [
        Row(children: [
          Expanded(child: Text(tr('Statut du dossier'), style: const TextStyle(fontWeight: FontWeight.w700))),
          StatusChip(status, key: const Key('dossier-status'), info: StatusInfo(verification[status] ?? status, verificationColor(status))),
        ]),
        const SizedBox(height: 10),
        Wrap(spacing: 6, runSpacing: 6, children: [
          for (final (k, l) in _stepsFr.where((s) => !(member && const ['vehicles', 'areas', 'identity'].contains(s.$1))))
            Chip(
              visualDensity: VisualDensity.compact,
              avatar: Icon(checklist[k] == true ? Icons.check_circle : Icons.radio_button_unchecked, size: 18, color: checklist[k] == true ? Colors.green : (k == 'documents' && !docsRequired ? Colors.grey : Brand.coral)),
              label: Text(tr(l) + (k == 'documents' && !docsRequired ? tr(' (facultatif)') : '')),
            ),
        ]),
      ]),
      if (status == 'COMPLEMENT_REQUIRED') InfoBanner(tr('Des compléments sont demandés : {v}.', {'v': p['rejectionReason'] ?? tr('consultez vos documents')}), icon: Icons.warning_amber_rounded),
      if (status == 'REFUSE') InfoBanner(tr('Dossier refusé : {rejectionReason}', {'rejectionReason': p['rejectionReason'] ?? ''}), color: Colors.red.shade700),
      if (const ['SOUMIS', 'EN_VERIFICATION'].contains(status)) InfoBanner(tr('Votre dossier est en cours de vérification. Vous serez notifié de la décision.'), color: Brand.teal),

      if (!member) ...[
        ProSectionTitle(tr('Identité de l’entreprise')),
        Section(children: [
          Text(tr('Pas de coordonnées bancaires ni de grille tarifaire à fournir : vous annoncez librement votre prix à chaque mission (un prix recommandé vous est proposé) et le client vous règle en espèces sur place.'), style: const TextStyle(color: Colors.black54, fontSize: 13)),
          const SizedBox(height: 10),
          TextField(key: const Key('dossier-siret'), controller: siret, decoration: InputDecoration(labelText: tr('Numéro d’entreprise (SIRET, BCE, ICE…)'))),
          const SizedBox(height: 10),
          TextField(controller: legalStatus, decoration: InputDecoration(labelText: tr('Statut juridique'))),
          const SizedBox(height: 10),
          TextField(controller: address, decoration: InputDecoration(labelText: tr('Adresse'))),
          const SizedBox(height: 12),
          FilledButton(
            key: const Key('dossier-save-identity'),
            onPressed: () async {
              final r = await runAction(context, () => Api.I.patch('/providers/me', {
                    if (siret.text.trim().isNotEmpty) 'siret': siret.text.trim(),
                    if (legalStatus.text.trim().isNotEmpty) 'legalStatus': legalStatus.text.trim(),
                    if (address.text.trim().isNotEmpty) 'address': address.text.trim(),
                  }), success: tr('Informations enregistrées'));
              if (r != null) _load();
            },
            child: Text(tr('Enregistrer')),
          ),
        ]),
      ],

      ProSectionTitle(tr('Prestations proposées')),
      Section(children: [
        if (member)
          Text('${tr('Vos compétences sont attribuées par votre entreprise :')} ${services.where((s) => selected.contains(s['id'])).map((s) => trServer(s['name'])).join(', ').ifEmpty(tr('aucune pour le moment'))}.')
        else ...[
          for (final s in services)
            CheckboxListTile(
              key: Key('svc-${s['code']}'),
              contentPadding: EdgeInsets.zero,
              dense: true,
              value: selected.contains(s['id']),
              onChanged: (v) => setState(() => v == true ? selected.add(s['id']) : selected.remove(s['id'])),
              title: Text(trServer(s['name']), style: const TextStyle(fontWeight: FontWeight.w600)),
              subtitle: (s['requiredDocuments'] as List).isEmpty ? null : Text('${tr('Justificatifs :')} ${(s['requiredDocuments'] as List).map((d) => docTypes[d] ?? d).join(', ')}', style: const TextStyle(fontSize: 12)),
            ),
          const SizedBox(height: 8),
          FilledButton(
            key: const Key('dossier-save-services'),
            onPressed: () async {
              final r = await runAction(context, () => Api.I.put('/providers/services', {'serviceIds': selected.toList()}), success: tr('Prestations enregistrées'));
              if (r != null) _load();
            },
            child: Text(tr('Enregistrer les prestations')),
          ),
        ],
      ]),

      if (!member) ...[
        ProSectionTitle(tr('Véhicules d’intervention')),
        ProVehicleList(vehicles: ownedVehicles, basePath: '/providers/vehicles', onDone: _load),
      ],

      ProSectionTitle(tr('Justificatifs')),
      if (!docsRequired) Padding(padding: const EdgeInsets.only(bottom: 8), child: Text(tr('Facultatifs pour l’instant : vous pouvez envoyer votre dossier et commencer sans eux, puis les ajouter quand vous voulez. Ils rassurent les clients et accélèrent la validation.'), style: const TextStyle(color: Colors.black54, fontSize: 13))),
      if (missingDocs.isNotEmpty) InfoBanner('${tr('À fournir (ou en attente de validation) :')} ${missingDocs.map((d) => docTypes[d] ?? d).join(', ')}', color: docsRequired ? Brand.coralDark : Brand.teal, icon: Icons.description_outlined),
      DocumentList(docs: List.from(p['documents'] ?? const []), vehicles: ownedVehicles),
      DocumentUploadButton(types: requiredDocs, vehicles: ownedVehicles, onDone: _load),

      if (!member) ...[
        const SizedBox(height: 8),
        ProSectionTitle(tr('Zones d’intervention')),
        AreaList(areas: List.from(p['serviceAreas'] ?? const []), basePath: '/providers/areas', onDone: _load),
      ],

      if (editable) ...[
        const SizedBox(height: 24),
        BusyButton(tr('Envoyer mon dossier pour vérification'), key: const Key('dossier-submit'), busy: busy, color: Brand.coral, onPressed: _submit),
      ],
    ]);
  }
}

extension on String {
  String ifEmpty(String other) => isEmpty ? other : this;
}
