import 'package:intl/intl.dart';

final _eur = NumberFormat.currency(locale: 'fr_FR', symbol: '€');
String eur(num? cents) => cents == null ? '—' : _eur.format(cents / 100);
String dateTime(String? iso) => iso == null ? '—' : DateFormat('dd/MM/yyyy HH:mm', 'fr_FR').format(DateTime.parse(iso).toLocal());
String minutes(num? s) => s == null ? '—' : '${(s / 60).round().clamp(1, 9999)} min';
String km(num? m) => m == null ? '—' : '${(m / 1000).toStringAsFixed(1).replaceAll('.', ',')} km';
