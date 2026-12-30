import 'package:flutter/material.dart';
import 'package:latlong2/latlong.dart';

import '../core/format.dart';
import '../core/theme.dart';
import 'map_view.dart';
import '../core/i18n.dart';

const _statusUiFr = {
  'AVAILABLE': ('Disponible', Color(0xFF10B981)),
  'BUSY': ('En mission', Color(0xFFF59E0B)),
  'UNSUITABLE': ('Non disponible pour ce service', Color(0xFF94A3B8)),
  'OFFLINE': ('Hors ligne', Color(0xFFA8A29E)),
};
const _unsuitableWhyFr = {'VEHICLE': 'en ligne, mais son véhicule n’est pas équipé pour ce service', 'DOCUMENTS': 'en ligne, mais pas encore habilité pour ce service'};
const _basisFr = {'REGULATED': 'tarif réglementé', 'REFERENCE': 'prix de référence', 'HISTORY': 'selon ses tarifs habituels'};

/// Carte + liste des dépanneurs dont la zone couvre le lieu : disponibilité, distance, prix approximatif.
/// Le client choisit lui-même son dépanneur.
class ProviderPicker extends StatelessWidget {
  final LatLng center;
  final List<Map<String, dynamic>> providers;
  final String? selectedId;
  final void Function(String) onSelect;
  final String? currency;
  const ProviderPicker({super.key, required this.center, required this.providers, required this.selectedId, required this.onSelect, this.currency});

  @override
  Widget build(BuildContext context) {
    if (providers.isEmpty) {
      return Card(child: Padding(padding: EdgeInsets.all(20), child: Text(tr('Aucun dépanneur ne couvre encore ce secteur pour cette prestation. Essayez une autre prestation ou contactez l’assistance.'), textAlign: TextAlign.center)));
    }
    final shown = providers.take(25).toList();
    final selected = shown.where((p) => p['id'] == selectedId).firstOrNull;
    LatLng posOf(Map<String, dynamic> p) => LatLng((p['position']['lat'] as num).toDouble(), (p['position']['lng'] as num).toDouble());
    final fit = [center, ...shown.where((p) => p['status'] == 'AVAILABLE').take(8).map(posOf)];
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      MapView(
        center: center,
        zoom: 12,
        height: 280,
        fit: fit.length > 1 ? fit : null,
        pins: [
          MapPin(center, '🚗', Brand.coral),
          for (final p in shown)
            MapPin(
              posOf(p),
              '🛻',
              p['alreadyContacted'] == true ? const Color(0xFFA8A29E) : (_statusUiFr[p['status']]?.$2 ?? Colors.grey),
              size: p['id'] == selectedId ? 50 : 38,
              ring: p['id'] == selectedId ? Brand.coral : Colors.white,
              onTap: p['selectable'] == true ? () => onSelect(p['id']) : null,
            ),
        ],
        circles: selected == null
            ? const []
            : [MapCircle(LatLng((selected['area']['centerLat'] as num).toDouble(), (selected['area']['centerLng'] as num).toDouble()), (selected['area']['radiusKm'] as num).toDouble(), Brand.coral)],
      ),
      const SizedBox(height: 8),
      Wrap(spacing: 12, children: [
        for (final s in _statusUiFr.values)
          Row(mainAxisSize: MainAxisSize.min, children: [Container(width: 10, height: 10, decoration: BoxDecoration(color: s.$2, shape: BoxShape.circle)), const SizedBox(width: 4), Text(tr(s.$1), style: const TextStyle(fontSize: 12))]),
      ]),
      const SizedBox(height: 8),
      for (final p in shown) _ProviderTile(p: p, currency: currency, selected: p['id'] == selectedId, onTap: p['selectable'] == true ? () => onSelect(p['id']) : null),
    ]);
  }
}

class _ProviderTile extends StatelessWidget {
  final Map<String, dynamic> p;
  final bool selected;
  final VoidCallback? onTap;
  final String? currency;
  const _ProviderTile({required this.p, required this.selected, this.onTap, this.currency});
  @override
  Widget build(BuildContext context) {
    final ui0 = _statusUiFr[p['status']] ?? ('—', Colors.grey);
    final ui = (tr(ui0.$1), ui0.$2);
    final contacted = p['alreadyContacted'] == true;
    final rating = (p['ratingCount'] as num? ?? 0) > 0 ? tr('★ {v} ({v2} avis)', {'v': (p['ratingAvg'] as num).toStringAsFixed(1), 'v2': p['ratingCount']}) : tr('Nouveau');
    final base = p['status'] == 'AVAILABLE' && p['etaSeconds'] != null ? tr('{v} · arrivée ~{v2}', {'v': km(p['distanceMeters']), 'v2': minutes(p['etaSeconds'])}) : p['status'] == 'UNSUITABLE' ? tr(_unsuitableWhyFr[p['unsuitableReason']] ?? _unsuitableWhyFr['VEHICLE']!) : tr('zone : {v}', {'v': p['area']['name']});
    // Couvert grâce à sa position en direct (et non une zone d'intervention)
    final where = p['coverage'] == 'LIVE' ? tr('📡 à proximité · {base}', {'base': base}) : base;
    return Opacity(
      opacity: onTap == null ? .55 : 1,
      child: Card(
        color: selected ? const Color(0xFFFFF2EE) : Colors.white,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18), side: BorderSide(color: selected ? Brand.coral : Brand.sandLine, width: selected ? 2 : 1)),
        child: InkWell(
          borderRadius: BorderRadius.circular(18),
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.all(12),
            child: Row(children: [
              CircleAvatar(backgroundColor: ui.$2.withValues(alpha: .15), child: const Text('🛻')),
              const SizedBox(width: 10),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Wrap(spacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
                    Text(p['name'], style: const TextStyle(fontWeight: FontWeight.w700)),
                    if (p['company'] != null) Text(p['company'], style: const TextStyle(fontSize: 12, color: Colors.grey)),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                      decoration: BoxDecoration(color: (contacted ? Colors.grey : ui.$2).withValues(alpha: .15), borderRadius: BorderRadius.circular(6)),
                      child: Text((contacted ? tr('Déjà sollicité') : ui.$1).toUpperCase(), style: TextStyle(fontSize: 10, fontWeight: FontWeight.w800, color: contacted ? Colors.grey.shade700 : ui.$2)),
                    ),
                  ]),
                  const SizedBox(height: 2),
                  Text('$rating · $where', style: const TextStyle(fontSize: 12, color: Colors.grey)),
                ]),
              ),
              if (p['approxPriceCents'] != null)
                Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
                  Text(priceRange(p, currency), key: const Key('provider-price'), style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 15, color: Brand.teal)),
                  Text(tr(_basisFr[p['priceBasis']] ?? ''), style: const TextStyle(fontSize: 10, color: Colors.grey)),
                ]),
            ]),
          ),
        ),
      ),
    );
  }
}
