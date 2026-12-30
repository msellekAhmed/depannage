import 'dart:async';

import 'package:flutter/material.dart';
import 'package:latlong2/latlong.dart';

import '../core/api.dart';
import '../core/country.dart';
import '../core/theme.dart';
import '../core/i18n.dart';

/// Région ou département (trop large pour situer un véhicule, utile pour une zone d'intervention).
bool isAdminArea(Map<String, dynamic> place) => place['kind'] == 'region' || place['kind'] == 'department';

const _kindIcon = {'address': Icons.place_outlined, 'street': Icons.add_road, 'city': Icons.location_city, 'postcode': Icons.local_post_office_outlined, 'poi': Icons.star_outline, 'region': Icons.map_outlined, 'department': Icons.map_outlined};

/// Recherche d'adresse avec autocomplétion (adresse, rue, ville, code postal, département ou région) dans le pays choisi.
class AddressSearch extends StatefulWidget {
  final void Function(Map<String, dynamic>) onPick;
  final String label;
  final LatLng? near;
  /// Lieu précis attendu (ex. destination de remorquage) : régions et départements exclus
  final bool precise;
  const AddressSearch({super.key, required this.onPick, this.label = 'Adresse, ville ou code postal', this.near, this.precise = false});
  @override
  State<AddressSearch> createState() => _AddressSearchState();
}

class _AddressSearchState extends State<AddressSearch> {
  List<Map<String, dynamic>> results = [];
  bool loading = false, searched = false;
  Timer? _t;
  int _seq = 0;
  String? _picked;
  final ctl = TextEditingController();

  @override
  void dispose() {
    _t?.cancel();
    ctl.dispose();
    super.dispose();
  }

  void _search(String q) {
    _t?.cancel();
    final query = q.trim();
    if (query.length < 2 || query == _picked) {
      setState(() { results = []; loading = false; searched = false; });
      return;
    }
    setState(() => loading = true);
    _t = Timer(const Duration(milliseconds: 250), () async {
      final seq = ++_seq;
      try {
        final r = await Api.I.get('/geo/search', query: {
          'q': query, 'country': CountryStore.I.code,
          if (widget.near != null) 'lat': widget.near!.latitude.toStringAsFixed(3),
          if (widget.near != null) 'lng': widget.near!.longitude.toStringAsFixed(3),
        });
        final list = List<Map<String, dynamic>>.from(r).where((x) => !widget.precise || !isAdminArea(x)).toList();
        if (mounted && seq == _seq) setState(() { results = list; searched = true; });
      } catch (_) {
        if (mounted && seq == _seq) setState(() => results = []);
      } finally {
        if (mounted && seq == _seq) setState(() => loading = false);
      }
    });
  }

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        TextField(
          controller: ctl,
          textInputAction: TextInputAction.search,
          decoration: InputDecoration(
            labelText: tr(widget.label),
            prefixIcon: const Icon(Icons.search),
            suffixIcon: loading ? const Padding(padding: EdgeInsets.all(14), child: SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2))) : null,
          ),
          onChanged: (q) { _picked = null; _search(q); },
        ),
        if (results.isNotEmpty)
          Card(
            margin: const EdgeInsets.only(top: 4),
            child: Column(children: [
              for (final r in results)
                ListTile(
                  dense: true,
                  leading: Icon(_kindIcon[r['kind']] ?? Icons.place_outlined, color: Brand.teal),
                  title: Text(r['main'] ?? r['label'], maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600)),
                  subtitle: r['secondary'] != null ? Text(r['secondary'], maxLines: 1, overflow: TextOverflow.ellipsis) : null,
                  onTap: () {
                    _picked = r['label'];
                    ctl.text = r['label'];
                    FocusScope.of(context).unfocus();
                    setState(() { results = []; searched = false; });
                    widget.onPick(r);
                  },
                ),
            ]),
          )
        else if (searched && !loading)
          Padding(
            padding: const EdgeInsets.only(top: 6),
            child: Text(tr('Aucun résultat{v}. Vérifiez le pays ou touchez la carte.', {'v': CountryStore.I.current != null ? ' (${trServer(CountryStore.I.current!['name'])})' : ''}), style: const TextStyle(fontSize: 12, color: Colors.grey)),
          ),
      ]);
}

/// Choix du pays (drapeau) : adresses, indicatif téléphonique, devise.
class CountryPicker extends StatelessWidget {
  /// Affiche le nom du pays (formulaires) plutôt que son code
  final bool showName;
  const CountryPicker({super.key, this.showName = false});
  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: CountryStore.I,
        builder: (context, _) {
          final s = CountryStore.I;
          final list = s.countries.isNotEmpty ? s.countries : [{'code': s.code, 'name': s.code}];
          return PopupMenuButton<String>(
            tooltip: tr('Pays'),
            initialValue: s.code,
            onSelected: s.set,
            itemBuilder: (_) => [for (final c in list) PopupMenuItem(value: c['code'] as String, child: Text('${flag(c['code'])}  ${trServer(c['name'])}'))],
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 14),
              decoration: BoxDecoration(border: Border.all(color: Brand.mintLine), borderRadius: BorderRadius.circular(14), color: Colors.white),
              child: Text('${flag(s.code)} ${showName ? trServer(s.current?['name'] ?? s.code) : s.code} ▾', style: const TextStyle(fontWeight: FontWeight.w600)),
            ),
          );
        },
      );
}
