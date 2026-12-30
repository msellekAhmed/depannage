import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import 'config.dart';
import 'push.dart';
import 'i18n.dart';

class ApiException implements Exception {
  final int status;
  final String code;
  final String message;
  final dynamic details;
  ApiException(this.status, this.code, this.message, [this.details]);
  @override
  String toString() => message;
}

class SessionUser {
  final String id, firstName, lastName;
  final List<String> roles;
  final bool isGuest;
  final String? providerId, companyId, companyRole;
  SessionUser.fromJson(Map<String, dynamic> j)
      : id = j['id'],
        firstName = j['firstName'] ?? '',
        lastName = j['lastName'] ?? '',
        roles = List<String>.from(j['roles'] ?? const []),
        isGuest = j['isGuest'] ?? false,
        providerId = j['providerId'],
        companyId = j['companyId'],
        companyRole = j['companyRole'];
  bool has(String r) => roles.contains(r);
}

/// Client HTTP : jeton Bearer, renouvellement transparent (rotation du refresh token), erreurs normalisées.
/// Les jetons sont stockés dans le trousseau (Keychain / Keystore).
class Api extends ChangeNotifier {
  Api._();
  static final Api I = Api._();

  final _storage = const FlutterSecureStorage();
  final dio = Dio(BaseOptions(baseUrl: AppConfig.apiUrl, connectTimeout: const Duration(seconds: 15), receiveTimeout: const Duration(seconds: 30)));
  String? accessToken;
  /// Pays choisi (numéros nationaux, recherche d'adresses)
  String country = 'FR';
  String? _refreshToken;
  SessionUser? user;
  Future<bool>? _refreshing;

  Future<void> init() async {
    final raw = await _storage.read(key: 'session');
    if (raw != null) _apply(jsonDecode(raw));
  }

  void _apply(Map<String, dynamic> s) {
    accessToken = s['accessToken'];
    _refreshToken = s['refreshToken'];
    user = SessionUser.fromJson(s['user']);
  }

  Future<void> setSession(Map<String, dynamic> s) async {
    _apply(s);
    notifyListeners();
    try {
      await _storage.write(key: 'session', value: jsonEncode(s));
    } catch (_) {
      // Trousseau indisponible : la session reste valable jusqu'à la fermeture de l'application.
    }
  }

  Future<void> logout() async {
    await Push.I.unregister();
    if (_refreshToken != null) {
      try {
        await dio.post('/auth/logout', data: {'refreshToken': _refreshToken});
      } catch (_) {}
    }
    await _clear();
  }

  Future<void> _clear() async {
    accessToken = null;
    _refreshToken = null;
    user = null;
    notifyListeners();
    try {
      await _storage.delete(key: 'session');
    } catch (_) {}
  }

  /// Recharge la session (rôles mis à jour, ex. le responsable d'entreprise qui intervient aussi).
  Future<bool> refreshSession() => _refreshToken == null ? Future.value(false) : _refresh();

  Future<bool> _refresh() {
    return _refreshing ??= () async {
      try {
        final r = await dio.post('/auth/refresh', data: {'refreshToken': _refreshToken});
        await setSession(Map<String, dynamic>.from(r.data));
        return true;
      } catch (_) {
        await _clear();
        return false;
      } finally {
        Future.microtask(() => _refreshing = null);
      }
    }();
  }

  Future<dynamic> request(String method, String path, {Object? body, Map<String, dynamic>? query, bool bytes = false, bool retry = true}) async {
    try {
      final r = await dio.request(path,
          data: body,
          queryParameters: query,
          options: Options(method: method, headers: {'x-country': country, if (accessToken != null) 'authorization': 'Bearer $accessToken'}, responseType: bytes ? ResponseType.bytes : ResponseType.json));
      return r.data;
    } on DioException catch (e) {
      final status = e.response?.statusCode ?? 0;
      if (status == 401 && retry && _refreshToken != null && await _refresh()) {
        return request(method, path, body: body, query: query, bytes: bytes, retry: false);
      }
      final data = e.response?.data;
      if (data is Map) {
        final msg = data['message'];
        throw ApiException(status, data['code'] ?? 'HTTP_ERROR', msg is List ? msg.map(trServer).join(' · ') : (msg != null ? trServer(msg) : tr('Erreur {status}', {'status': status})), data['details']);
      }
      throw ApiException(status, 'NETWORK', status == 0 ? tr('Connexion impossible. Vérifiez votre réseau.') : tr('Erreur {status}', {'status': status}));
    }
  }

  Future<dynamic> get(String path, {Map<String, dynamic>? query}) => request('GET', path, query: query);
  Future<dynamic> post(String path, [Object? body]) => request('POST', path, body: body ?? {});
  Future<dynamic> patch(String path, Object body) => request('PATCH', path, body: body);
  Future<dynamic> put(String path, Object body) => request('PUT', path, body: body);
  Future<dynamic> delete(String path) => request('DELETE', path);

  Future<Map<String, dynamic>> upload(String path, String filePath, {Map<String, dynamic> fields = const {}}) async {
    // Un formulaire multipart ne peut être envoyé qu'une fois : après un renouvellement de session (401), on le recrée.
    Future<FormData> form() async => FormData.fromMap({...fields, 'file': await MultipartFile.fromFile(filePath)});
    try {
      return Map<String, dynamic>.from(await request('POST', path, body: await form(), retry: false));
    } on ApiException catch (e) {
      if (e.status == 401 && _refreshToken != null && await _refresh()) {
        return Map<String, dynamic>.from(await request('POST', path, body: await form(), retry: false));
      }
      rethrow;
    }
  }

  /// Envoi d'un fichier déjà lu (photo choisie dans la galerie ou prise avec l'appareil : téléphone comme navigateur).
  Future<Map<String, dynamic>> uploadBytes(String path, List<int> data, String filename, {Map<String, dynamic> fields = const {}}) async {
    FormData form() => FormData.fromMap({...fields, 'file': MultipartFile.fromBytes(data, filename: filename)});
    try {
      return Map<String, dynamic>.from(await request('POST', path, body: form(), retry: false));
    } on ApiException catch (e) {
      if (e.status == 401 && _refreshToken != null && await _refresh()) {
        return Map<String, dynamic>.from(await request('POST', path, body: form(), retry: false));
      }
      rethrow;
    }
  }

  Future<Uint8List> bytes(String path) async => Uint8List.fromList(List<int>.from(await request('GET', path, bytes: true)));
}
