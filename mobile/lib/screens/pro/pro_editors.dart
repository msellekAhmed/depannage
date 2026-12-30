import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:intl/intl.dart';

import '../../core/api.dart';
import '../../core/i18n.dart';
import '../../core/labels.dart';
import '../../core/theme.dart';
import '../../widgets/address_search.dart';
import '../../widgets/common.dart';

/// Éditeurs partagés par le dossier du dépanneur et l'espace entreprise :
/// véhicules d'intervention, justificatifs, zones d'intervention (mêmes opérations que sur le site).

const maxAreaRadiusKm = 300;

String _date(String? iso) => iso == null ? '—' : DateFormat('dd/MM/yyyy', Lang.en ? 'en_GB' : 'fr_FR').format(DateTime.parse(iso).toLocal());

/// Titre de section avec action à droite.
class ProSectionTitle extends StatelessWidget {
  final String title;
  final Widget? action;
  const ProSectionTitle(this.title, {super.key, this.action});
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(top: 8, bottom: 8),
        child: Row(children: [
          Expanded(child: Text(title, style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800))),
          if (action != null) action!,
        ]),
      );
}

class _Empty extends StatelessWidget {
  final String text;
  const _Empty(this.text);
  @override
  Widget build(BuildContext context) => Container(
        width: double.infinity,
        margin: const EdgeInsets.only(bottom: 8),
        padding: const EdgeInsets.all(18),
        decoration: BoxDecoration(borderRadius: BorderRadius.circular(14), border: Border.all(color: Colors.black12)),
        child: Text(text, textAlign: TextAlign.center, style: const TextStyle(color: Colors.black54)),
      );
}

// ───────────────────────── Véhicules d'intervention ─────────────────────────

class ProVehicleList extends StatelessWidget {
  final List vehicles;
  final String basePath;
  final VoidCallback onDone;
  const ProVehicleList({super.key, required this.vehicles, required this.basePath, required this.onDone});
  @override
  Widget build(BuildContext context) {
    Future<void> open([Map? v]) async {
      final saved = await Navigator.push(context, MaterialPageRoute(builder: (_) => ProVehicleForm(basePath: basePath, vehicle: v == null ? null : Map<String, dynamic>.from(v))));
      if (saved == true) onDone();
    }

    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (vehicles.isEmpty) _Empty(tr('Aucun véhicule d’intervention')),
      for (final v in vehicles)
        Card(
          margin: const EdgeInsets.only(bottom: 8),
          child: ListTile(
            key: Key('pv-${v['plate']}'),
            leading: const Icon(Icons.local_shipping_outlined, color: Brand.teal),
            title: Text('${providerVehicles[v['type']] ?? v['type']} ${v['brand'] ?? ''} ${v['model'] ?? ''}'.trim()),
            subtitle: Text([v['plate'], if ((v['equipment'] as List? ?? []).isNotEmpty) (v['equipment'] as List).map((e) => equipment[e] ?? e).join(', ')].join(' · ')),
            trailing: v['active'] == false ? StatusChip('INACTIVE', info: StatusInfo(tr('Inactif'), Colors.grey)) : const Icon(Icons.edit_outlined),
            onTap: () => open(v),
          ),
        ),
      OutlinedButton.icon(key: const Key('add-pro-vehicle'), onPressed: () => open(), icon: const Icon(Icons.add), label: Text(tr('Ajouter un véhicule'))),
    ]);
  }
}

class ProVehicleForm extends StatefulWidget {
  final String basePath;
  final Map<String, dynamic>? vehicle;
  const ProVehicleForm({super.key, required this.basePath, this.vehicle});
  @override
  State<ProVehicleForm> createState() => _ProVehicleFormState();
}

class _ProVehicleFormState extends State<ProVehicleForm> {
  late String type = widget.vehicle?['type'] ?? 'SERVICE_VAN';
  late final plate = TextEditingController(text: widget.vehicle?['plate'] ?? '');
  late final brand = TextEditingController(text: widget.vehicle?['brand'] ?? '');
  late final model = TextEditingController(text: widget.vehicle?['model'] ?? '');
  late final weight = TextEditingController(text: widget.vehicle?['maxTowWeightKg']?.toString() ?? '');
  late final Set<String> supported = {...List<String>.from(widget.vehicle?['supportedVehicleTypes'] ?? ['CITY_CAR', 'SEDAN', 'SUV'])};
  late final Set<String> equip = {...List<String>.from(widget.vehicle?['equipment'] ?? const [])};
  late bool active = widget.vehicle?['active'] != false;
  bool busy = false;

