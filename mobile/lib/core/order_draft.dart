import 'dart:convert';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Demande de dépannage en cours, enregistrée juste avant d'ouvrir l'appareil photo ou la galerie.
///
/// Sur Android, le système peut fermer l'application pendant la prise de photo pour libérer de la mémoire : au retour,
/// l'application redémarre à l'accueil. Grâce à ce brouillon, on rouvre la demande là où elle en était, avec la photo prise.
class OrderDraft {
  static const _key = 'order-draft';
  static const maxAge = Duration(hours: 2);
  static FlutterSecureStorage storage = const FlutterSecureStorage();

  static Future<void> save(String userId, Map<String, dynamic> data) async {
    try {
      await storage.write(key: _key, value: jsonEncode({'userId': userId, 'savedAt': DateTime.now().toIso8601String(), 'data': data}));
    } catch (_) {
      // Trousseau indisponible : pas de reprise possible, la prise de photo fonctionne quand même.
    }
  }

  /// Brouillon de cet utilisateur, s'il est récent ; sinon null (et le brouillon périmé est effacé).
  static Future<Map<String, dynamic>?> load(String userId) async {
    try {
      final raw = await storage.read(key: _key);
      if (raw == null) return null;
      final d = jsonDecode(raw) as Map<String, dynamic>;
      final savedAt = DateTime.tryParse(d['savedAt'] ?? '');
      if (d['userId'] != userId || savedAt == null || DateTime.now().difference(savedAt) > maxAge) {
        await clear();
        return null;
      }
      return Map<String, dynamic>.from(d['data'] as Map);
    } catch (_) {
      return null;
    }
  }

  static Future<void> clear() async {
    try {
      await storage.delete(key: _key);
    } catch (_) {}
  }
}
