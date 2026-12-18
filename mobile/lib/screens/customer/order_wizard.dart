import 'dart:async';

import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';
import 'package:image_picker/image_picker.dart';
import 'package:latlong2/latlong.dart';

import '../../core/api.dart';
import '../../core/format.dart';
import '../../core/labels.dart';
import '../../core/theme.dart';
import '../../widgets/common.dart';
import '../../widgets/map_view.dart';
import 'request_screen.dart';
import 'vehicles_screen.dart';

/// Parcours de commande (CLI-003) : localisation → véhicule → panne → description/photos → prestation → prix → confirmation.
class OrderWizard extends StatefulWidget {
  const OrderWizard({super.key});
  @override
  State<OrderWizard> createState() => _OrderWizardState();
}

class _OrderWizardState extends State<OrderWizard> {
  static const steps = ['Localisation', 'Véhicule', 'Panne', 'Description', 'Prestation', 'Estimation', 'Confirmation'];
  int step = 0;
  bool busy = false;

  LatLng pos = const LatLng(48.8566, 2.3522);
  bool located = false;
  String address = '', city = '', postalCode = '', locationType = 'PUBLIC_ROAD';
  final complement = TextEditingController(), description = TextEditingController(), accessNotes = TextEditingController();
  bool accessible = true, danger = false;

  List<dynamic> vehicles = [];
  String? vehicleId;
  List<dynamic> categories = [];
  String? category;
  final Map<String, dynamic> answers = {};
  final List<Map<String, String>> photos = [];

  Map<String, dynamic>? options;
  String? serviceId;
  Map<String, dynamic>? destination;
  String destType = 'GARAGE';

  @override
  void initState() {
    super.initState();
    _loadRefs();
    _locate();
  }

  Future<void> _loadRefs() async {
    final r = await Future.wait([Api.I.get('/customers/vehicles'), Api.I.get('/catalog/categories')]);
    if (!mounted) return;
    setState(() {
      vehicles = List.from(r[0]);
      categories = List.from(r[1]);
      vehicleId ??= vehicles.isNotEmpty ? vehicles.first['id'] : null;
    });
  }

  Future<void> _locate() async {
    try {
      var perm = await Geolocator.checkPermission();
      if (perm == LocationPermission.denied) perm = await Geolocator.requestPermission();
      if (perm == LocationPermission.denied || perm == LocationPermission.deniedForever) {
        _snack('GPS refusé : touchez la carte pour placer votre véhicule.');
        return;
      }
      final p = await Geolocator.getCurrentPosition(locationSettings: const LocationSettings(accuracy: LocationAccuracy.high, timeLimit: Duration(seconds: 15)));
      _move(LatLng(p.latitude, p.longitude));
    } catch (_) {
      _snack('Position indisponible : touchez la carte pour placer votre véhicule.');
    }
  }

