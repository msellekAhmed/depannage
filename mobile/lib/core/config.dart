/// Configuration injectée à la compilation :
/// flutter run --dart-define=API_URL=https://api.example.fr
class AppConfig {
  /// 10.0.2.2 = machine hôte vue depuis l'émulateur Android.
  static const apiUrl = String.fromEnvironment('API_URL', defaultValue: 'http://10.0.2.2:4000');
  /// Fond de carte (raster). Par défaut CARTO Voyager (style clair et moderne) ; en production, préférer un
  /// fournisseur sous contrat (MapTiler, Stadia…) via --dart-define=MAP_TILES_URL=...
  static const tilesUrl = String.fromEnvironment('MAP_TILES_URL', defaultValue: 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png');
  /// Site web (administration, compte) : WEB_URL, sinon déduit de l'API (https://api.towzly.com → https://towzly.com).
  static String get webUrl {
    const w = String.fromEnvironment('WEB_URL');
    return w.isNotEmpty ? w : apiUrl.replaceFirst('://api.', '://');
  }
  /// Version affichée (accueil, menus) : injectée par deploy/build-android.sh, ex. « 1.0.0 (22) ».
  static const appVersion = String.fromEnvironment('APP_VERSION', defaultValue: 'développement');
  static const tilesAttribution = String.fromEnvironment('MAP_ATTRIBUTION', defaultValue: '© CARTO © OpenStreetMap');
}
