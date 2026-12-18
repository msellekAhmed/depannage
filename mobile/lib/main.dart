import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:intl/date_symbol_data_local.dart';

import 'core/api.dart';
import 'core/country.dart';
import 'core/theme.dart';
import 'core/realtime.dart';
import 'screens/auth/login_screen.dart';
import 'screens/auth/register_screen.dart';
import 'screens/customer/customer_home.dart';
import 'screens/pro/pro_home.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await initializeDateFormatting('fr_FR');
  await Api.I.init();
  await CountryStore.I.init();
  runApp(const DepannageApp());
}

class DepannageApp extends StatelessWidget {
  const DepannageApp({super.key});
  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Dépannage Express',
      debugShowCheckedModeBanner: false,
      locale: const Locale('fr', 'FR'),
      supportedLocales: const [Locale('fr', 'FR')],
      localizationsDelegates: GlobalMaterialLocalizations.delegates,
      theme: Brand.theme(),
      home: ListenableBuilder(listenable: Api.I, builder: (context, _) => const RootScreen()),
    );
  }
}

/// Aiguillage selon la session et le rôle. Un professionnel peut aussi commander en tant que client (mode client).
class RootScreen extends StatefulWidget {
  const RootScreen({super.key});
  @override
  State<RootScreen> createState() => _RootScreenState();
}

class _RootScreenState extends State<RootScreen> {
  bool proMode = true;
  @override
  Widget build(BuildContext context) {
    final u = Api.I.user;
    if (u == null) {
      Realtime.I.disconnect();
      return const WelcomeScreen();
    }
    final isPro = u.has('PROVIDER');
    if (isPro && proMode) return ProHome(onSwitchMode: u.has('CUSTOMER') ? () => setState(() => proMode = false) : null);
    return CustomerHome(onSwitchMode: isPro ? () => setState(() => proMode = true) : null);
  }
}

class WelcomeScreen extends StatelessWidget {
  const WelcomeScreen({super.key});
  @override
  Widget build(BuildContext context) => Scaffold(
        backgroundColor: Brand.sand,
        body: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          const SafeArea(bottom: false, child: SizedBox.shrink()),
          const HazardStripe(),
          Expanded(
            child: Padding(
              padding: const EdgeInsets.all(24),
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Row(children: [
                  Transform.rotate(
                    angle: 0.785,
                    child: Container(width: 34, height: 34, decoration: BoxDecoration(color: Brand.coral, borderRadius: BorderRadius.circular(9)), child: Transform.rotate(angle: -0.785, child: const Icon(Icons.u_turn_left, color: Colors.white, size: 20))),
                  ),
                  const SizedBox(width: 12),
                  const Text.rich(TextSpan(children: [
                    TextSpan(text: 'dépannage'), TextSpan(text: '.', style: TextStyle(color: Brand.coral)), TextSpan(text: 'express'),
                  ]), style: TextStyle(color: Brand.petrol, fontSize: 20, fontWeight: FontWeight.w800, letterSpacing: -0.5)),
                ]),
                const Spacer(),
                Container(
                  alignment: Alignment.centerLeft,
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                    decoration: BoxDecoration(color: Colors.white, border: Border.all(color: const Color(0xFFFFC0AD)), borderRadius: BorderRadius.circular(20)),
                    child: const Text('LANCEMENT · 0 € DE FRAIS', style: TextStyle(color: Brand.coralDark, fontSize: 11, fontWeight: FontWeight.w700, letterSpacing: 1.5)),
                  ),
                ),
                const SizedBox(height: 16),
                const Text.rich(TextSpan(children: [
                  TextSpan(text: 'Coincé sur la route ?\n'),
                  TextSpan(text: 'Un pro du coin', style: TextStyle(color: Brand.coral)),
                  TextSpan(text: ' arrive.'),
                ]), style: TextStyle(color: Brand.petrol, fontSize: 34, height: 1.05, fontWeight: FontWeight.w900, letterSpacing: -1)),
                const SizedBox(height: 14),
                const Text('Estimation avant de commander · prix annoncé par le dépanneur · réglé en espèces sur place, sans frais de service.', style: TextStyle(color: Color(0xFF57534E), fontSize: 15)),
                const Spacer(),
                const Text('⚠️ Danger immédiat : appelez le 112.', style: TextStyle(color: Color(0xFF78716C))),
                const SizedBox(height: 16),
                FilledButton(
                  style: FilledButton.styleFrom(backgroundColor: Brand.coral, foregroundColor: Colors.white, minimumSize: const Size.fromHeight(58)),
                  onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const RegisterScreen(guest: true))),
                  child: const Text('Demander un dépannage', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800)),
                ),
                const SizedBox(height: 10),
                OutlinedButton(
                  style: OutlinedButton.styleFrom(backgroundColor: Colors.white, minimumSize: const Size.fromHeight(52)),
                  onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const LoginScreen())),
                  child: const Text('J’ai déjà un compte (client ou dépanneur)'),
                ),
              ]),
            ),
          ),
        ]),
      );
}