  void _snack(String m) => mounted ? ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(m))) : null;

  Future<void> _move(LatLng p) async {
    setState(() {
      pos = p;
      located = true;
    });
    try {
      final a = await Api.I.get('/geo/reverse', query: {'lat': p.latitude, 'lng': p.longitude});
      if (a is Map && mounted) setState(() { address = a['label'] ?? ''; city = a['city'] ?? ''; postalCode = a['postalCode'] ?? ''; });
    } catch (_) {}
  }

  Map<String, dynamic> get location => {
        'lat': pos.latitude, 'lng': pos.longitude, 'address': address.isNotEmpty ? address : '${pos.latitude.toStringAsFixed(5)}, ${pos.longitude.toStringAsFixed(5)}',
        if (city.isNotEmpty) 'city': city, if (RegExp(r'^\d{5}$').hasMatch(postalCode)) 'postalCode': postalCode,
        if (complement.text.isNotEmpty) 'complement': complement.text, 'locationType': locationType, 'vehicleAccessible': accessible,
      };

  Future<void> _loadOptions() async {
    setState(() => busy = true);
    final r = await runAction(context, () => Api.I.post('/requests/options', {'location': location, 'vehicleId': vehicleId, 'category': category, 'answers': answers, if (destination != null) 'destination': destination}));
    if (mounted) setState(() { busy = false; if (r != null) options = Map<String, dynamic>.from(r); });
  }

  Map<String, dynamic>? get selected => (options?['services'] as List?)?.cast<Map<String, dynamic>>().where((o) => o['service']['id'] == serviceId).firstOrNull;

  Future<void> _addPhoto(ImageSource src) async {
    final f = await ImagePicker().pickImage(source: src, maxWidth: 1920, imageQuality: 80);
    if (f == null || !mounted) return;
    final r = await runAction(context, () => Api.I.upload('/requests/photos', f.path));
    if (r != null) setState(() => photos.add({'id': r['id'], 'path': f.path}));
  }

  Future<void> _confirm() async {
    final est = selected!['estimate'];
    setState(() => busy = true);
    try {
      final r = await Api.I.post('/requests', {
        'location': location, 'vehicleId': vehicleId, 'category': category, 'answers': answers, 'serviceId': serviceId, if (destination != null) 'destination': destination,
        if (description.text.isNotEmpty) 'description': description.text, if (accessNotes.text.isNotEmpty) 'accessNotes': accessNotes.text,
        'dangerReported': danger, 'photoIds': photos.map((p) => p['id']).toList(), 'displayedEstimateMaxCents': est['maxCents'],
      });
      if (mounted) Navigator.pushReplacement(context, MaterialPageRoute(builder: (_) => RequestScreen(id: r['id'])));
    } on ApiException catch (e) {
      if (e.code == 'PRICE_CHANGED') {
        _snack('L’estimation a été mise à jour : merci de la vérifier.');
        await _loadOptions();
        setState(() => step = 5);
      } else if (e.code == 'ACTIVE_REQUEST_EXISTS' && e.details is Map && mounted) {
        Navigator.pushReplacement(context, MaterialPageRoute(builder: (_) => RequestScreen(id: e.details['requestId'])));
      } else {
        _snack(e.message);
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  bool get canNext => switch (step) {
        0 => located,
        1 => vehicleId != null,
        2 => category != null,
        4 => selected != null && selected!['available'] == true && selected!['estimate'] != null,
        _ => true,
      };

  Future<void> _next() async {
    if (step == 3) await _loadOptions();
    setState(() => step++);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text('${step + 1}/7 · ${steps[step]}')),
      body: Column(children: [
        LinearProgressIndicator(value: (step + 1) / steps.length),
        Expanded(child: ListView(padding: const EdgeInsets.all(16), children: [
          if (danger) const InfoBanner('Mettez-vous en sécurité derrière les glissières, gilet et triangle si possible. En cas d’urgence : 112.', color: Colors.red, icon: Icons.warning_amber),
          ..._stepBody(),
        ])),
        SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Row(children: [
              if (step > 0) ...[Expanded(child: BusyButton('Retour', outlined: true, onPressed: () async => setState(() => step--))), const SizedBox(width: 12)],
              Expanded(
                flex: 2,
                child: step < 6
                    ? BusyButton('Continuer', busy: busy, onPressed: canNext ? _next : null)
                    : BusyButton('Confirmer et trouver un dépanneur', busy: busy, onPressed: _confirm, color: Brand.coral),
              ),
            ]),
          ),
        ),
      ]),
    );
  }

  List<Widget> _stepBody() {
    switch (step) {
      case 0:
        return [
          MapView(center: pos, pins: [MapPin(pos, '🚗', Colors.red)], onTap: _move, height: 300),
          const SizedBox(height: 6),
          Row(children: [const Expanded(child: Text('Touchez la carte pour corriger la position.', style: TextStyle(fontSize: 12, color: Colors.grey))), TextButton.icon(onPressed: _locate, icon: const Icon(Icons.my_location), label: const Text('GPS'))]),
          TextField(controller: TextEditingController(text: address), onChanged: (v) => address = v, decoration: const InputDecoration(labelText: 'Adresse ou repère')),
          const SizedBox(height: 12),
          DropdownButtonFormField(value: locationType, decoration: const InputDecoration(labelText: 'Type d’emplacement'), items: [for (final e in locationTypes.entries) DropdownMenuItem(value: e.key, child: Text(e.value))], onChanged: (v) => setState(() => locationType = v!)),
          if (locationType == 'HIGHWAY') const Padding(padding: EdgeInsets.only(top: 8), child: InfoBanner('Sur autoroute, seuls les dépanneurs agréés interviennent, au tarif réglementé.')),
          if (locationType == 'UNDERGROUND_PARKING') const Padding(padding: EdgeInsets.only(top: 8), child: InfoBanner('Parking souterrain : précisez le niveau et la hauteur maximale si affichée.')),
          const SizedBox(height: 12),
          TextField(controller: complement, decoration: const InputDecoration(labelText: 'Complément (niveau, place, repère)')),
          SwitchListTile(value: accessible, onChanged: (v) => setState(() => accessible = v), title: const Text('Véhicule accessible au dépanneur'), contentPadding: EdgeInsets.zero),
          SwitchListTile(value: danger, onChanged: (v) => setState(() => danger = v), title: const Text('Je suis dans une situation dangereuse', style: TextStyle(color: Colors.red)), contentPadding: EdgeInsets.zero),
        ];
      case 1:
        return [
          for (final v in vehicles)
            RadioListTile<String>(value: v['id'], groupValue: vehicleId, onChanged: (x) => setState(() => vehicleId = x), title: Text('${v['brand']} ${v['model']}'), subtitle: Text('${vehicleTypes[v['type']]} · ${motorisations[v['motorisation']]} ${v['plate'] ?? ''}')),
          OutlinedButton.icon(
            icon: const Icon(Icons.add),
            label: const Text('Ajouter un véhicule'),
            onPressed: () async {
              final v = await Navigator.push(context, MaterialPageRoute(builder: (_) => const VehicleForm()));
              if (v != null) setState(() { vehicles = [...vehicles, v]; vehicleId = v['id']; });
            },
          ),
        ];
      case 2:
        final cat = categories.where((c) => c['code'] == category).firstOrNull;
        return [
          GridView.count(
            crossAxisCount: 3, shrinkWrap: true, physics: const NeverScrollableScrollPhysics(), crossAxisSpacing: 8, mainAxisSpacing: 8, childAspectRatio: .95,
            children: [
              for (final c in categories)
                InkWell(
                  onTap: () => setState(() { category = c['code']; answers.clear(); }),
                  borderRadius: BorderRadius.circular(16),
                  child: Container(
                    decoration: BoxDecoration(borderRadius: BorderRadius.circular(16), border: Border.all(color: category == c['code'] ? Brand.teal : Colors.grey.shade300, width: category == c['code'] ? 2 : 1)),
                    padding: const EdgeInsets.all(8),
                    child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [Text(categoryIcons[c['code']] ?? '', style: const TextStyle(fontSize: 30)), Text(c['label'], textAlign: TextAlign.center, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600))]),
                  ),
                ),
            ],
          ),
          if (cat != null && (cat['questions'] as List).isNotEmpty)
            Section(title: 'Pour orienter le dépanneur', children: [
              for (final q in cat['questions'])
                Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(q['label']),
                    Wrap(spacing: 6, children: [
                      for (final opt in q['type'] == 'boolean' ? [('Oui', true), ('Non', false), ('Je ne sais pas', null)] : [for (final c in q['choices']) (c as String, c)])
                        ChoiceChip(label: Text(opt.$1), selected: answers[q['id']] == opt.$2 && (opt.$2 != null || answers.containsKey(q['id'])), onSelected: (_) => setState(() => opt.$2 == null ? answers.remove(q['id']) : answers[q['id']] = opt.$2)),
                    ]),
                  ]),
                ),
            ]),
        ];
      case 3:
        return [
          TextField(controller: description, maxLines: 4, maxLength: 2000, decoration: const InputDecoration(labelText: 'Description (facultative)', hintText: 'Ex. : voyant batterie allumé, ne redémarre plus')),
          TextField(controller: accessNotes, maxLines: 2, maxLength: 1000, decoration: const InputDecoration(labelText: 'Instructions d’accès (facultatif)')),
          Text('Photos (${photos.length}/5)'),
          const SizedBox(height: 8),
          Wrap(spacing: 8, runSpacing: 8, children: [
            for (final p in photos) Chip(label: Text('Photo ${photos.indexOf(p) + 1}'), onDeleted: () => setState(() => photos.remove(p))),
            if (photos.length < 5) ...[
              OutlinedButton.icon(onPressed: () => _addPhoto(ImageSource.camera), icon: const Icon(Icons.photo_camera), label: const Text('Prendre')),
              OutlinedButton.icon(onPressed: () => _addPhoto(ImageSource.gallery), icon: const Icon(Icons.photo), label: const Text('Galerie')),
            ],
          ]),
        ];
      case 4:
        final list = ((options?['services'] as List?) ?? []).cast<Map<String, dynamic>>();
        return [
          if (busy && options == null) const Center(child: CircularProgressIndicator()),
          for (final o in list)
            Card(
              child: RadioListTile<String>(
                value: o['service']['id'],
                groupValue: serviceId,
                onChanged: o['available'] == true || o['needsDestination'] == true ? (v) => setState(() => serviceId = v) : null,
                title: Row(children: [Expanded(child: Text(o['service']['name'], style: const TextStyle(fontWeight: FontWeight.w600))), if (o['estimate'] != null) Text(o['estimate']['regulated'] == true ? eur(o['estimate']['minCents']) : '${eur(o['estimate']['minCents'])}–${eur(o['estimate']['maxCents'])}', style: const TextStyle(fontWeight: FontWeight.bold))]),
                subtitle: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  if (o['suggested'] == true) const Text('Recommandé', style: TextStyle(color: Brand.coralDark, fontWeight: FontWeight.w700)),
                  if (o['available'] == true) Text('${o['availableProviders']} disponible(s) · arrivée ~${minutes(o['bestEtaSeconds'])}'),
                  if (o['needsDestination'] == true) const Text('Indiquez la destination pour obtenir l’estimation', style: TextStyle(color: Colors.orange)),
                  if (o['available'] != true && o['needsDestination'] != true) const Text('Indisponible à proximité'),
                ]),
              ),
            ),
          if (selected?['service']['requiresDestination'] == true)
            Section(title: 'Destination du remorquage', children: [
              SegmentedButton(segments: const [ButtonSegment(value: 'GARAGE', label: Text('Garage')), ButtonSegment(value: 'HOME', label: Text('Domicile')), ButtonSegment(value: 'CUSTOM', label: Text('Autre'))], selected: {destType}, onSelectionChanged: (s) => setState(() => destType = s.first)),
              const SizedBox(height: 8),
              _AddressSearch(onPick: (p) async {
                destination = {'type': destType, 'lat': p['lat'], 'lng': p['lng'], 'address': p['label']};
                await _loadOptions();
              }),
              if (destination != null) Text('→ ${destination!['address']} ${options?['route'] != null ? '(${km(options!['route']['distanceMeters'])})' : ''}'),
            ]),
          if (options != null && !list.any((o) => o['available'] == true)) const InfoBanner('Aucun professionnel disponible pour le moment. Réessayez dans quelques minutes ou contactez l’assistance.'),
        ];
      case 5:
        final est = Map<String, dynamic>.from(selected!['estimate']);
        return [
          EstimateTicket(est),
          const SizedBox(height: 12),
          const InfoBanner('1. Un dépanneur accepte et vous annonce son prix ferme avant de partir.\n2. Tout supplément sur place nécessite votre accord.\n3. Vous réglez directement le dépanneur, en espèces, à la fin de l’intervention.', color: Brand.teal, icon: Icons.payments_outlined),
        ];
      default:
        final v = vehicles.where((x) => x['id'] == vehicleId).firstOrNull;
        return [
          Section(title: 'Récapitulatif', children: [
            Text('📍 ${location['address']} (${locationTypes[locationType]})'),
            if (v != null) Text('🚗 ${v['brand']} ${v['model']}'),
            Text('${categoryIcons[category]} ${categories.where((c) => c['code'] == category).firstOrNull?['label'] ?? ''}'),
            Text('🔧 ${selected!['service']['name']}'),
            if (destination != null) Text('🏁 ${destination!['address']}'),
            const Divider(),
            Text(selected!['estimate']['regulated'] == true ? 'Tarif réglementé : ${eur(selected!['estimate']['minCents'])}' : 'Estimation : ${eur(selected!['estimate']['minCents'])} – ${eur(selected!['estimate']['maxCents'])}', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
            const Text('Réglé en espèces au dépanneur · 0 € de frais de service'),
          ]),
          const Text('Annulation gratuite. Le dépanneur qui accepte vous annonce son prix ferme avant de partir. En confirmant, vous acceptez les CGU.', style: TextStyle(fontSize: 12, color: Colors.grey)),
        ];
    }
  }
}

class _AddressSearch extends StatefulWidget {
  final void Function(Map<String, dynamic>) onPick;
  const _AddressSearch({required this.onPick});
  @override
  State<_AddressSearch> createState() => _AddressSearchState();
}

class _AddressSearchState extends State<_AddressSearch> {
  List<dynamic> results = [];
  Timer? _t;
  final ctl = TextEditingController();
  @override
  Widget build(BuildContext context) => Column(children: [
        TextField(
          controller: ctl,
          decoration: const InputDecoration(labelText: 'Adresse de destination', prefixIcon: Icon(Icons.search)),
          onChanged: (q) {
            _t?.cancel();
            if (q.trim().length < 4) return;
            _t = Timer(const Duration(milliseconds: 400), () async {
              final r = await Api.I.get('/geo/search', query: {'q': q});
              if (mounted) setState(() => results = List.from(r));
            });
          },
        ),
        for (final r in results)
          ListTile(dense: true, title: Text(r['label']), onTap: () {
            ctl.text = r['label'];
            setState(() => results = []);
            widget.onPick(Map<String, dynamic>.from(r));
          }),
      ]);
}
