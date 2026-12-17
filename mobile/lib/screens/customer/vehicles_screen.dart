import 'package:flutter/material.dart';

import '../../core/api.dart';
import '../../core/labels.dart';
import '../../widgets/common.dart';

class VehiclesScreen extends StatelessWidget {
  const VehiclesScreen({super.key});
  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Mes véhicules')),
        body: Loader<List<dynamic>>(
          load: () async => List<dynamic>.from(await Api.I.get('/customers/vehicles')),
          builder: (context, list, reload) => ListView(padding: const EdgeInsets.all(12), children: [
            for (final v in list)
              Card(
                child: ListTile(
                  title: Text('${v['brand']} ${v['model']}'),
                  subtitle: Text('${vehicleTypes[v['type']]} · ${motorisations[v['motorisation']]} ${v['plate'] ?? ''}'),
                  trailing: IconButton(icon: const Icon(Icons.delete_outline), onPressed: () async {
                    await runAction(context, () => Api.I.delete('/customers/vehicles/${v['id']}'));
                    reload();
                  }),
                ),
              ),
            const SizedBox(height: 12),
            FilledButton.icon(onPressed: () async {
              final v = await Navigator.push(context, MaterialPageRoute(builder: (_) => const VehicleForm()));
              if (v != null) reload();
            }, icon: const Icon(Icons.add), label: const Text('Ajouter un véhicule')),
          ]),
        ),
      );
}

/// Formulaire véhicule — renvoie le véhicule créé.
class VehicleForm extends StatefulWidget {
  const VehicleForm({super.key});
  @override
  State<VehicleForm> createState() => _VehicleFormState();
}

class _VehicleFormState extends State<VehicleForm> {
  String type = 'CITY_CAR', motor = 'PETROL', gearbox = 'MANUAL';
  final brand = TextEditingController(), model = TextEditingController(), plate = TextEditingController();
  bool busy = false;
  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Nouveau véhicule')),
        body: ListView(padding: const EdgeInsets.all(20), children: [
          DropdownButtonFormField(value: type, decoration: const InputDecoration(labelText: 'Type'), items: [for (final e in vehicleTypes.entries) DropdownMenuItem(value: e.key, child: Text(e.value))], onChanged: (v) => setState(() => type = v!)),
          const SizedBox(height: 12),
          DropdownButtonFormField(value: motor, decoration: const InputDecoration(labelText: 'Motorisation'), items: [for (final e in motorisations.entries) DropdownMenuItem(value: e.key, child: Text(e.value))], onChanged: (v) => setState(() => motor = v!)),
          const SizedBox(height: 12),
          TextField(controller: brand, decoration: const InputDecoration(labelText: 'Marque')),
          const SizedBox(height: 12),
          TextField(controller: model, decoration: const InputDecoration(labelText: 'Modèle')),
          const SizedBox(height: 12),
          TextField(controller: plate, decoration: const InputDecoration(labelText: 'Immatriculation (recommandée)'), textCapitalization: TextCapitalization.characters),
          const SizedBox(height: 12),
          SegmentedButton(segments: const [ButtonSegment(value: 'MANUAL', label: Text('Manuelle')), ButtonSegment(value: 'AUTOMATIC', label: Text('Automatique'))], selected: {gearbox}, onSelectionChanged: (s) => setState(() => gearbox = s.first)),
          const SizedBox(height: 20),
          BusyButton('Enregistrer', busy: busy, onPressed: () async {
            setState(() => busy = true);
            final v = await runAction(context, () => Api.I.post('/customers/vehicles', {
                  'type': type, 'motorisation': motor, 'gearbox': gearbox, 'brand': brand.text.trim(), 'model': model.text.trim(), if (plate.text.trim().isNotEmpty) 'plate': plate.text.trim().toUpperCase(),
                }));
            if (!context.mounted) return;
            setState(() => busy = false);
            if (v != null) Navigator.pop(context, v);
          }),
        ]),
      );
}
