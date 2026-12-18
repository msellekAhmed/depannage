import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:latlong2/latlong.dart';

import 'api.dart';

/// Centre de carte par défaut et exemple de numéro mobile, par pays.
const countryHints = <String, (LatLng, String)>{
  'FR': (LatLng(48.8566, 2.3522), '06 12 34 56 78'), 'BE': (LatLng(50.8503, 4.3517), '0470 12 34 56'),
  'LU': (LatLng(49.6116, 6.1319), '621 123 456'), 'CH': (LatLng(46.948, 7.4474), '079 123 45 67'),
  'MC': (LatLng(43.7384, 7.4246), '06 12 34 56 78'), 'DE': (LatLng(52.52, 13.405), '0151 23456789'),
  'NL': (LatLng(52.3676, 4.9041), '06 12345678'), 'AT': (LatLng(48.2082, 16.3738), '0664 1234567'),
  'ES': (LatLng(40.4168, -3.7038), '612 34 56 78'), 'PT': (LatLng(38.7223, -9.1393), '912 345 678'),
  'IT': (LatLng(41.9028, 12.4964), '312 345 6789'), 'IE': (LatLng(53.3498, -6.2603), '085 123 4567'),
  'GB': (LatLng(51.5074, -0.1278), '07400 123456'), 'PL': (LatLng(52.2297, 21.0122), '512 345 678'),
  'MA': (LatLng(33.5731, -7.5898), '06 12 34 56 78'), 'DZ': (LatLng(36.7538, 3.0588), '0550 12 34 56'),
  'TN': (LatLng(36.8065, 10.1815), '20 123 456'),
};

/// Numéros d'urgence (112 dans toute l'Europe).
String emergencyNumber(String code) =>
    const {'MA': '15 (protection civile) ou 19 (police)', 'DZ': '14 (protection civile) ou 17 (police)', 'TN': '198 (protection civile) ou 197 (police)'}[code] ?? '112';

/// Drapeau emoji à partir du code ISO.
String flag(String code) => String.fromCharCodes(code.toUpperCase().codeUnits.map((c) => 0x1F1A5 + c));

/// Pays choisi (adresses, indicatif, devise) — persistant, envoyé à l'API (en-tête X-Country).
class CountryStore extends ChangeNotifier {
  CountryStore._();
  static final CountryStore I = CountryStore._();
  final _storage = const FlutterSecureStorage();

  String code = 'FR';
  List<Map<String, dynamic>> countries = [];

  Map<String, dynamic>? get current => countries.where((c) => c['code'] == code).firstOrNull;
  LatLng get center => (countryHints[code] ?? countryHints['FR']!).$1;
  String get phoneHint => (countryHints[code] ?? countryHints['FR']!).$2;

  Future<void> init() async {
    final saved = await _storage.read(key: 'country');
    final device = PlatformDispatcher.instance.locale.countryCode?.toUpperCase();
    code = saved ?? (device != null && countryHints.containsKey(device) ? device : 'FR');
    Api.I.country = code;
    load();
  }

  Future<void> load() async {
    try {
      countries = List<Map<String, dynamic>>.from(await Api.I.get('/geo/countries'));
      notifyListeners();
    } catch (_) {}
  }

  Future<void> set(String c) async {
    if (c == code) return;
    code = c;
    Api.I.country = c;
    await _storage.write(key: 'country', value: c);
    notifyListeners();
  }
}
