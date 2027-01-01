import 'package:intl/intl.dart';

import 'i18n.dart';

/// Arabe : chiffres latins et virgule décimale, comme au Maghreb
String get _locale => Lang.en ? 'en_GB' : 'fr_FR';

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
  // Dirham marocain : « 380 DH », comme au Maroc (quelle que soit la langue)
  if (currency == 'MAD') return '${NumberFormat.decimalPatternDigits(locale: _locale, decimalDigits: whole ? 0 : 2).format(cents / 100)}\u00a0DH';
  return NumberFormat.simpleCurrency(locale: _locale, name: currency ?? 'EUR', decimalDigits: whole ? 0 : 2).format(cents / 100);
}
String dateTime(String? iso) => iso == null ? '—' : DateFormat('dd/MM/yyyy HH:mm', _locale).format(DateTime.parse(iso).toLocal());
String minutes(num? s) {
  if (s == null) return '—';
  final m = (s / 60).round().clamp(1, 99999);
  if (Lang.ar) return m < 60 ? '$m د' : '${m ~/ 60} س ${(m % 60).toString().padLeft(2, '0')} د';
  return m < 60 ? '$m min' : '${m ~/ 60} h ${(m % 60).toString().padLeft(2, '0')}';
}
String km(num? m) => m == null ? '—' : '${Lang.en ? (m / 1000).toStringAsFixed(1) : (m / 1000).toStringAsFixed(1).replaceAll('.', ',')} ${Lang.ar ? 'كم' : 'km'}';
