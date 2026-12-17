import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_stripe/flutter_stripe.dart';
import 'package:intl/date_symbol_data_local.dart';

import 'core/api.dart';
import 'core/config.dart';
import 'core/realtime.dart';
import 'screens/auth/login_screen.dart';
import 'screens/auth/register_screen.dart';
import 'screens/customer/customer_home.dart';
import 'screens/pro/pro_home.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await initializeDateFormatting('fr_FR');
  if (AppConfig.stripeKey.isNotEmpty) {
    Stripe.publishableKey = AppConfig.stripeKey;
    Stripe.merchantIdentifier = 'merchant.fr.depannageexpress';
  }
  await Api.I.init();
  runApp(const DepannageApp());
}

class DepannageApp extends StatelessWidget {
  const DepannageApp({super.key});
  @override
  Widget build(BuildContext context) {
    const brand = Color(0xFF1F45D1);
    return MaterialApp(
      title: 'Dépannage Express',
      debugShowCheckedModeBanner: false,
      locale: const Locale('fr', 'FR'),
      supportedLocales: const [Locale('fr', 'FR')],
      localizationsDelegates: GlobalMaterialLocalizations.delegates,
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(seedColor: brand, primary: brand, secondary: const Color(0xFFF59E0B)),
        useMaterial3: true,
        inputDecorationTheme: const InputDecorationTheme(border: OutlineInputBorder(borderRadius: BorderRadius.all(Radius.circular(12)))),
        cardTheme: CardTheme(elevation: 0, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16), side: BorderSide(color: Colors.grey.shade300))),
      ),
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
        body: Container(
          decoration: const BoxDecoration(gradient: LinearGradient(colors: [Color(0xFF13277A), Color(0xFF2F5BEA)], begin: Alignment.topLeft, end: Alignment.bottomRight)),
          padding: const EdgeInsets.all(24),
          child: SafeArea(
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              const Spacer(),
              const Text('🛻', style: TextStyle(fontSize: 64)),
              const SizedBox(height: 12),
              const Text('En panne ?\nUn dépanneur vérifié arrive en quelques minutes.', style: TextStyle(color: Colors.white, fontSize: 28, fontWeight: FontWeight.w800)),
              const SizedBox(height: 12),
              const Text('Prix TTC affiché avant confirmation · suivi en temps réel · paiement sécurisé.', style: TextStyle(color: Colors.white70)),
              const Spacer(),
              const Text('⚠️ Danger immédiat : appelez le 112.', style: TextStyle(color: Colors.white)),
              const SizedBox(height: 16),
              FilledButton(
                style: FilledButton.styleFrom(backgroundColor: const Color(0xFFF59E0B), foregroundColor: const Color(0xFF13277A), minimumSize: const Size.fromHeight(56)),
                onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const RegisterScreen(guest: true))),
                child: const Text('Demander un dépannage', style: TextStyle(fontSize: 17, fontWeight: FontWeight.bold)),
              ),
              const SizedBox(height: 10),
              OutlinedButton(
                style: OutlinedButton.styleFrom(foregroundColor: Colors.white, side: const BorderSide(color: Colors.white54), minimumSize: const Size.fromHeight(52)),
                onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const LoginScreen())),
                child: const Text('J’ai déjà un compte (client ou dépanneur)'),
              ),
            ]),
          ),
        ),
      );
}