  @override
  void dispose() {
    for (final c in [plate, brand, model, weight]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _save() async {
    setState(() => busy = true);
    final id = widget.vehicle?['id'];
    final body = {
      'type': type, 'plate': plate.text.trim().toUpperCase(),
      if (brand.text.trim().isNotEmpty) 'brand': brand.text.trim(),
      if (model.text.trim().isNotEmpty) 'model': model.text.trim(),
      if (int.tryParse(weight.text.trim()) != null) 'maxTowWeightKg': int.parse(weight.text.trim()),
      'supportedVehicleTypes': supported.toList(), 'equipment': equip.toList(),
      if (id != null) 'active': active,
    };
    final r = await runAction(context, () => id != null ? Api.I.put('${widget.basePath}/$id', body) : Api.I.post(widget.basePath, body), success: tr('Véhicule enregistré'));
    if (!mounted) return;
    setState(() => busy = false);
    if (r != null) Navigator.pop(context, true);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(tr('Véhicule d’intervention'))),
        body: ListView(padding: const EdgeInsets.all(20), children: [
          DropdownButtonFormField(key: const Key('pv-type'), value: type, isExpanded: true, decoration: InputDecoration(labelText: tr('Type')), items: [for (final e in providerVehicles.entries) DropdownMenuItem(value: e.key, child: Text(e.value))], onChanged: (v) => setState(() => type = v!)),
          const SizedBox(height: 12),
          TextField(key: const Key('pv-plate'), controller: plate, decoration: InputDecoration(labelText: tr('Immatriculation')), textCapitalization: TextCapitalization.characters, onChanged: (_) => setState(() {})),
          const SizedBox(height: 12),
          Row(children: [
            Expanded(child: TextField(controller: brand, decoration: InputDecoration(labelText: tr('Marque')))),
            const SizedBox(width: 12),
            Expanded(child: TextField(controller: model, decoration: InputDecoration(labelText: tr('Modèle')))),
          ]),
          const SizedBox(height: 12),
          TextField(controller: weight, keyboardType: TextInputType.number, decoration: InputDecoration(labelText: tr('Poids remorquable max (kg)'))),
          const SizedBox(height: 18),
          Text(tr('Véhicules pris en charge'), style: const TextStyle(fontWeight: FontWeight.w700)),
          const SizedBox(height: 6),
          Wrap(spacing: 6, runSpacing: 6, children: [
            for (final e in vehicleTypes.entries) FilterChip(label: Text(e.value), selected: supported.contains(e.key), onSelected: (on) => setState(() => on ? supported.add(e.key) : supported.remove(e.key))),
          ]),
          const SizedBox(height: 18),
          Text(tr('Équipements'), style: const TextStyle(fontWeight: FontWeight.w700)),
          const SizedBox(height: 6),
          Wrap(spacing: 6, runSpacing: 6, children: [
            for (final e in equipment.entries) FilterChip(label: Text(e.value), selected: equip.contains(e.key), onSelected: (on) => setState(() => on ? equip.add(e.key) : equip.remove(e.key))),
          ]),
          if (widget.vehicle != null) SwitchListTile(contentPadding: EdgeInsets.zero, title: Text(tr('Véhicule actif')), value: active, onChanged: (v) => setState(() => active = v)),
          const SizedBox(height: 20),
          BusyButton(tr('Enregistrer'), key: const Key('pv-save'), busy: busy, onPressed: plate.text.trim().length < 4 ? null : _save),
        ]),
      );
}

// ───────────────────────── Justificatifs ─────────────────────────

class DocumentList extends StatelessWidget {
  final List docs;
  final List vehicles;
  const DocumentList({super.key, required this.docs, this.vehicles = const []});
  @override
  Widget build(BuildContext context) {
    if (docs.isEmpty) return _Empty(tr('Aucun document déposé'));
    return Column(children: [
      for (final d in docs)
        Card(
          margin: const EdgeInsets.only(bottom: 8),
          child: ListTile(
            leading: const Icon(Icons.description_outlined, color: Brand.teal),
            title: Text(docTypes[d['type']] ?? d['type']),
            subtitle: Text([
              if (d['providerVehicleId'] != null) vehicles.where((v) => v['id'] == d['providerVehicleId']).map((v) => v['plate']).firstOrNull ?? '',
              tr('Déposé le {v}', {'v': _date(d['createdAt'])}),
              if (d['expiresAt'] != null) tr('expire le {v}', {'v': _date(d['expiresAt'])}),
              if (d['rejectionReason'] != null) '⚠ ${d['rejectionReason']}',
            ].where((x) => x.isNotEmpty).join(' · ')),
            trailing: StatusChip(d['status'], info: docStatus(d['status'])),
          ),
        ),
    ]);
  }
}

/// Bouton « Ajouter un justificatif » : photo prise avec l'appareil ou choisie dans la galerie.
class DocumentUploadButton extends StatelessWidget {
  final List<String> types;
  final bool forCompany;
  final List vehicles;
  final VoidCallback onDone;
  const DocumentUploadButton({super.key, required this.types, this.forCompany = false, this.vehicles = const [], required this.onDone});
  @override
  Widget build(BuildContext context) => FilledButton.icon(
        key: const Key('add-document'),
        onPressed: () async {
          final ok = await Navigator.push(context, MaterialPageRoute(builder: (_) => DocumentUploadScreen(types: types, forCompany: forCompany, vehicles: vehicles)));
          if (ok == true) onDone();
        },
        icon: const Icon(Icons.upload_file),
        label: Text(tr('Ajouter un justificatif')),
      );
}

class DocumentUploadScreen extends StatefulWidget {
  final List<String> types;
  final bool forCompany;
  final List vehicles;
  /// Sélection d'image remplaçable dans les tests
  final Future<XFile?> Function(ImageSource source)? pick;
  const DocumentUploadScreen({super.key, required this.types, this.forCompany = false, this.vehicles = const [], this.pick});
  @override
  State<DocumentUploadScreen> createState() => _DocumentUploadScreenState();
}

class _DocumentUploadScreenState extends State<DocumentUploadScreen> {
  late String type = widget.types.first;
  String? vehicleId;
  DateTime? expires;
  XFile? file;
  bool busy = false;
  bool get vehicleDoc => const ['VEHICLE_REGISTRATION', 'INSURANCE_VEHICLE'].contains(type);

