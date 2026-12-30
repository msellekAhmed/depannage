import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';
import 'package:image_picker/image_picker.dart';
import 'package:latlong2/latlong.dart';

import '../../core/api.dart';
import '../../core/country.dart';
import '../../core/format.dart';
import '../../core/labels.dart';
import '../../core/order_draft.dart';
import '../../core/theme.dart';
import '../../widgets/address_search.dart';
import '../../widgets/common.dart';
import '../../widgets/map_view.dart';
import '../../widgets/provider_picker.dart';
import 'request_screen.dart';
import 'vehicles_screen.dart';
import '../../core/i18n.dart';

/// Parcours de commande (CLI-003) : localisation → véhicule → panne → description/photos → prestation → choix du dépanneur sur la carte → confirmation.
class OrderWizard extends StatefulWidget {
  /// Demande en cours à reprendre (l'application a été fermée par le système pendant la prise de photo)
  final Map<String, dynamic>? draft;
  const OrderWizard({super.key, this.draft});
  @override
  State<OrderWizard> createState() => _OrderWizardState();
}

class _OrderWizardState extends State<OrderWizard> {
  static const stepsFr = ['Localisation', 'Véhicule', 'Panne', 'Description', 'Prestation', 'Dépanneur', 'Confirmation'];
  int step = 0;
  bool busy = false;

  LatLng pos = CountryStore.I.center;
  String countryCode = '';
  bool located = false;
  /// Région ou département choisi : trop vague pour envoyer un dépanneur, l'emplacement exact doit être précisé
  String? approximate;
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
  List<Map<String, dynamic>>? providers;
  String? providerId;

  @override
  void initState() {
    super.initState();
    CountryStore.I.addListener(_onCountry);
    _loadRefs();
    final d = widget.draft;
    if (d == null) {
      _locate();
    } else {
      _restore(d);
      _recoverLostPhoto();
    }
  }

  /// État de la demande, enregistré avant d'ouvrir l'appareil photo ou la galerie (voir OrderDraft).
  Map<String, dynamic> _toDraft() => {
        'step': step, 'lat': pos.latitude, 'lng': pos.longitude, 'located': located, 'countryCode': countryCode,
        'address': address, 'city': city, 'postalCode': postalCode, 'locationType': locationType, 'approximate': approximate,
        'complement': complement.text, 'description': description.text, 'accessNotes': accessNotes.text,
        'accessible': accessible, 'danger': danger, 'vehicleId': vehicleId, 'category': category, 'answers': answers, 'photos': photos,
      };

  void _restore(Map<String, dynamic> d) {
    step = (d['step'] as num?)?.toInt() ?? 3;
    pos = LatLng((d['lat'] as num).toDouble(), (d['lng'] as num).toDouble());
    located = d['located'] == true;
    countryCode = d['countryCode'] ?? '';
    address = d['address'] ?? '';
    city = d['city'] ?? '';
    postalCode = d['postalCode'] ?? '';
    locationType = d['locationType'] ?? 'PUBLIC_ROAD';
    approximate = d['approximate'];
    complement.text = d['complement'] ?? '';
    description.text = d['description'] ?? '';
    accessNotes.text = d['accessNotes'] ?? '';
    accessible = d['accessible'] != false;
    danger = d['danger'] == true;
    vehicleId = d['vehicleId'];
    category = d['category'];
    answers.addAll(Map<String, dynamic>.from((d['answers'] as Map?) ?? {}));
    photos.addAll([for (final p in (d['photos'] as List?) ?? []) Map<String, String>.from(p as Map)]);
  }

  /// Photo prise juste avant que le système ferme l'application : Android la conserve, on la récupère ici.
  Future<void> _recoverLostPhoto() async {
    try {
      if (!kIsWeb && defaultTargetPlatform == TargetPlatform.android) {
        final lost = await ImagePicker().retrieveLostData();
        final f = lost.file;
        if (f != null && mounted) await _uploadPhoto(f.path);
      }
    } catch (_) {
      // Rien à récupérer
    }
  }

