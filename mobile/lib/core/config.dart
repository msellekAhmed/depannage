/// Configuration injectée à la compilation :
/// flutter run --dart-define=API_URL=https://api.example.fr --dart-define=STRIPE_PUBLISHABLE_KEY=pk_live_...
class AppConfig {
  /// 10.0.2.2 = machine hôte vue depuis l'émulateur Android.
  static const apiUrl = String.fromEnvironment('API_URL', defaultValue: 'http://10.0.2.2:4000');
  static const stripeKey = String.fromEnvironment('STRIPE_PUBLISHABLE_KEY');
  static const tilesUrl = String.fromEnvironment('MAP_TILES_URL', defaultValue: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png');
}
