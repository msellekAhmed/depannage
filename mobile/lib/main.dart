import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:intl/date_symbol_data_local.dart';

import 'package:url_launcher/url_launcher.dart';

import 'core/api.dart';
import 'core/config.dart';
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
      title: 'Towzly',
      debugShowCheckedModeBanner: false,
      locale: const Locale('fr', 'FR'),
      supportedLocales: const [Locale('fr', 'FR')],
      localizationsDelegates: GlobalMaterialLocalizations.delegates,
      theme: Brand.theme(),
      home: const RootScreen(),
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
  String? lastUserId = Api.I.user?.id;

  @override
  void initState() {
    super.initState();
    Api.I.addListener(_onSession);
  }

  @override
  void dispose() {
    Api.I.removeListener(_onSession);
    super.dispose();
  }

  /// Connexion ou déconnexion : on referme les écrans ouverts par-dessus (connexion, inscription, détail…)
  /// et on affiche l'accueil correspondant à la nouvelle session.
  void _onSession() {
    if (!mounted) return;
    final id = Api.I.user?.id;
    if (id != lastUserId) {
      lastUserId = id;
      proMode = true;
      Navigator.of(context).popUntil((r) => r.isFirst);
    }
    setState(() {});
  }

  @override
  Widget build(BuildContext context) {
    final u = Api.I.user;
    if (u == null) {
      Realtime.I.disconnect();
      return const WelcomeScreen();
    }
    if (!u.has('PROVIDER') && !u.has('CUSTOMER')) return StaffScreen(user: u);
    final isPro = u.has('PROVIDER');
    if (isPro && proMode) return ProHome(onSwitchMode: u.has('CUSTOMER') ? () => setState(() => proMode = false) : null);
    return CustomerHome(onSwitchMode: isPro ? () => setState(() => proMode = true) : null);
  }
}

/// Comptes d'administration ou de support : pas d'espace dans l'application, tout se fait sur le site.
class StaffScreen extends StatelessWidget {
  final SessionUser user;
  const StaffScreen({super.key, required this.user});
  @override
  Widget build(BuildContext context) {
    final url = '${AppConfig.webUrl}/admin';
    return Scaffold(
      appBar: AppBar(title: const Text('Compte d’administration')),
      body: SafeArea(
        child: ListView(padding: const EdgeInsets.all(24), children: [
          Text('Bonjour ${user.firstName},', style: Theme.of(context).textTheme.titleLarge),
          const SizedBox(height: 12),
          const Text('Ce compte est un compte d’administration. Le back-office n’est disponible que sur le site web, depuis un ordinateur ou le navigateur de votre téléphone.'),
          const SizedBox(height: 8),
          SelectableText(url, style: const TextStyle(fontWeight: FontWeight.w700)),
          const SizedBox(height: 20),
          FilledButton.icon(
            key: const Key('open-admin'),
            onPressed: () => launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication),
            icon: const Icon(Icons.open_in_new),
            label: const Text('Ouvrir le back-office'),
          ),
          const SizedBox(height: 10),
          OutlinedButton(onPressed: () => Api.I.logout(), child: const Text('Se déconnecter')),
          const SizedBox(height: 20),
          const Text('Pour tester l’application, créez un compte client ou dépanneur avec un autre numéro de téléphone.', style: TextStyle(color: Colors.black54)),
          const SizedBox(height: 20),
          const Text('Version ${AppConfig.appVersion}', style: TextStyle(color: Colors.black38, fontSize: 11)),
        ]),
      ),
    );
  }
}

class WelcomeScreen extends StatelessWidget {
  const WelcomeScreen({super.key});

  static const steps = [
    (Icons.location_on_rounded, '1', 'Signalez\nla panne'),
    (Icons.map_rounded, '2', 'Choisissez\nun dépanneur'),
    (Icons.local_shipping_rounded, '3', 'Suivez\nson arrivée'),
  ];

  @override
  Widget build(BuildContext context) => Scaffold(
        backgroundColor: Brand.sand,
        // Contenu centré verticalement ; défilement si l'écran est petit ou le texte agrandi ;
        // marges système (encoche, barre de navigation) respectées.
        body: SafeArea(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            const HazardStripe(),
            Expanded(
              child: LayoutBuilder(
                builder: (context, box) => SingleChildScrollView(
                  padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 16),
                  child: ConstrainedBox(
                    constraints: BoxConstraints(minHeight: box.maxHeight - 32),
                    child: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                      Center(child: Image.asset('assets/brand/towzly-logo.png', width: 140, semanticLabel: 'Towzly')),
                      const SizedBox(height: 28),
                      const Text.rich(
                        TextSpan(children: [
                          TextSpan(text: 'En panne ?\n'),
                          TextSpan(text: 'Towzly', style: TextStyle(color: Brand.coral)),
                          TextSpan(text: ' arrive.'),
                        ]),
                        textAlign: TextAlign.center,
                        style: TextStyle(color: Brand.petrol, fontSize: 30, height: 1.1, fontWeight: FontWeight.w900, letterSpacing: -1),
                      ),
                      const SizedBox(height: 10),
                      const Text('Un dépanneur près de vous, suivi en direct.', textAlign: TextAlign.center, style: TextStyle(color: Color(0xFF57534E), fontSize: 15)),
                      const SizedBox(height: 28),
                      Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        for (final (icon, n, label) in steps) Expanded(child: _Step(icon: icon, number: n, label: label)),
                      ]),
                      const SizedBox(height: 32),
                      FilledButton(
                        key: const Key('welcome-order'),
                        style: FilledButton.styleFrom(backgroundColor: Brand.coral, foregroundColor: Colors.white, minimumSize: const Size.fromHeight(56)),
                        onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const RegisterScreen(guest: true))),
                        child: const Text('Demander un dépannage', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800)),
                      ),
                      const SizedBox(height: 10),
                      OutlinedButton(
                        key: const Key('welcome-login'),
                        style: OutlinedButton.styleFrom(backgroundColor: Colors.white, minimumSize: const Size.fromHeight(50)),
                        onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const LoginScreen())),
                        child: const Text('J’ai déjà un compte', textAlign: TextAlign.center),
                      ),
                      const SizedBox(height: 18),
                      const Text('Version ${AppConfig.appVersion}', textAlign: TextAlign.center, style: TextStyle(color: Colors.black38, fontSize: 11)),
                    ]),
                  ),
                ),
              ),
            ),
          ]),
        ),
      );
}

/// Une étape illustrée de l'accueil : pastille avec icône et numéro, libellé court.
class _Step extends StatelessWidget {
  final IconData icon;
  final String number, label;
  const _Step({required this.icon, required this.number, required this.label});
  @override
  Widget build(BuildContext context) => Column(children: [
        Stack(clipBehavior: Clip.none, children: [
          Container(
            width: 58,
            height: 58,
            decoration: BoxDecoration(color: Colors.white, shape: BoxShape.circle, border: Border.all(color: Brand.sandLine, width: 2)),
            child: Icon(icon, color: Brand.teal, size: 30),
          ),
          Positioned(
            right: -4,
            top: -4,
            child: Container(
              width: 22,
              height: 22,
              alignment: Alignment.center,
              decoration: const BoxDecoration(color: Brand.coral, shape: BoxShape.circle),
              child: Text(number, textScaler: TextScaler.noScaling, style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w800)),
            ),
          ),
        ]),
        const SizedBox(height: 8),
        Text(label, textAlign: TextAlign.center, style: const TextStyle(color: Brand.petrol, fontSize: 13, fontWeight: FontWeight.w600, height: 1.2)),
      ]);
}
