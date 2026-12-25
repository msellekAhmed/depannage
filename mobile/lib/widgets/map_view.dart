import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';

import '../core/config.dart';
import '../core/theme.dart';

class MapPin {
  final LatLng point;
  final String emoji;
  final Color color;
  final double size;
  final Color ring;
  final VoidCallback? onTap;
  const MapPin(this.point, this.emoji, this.color, {this.size = 40, this.ring = Colors.white, this.onTap});
}

class MapCircle {
  final LatLng center;
  final double radiusKm;
  final Color color;
  const MapCircle(this.center, this.radiusKm, this.color);
}

/// Carte (tuiles configurables : OSM, Mapbox…). `onTap` permet la correction manuelle de la position (REG-042).
class MapView extends StatefulWidget {
  final LatLng center;
  final double zoom;
  final List<MapPin> pins;
  final List<LatLng>? line;
  /// Trajet parcouru (trait plein) ; `line` est alors tracée en pointillés
  final List<LatLng>? trail;
  final void Function(LatLng)? onTap;
  final double height;
  final List<MapCircle> circles;
  /// Cadre la carte pour afficher tous ces points
  final List<LatLng>? fit;
  const MapView({super.key, required this.center, this.zoom = 15, this.pins = const [], this.line, this.trail, this.onTap, this.height = 260, this.circles = const [], this.fit});
  @override
  State<MapView> createState() => _MapViewState();
}

class _MapViewState extends State<MapView> {
  final _ctl = MapController();
  bool _ready = false;
  @override
  void didUpdateWidget(MapView old) {
    super.didUpdateWidget(old);
    if (_ready && old.center != widget.center) _ctl.move(widget.center, _ctl.camera.zoom);
  }

  @override
  Widget build(BuildContext context) => SizedBox(
        height: widget.height,
        child: ClipRRect(
          borderRadius: BorderRadius.circular(16),
          child: FlutterMap(
            mapController: _ctl,
            options: MapOptions(
              initialCenter: widget.center,
              initialZoom: widget.zoom,
              initialCameraFit: widget.fit != null && widget.fit!.length > 1 ? CameraFit.coordinates(coordinates: widget.fit!, padding: const EdgeInsets.all(40), maxZoom: 14) : null,
              onMapReady: () => _ready = true,
              onTap: widget.onTap == null ? null : (_, p) => widget.onTap!(p),
            ),
            children: [
              TileLayer(
                urlTemplate: AppConfig.tilesUrl,
                subdomains: AppConfig.tilesUrl.contains('{s}') ? const ['a', 'b', 'c', 'd'] : const [],
                // Tuiles haute densité seulement si le fournisseur les sert ({r}) : sinon 4 fois plus de requêtes
                retinaMode: AppConfig.tilesUrl.contains('{r}') && RetinaMode.isHighDensity(context),
                userAgentPackageName: 'com.towzly.app',
              ),
              if (widget.trail != null && widget.trail!.length > 1) PolylineLayer(polylines: [Polyline(points: widget.trail!, color: Brand.teal.withValues(alpha: .8), strokeWidth: 5)]),
              if (widget.line != null && widget.line!.length > 1)
                PolylineLayer(polylines: [
                  Polyline(
                    points: widget.line!,
                    color: Brand.teal,
                    strokeWidth: widget.trail != null ? 3 : 4,
                    pattern: widget.trail != null ? StrokePattern.dashed(segments: const [8, 8]) : const StrokePattern.solid(),
                  ),
                ]),
              if (widget.circles.isNotEmpty)
                CircleLayer(circles: [
                  for (final c in widget.circles)
                    CircleMarker(point: c.center, radius: c.radiusKm * 1000, useRadiusInMeter: true, color: c.color.withValues(alpha: .08), borderColor: c.color, borderStrokeWidth: 1.5),
                ]),
              MarkerLayer(markers: [
                for (final p in widget.pins)
                  Marker(
                    point: p.point,
                    width: p.size,
                    height: p.size,
                    alignment: Alignment.topCenter,
                    child: GestureDetector(
                      onTap: p.onTap,
                      child: Container(
                        decoration: BoxDecoration(color: p.color, shape: BoxShape.circle, border: Border.all(color: p.ring, width: p.ring == Colors.white ? 2 : 3), boxShadow: const [BoxShadow(blurRadius: 4, color: Colors.black26)]),
                        alignment: Alignment.center,
                        child: Text(p.emoji, style: TextStyle(fontSize: p.size * .45)),
                      ),
                    ),
                  ),
              ]),
              // Mention obligatoire du fournisseur de carte : une seule, compacte, qui passe à la ligne sur petit écran.
              Align(
                alignment: Alignment.bottomRight,
                child: Container(
                  margin: const EdgeInsets.all(3),
                  padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
                  decoration: BoxDecoration(color: Colors.white70, borderRadius: BorderRadius.circular(4)),
                  child: Text(AppConfig.tilesAttribution, style: const TextStyle(fontSize: 10, color: Colors.black87), textScaler: MediaQuery.textScalerOf(context).clamp(maxScaleFactor: 1.2)),
                ),
              ),
            ],
          ),
        ),
      );
}
