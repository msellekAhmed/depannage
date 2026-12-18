import 'package:flutter/material.dart';

import '../../core/api.dart';
import '../../core/format.dart';
import '../../core/labels.dart';
import '../../widgets/common.dart';
import 'order_wizard.dart';
import 'request_screen.dart';
import 'vehicles_screen.dart';

class CustomerHome extends StatefulWidget {
  final VoidCallback? onSwitchMode;
  const CustomerHome({super.key, this.onSwitchMode});
  @override
  State<CustomerHome> createState() => _CustomerHomeState();
}

class _CustomerHomeState extends State<CustomerHome> {
  Key reloadKey = UniqueKey();

  Future<void> order() async {
    await Navigator.push(context, MaterialPageRoute(builder: (_) => const OrderWizard()));
    setState(() => reloadKey = UniqueKey());
  }

  @override
  Widget build(BuildContext context) {
    final u = Api.I.user!;
    return Scaffold(
      appBar: AppBar(title: Text('Bonjour ${u.firstName}'), actions: [
        if (widget.onSwitchMode != null) IconButton(tooltip: 'Mode professionnel', icon: const Icon(Icons.local_shipping), onPressed: widget.onSwitchMode),
        PopupMenuButton<String>(onSelected: (v) async {
          if (v == 'vehicles') Navigator.push(context, MaterialPageRoute(builder: (_) => const VehiclesScreen()));
          if (v == 'delete') {
            final ok = await showDialog<bool>(context: context, builder: (c) => AlertDialog(title: const Text('Supprimer mon compte ?'), content: const Text('Vos données personnelles seront anonymisées ; les factures sont conservées conformément à la loi.'), actions: [TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Annuler')), TextButton(onPressed: () => Navigator.pop(c, true), child: const Text('Supprimer'))]));
            if (ok == true && context.mounted) {
              final r = await runAction(context, () => Api.I.delete('/auth/account'));
              if (r != null) await Api.I.logout();
            }
          }
          if (v == 'logout') await Api.I.logout();
        }, itemBuilder: (_) => const [
          PopupMenuItem(value: 'vehicles', child: Text('Mes véhicules')),
          PopupMenuItem(value: 'delete', child: Text('Supprimer mon compte')),
          PopupMenuItem(value: 'logout', child: Text('Déconnexion')),
        ]),
      ]),
      floatingActionButton: FloatingActionButton.extended(onPressed: order, icon: const Icon(Icons.car_repair), label: const Text('Demander un dépannage')),
      body: Loader<List<dynamic>>(
        key: reloadKey,
        load: () async => List<dynamic>.from(await Api.I.get('/requests', query: {'scope': 'all'})),
        builder: (context, list, reload) => list.isEmpty
            ? ListView(children: const [SizedBox(height: 120), Center(child: Text('Aucune demande pour le moment.'))])
            : ListView.builder(
                padding: const EdgeInsets.fromLTRB(12, 12, 12, 90),
                itemCount: list.length,
                itemBuilder: (_, i) {
                  final r = list[i];
                  final quotes = List.from(r['quotes'] ?? []);
                  return Card(
                    child: ListTile(
                      leading: Text(categoryIcons[r['category']] ?? '🚗', style: const TextStyle(fontSize: 28)),
                      title: Text(r['service']['name']),
                      subtitle: Text('${r['reference']} · ${dateTime(r['createdAt'])}'),
                      trailing: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.end, children: [StatusChip(r['status']), if (r['intervention']?['finalPriceCents'] != null || quotes.isNotEmpty) Text(eur(r['intervention']?['finalPriceCents'] ?? quotes.last['totalTtcCents'], r['currency']))]),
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
