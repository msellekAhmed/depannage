import 'package:flutter/material.dart';

import '../core/api.dart';
import '../core/format.dart';
import '../core/labels.dart';
import '../core/theme.dart';
import '../core/i18n.dart';

class StatusChip extends StatelessWidget {
  final String status;
  /// Libellé et couleur imposés (statut de dossier, de justificatif, disponibilité…)
  final StatusInfo? info;
  const StatusChip(this.status, {super.key, this.info});
  @override
  Widget build(BuildContext context) {
    final s = info ?? statusInfo[status] ?? StatusInfo(status, Colors.grey);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(color: s.color.withValues(alpha: .12), borderRadius: BorderRadius.circular(6)),
      child: Text(s.label.toUpperCase(), style: TextStyle(color: s.color, fontWeight: FontWeight.w800, fontSize: 10.5, letterSpacing: .6)),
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
  const InfoBanner(this.text, {super.key, this.color = Brand.coralDark, this.icon = Icons.info_outline});
  @override
  Widget build(BuildContext context) => Container(
        margin: const EdgeInsets.only(bottom: 12),
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(color: color.withValues(alpha: .08), borderRadius: BorderRadius.circular(14), border: Border(left: BorderSide(color: color, width: 4))),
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
    if (success != null) messenger..hideCurrentSnackBar()..showSnackBar(SnackBar(content: Text(success)));
    return r;
  } on ApiException catch (e) {
    messenger..hideCurrentSnackBar()..showSnackBar(SnackBar(content: Text(e.message), backgroundColor: Colors.red.shade700));
  } catch (e) {
    messenger..hideCurrentSnackBar()..showSnackBar(SnackBar(content: Text('$e'), backgroundColor: Colors.red.shade700));
  }
  return null;
}

class PriceBreakdown extends StatelessWidget {
  final Map<String, dynamic> quote;
  /// Devise de la demande (EUR, MAD…)
  final String? currency;
  const PriceBreakdown(this.quote, {super.key, this.currency});
  @override
  Widget build(BuildContext context) {
    final items = List<Map<String, dynamic>>.from(quote['items'] ?? []);
    Widget row(String l, String v, {bool bold = false}) => Padding(
          padding: const EdgeInsets.symmetric(vertical: 3),
          child: Row(children: [Expanded(child: Text(l, style: TextStyle(fontWeight: bold ? FontWeight.bold : null, fontSize: bold ? 17 : null))), Text(v, style: TextStyle(fontWeight: bold ? FontWeight.bold : null, fontSize: bold ? 17 : null))]),
        );
    return Column(children: [
      for (final i in items) row(trServer(i['label']), eur((i['totalHtCents'] as int) + ((i['totalHtCents'] as int) * ((i['vatRateBps'] ?? 2000) as int) / 10000).round(), currency)),
      const Divider(),
      row(tr('dont TVA'), eur(quote['vatCents'], currency)),
      row(tr('Total TTC'), eur(quote['totalTtcCents'], currency), bold: true),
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
      return Center(child: Column(mainAxisSize: MainAxisSize.min, children: [Text('$error'), TextButton(onPressed: reload, child: Text(tr('Réessayer')))]));
    }
    if (data == null) return const Center(child: CircularProgressIndicator());
    return RefreshIndicator(onRefresh: reload, child: widget.builder(context, data as T, reload));
  }
}

/// Fourchette d'estimation présentée au client (prix ferme annoncé ensuite par le dépanneur, réglé en espèces).
class EstimateTicket extends StatelessWidget {
  final Map<String, dynamic> estimate;
  const EstimateTicket(this.estimate, {super.key});
  @override
  Widget build(BuildContext context) {
    final regulated = estimate['regulated'] == true;
    Widget pill(String t) => Container(
          margin: const EdgeInsets.only(right: 6, top: 6),
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
          decoration: BoxDecoration(color: Colors.white, border: Border.all(color: Brand.mintLine), borderRadius: BorderRadius.circular(20)),
          child: Text(t, style: const TextStyle(color: Brand.teal, fontSize: 12, fontWeight: FontWeight.w600)),
        );
    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(color: Brand.mint, border: Border.all(color: Brand.mintLine), borderRadius: BorderRadius.circular(24)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(regulated ? tr('TARIF RÉGLEMENTÉ') : tr('ESTIMATION INDICATIVE'), style: const TextStyle(color: Brand.coralDark, fontSize: 11, fontWeight: FontWeight.w800, letterSpacing: 1.6)),
        const SizedBox(height: 6),
        Text(regulated ? eur(estimate['minCents'], estimate['currency']) : '${eur(estimate['minCents'], estimate['currency'])} – ${eur(estimate['maxCents'], estimate['currency'])}', style: const TextStyle(color: Brand.petrol, fontSize: 30, fontWeight: FontWeight.w900, letterSpacing: -0.5)),
        if (!regulated) Padding(padding: const EdgeInsets.only(top: 4), child: Text(tr('Prix habituel ≈ {v}', {'v': eur(estimate['recommendedCents'], estimate['currency'])}), style: const TextStyle(color: Color(0xFF57534E)))),
        const SizedBox(height: 8),
        Wrap(children: [pill(tr('💶 Espèces, sur place')), pill(tr('0 € de frais')), pill(tr('Annulation gratuite'))]),
      ]),
    );
  }
}

/// Suppression du compte (exigée par Google Play et l'App Store) : confirmation, appel API, déconnexion.
Future<void> confirmDeleteAccount(BuildContext context) async {
  final ok = await showDialog<bool>(
    context: context,
    builder: (c) => AlertDialog(
      title: Text(tr('Supprimer mon compte ?')),
      content: Text(tr('Vos données personnelles seront anonymisées ; l’historique des interventions est conservé de façon anonyme. Cette action est définitive.')),
      actions: [
        TextButton(onPressed: () => Navigator.pop(c, false), child: Text(tr('Annuler'))),
        TextButton(key: const Key('confirm-delete-account'), onPressed: () => Navigator.pop(c, true), child: Text(tr('Supprimer'))),
      ],
    ),
  );
  if (ok != true || !context.mounted) return;
  final r = await runAction(context, () => Api.I.delete('/auth/account'));
  if (r != null) await Api.I.logout();
}

/// Champ mot de passe avec bouton « œil » pour afficher ou masquer ce qui est saisi.
class PasswordField extends StatefulWidget {
  final TextEditingController controller;
  final String label;
  final String? helper;
  final Iterable<String> autofillHints;
  final ValueChanged<String>? onChanged;
  final ValueChanged<String>? onSubmitted;
  const PasswordField({super.key, required this.controller, required this.label, this.helper, this.autofillHints = const [AutofillHints.password], this.onChanged, this.onSubmitted});
  @override
  State<PasswordField> createState() => _PasswordFieldState();
}

class _PasswordFieldState extends State<PasswordField> {
  bool show = false;
  @override
  Widget build(BuildContext context) => TextField(
        controller: widget.controller,
        obscureText: !show,
        autocorrect: false,
        enableSuggestions: false,
        autofillHints: widget.autofillHints,
        onChanged: widget.onChanged,
        onSubmitted: widget.onSubmitted,
        decoration: InputDecoration(
          labelText: widget.label,
          helperText: widget.helper,
          suffixIcon: IconButton(
            key: const Key('toggle-password'),
            tooltip: show ? tr('Masquer le mot de passe') : tr('Afficher le mot de passe'),
            icon: Icon(show ? Icons.visibility_off : Icons.visibility),
            onPressed: () => setState(() => show = !show),
          ),
        ),
      );
}
