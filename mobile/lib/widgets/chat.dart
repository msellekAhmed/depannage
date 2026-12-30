import 'package:flutter/material.dart';

import '../core/api.dart';
import '../core/theme.dart';
import '../core/realtime.dart';
import '../core/i18n.dart';

/// Messagerie client ⇄ dépanneur avec messages prédéfinis.
class ChatPanel extends StatefulWidget {
  final String requestId;
  final bool enabled;
  final List<String> presets;
  const ChatPanel({super.key, required this.requestId, required this.enabled, required this.presets});
  @override
  State<ChatPanel> createState() => _ChatPanelState();
}

class _ChatPanelState extends State<ChatPanel> {
  List<Map<String, dynamic>> msgs = [];
  List<Map<String, dynamic>> presets = [];
  final ctl = TextEditingController();
  void Function()? _off;

  @override
  void initState() {
    super.initState();
    _load();
    Api.I.get('/catalog/preset-messages').then((r) => mounted ? setState(() => presets = List<Map<String, dynamic>>.from(r)) : null);
    _off = Realtime.I.listen({
      'message:new': (m) {
        if (m is Map && m['requestId'] == widget.requestId) _add(Map<String, dynamic>.from(m));
      },
    }, requestId: widget.requestId);
  }

  @override
  void dispose() {
    _off?.call();
    ctl.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    final r = await Api.I.get('/requests/${widget.requestId}/messages');
    if (mounted) setState(() => msgs = List<Map<String, dynamic>>.from(r));
  }

  void _add(Map<String, dynamic> m) {
    if (!mounted || msgs.any((x) => x['id'] == m['id'])) return;
    setState(() => msgs.add(m));
  }

  Future<void> _send(Map<String, dynamic> body) async {
    try {
      _add(Map<String, dynamic>.from(await Api.I.post('/requests/${widget.requestId}/messages', body)));
      ctl.clear();
    } on ApiException catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message)));
    }
  }

  @override
  Widget build(BuildContext context) {
    final me = Api.I.user?.id;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (msgs.isEmpty) Padding(padding: EdgeInsets.all(8), child: Text(tr('Aucun message'), textAlign: TextAlign.center, style: TextStyle(color: Colors.grey))),
      for (final m in msgs)
        Align(
          alignment: m['senderId'] == me ? Alignment.centerRight : m['kind'] == 'SYSTEM' ? Alignment.center : Alignment.centerLeft,
          child: Container(
            margin: const EdgeInsets.symmetric(vertical: 3),
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
            constraints: const BoxConstraints(maxWidth: 280),
            decoration: BoxDecoration(color: m['senderId'] == me ? Brand.teal : Colors.grey.shade200, borderRadius: BorderRadius.circular(16)),
            child: Text(trServer(m['body'] ?? ''), style: TextStyle(color: m['senderId'] == me ? Colors.white : Colors.black87)),
          ),
        ),
      if (widget.enabled) ...[
        const SizedBox(height: 8),
        Wrap(spacing: 6, runSpacing: 4, children: [
          for (final p in presets.where((p) => widget.presets.contains(p['code']))) ActionChip(label: Text(trServer(p['text']), style: const TextStyle(fontSize: 12)), onPressed: () => _send({'presetCode': p['code']})),
        ]),
        Row(children: [
          Expanded(child: TextField(controller: ctl, decoration: InputDecoration(hintText: tr('Votre message…')), maxLength: 1000, buildCounter: (_, {required currentLength, required isFocused, maxLength}) => null)),
          IconButton(icon: const Icon(Icons.send), onPressed: () => ctl.text.trim().isEmpty ? null : _send({'body': ctl.text})),
        ]),
      ] else
        Text(tr('La messagerie est disponible pendant l’intervention.'), style: TextStyle(color: Colors.grey, fontSize: 12)),
    ]);
  }
}
