/// Configuration injectée à la compilation :
/// flutter run --dart-define=API_URL=https://api.example.fr
class AppConfig {
  /// 10.0.2.2 = machine hôte vue depuis l'émulateur Android.
  static const apiUrl = String.fromEnvironment('API_URL', defaultValue: 'http://10.0.2.2:4000');
  /// Fond de carte (raster). Par défaut les tuiles officielles d'OpenStreetMap : gratuites et sans clé, avec mention
  /// obligatoire et usage raisonnable (cache activé). Pour un fort trafic, passer à un fournisseur sous contrat
  /// (MapTiler, Stadia…) via --dart-define=MAP_TILES_URL=... et MAP_ATTRIBUTION=...
  static const tilesUrl = String.fromEnvironment('MAP_TILES_URL', defaultValue: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png');
  /// Site web (administration, compte) : WEB_URL, sinon déduit de l'API (https://api.towzly.com → https://towzly.com).
  static String get webUrl {
    const w = String.fromEnvironment('WEB_URL');
    return w.isNotEmpty ? w : apiUrl.replaceFirst('://api.', '://');
  }
  /// Version affichée (accueil, menus) : injectée par deploy/build-android.sh, ex. « 1.0.0 (22) ».
  static const appVersion = String.fromEnvironment('APP_VERSION', defaultValue: 'développement');
  static const tilesAttribution = String.fromEnvironment('MAP_ATTRIBUTION', defaultValue: '© les contributeurs OpenStreetMap');
}