  Future<void> _pick(ImageSource source) async {
    final f = await (widget.pick ?? (s) => ImagePicker().pickImage(source: s, maxWidth: 2200, imageQuality: 85))(source);
    if (f != null && mounted) setState(() => file = f);
  }

  Future<void> _send() async {
    final f = file;
    if (f == null) return;
    setState(() => busy = true);
    final r = await runAction(context, () async {
      final bytes = await f.readAsBytes();
      final name = f.name.contains('.') ? f.name : 'document.jpg';
      return Api.I.uploadBytes('/providers/documents', bytes, name, fields: {
        'type': type,
        if (expires != null) 'expiresAt': DateTime(expires!.year, expires!.month, expires!.day, 12).toUtc().toIso8601String(),
        if (widget.forCompany && !vehicleDoc) 'forCompany': 'true',
        if (vehicleDoc && vehicleId != null) 'providerVehicleId': vehicleId,
      });
    }, success: tr('Justificatif envoyé : il sera vérifié par notre équipe.'));
    if (!mounted) return;
    setState(() => busy = false);
    if (r != null) Navigator.pop(context, true);
  }

  @override
  Widget build(BuildContext context) {
    final needVehicle = vehicleDoc && widget.vehicles.isNotEmpty;
    return Scaffold(
      appBar: AppBar(title: Text(tr('Ajouter un justificatif'))),
      body: ListView(padding: const EdgeInsets.all(20), children: [
        DropdownButtonFormField(
          key: const Key('doc-type'),
          value: type,
          isExpanded: true,
          decoration: InputDecoration(labelText: tr('Type de document')),
          items: [for (final t in widget.types) DropdownMenuItem(value: t, child: Text(docTypes[t] ?? t, overflow: TextOverflow.ellipsis))],
          onChanged: (v) => setState(() { type = v!; vehicleId = null; }),
        ),
        if (needVehicle) ...[
          const SizedBox(height: 12),
          DropdownButtonFormField<String>(
            key: const Key('doc-vehicle'),
            value: vehicleId,
            isExpanded: true,
            decoration: InputDecoration(labelText: tr('Véhicule')),
            items: [for (final v in widget.vehicles) DropdownMenuItem(value: v['id'] as String, child: Text('${providerVehicles[v['type']] ?? ''} ${v['plate']}', overflow: TextOverflow.ellipsis))],
            onChanged: (v) => setState(() => vehicleId = v),
          ),
        ],
        const SizedBox(height: 12),
        ListTile(
          contentPadding: EdgeInsets.zero,
          leading: const Icon(Icons.event_outlined),
          title: Text(tr('Date d’expiration')),
          subtitle: Text(expires == null ? tr('Facultative') : DateFormat('dd/MM/yyyy').format(expires!)),
          trailing: expires == null ? const Icon(Icons.chevron_right) : IconButton(icon: const Icon(Icons.close), onPressed: () => setState(() => expires = null)),
          onTap: () async {
            final now = DateTime.now();
            final d = await showDatePicker(context: context, firstDate: now.add(const Duration(days: 1)), lastDate: DateTime(now.year + 20), initialDate: expires ?? DateTime(now.year + 1, now.month, now.day));
            if (d != null) setState(() => expires = d);
          },
        ),
        const SizedBox(height: 8),
        if (file != null)
          Container(
            key: const Key('doc-file'),
            padding: const EdgeInsets.all(12),
            margin: const EdgeInsets.only(bottom: 12),
            decoration: BoxDecoration(color: Brand.mint, borderRadius: BorderRadius.circular(12)),
            child: Row(children: [const Icon(Icons.check_circle, color: Brand.teal), const SizedBox(width: 8), Expanded(child: Text(file!.name.isEmpty ? 'document.jpg' : file!.name, overflow: TextOverflow.ellipsis))]),
          ),
        Row(children: [
          Expanded(child: OutlinedButton.icon(key: const Key('doc-camera'), onPressed: () => _pick(ImageSource.camera), icon: const Icon(Icons.photo_camera_outlined), label: Text(tr('Photographier')))),
          const SizedBox(width: 10),
          Expanded(child: OutlinedButton.icon(key: const Key('doc-gallery'), onPressed: () => _pick(ImageSource.gallery), icon: const Icon(Icons.photo_library_outlined), label: Text(tr('Galerie')))),
        ]),
        const SizedBox(height: 6),
        Text(tr('Photo nette du document entier, bien éclairé. Pour un PDF, passez par le site.'), style: const TextStyle(color: Colors.black54, fontSize: 12.5)),
        const SizedBox(height: 20),
        BusyButton(tr('Envoyer'), key: const Key('doc-send'), busy: busy, onPressed: file == null || (needVehicle && vehicleId == null) ? null : _send),
      ]),
    );
  }
}

// ───────────────────────── Zones d'intervention ─────────────────────────

class AreaList extends StatelessWidget {
  final List areas;
  final String basePath;
  final VoidCallback onDone;
  const AreaList({super.key, required this.areas, required this.basePath, required this.onDone});
  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        if (areas.isEmpty) _Empty(tr('Aucune zone d’intervention')),
        for (final a in areas)
          Card(
            margin: const EdgeInsets.only(bottom: 8),
            child: ListTile(
              leading: const Icon(Icons.radar, color: Brand.teal),
              title: Text(a['name']),
              subtitle: Text('${a['radiusKm']} km${a['allowsHighway'] == true ? ' · ${tr('autoroute')}' : ''}'),
              trailing: IconButton(
                key: Key('rm-area-${a['name']}'),
                tooltip: tr('Supprimer'),
                icon: const Icon(Icons.delete_outline),
                onPressed: () async {
                  final ok = await showDialog<bool>(context: context, builder: (c) => AlertDialog(
                        content: Text(tr('Supprimer la zone « {v} » ?', {'v': a['name']})),
                        actions: [TextButton(onPressed: () => Navigator.pop(c, false), child: Text(tr('Annuler'))), FilledButton(onPressed: () => Navigator.pop(c, true), child: Text(tr('Supprimer')))],
                      ));
                  if (ok != true || !context.mounted) return;
                  final r = await runAction(context, () => Api.I.delete('$basePath/${a['id']}'));
                  if (r != null || context.mounted) onDone();
                },
              ),
            ),
          ),
        OutlinedButton.icon(
          key: const Key('add-area'),
          onPressed: () async {
            final ok = await Navigator.push(context, MaterialPageRoute(builder: (_) => AreaForm(basePath: basePath)));
            if (ok == true) onDone();
          },
          icon: const Icon(Icons.add_location_alt_outlined),
          label: Text(tr('Ajouter une zone')),
        ),
      ]);
}

