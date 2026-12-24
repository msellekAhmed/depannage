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
        ]),
      ),
    );
  }
}

class WelcomeScreen extends StatelessWidget {
  const WelcomeScreen({super.key});
  @override
  Widget build(BuildContext context) => Scaffold(
        backgroundColor: Brand.sand,
        // Défilement si l'écran est petit ou le texte agrandi ; marges système (encoche, barre de navigation) respectées.
        body: SafeArea(
          child: LayoutBuilder(
            builder: (context, box) => SingleChildScrollView(
              child: ConstrainedBox(
                constraints: BoxConstraints(minHeight: box.maxHeight),
                child: IntrinsicHeight(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                    const HazardStripe(),
                    Expanded(
                      child: Padding(
                        padding: const EdgeInsets.all(24),
                        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                          Align(alignment: Alignment.centerLeft, child: Image.asset('assets/brand/towzly-logo.png', width: 150, semanticLabel: 'Towzly')),
                          const Spacer(),
                          const Text.rich(
                              TextSpan(children: [
                                TextSpan(text: 'Votre voiture est en panne ou accidentée ?\n'),
                                TextSpan(text: 'Towzly', style: TextStyle(color: Brand.coral)),
                                TextSpan(text: ' arrive.'),
                              ]),
                              style: TextStyle(color: Brand.petrol, fontSize: 30, height: 1.08, fontWeight: FontWeight.w900, letterSpacing: -1)),
                          const SizedBox(height: 14),
                          const Text('Un dépannage automobile à portée de main. Trouvez un professionnel près de vous, comparez les tarifs et suivez son arrivée, gratuitement.',
                              style: TextStyle(color: Color(0xFF57534E), fontSize: 15)),
                          const Spacer(),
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
                ),
              ),
            ),
          ),
        ),
      );
}
