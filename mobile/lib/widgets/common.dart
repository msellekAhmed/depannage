import 'package:flutter/material.dart';

import '../core/api.dart';
import '../core/format.dart';
import '../core/labels.dart';

class StatusChip extends StatelessWidget {
  final String status;
  const StatusChip(this.status, {super.key});
  @override
  Widget build(BuildContext context) {
    final s = statusInfo[status] ?? StatusInfo(status, Colors.grey);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(color: s.color.withValues(alpha: .12), borderRadius: BorderRadius.circular(20)),
      child: Text(s.label, style: TextStyle(color: s.color, fontWeight: FontWeight.w600, fontSize: 12)),
    );
  }
}

class Section extends StatelessWidget {
  final String? title;
  final List<Widget> children;
  final Color? color;
  const Section({super.key, this.title, required this.children, this.color});
  @override
  Widget build(BuildContext context) => Card(
        color: color,
        margin: const EdgeInsets.only(bottom: 12),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            if (title != null) Padding(padding: const EdgeInsets.only(bottom: 8), child: Text(title!, style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold))),
            ...children,
          ]),
        ),
      );
}

class InfoBanner extends StatelessWidget {
  final String text;
  final Color color;
  final IconData icon;
  const InfoBanner(this.text, {super.key, this.color = const Color(0xFFD97706), this.icon = Icons.info_outline});
  @override
  Widget build(BuildContext context) => Container(
        margin: const EdgeInsets.only(bottom: 12),
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(color: color.withValues(alpha: .1), borderRadius: BorderRadius.circular(12)),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [Icon(icon, color: color, size: 20), const SizedBox(width: 8), Expanded(child: Text(text, style: TextStyle(color: color)))]),
      );
}

class BusyButton extends StatelessWidget {
  final String label;
  final Future<void> Function()? onPressed;
  final bool busy;
  final bool outlined;
  final Color? color;
  const BusyButton(this.label, {super.key, required this.onPressed, this.busy = false, this.outlined = false, this.color});
  @override
  Widget build(BuildContext context) {
    final child = busy ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2)) : Text(label);
    final style = ButtonStyle(minimumSize: const WidgetStatePropertyAll(Size.fromHeight(50)), backgroundColor: color != null ? WidgetStatePropertyAll(color) : null);
    return outlined
        ? OutlinedButton(onPressed: busy || onPressed == null ? null : onPressed, style: style, child: child)
        : FilledButton(onPressed: busy || onPressed == null ? null : onPressed, style: style, child: child);
  }
}

/// Exécute une action et affiche l'erreur métier éventuelle.
Future<T?> runAction<T>(BuildContext context, Future<T> Function() fn, {String? success}) async {
  final messenger = ScaffoldMessenger.of(context);
  try {
    final r = await fn();
    if (success != null) messenger.showSnackBar(SnackBar(content: Text(success)));
    return r;
  } on ApiException catch (e) {
    messenger.showSnackBar(SnackBar(content: Text(e.message), backgroundColor: Colors.red.shade700));
  } catch (e) {
    messenger.showSnackBar(SnackBar(content: Text('$e'), backgroundColor: Colors.red.shade700));
  }
  return null;
}

class PriceBreakdown extends StatelessWidget {
  final Map<String, dynamic> quote;
  const PriceBreakdown(this.quote, {super.key});
  @override
  Widget build(BuildContext context) {
    final items = List<Map<String, dynamic>>.from(quote['items'] ?? []);
    Widget row(String l, String v, {bool bold = false}) => Padding(
          padding: const EdgeInsets.symmetric(vertical: 3),
          child: Row(children: [Expanded(child: Text(l, style: TextStyle(fontWeight: bold ? FontWeight.bold : null, fontSize: bold ? 17 : null))), Text(v, style: TextStyle(fontWeight: bold ? FontWeight.bold : null, fontSize: bold ? 17 : null))]),
        );
    return Column(children: [
      for (final i in items) row(i['label'], '${eur(i['totalHtCents'])} HT'),
      const Divider(),
      row('Total HT', eur(quote['subtotalHtCents'])),
      row('TVA', eur(quote['vatCents'])),
      row('Total TTC', eur(quote['totalTtcCents']), bold: true),
    ]);
  }
}

/// Chargement asynchrone simple avec rechargement.
class Loader<T> extends StatefulWidget {
  final Future<T> Function() load;
  final Widget Function(BuildContext, T, Future<void> Function() reload) builder;
  const Loader({super.key, required this.load, required this.builder});
  @override
  State<Loader<T>> createState() => _LoaderState<T>();
}

class _LoaderState<T> extends State<Loader<T>> {
  T? data;
  Object? error;
  @override
  void initState() {
    super.initState();
    reload();
  }

  Future<void> reload() async {
    try {
      final d = await widget.load();
      if (mounted) setState(() { data = d; error = null; });
    } catch (e) {
      if (mounted) setState(() => error = e);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (error != null && data == null) {
      return Center(child: Column(mainAxisSize: MainAxisSize.min, children: [Text('$error'), TextButton(onPressed: reload, child: const Text('Réessayer'))]));
    }
    if (data == null) return const Center(child: CircularProgressIndicator());
    return RefreshIndicator(onRefresh: reload, child: widget.builder(context, data as T, reload));
  }
}
