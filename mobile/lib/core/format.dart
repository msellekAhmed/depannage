import 'package:intl/intl.dart';

/// Fourchette de prix d'un dépanneur (« 85 € – 100 € »), prix unique si tarif réglementé.
String priceRange(Map p, [String? currency]) {
  final min = p['approxMinCents'] ?? p['approxPriceCents'];
  final max = p['approxMaxCents'] ?? p['approxPriceCents'];
  if (min == null || max == null) return '';
  return min == max ? eur(min, currency) : '${eur(min, currency)} – ${eur(max, currency)}';
}

/// Montant (centimes / unités mineures) dans la devise indiquée, euro par défaut.
String eur(num? cents, [String? currency]) {
  if (cents == null) return '—';
  final whole = cents % 100 == 0;
  final f = NumberFormat.simpleCurrency(locale: 'fr_FR', name: currency ?? 'EUR', decimalDigits: whole ? 0 : 2).format(cents / 100);
  // Dirham marocain : « 380 DH », comme au Maroc
  return currency == 'MAD' ? f.replaceAll(RegExp(r'(dh|MAD)$'), 'DH') : f;
}
String dateTime(String? iso) => iso == null ? '—' : DateFormat('dd/MM/yyyy HH:mm', 'fr_FR').format(DateTime.parse(iso).toLocal());
String minutes(num? s) {
  if (s == null) return '—';
  final m = (s / 60).round().clamp(1, 99999);
  return m < 60 ? '$m min' : '${m ~/ 60} h ${(m % 60).toString().padLeft(2, '0')}';
}
String km(num? m) => m == null ? '—' : '${(m / 1000).toStringAsFixed(1).replaceAll('.', ',')} km';
