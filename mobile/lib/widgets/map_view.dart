import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';

import '../core/config.dart';
import '../core/theme.dart';

class MapPin {
  final LatLng point;
  final String emoji;
  final Color color;
  const MapPin(this.point, this.emoji, this.color);
}

/// Carte (tuiles configurables : OSM, Mapbox…). `onTap` permet la correction manuelle de la position (REG-042).
class MapView extends StatefulWidget {
  final LatLng center;
  final double zoom;
  final List<MapPin> pins;
  final List<LatLng>? line;
  final void Function(LatLng)? onTap;
  final double height;
  const MapView({super.key, required this.center, this.zoom = 15, this.pins = const [], this.line, this.onTap, this.height = 260});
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
            options: MapOptions(initialCenter: widget.center, initialZoom: widget.zoom, onMapReady: () => _ready = true, onTap: widget.onTap == null ? null : (_, p) => widget.onTap!(p)),
            children: [
              TileLayer(urlTemplate: AppConfig.tilesUrl, userAgentPackageName: 'fr.depannageexpress.mobile'),
              if (widget.line != null && widget.line!.length > 1) PolylineLayer(polylines: [Polyline(points: widget.line!, color: Brand.teal, strokeWidth: 4)]),
              MarkerLayer(markers: [
                for (final p in widget.pins)
                  Marker(
                    point: p.point,
                    width: 40,
                    height: 40,
                    alignment: Alignment.topCenter,
                    child: Container(
                      decoration: BoxDecoration(color: p.color, shape: BoxShape.circle, border: Border.all(color: Colors.white, width: 2), boxShadow: const [BoxShadow(blurRadius: 4, color: Colors.black26)]),
                      alignment: Alignment.center,
                      child: Text(p.emoji, style: const TextStyle(fontSize: 18)),
                    ),
                  ),
              ]),
              const SimpleAttributionWidget(source: Text('OpenStreetMap')),
            ],
          ),
        ),
      );
}
