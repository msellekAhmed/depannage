import 'package:flutter/material.dart';

import '../../core/api.dart';
import '../../core/config.dart';
import '../../core/format.dart';
import '../../core/labels.dart';
import '../../core/order_draft.dart';
import '../../widgets/common.dart';
import 'order_wizard.dart';
import 'request_screen.dart';
import 'vehicles_screen.dart';
import '../../core/i18n.dart';

class CustomerHome extends StatefulWidget {
  final VoidCallback? onSwitchMode;
  const CustomerHome({super.key, this.onSwitchMode});
  @override
  State<CustomerHome> createState() => _CustomerHomeState();
}

class _CustomerHomeState extends State<CustomerHome> {
  Key reloadKey = UniqueKey();

  @override
  void initState() {
    super.initState();
    _resumeDraft();
  }

  /// L'application a été fermée par le système pendant une prise de photo : on rouvre la demande en cours.
  Future<void> _resumeDraft() async {
    final uid = Api.I.user?.id;
    final draft = uid == null ? null : await OrderDraft.load(uid);
    if (draft == null) return;
    // Effacé tout de suite : la reprise n'a lieu qu'une fois, même si l'application se ferme à nouveau
    await OrderDraft.clear();
    if (mounted) await order(draft: draft);
  }

  Future<void> order({Map<String, dynamic>? draft}) async {
    await Navigator.push(context, MaterialPageRoute(builder: (_) => OrderWizard(draft: draft)));
    if (mounted) setState(() => reloadKey = UniqueKey());
  }

  @override
  Widget build(BuildContext context) {
    final u = Api.I.user!;
    return Scaffold(
      appBar: AppBar(title: Text(tr('Bonjour {firstName}', {'firstName': u.firstName})), actions: [
        if (widget.onSwitchMode != null) IconButton(tooltip: tr('Mode professionnel'), icon: const Icon(Icons.local_shipping), onPressed: widget.onSwitchMode),
        PopupMenuButton<String>(onSelected: (v) async {
          if (v == 'vehicles') Navigator.push(context, MaterialPageRoute(builder: (_) => const VehiclesScreen()));
          if (v == 'delete') await confirmDeleteAccount(context);
          if (v == 'logout') await Api.I.logout();
        }, itemBuilder: (_) => [
          PopupMenuItem(value: 'vehicles', child: Text(tr('Mes véhicules'))),
          PopupMenuItem(value: 'delete', child: Text(tr('Supprimer mon compte'))),
          PopupMenuItem(value: 'logout', child: Text(tr('Déconnexion'))),
          PopupMenuItem(enabled: false, child: Text('Version ${AppConfig.appVersion}', style: TextStyle(fontSize: 12))),
        ]),
      ]),
      floatingActionButton: FloatingActionButton.extended(onPressed: () => order(), icon: const Icon(Icons.car_repair), label: Text(tr('Demander un dépannage'))),
      body: Loader<List<dynamic>>(
        key: reloadKey,
        load: () async => List<dynamic>.from(await Api.I.get('/requests', query: {'scope': 'all'})),
        builder: (context, list, reload) => list.isEmpty
            ? ListView(children: [SizedBox(height: 120), Center(child: Text(tr('Aucune demande pour le moment.')))])
            : ListView.builder(
                padding: const EdgeInsets.fromLTRB(12, 12, 12, 90),
                itemCount: list.length,
                itemBuilder: (_, i) {
                  final r = list[i];
                  final quotes = List.from(r['quotes'] ?? []);
                  return Card(
                    child: ListTile(
                      leading: Text(categoryIcons[r['category']] ?? '🚗', style: const TextStyle(fontSize: 28)),
                      title: Text(trServer(r['service']['name'])),
                      subtitle: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text('${r['reference']} · ${dateTime(r['createdAt'])}'),
                        const SizedBox(height: 4),
                        Wrap(spacing: 8, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
                          StatusChip(r['status']),
                          if (r['intervention']?['finalPriceCents'] != null || quotes.isNotEmpty)
                            Text(eur(r['intervention']?['finalPriceCents'] ?? quotes.last['totalTtcCents'], r['currency']), style: const TextStyle(fontWeight: FontWeight.w700)),
                        ]),
                      ]),
                      isThreeLine: true,
                      onTap: () async {
                        await Navigator.push(context, MaterialPageRoute(builder: (_) => RequestScreen(id: r['id'])));
                        reload();
                      },
                    ),
                  );
                },
              ),
      ),
    );
  }
}