  /// Carte recentrée sur le pays choisi tant que la position n'est pas connue.
  void _onCountry() {
    if (!located && mounted) setState(() => pos = CountryStore.I.center);
  }

  @override
  void dispose() {
    CountryStore.I.removeListener(_onCountry);
    super.dispose();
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
        _snack(tr('GPS refusé : touchez la carte pour placer votre véhicule.'));
        return;
      }
      final p = await Geolocator.getCurrentPosition(locationSettings: const LocationSettings(accuracy: LocationAccuracy.high, timeLimit: Duration(seconds: 15)));
      _move(LatLng(p.latitude, p.longitude));
    } catch (_) {
      _snack(tr('Position indisponible : touchez la carte pour placer votre véhicule.'));
    }
  }

  void _snack(String m) => mounted ? ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(m))) : null;

  Future<void> _move(LatLng p) async {
    setState(() {
      pos = p;
      located = true;
      approximate = null;
    });
    try {
      final a = await Api.I.get('/geo/reverse', query: {'lat': p.latitude, 'lng': p.longitude});
      if (a is Map && mounted) {
        setState(() { address = a['label'] ?? ''; city = a['city'] ?? ''; postalCode = a['postalCode'] ?? ''; countryCode = a['countryCode'] ?? ''; });
        // Position dans un autre pays desservi : bascule du pays (adresses, devise)
        final cc = a['countryCode'];
        if (cc is String && cc != CountryStore.I.code && CountryStore.I.countries.any((c) => c['code'] == cc)) await CountryStore.I.set(cc);
      }
    } catch (_) {}
  }

  Map<String, dynamic> get location => {
        'lat': pos.latitude, 'lng': pos.longitude, 'address': address.isNotEmpty ? address : '${pos.latitude.toStringAsFixed(5)}, ${pos.longitude.toStringAsFixed(5)}',
        if (city.isNotEmpty) 'city': city, if (RegExp(r'^[A-Za-z0-9][A-Za-z0-9 -]{1,9}$').hasMatch(postalCode)) 'postalCode': postalCode,
        'countryCode': countryCode.isNotEmpty ? countryCode : CountryStore.I.code,
        if (complement.text.isNotEmpty) 'complement': complement.text, 'locationType': locationType, 'vehicleAccessible': accessible,
      };

  Future<void> _loadOptions() async {
    setState(() => busy = true);
    final r = await runAction(context, () => Api.I.post('/requests/options', {'location': location, 'vehicleId': vehicleId, 'category': category, 'answers': answers, if (destination != null) 'destination': destination}));
    if (mounted) setState(() { busy = false; if (r != null) options = Map<String, dynamic>.from(r); });
  }

  Future<void> _loadProviders() async {
    setState(() => busy = true);
    final r = await runAction(context, () => Api.I.post('/requests/providers-map', {'location': location, 'vehicleId': vehicleId, 'category': category, 'answers': answers, 'serviceId': serviceId, if (destination != null) 'destination': destination}));
    if (!mounted) return;
    setState(() {
      busy = false;
      if (r == null) return;
      providers = (r['providers'] as List).cast<Map<String, dynamic>>();
      final still = providers!.any((p) => p['id'] == providerId && p['selectable'] == true);
      if (!still) providerId = providers!.where((p) => p['selectable'] == true).firstOrNull?['id'];
    });
  }

  Map<String, dynamic>? get chosen => providers?.where((p) => p['id'] == providerId).firstOrNull;

  Map<String, dynamic>? get selected => (options?['services'] as List?)?.cast<Map<String, dynamic>>().where((o) => o['service']['id'] == serviceId).firstOrNull;

  Future<void> _addPhoto(ImageSource src) async {
    // Sur Android, le système peut fermer l'application pendant la prise de photo : la demande est enregistrée
    // pour être reprise au redémarrage (voir OrderDraft), puis effacée si l'on revient normalement.
    final uid = Api.I.user?.id;
    if (uid != null) await OrderDraft.save(uid, _toDraft());
    XFile? f;
    try {
      f = await ImagePicker().pickImage(source: src, maxWidth: 1920, imageQuality: 80);
    } catch (e) {
      _snack(src == ImageSource.camera ? tr('Appareil photo indisponible : autorisez-le dans les réglages du téléphone, ou choisissez une photo dans la galerie.') : tr('Galerie indisponible : autorisez l’accès aux photos dans les réglages du téléphone.'));
    } finally {
      await OrderDraft.clear();
    }
    if (f == null || !mounted) return;
    await _uploadPhoto(f.path);
  }

  Future<void> _uploadPhoto(String path) async {
    final r = await runAction(context, () => Api.I.upload('/requests/photos', path));
    if (r != null && mounted) setState(() => photos.add({'id': '${r['id']}', 'path': path}));
  }

  Future<void> _confirm() async {
    final est = selected!['estimate'];
    setState(() => busy = true);
    try {
      final r = await Api.I.post('/requests', {
        'location': location, 'vehicleId': vehicleId, 'category': category, 'answers': answers, 'serviceId': serviceId, if (destination != null) 'destination': destination,
        if (description.text.isNotEmpty) 'description': description.text, if (accessNotes.text.isNotEmpty) 'accessNotes': accessNotes.text,
        'dangerReported': danger, 'photoIds': photos.map((p) => p['id']).toList(), 'displayedEstimateMaxCents': est['maxCents'],
        if (providerId != null) 'providerId': providerId,
      });
      if (mounted) Navigator.pushReplacement(context, MaterialPageRoute(builder: (_) => RequestScreen(id: r['id'])));
    } on ApiException catch (e) {
      if (e.code == 'PRICE_CHANGED') {
        _snack(tr('L’estimation a été mise à jour : merci de la vérifier.'));
        await _loadOptions();
        await _loadProviders();
        setState(() => step = 5);
      } else if (e.code == 'PROVIDER_NOT_AVAILABLE') {
        _snack(tr('Ce dépanneur n’est plus disponible : choisissez-en un autre.'));
        await _loadProviders();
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
        0 => located && approximate == null,
        1 => vehicleId != null,
        2 => category != null,
        4 => selected != null && selected!['available'] == true && selected!['estimate'] != null,
        5 => chosen?['selectable'] == true,
        _ => true,
      };

  Future<void> _next() async {
    if (step == 3) await _loadOptions();
    if (step == 4) await _loadProviders();
    setState(() => step++);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text('${step + 1}/7 · ${tr(stepsFr[step])}')),
      body: Column(children: [
        LinearProgressIndicator(value: (step + 1) / stepsFr.length),
        Expanded(child: ListView(padding: const EdgeInsets.all(16), children: [
          if (danger) InfoBanner(tr('Mettez-vous en sécurité derrière les glissières, gilet et triangle si possible.'), color: Colors.red, icon: Icons.warning_amber),
          ..._stepBody(),
        ])),
        SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Row(children: [
              if (step > 0) ...[Expanded(child: BusyButton(tr('Retour'), outlined: true, onPressed: () async => setState(() => step--))), const SizedBox(width: 12)],
              Expanded(
                flex: 2,
                child: step < 6
                    ? BusyButton(tr('Continuer'), busy: busy, onPressed: canNext ? _next : null)
                    : BusyButton(chosen != null ? tr('Envoyer à {v}', {'v': chosen!['name']}) : tr('Confirmer ma demande'), busy: busy, onPressed: _confirm, color: Brand.coral),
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
          Row(children: [Expanded(child: Text(tr('Touchez la carte pour corriger la position.'), style: TextStyle(fontSize: 12, color: Colors.grey))), TextButton.icon(onPressed: _locate, icon: const Icon(Icons.my_location), label: const Text('GPS'))]),
          Row(children: [
            const CountryPicker(),
            const SizedBox(width: 8),
            Expanded(child: AddressSearch(label: tr('Adresse, ville, code postal, département…'), near: located ? pos : null, onPick: (p) {
              setState(() {
                pos = LatLng((p['lat'] as num).toDouble(), (p['lng'] as num).toDouble());
                located = true;
                approximate = isAdminArea(p) ? (p['main'] ?? p['label']) as String? : null;
                address = p['label'] ?? ''; city = p['city'] ?? ''; postalCode = p['postalCode'] ?? ''; countryCode = p['countryCode'] ?? CountryStore.I.code;
              });
            })),
          ]),
          if (approximate != null)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: InfoBanner(tr('« {approximate} » est trop large pour vous envoyer un dépanneur : saisissez l’adresse ou la ville exacte, utilisez le GPS, ou touchez la carte à l’emplacement du véhicule.', {'approximate': approximate}), icon: Icons.warning_amber_rounded),
            ),
          const SizedBox(height: 8),
          TextField(controller: TextEditingController(text: address), onChanged: (v) => address = v, decoration: InputDecoration(labelText: tr('Adresse ou repère'))),
          const SizedBox(height: 12),
          DropdownButtonFormField(isExpanded: true, value: locationType, decoration: InputDecoration(labelText: tr('Type d’emplacement')), items: [for (final e in locationTypes.entries) DropdownMenuItem(value: e.key, child: Text(e.value, overflow: TextOverflow.ellipsis))], onChanged: (v) => setState(() => locationType = v!)),
          if (locationType == 'HIGHWAY') Padding(padding: const EdgeInsets.only(top: 8), child: InfoBanner(countryCode == 'FR' ? tr('Sur autoroute, seuls les dépanneurs agréés interviennent, au tarif réglementé.') : tr('Sur autoroute, mettez-vous en sécurité derrière la glissière.'))),
          if (locationType == 'UNDERGROUND_PARKING') Padding(padding: EdgeInsets.only(top: 8), child: InfoBanner(tr('Parking souterrain : précisez le niveau et la hauteur maximale si affichée.'))),
          const SizedBox(height: 12),
          TextField(controller: complement, decoration: InputDecoration(labelText: tr('Complément (niveau, place, repère)'))),
          SwitchListTile(value: accessible, onChanged: (v) => setState(() => accessible = v), title: Text(tr('Véhicule accessible au dépanneur')), contentPadding: EdgeInsets.zero),
          SwitchListTile(value: danger, onChanged: (v) => setState(() => danger = v), title: Text(tr('Je suis dans une situation dangereuse'), style: TextStyle(color: Colors.red)), contentPadding: EdgeInsets.zero),
        ];
      case 1:
        return [
          for (final v in vehicles)
            RadioListTile<String>(value: v['id'], groupValue: vehicleId, onChanged: (x) => setState(() => vehicleId = x), title: Text('${v['brand']} ${v['model']}'), subtitle: Text('${vehicleTypes[v['type']]} · ${motorisations[v['motorisation']]} ${v['plate'] ?? ''}')),
          OutlinedButton.icon(
            icon: const Icon(Icons.add),
            label: Text(tr('Ajouter un véhicule')),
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
            crossAxisCount: 3, shrinkWrap: true, physics: const NeverScrollableScrollPhysics(), crossAxisSpacing: 8, mainAxisSpacing: 8, childAspectRatio: .85,
            children: [
              for (final c in categories)
                InkWell(
                  onTap: () => setState(() { category = c['code']; answers.clear(); }),
                  borderRadius: BorderRadius.circular(16),
                  child: Container(
                    decoration: BoxDecoration(borderRadius: BorderRadius.circular(16), border: Border.all(color: category == c['code'] ? Brand.teal : Colors.grey.shade300, width: category == c['code'] ? 2 : 1)),
                    padding: const EdgeInsets.all(8),
                    child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [Text(categoryIcons[c['code']] ?? '', style: const TextStyle(fontSize: 28)), Flexible(child: Text(trServer(c['label']), textAlign: TextAlign.center, maxLines: 3, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600)))]),
                  ),
                ),
            ],
          ),
          if (cat != null && (cat['questions'] as List).isNotEmpty)
            Section(title: tr('Pour orienter le dépanneur'), children: [
              for (final q in cat['questions'])
                Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(trServer(q['label'])),
                    Wrap(spacing: 6, children: [
                      for (final opt in q['type'] == 'boolean' ? [(tr('Oui'), true), (tr('Non'), false), (tr('Je ne sais pas'), null)] : [for (final c in q['choices']) (trServer(c), c)])
                        ChoiceChip(label: Text(opt.$1), selected: answers[q['id']] == opt.$2 && (opt.$2 != null || answers.containsKey(q['id'])), onSelected: (_) => setState(() => opt.$2 == null ? answers.remove(q['id']) : answers[q['id']] = opt.$2)),
                    ]),
                  ]),
                ),
            ]),
        ];
      case 3:
        return [
          TextField(controller: description, maxLines: 4, maxLength: 2000, decoration: InputDecoration(labelText: tr('Description (facultative)'), hintText: tr('Ex. : voyant batterie allumé, ne redémarre plus'))),
          TextField(controller: accessNotes, maxLines: 2, maxLength: 1000, decoration: InputDecoration(labelText: tr('Instructions d’accès (facultatif)'))),
          Text(tr('Photos ({length}/5)', {'length': photos.length})),
          const SizedBox(height: 8),
          Wrap(spacing: 8, runSpacing: 8, children: [
            for (final p in photos) Chip(label: Text(tr('Photo {v}', {'v': photos.indexOf(p) + 1})), onDeleted: () => setState(() => photos.remove(p))),
            if (photos.length < 5) ...[
              OutlinedButton.icon(onPressed: () => _addPhoto(ImageSource.camera), icon: const Icon(Icons.photo_camera), label: Text(tr('Prendre'))),
              OutlinedButton.icon(onPressed: () => _addPhoto(ImageSource.gallery), icon: const Icon(Icons.photo), label: Text(tr('Galerie'))),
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
                title: Row(children: [Expanded(child: Text(trServer(o['service']['name']), style: const TextStyle(fontWeight: FontWeight.w600))), if (o['estimate'] != null) Text(o['estimate']['regulated'] == true ? eur(o['estimate']['minCents'], o['estimate']['currency']) : '${eur(o['estimate']['minCents'], o['estimate']['currency'])}–${eur(o['estimate']['maxCents'], o['estimate']['currency'])}', style: const TextStyle(fontWeight: FontWeight.bold))]),
                subtitle: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  if (o['suggested'] == true) Text(tr('Recommandé'), style: TextStyle(color: Brand.coralDark, fontWeight: FontWeight.w700)),
                  if (o['available'] == true) Text(tr('{v} dépanneur(s) disponible(s){v2}', {'v': o['availableProviders'], 'v2': o['bestEtaSeconds'] != null ? tr(' · dès {v}', {'v': minutes(o['bestEtaSeconds'])}) : ''})),
                  if (o['available'] != true && (o['coveringProviders'] ?? 0) > 0) Text(tr('{v} dans le secteur, aucun disponible', {'v': o['coveringProviders']})),
                  if (o['needsDestination'] == true) Text(tr('Indiquez la destination pour obtenir l’estimation'), style: TextStyle(color: Colors.orange)),
                  if (o['available'] != true && o['needsDestination'] != true && (o['coveringProviders'] ?? 0) == 0) Text(tr('Aucun dépanneur dans le secteur')),
                ]),
              ),
            ),
          if (selected?['service']['requiresDestination'] == true)
            Section(title: tr('Destination du remorquage'), children: [
              SegmentedButton(segments: [ButtonSegment(value: 'GARAGE', label: Text(tr('Garage'))), ButtonSegment(value: 'HOME', label: Text(tr('Domicile'))), ButtonSegment(value: 'CUSTOM', label: Text(tr('Autre')))], selected: {destType}, onSelectionChanged: (s) => setState(() => destType = s.first)),
              const SizedBox(height: 8),
              AddressSearch(label: tr('Adresse de destination (garage, domicile…)'), near: pos, precise: true, onPick: (p) async {
                destination = {'type': destType, 'lat': p['lat'], 'lng': p['lng'], 'address': p['label']};
                await _loadOptions();
              }),
              if (destination != null) Text('→ ${destination!['address']} ${options?['route'] != null ? '(${km(options!['route']['distanceMeters'])})' : ''}'),
            ]),
          if (options != null && !list.any((o) => o['available'] == true)) InfoBanner(tr('Aucun professionnel disponible pour le moment. Réessayez dans quelques minutes ou contactez l’assistance.')),
        ];
      case 5:
        final est = Map<String, dynamic>.from(selected!['estimate']);
        return [
          Row(children: [
            Expanded(child: Text(tr('Choisissez votre dépanneur'), style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800))),
            TextButton.icon(onPressed: busy ? null : _loadProviders, icon: const Icon(Icons.refresh), label: Text(tr('Actualiser'))),
          ]),
          Text(tr('Les dépanneurs de votre secteur, leur disponibilité et leur prix approximatif.'), style: TextStyle(color: Colors.grey)),
          const SizedBox(height: 12),
          EstimateTicket(est),
          const SizedBox(height: 12),
          if (providers == null) const Center(child: CircularProgressIndicator()) else ProviderPicker(center: pos, currency: selected?['estimate']?['currency'], providers: providers!, selectedId: providerId, onSelect: (id) => setState(() => providerId = id)),
          if (providers != null && providers!.isNotEmpty && !providers!.any((p) => p['selectable'] == true))
            InfoBanner(tr('Aucun dépanneur de votre secteur n’est disponible pour le moment. Réessayez dans quelques minutes.')),
          const SizedBox(height: 8),
          Text(tr('Le dépanneur vous annonce son prix ferme en acceptant ; vous le réglez sur place, en espèces, sans frais de service.'), style: TextStyle(fontSize: 12, color: Colors.grey)),
        ];
      default:
        final v = vehicles.where((x) => x['id'] == vehicleId).firstOrNull;
        return [
          Section(title: tr('Récapitulatif'), children: [
            Text('📍 ${location['address']} (${locationTypes[locationType]})'),
            if (v != null) Text('🚗 ${v['brand']} ${v['model']}'),
            Text('${categoryIcons[category]} ${trServer(categories.where((c) => c['code'] == category).firstOrNull?['label'])}'),
            Text('🔧 ${trServer(selected!['service']['name'])}'),
            if (chosen != null) Text('🛻 ${chosen!['name']}${chosen!['company'] != null ? ' · ${chosen!['company']}' : ''}${chosen!['approxPriceCents'] != null ? ' · ${priceRange(chosen!, selected!['estimate']['currency'])}' : ''}'),
            if (destination != null) Text('🏁 ${destination!['address']}'),
            const Divider(),
            Text(selected!['estimate']['regulated'] == true ? tr('Tarif réglementé : {v}', {'v': eur(selected!['estimate']['minCents'], selected!['estimate']['currency'])}) : tr('Estimation : {v} – {v2}', {'v': eur(selected!['estimate']['minCents'], selected!['estimate']['currency']), 'v2': eur(selected!['estimate']['maxCents'], selected!['estimate']['currency'])}), style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
            Text(tr('Réglé en espèces au dépanneur · 0 € de frais de service')),
          ]),
          Text(tr('Si le dépanneur choisi ne peut pas accepter, vous pourrez en choisir un autre. Annulation gratuite. Le dépanneur qui accepte vous annonce son prix ferme avant de partir. En confirmant, vous acceptez les CGU.'), style: TextStyle(fontSize: 12, color: Colors.grey)),
        ];
    }
  }
}