/// Zone à partir d'un lieu choisi : centre, nom et, pour une région ou un département, rayon couvrant le territoire.
({double lat, double lng, String name, int? radiusKm}) areaFromPlace(Map<String, dynamic> p) {
  final admin = isAdminArea(p);
  final name = (admin ? p['main'] ?? p['label'] : p['city'] ?? p['main'] ?? (p['label'] as String).split(',').first) as String;
  final r = p['radiusKm'] as num?;
  return (lat: (p['lat'] as num).toDouble(), lng: (p['lng'] as num).toDouble(), name: name, radiusKm: admin && r != null ? r.ceil().clamp(1, maxAreaRadiusKm) : null);
}

class AreaForm extends StatefulWidget {
  final String basePath;
  const AreaForm({super.key, required this.basePath});
  @override
  State<AreaForm> createState() => _AreaFormState();
}

class _AreaFormState extends State<AreaForm> {
  final name = TextEditingController();
  bool nameEdited = false, highway = false, busy = false;
  double? lat, lng;
  double radius = 20;

  @override
  void dispose() {
    name.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    setState(() => busy = true);
    final r = await runAction(context, () => Api.I.post(widget.basePath, {'name': name.text.trim(), 'centerLat': lat, 'centerLng': lng, 'radiusKm': radius.round(), 'allowsHighway': highway}), success: tr('Zone ajoutée'));
    if (!mounted) return;
    setState(() => busy = false);
    if (r != null) Navigator.pop(context, true);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(tr('Zone d’intervention'))),
        body: ListView(padding: const EdgeInsets.all(20), children: [
          AddressSearch(
            label: tr('Ville, département, région ou adresse'),
            onPick: (p) {
              final a = areaFromPlace(p);
              setState(() {
                lat = a.lat;
                lng = a.lng;
                if (!nameEdited) name.text = a.name;
                if (a.radiusKm != null) radius = a.radiusKm!.toDouble();
              });
            },
          ),
          const SizedBox(height: 12),
          TextField(key: const Key('area-name'), controller: name, decoration: InputDecoration(labelText: tr('Nom')), onChanged: (v) => setState(() => nameEdited = v.isNotEmpty)),
          const SizedBox(height: 18),
          Text(tr('Rayon : {v} km', {'v': radius.round()}), style: const TextStyle(fontWeight: FontWeight.w700)),
          Slider(key: const Key('area-radius'), value: radius, min: 1, max: maxAreaRadiusKm.toDouble(), divisions: maxAreaRadiusKm - 1, label: '${radius.round()} km', onChanged: (v) => setState(() => radius = v)),
          SwitchListTile(contentPadding: EdgeInsets.zero, title: Text(tr('Intervention sur autoroute (agrément requis)')), value: highway, onChanged: (v) => setState(() => highway = v)),
          const SizedBox(height: 16),
          BusyButton(tr('Ajouter'), key: const Key('area-save'), busy: busy, onPressed: lat == null || name.text.trim().isEmpty ? null : _save),
        ]),
      );
}
