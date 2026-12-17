import 'package:socket_io_client/socket_io_client.dart' as io;

import 'api.dart';
import 'config.dart';

/// Connexion temps réel (Socket.IO, namespace /rt). À chaque reconnexion, l'écran se resynchronise via l'API.
class Realtime {
  Realtime._();
  static final Realtime I = Realtime._();
  io.Socket? _s;

  io.Socket? get socket {
    if (Api.I.accessToken == null) return null;
    _s ??= io.io(
      '${AppConfig.apiUrl}/rt',
      io.OptionBuilder().setTransports(['websocket']).setAuthFn((cb) => cb({'token': Api.I.accessToken})).enableReconnection().build(),
    );
    return _s;
  }

  /// Abonne des gestionnaires ; renvoie une fonction de désabonnement.
  void Function() listen(Map<String, void Function(dynamic)> handlers, {String? requestId, void Function()? onResync}) {
    final s = socket;
    if (s == null) return () {};
    void onConnect(_) {
      if (requestId != null) s.emit('request:subscribe', {'requestId': requestId});
      onResync?.call();
    }

    handlers.forEach(s.on);
    s.on('connect', onConnect);
    if (s.connected) onConnect(null);
    return () {
      handlers.forEach((e, h) => s.off(e, h));
      s.off('connect', onConnect);
      if (requestId != null) s.emit('request:unsubscribe', {'requestId': requestId});
    };
  }

  void disconnect() {
    _s?.dispose();
    _s = null;
  }
}
