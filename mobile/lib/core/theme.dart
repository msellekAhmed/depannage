import 'package:flutter/material.dart';

/// Identité « Dépannage Express » (version claire) : fonds sable et menthe, sarcelle pour l'action, corail signalisation.
class Brand {
  static const petrol = Color(0xFF0B2B2A);
  static const petrolDeep = Color(0xFF061A19);
  static const teal = Color(0xFF1F6F6A);
  static const coral = Color(0xFFFF5A36);
  static const coralDark = Color(0xFFC13417);
  static const sand = Color(0xFFFBF8F3);
  static const sandLine = Color(0xFFEADFCF);
  static const sandDark = Color(0xFFF5EFE5);
  static const mint = Color(0xFFEEF6F5);
  static const mintLine = Color(0xFFD3E8E6);

  static ThemeData theme() {
    final scheme = ColorScheme.fromSeed(seedColor: teal, primary: teal, secondary: coral, surface: Colors.white, brightness: Brightness.light);
    return ThemeData(
      colorScheme: scheme,
      useMaterial3: true,
      scaffoldBackgroundColor: sand,
      appBarTheme: const AppBarTheme(backgroundColor: Colors.white, foregroundColor: petrol, surfaceTintColor: Colors.white, elevation: 0, scrolledUnderElevation: 1, centerTitle: false, shape: Border(bottom: BorderSide(color: sandLine)), titleTextStyle: TextStyle(fontSize: 19, fontWeight: FontWeight.w800, color: petrol, letterSpacing: -0.3)),
      filledButtonTheme: FilledButtonThemeData(style: FilledButton.styleFrom(backgroundColor: teal, foregroundColor: Colors.white, shape: const StadiumBorder(), textStyle: const TextStyle(fontWeight: FontWeight.w700))),
      outlinedButtonTheme: OutlinedButtonThemeData(style: OutlinedButton.styleFrom(foregroundColor: teal, shape: const StadiumBorder(), side: const BorderSide(color: mintLine, width: 2))),
      inputDecorationTheme: const InputDecorationTheme(
        filled: true, fillColor: Color(0xFFFDFBF8),
        border: OutlineInputBorder(borderRadius: BorderRadius.all(Radius.circular(14)), borderSide: BorderSide(color: sandLine, width: 2)),
        enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.all(Radius.circular(14)), borderSide: BorderSide(color: sandLine, width: 2)),
        focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.all(Radius.circular(14)), borderSide: BorderSide(color: teal, width: 2)),
      ),
      cardTheme: CardTheme(color: Colors.white, elevation: 0, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(22), side: const BorderSide(color: sandLine))),
      navigationBarTheme: NavigationBarThemeData(backgroundColor: Colors.white, indicatorColor: coral.withValues(alpha: .18)),
      chipTheme: const ChipThemeData(shape: StadiumBorder()),
    );
  }
}

/// Bande « ruban de signalisation » (accent graphique).
class HazardStripe extends StatelessWidget {
  final double height;
  const HazardStripe({super.key, this.height = 6});
  @override
  Widget build(BuildContext context) => SizedBox(height: height, child: CustomPaint(painter: _HazardPainter(), size: Size.infinite));
}

class _HazardPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    canvas.drawRect(Offset.zero & size, Paint()..color = const Color(0xFFFFF2EE));
    final p = Paint()..color = const Color(0xFFFF9B7D);
    for (double x = -size.height; x < size.width + size.height; x += 24) {
      final path = Path()
        ..moveTo(x, size.height)
        ..lineTo(x + 12, size.height)
        ..lineTo(x + 12 + size.height, 0)
        ..lineTo(x + size.height, 0)
        ..close();
      canvas.drawPath(path, p);
    }
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}
