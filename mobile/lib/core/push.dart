import 'dart:async';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';

import 'api.dart';

/// Notifications push (Firebase Cloud Messaging) : nouvelle mission pour le dépanneur, prix annoncé,
/// dépanneur en route, messages… même application fermée. Le serveur envoie, l'application :
///  - demande l'autorisation (obligatoire depuis Android 13) ;
///  - transmet le jeton du téléphone au compte connecté (et à chaque renouvellement) ;
///  - l'invalide à la déconnexion, pour que le compte suivant sur ce téléphone ne reçoive pas les notifications du précédent.
/// Sans Firebase (version navigateur, tests) : tout est sans effet.
class Push {
  Push._();
  static final Push I = Push._();

  bool _ready = false;
  String? _sentFor;
  StreamSubscription<String>? _refresh;

  /// Notifications autorisées sur ce téléphone (null : inconnu ou sans Firebase).
  final ValueNotifier<bool?> allowed = ValueNotifier(null);

  Future<void> init() async {
    if (kIsWeb || _ready) return;
    try {
      await Firebase.initializeApp();
      _ready = true;
      _refresh = FirebaseMessaging.instance.onTokenRefresh.listen((t) => _send(t, force: true).catchError((_) {}));
    } catch (e) {
      debugPrint('Notifications push indisponibles : $e');
    }
  }

  /// Après connexion (ou au démarrage avec une session) : autorisation puis enregistrement du téléphone.
  Future<void> register() async {
    final user = Api.I.user;
    if (!_ready || user == null) return;
    try {
      final s = await FirebaseMessaging.instance.requestPermission();
      allowed.value = s.authorizationStatus == AuthorizationStatus.authorized || s.authorizationStatus == AuthorizationStatus.provisional;
      final token = await FirebaseMessaging.instance.getToken();
      if (token != null) await _send(token);
    } catch (e) {
      debugPrint('Enregistrement des notifications impossible : $e');
    }
  }

  Future<void> _send(String token, {bool force = false}) async {
    final user = Api.I.user;
    if (user == null) return;
    final key = '${user.id}:$token';
    if (!force && _sentFor == key) return;
    await Api.I.post('/auth/push-tokens', {'token': token, 'platform': defaultTargetPlatform == TargetPlatform.iOS ? 'ios' : 'android'});
    _sentFor = key;
  }

  /// Avant la déconnexion : le jeton est supprimé (le serveur l'oublie au prochain envoi), un nouveau sera créé à la connexion suivante.
  Future<void> unregister() async {
    if (!_ready) return;
    _sentFor = null;
    try {
      await FirebaseMessaging.instance.deleteToken().timeout(const Duration(seconds: 5));
    } catch (_) {}
  }

  /// Réévalue l'autorisation (retour des réglages du téléphone).
  Future<void> refreshAllowed() async {
    if (!_ready) return;
    try {
      final s = await FirebaseMessaging.instance.getNotificationSettings();
      allowed.value = s.authorizationStatus == AuthorizationStatus.authorized || s.authorizationStatus == AuthorizationStatus.provisional;
    } catch (_) {}
  }

  @visibleForTesting
  void dispose() => _refresh?.cancel();
}
