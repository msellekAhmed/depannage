import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../core/i18n.dart';
import '../core/theme.dart';

/// Animation de lancement : la dépanneuse de l'écran de démarrage natif (même taille, même place) fait un
/// petit bond, une onde corail part comme un signal GPS, puis le nom « Towzly » et la promesse apparaissent.
/// L'application s'affiche ensuite en fondu. Un appui passe l'animation ; « animations réduites » du
/// téléphone : affichage bref, sans mouvement.
class SplashGate extends StatefulWidget {
  final Widget child;
  final bool enabled;
  const SplashGate({super.key, required this.child, this.enabled = true});

  /// Taille du camion sur l'écran natif (Android et iOS) : 145 × 59 dp, centré. Ne pas changer l'un sans l'autre.
  static const markWidth = 145.0;
  static const duration = Duration(milliseconds: 2300);

  @override
  State<SplashGate> createState() => _SplashGateState();
}

class _SplashGateState extends State<SplashGate> with SingleTickerProviderStateMixin {
  late final AnimationController c;
  late bool done = !widget.enabled;
  bool started = false, deferred = false;

  @override
  void initState() {
    super.initState();
    c = AnimationController(vsync: this, duration: SplashGate.duration);
    // L'écran de lancement natif reste affiché tant que les images ne sont pas prêtes : pas d'image vide entre les deux
    if (!done) {
      WidgetsBinding.instance.deferFirstFrame();
      deferred = true;
    }
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (started || done) return;
    started = true;
    final images = [for (final a in ['assets/brand/towzly-splash-mark.png', 'assets/brand/towzly-splash-word.png']) precacheImage(AssetImage(a), context).catchError((_) {})];
    // Au plus 800 ms d'attente : l'animation démarre quoi qu'il arrive
    var go = false;
    void start() {
      if (go || !mounted) return;
      go = true;
      _release();
      if (MediaQuery.of(context).disableAnimations) {
        c.value = 1;
        Future.delayed(const Duration(milliseconds: 700), _finish);
      } else {
        c.forward().whenComplete(_finish);
      }
    }

    Future.wait(images).then((_) => start());
    Future.delayed(const Duration(milliseconds: 800), start);
  }

  void _release() {
    if (!deferred) return;
    deferred = false;
    WidgetsBinding.instance.allowFirstFrame();
  }

  void _finish() {
    if (mounted && !done) setState(() => done = true);
  }

  @override
  void dispose() {
    _release();
    c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AnimatedSwitcher(
        duration: const Duration(milliseconds: 450),
        switchInCurve: Curves.easeOut,
        child: done ? KeyedSubtree(key: const ValueKey('app'), child: widget.child) : GestureDetector(key: const ValueKey('splash'), behavior: HitTestBehavior.opaque, onTap: _finish, child: _Splash(c)),
      );
}

class _Splash extends AnimatedWidget {
  const _Splash(Animation<double> a) : super(listenable: a);
  Animation<double> get a => listenable as Animation<double>;

  /// Avancement (0 → 1) de l'étape comprise entre [from] et [to] de l'animation, avec la courbe donnée.
  double step(double from, double to, [Curve curve = Curves.easeOutCubic]) => curve.transform(((a.value - from) / (to - from)).clamp(0.0, 1.0));

  static final pop = TweenSequence([
    TweenSequenceItem(tween: Tween(begin: 1.0, end: 1.12).chain(CurveTween(curve: Curves.easeOut)), weight: 40),
    TweenSequenceItem(tween: Tween(begin: 1.12, end: 1.0).chain(CurveTween(curve: Curves.elasticOut)), weight: 60),
  ]);

  @override
  Widget build(BuildContext context) {
    const markH = SplashGate.markWidth * 301 / 735; // proportions de l'image
    const wordW = 196.0, wordH = wordW * 191 / 900;
    final lift = step(.26, .52, Curves.easeInOutCubic);
    final markY = -40.0 * lift;
    final word = step(.34, .58);
    final tagline = step(.50, .70);
    final bar = step(.56, .96, Curves.easeInOut);
    final ripple = step(.08, .56, Curves.easeOut);
    final ripple2 = step(.22, .70, Curves.easeOut);
    final wordY = markY + markH / 2 + 14 + wordH / 2;

    return Scaffold(
      backgroundColor: Brand.sand,
      body: Semantics(
        label: 'Towzly',
        // Plein écran : le centre de l'animation est le centre de l'écran, comme l'écran de lancement natif
        child: SizedBox.expand(child: Stack(alignment: Alignment.center, children: [
          // Onde « signal » derrière la dépanneuse
          for (final r in [ripple, ripple2])
            if (r > 0 && r < 1)
              Transform.translate(
                offset: Offset(0, markY),
                child: Container(
                  width: 60 + 260 * r,
                  height: 60 + 260 * r,
                  decoration: BoxDecoration(shape: BoxShape.circle, border: Border.all(color: Brand.coral.withValues(alpha: .45 * (1 - r)), width: 3)),
                ),
              ),
          Transform.translate(
            offset: Offset(0, markY),
            child: Transform.scale(
              scale: pop.transform(step(0, .30, Curves.linear)),
              // Léger roulis de la dépanneuse pendant le bond
              child: Transform.rotate(angle: math.sin(step(0, .30, Curves.linear) * math.pi) * -.04, child: Image.asset('assets/brand/towzly-splash-mark.png', width: SplashGate.markWidth, height: markH, key: const Key('splash-mark'))),
            ),
          ),
          Transform.translate(
            offset: Offset(0, wordY + 22 * (1 - word)),
            child: Opacity(opacity: word, child: Image.asset('assets/brand/towzly-splash-word.png', width: wordW, height: wordH, key: const Key('splash-word'))),
          ),
          Transform.translate(
            offset: Offset(0, wordY + wordH / 2 + 26 + 10 * (1 - tagline)),
            child: Opacity(
              opacity: tagline,
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 32),
                child: Text(tr('Un dépanneur près de vous, suivi en direct.'), textAlign: TextAlign.center, style: const TextStyle(color: Color(0xFF57534E), fontSize: 15, fontWeight: FontWeight.w500)),
              ),
            ),
          ),
          // Petite route qui se dessine : chargement
          Transform.translate(
            offset: Offset(0, wordY + wordH / 2 + 66),
            child: Opacity(
              opacity: tagline,
              child: SizedBox(
                width: 72,
                height: 4,
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(2),
                  child: Stack(children: [
                    Container(color: Brand.sandLine),
                    FractionallySizedBox(widthFactor: bar, child: Container(color: Brand.coral)),
                  ]),
                ),
              ),
            ),
          ),
        ])),
      ),
    );
  }
}
