import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/api.dart';
import '../../core/config.dart';
import '../../core/country.dart';
import '../../core/country_notice.dart';
import '../../core/i18n.dart';
import '../../core/theme.dart';
import '../../widgets/address_search.dart';
import '../../widgets/common.dart';
import '../pro/company_screen.dart';
import '../pro/dossier_screen.dart';
import 'otp_screen.dart';

/// Inscription d'un professionnel, comme sur le site (/pro/inscription) : dépanneur indépendant ou entreprise
/// de dépannage. Code de vérification, puis ouverture du dossier (prestations, zone, véhicule, justificatifs).
class ProRegisterScreen extends StatefulWidget {
  const ProRegisterScreen({super.key});
  @override
  State<ProRegisterScreen> createState() => _ProRegisterScreenState();
}

class _ProRegisterScreenState extends State<ProRegisterScreen> {
  String? kind; // INDEPENDENT | COMPANY, choisi sur le premier écran
  final first = TextEditingController(), last = TextEditingController(), phone = TextEditingController(), email = TextEditingController(), city = TextEditingController(), pwd = TextEditingController();
  final siret = TextEditingController(), legalStatus = TextEditingController(text: 'Micro-entreprise'), address = TextEditingController();
  final legalName = TextEditingController(), tradeName = TextEditingController(), vat = TextEditingController(), headOffice = TextEditingController(), representative = TextEditingController(), billingEmail = TextEditingController();
  bool ownerIsTechnician = true, terms = false, privacy = false, busy = false, showPwd = false;
  final form = GlobalKey<FormState>();

  bool get fr => CountryStore.I.code == 'FR';
  String get bizLabel => '${CountryStore.I.current?['businessIdLabel'] ?? 'SIRET'}';

  String? required(String? v) => (v ?? '').trim().isEmpty ? tr('Champ obligatoire') : null;
  String? emailRule(String? v) => RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch((v ?? '').trim()) ? null : tr('Adresse e-mail invalide');
  String? optionalEmail(String? v) => (v ?? '').trim().isEmpty ? null : emailRule(v);
  String? passwordRule(String? v) => RegExp(r'^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{10,128}$').hasMatch(v ?? '') ? null : tr('10 caractères, majuscule, minuscule, chiffre');
  String? bizRule(String? v) {
    final s = (v ?? '').replaceAll(' ', '');
    if (s.isEmpty) return tr('Champ obligatoire');
    if (fr && !RegExp(r'^\d{14}$').hasMatch(s)) return tr('14 chiffres');
    if (!RegExp(r'^[A-Za-z0-9][A-Za-z0-9 .\/-]{3,29}$').hasMatch(v!.trim())) return tr('Numéro d’entreprise invalide');
    return null;
  }

  String biz(TextEditingController c) => fr ? c.text.replaceAll(' ', '') : c.text.trim();
  String? opt(TextEditingController c) => c.text.trim().isEmpty ? null : c.text.trim();

  Map<String, dynamic> get body {
    final acc = {
      'firstName': first.text.trim(), 'lastName': last.text.trim(), 'phone': phone.text.trim(), 'email': email.text.trim(),
      'city': city.text.trim(), 'password': pwd.text, 'acceptTerms': terms, 'acceptPrivacy': privacy,
    };
    if (kind == 'INDEPENDENT') {
      return {'accountType': kind, 'account': acc, 'siret': biz(siret), 'legalStatus': legalStatus.text.trim(), if (opt(address) != null) 'address': opt(address)};
    }
    return {
      'accountType': kind, 'account': acc, 'ownerIsTechnician': ownerIsTechnician,
      'company': {
        'legalName': legalName.text.trim(), if (opt(tradeName) != null) 'tradeName': opt(tradeName), 'siret': biz(siret), if (opt(vat) != null) 'vatNumber': opt(vat),
        'headOfficeAddress': headOffice.text.trim(), 'billingAddress': headOffice.text.trim(),
        'legalRepresentative': opt(representative) ?? '${first.text.trim()} ${last.text.trim()}',
        'billingEmail': opt(billingEmail) ?? email.text.trim(),
      },
    };
  }

  Future<void> submit() async {
    if (!form.currentState!.validate()) return;
    setState(() => busy = true);
    final r = await runAction(context, () => Api.I.post('/providers/register', body));
    if (mounted) setState(() => busy = false);
    if (r is Map && mounted) {
      final company = kind == 'COMPANY';
      final technician = !company || ownerIsTechnician;
      Navigator.push(context, MaterialPageRoute(builder: (_) => OtpScreen(
            phone: r['phone'] ?? phone.text.trim(), devCode: r['devCode'], channel: r['channel'], sentTo: r['sentTo'],
            verifyPath: '/auth/verify-phone', resendPath: '/auth/send-otp',
            // Compte vérifié : on ouvre directement le dossier à compléter (le responsable qui n'intervient pas
            // arrive déjà sur l'espace entreprise)
            next: company ? (technician ? (_) => const CompanyScreen() : null) : (_) => const ProDossierScreen(),
          )));
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(
          title: Text(tr('Devenir dépanneur partenaire')),
          leading: kind == null ? null : BackButton(onPressed: () => setState(() => kind = null)),
        ),
        body: kind == null ? _choice() : _form(),
      );

  Widget _choice() => ListView(padding: const EdgeInsets.all(20), children: [
        Text(tr('Recevez des missions près de chez vous. Votre dossier (identité, numéro d’entreprise, véhicules) est vérifié avant activation.'), style: const TextStyle(color: Colors.black54)),
        const SizedBox(height: 20),
        _KindCard(key: const Key('pro-kind-independent'), icon: Icons.person_pin_circle_rounded, title: tr('Dépanneur indépendant'), text: tr('Vous intervenez vous-même, avec votre propre véhicule.'), onTap: () => setState(() => kind = 'INDEPENDENT')),
        const SizedBox(height: 12),
        _KindCard(key: const Key('pro-kind-company'), icon: Icons.business_rounded, title: tr('Entreprise de dépannage'), text: tr('Vous gérez une équipe de dépanneurs et une flotte de véhicules.'), onTap: () => setState(() => kind = 'COMPANY')),
        const SizedBox(height: 20),
        _steps(),
      ]);

  Widget _steps() => Card(
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(tr('Comment ça marche'), style: const TextStyle(fontWeight: FontWeight.w800, color: Brand.petrol)),
            const SizedBox(height: 8),
            for (final (i, s) in [tr('Créez votre compte (2 minutes)'), tr('Complétez votre dossier : prestations, zone, véhicule'), tr('Nous vérifions votre dossier, vous êtes prévenu par notification'), tr('Passez en ligne et recevez des missions')].indexed)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 4),
                child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  CircleAvatar(radius: 11, backgroundColor: Brand.coral, child: Text('${i + 1}', style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w800))),
                  const SizedBox(width: 10),
                  Expanded(child: Text(s)),
                ]),
              ),
          ]),
        ),
      );

  Widget _section(String t) => Padding(padding: const EdgeInsets.only(top: 18, bottom: 4), child: Text(t, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16, color: Brand.petrol)));

  Widget _field(TextEditingController c, String label, {Key? key, String? Function(String?)? validator, TextInputType? type, String? hint, String? helper, bool obscure = false, Widget? suffix, Iterable<String>? autofill, TextCapitalization caps = TextCapitalization.none, int? maxLength}) => Padding(
        padding: const EdgeInsets.only(top: 6),
        child: TextFormField(
          key: key, controller: c, validator: validator, keyboardType: type, obscureText: obscure, autofillHints: autofill, textCapitalization: caps, maxLength: maxLength,
          autovalidateMode: AutovalidateMode.onUserInteraction,
          decoration: InputDecoration(labelText: label, hintText: hint, helperText: helper, suffixIcon: suffix, counterText: ''),
        ),
      );

  Widget _form() {
    final company = kind == 'COMPANY';
    return Form(
      key: form,
      child: AutofillGroup(
        child: ListenableBuilder(
          listenable: CountryStore.I,
          builder: (context, _) => ListView(padding: const EdgeInsets.fromLTRB(20, 8, 20, 32), children: [
            Chip(avatar: Icon(company ? Icons.business_rounded : Icons.person_pin_circle_rounded, size: 18), label: Text(company ? tr('Entreprise de dépannage') : tr('Dépanneur indépendant'))),
            _section(tr('Votre compte')),
            Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
              Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(tr('Pays d’activité'), style: const TextStyle(fontSize: 12, color: Colors.black54)), const SizedBox(height: 4), const CountryPicker(key: Key('pro-country'), showName: true)]),
              const SizedBox(width: 12),
              Expanded(child: _field(city, tr('Ville'), key: const Key('pro-city'), validator: required, autofill: const [AutofillHints.addressCity], caps: TextCapitalization.words, maxLength: 120)),
            ]),
            const CountryNotice(),
            _field(first, tr('Prénom'), key: const Key('pro-first'), validator: required, autofill: const [AutofillHints.givenName], caps: TextCapitalization.words, maxLength: 80),
            _field(last, tr('Nom'), key: const Key('pro-last'), validator: required, autofill: const [AutofillHints.familyName], caps: TextCapitalization.words, maxLength: 80),
            _field(phone, tr('Téléphone mobile{v}', {'v': CountryStore.I.current != null ? ' (${CountryStore.I.current!['phonePrefix']})' : ''}), key: const Key('pro-phone'), validator: required, type: TextInputType.phone, hint: CountryStore.I.phoneHint, autofill: const [AutofillHints.telephoneNumber]),
            _field(email, tr('E-mail'), key: const Key('pro-email'), validator: emailRule, type: TextInputType.emailAddress, autofill: const [AutofillHints.email], helper: tr('Un code de vérification vous sera envoyé')),
            _field(pwd, tr('Mot de passe'), key: const Key('pro-password'), validator: passwordRule, obscure: !showPwd, helper: tr('10 caractères, majuscule, minuscule, chiffre'), autofill: const [AutofillHints.newPassword],
                suffix: IconButton(tooltip: showPwd ? tr('Masquer le mot de passe') : tr('Afficher le mot de passe'), icon: Icon(showPwd ? Icons.visibility_off : Icons.visibility), onPressed: () => setState(() => showPwd = !showPwd))),
            if (!company) ...[
              _section(tr('Votre activité')),
              _field(siret, bizLabel, key: const Key('pro-siret'), validator: bizRule, type: fr ? TextInputType.number : TextInputType.text, helper: fr ? tr('14 chiffres') : null, maxLength: fr ? 17 : 30),
              _field(legalStatus, tr('Statut juridique'), maxLength: 80),
              _field(address, tr('Adresse professionnelle'), autofill: const [AutofillHints.fullStreetAddress], maxLength: 300),
            ] else ...[
              _section(tr('Votre entreprise')),
              _field(legalName, tr('Raison sociale'), key: const Key('pro-legal-name'), validator: (v) => (v ?? '').trim().length < 2 ? tr('Champ obligatoire') : null, caps: TextCapitalization.words, maxLength: 160),
              _field(tradeName, tr('Nom commercial'), caps: TextCapitalization.words, maxLength: 160),
              _field(siret, bizLabel, key: const Key('pro-siret'), validator: bizRule, type: fr ? TextInputType.number : TextInputType.text, helper: fr ? tr('14 chiffres') : null, maxLength: fr ? 17 : 30),
              _field(vat, tr('N° TVA intracommunautaire'), maxLength: 20),
              _field(headOffice, tr('Adresse du siège'), key: const Key('pro-head-office'), validator: (v) => (v ?? '').trim().length < 5 ? tr('Adresse complète, s’il vous plaît') : null, autofill: const [AutofillHints.fullStreetAddress], maxLength: 300),
              _field(representative, tr('Représentant légal'), hint: tr('Vous par défaut'), caps: TextCapitalization.words, maxLength: 160),
              _field(billingEmail, tr('E-mail de facturation'), hint: tr('Votre e-mail par défaut'), validator: optionalEmail, type: TextInputType.emailAddress),
              SwitchListTile(key: const Key('pro-owner-technician'), contentPadding: EdgeInsets.zero, value: ownerIsTechnician, onChanged: (v) => setState(() => ownerIsTechnician = v), title: Text(tr('J’interviens moi-même sur le terrain')), subtitle: Text(tr('Vous pourrez ajouter vos dépanneurs juste après'))),
            ],
            const SizedBox(height: 8),
            CheckboxListTile(key: const Key('pro-terms'), value: terms, onChanged: (v) => setState(() => terms = v!), contentPadding: EdgeInsets.zero, controlAffinity: ListTileControlAffinity.leading,
                title: Text(tr('J’accepte les conditions générales et le mandat de facturation')), secondary: _legal('/legal/cgu')),
            CheckboxListTile(key: const Key('pro-privacy'), value: privacy, onChanged: (v) => setState(() => privacy = v!), contentPadding: EdgeInsets.zero, controlAffinity: ListTileControlAffinity.leading,
                title: Text(tr('J’ai lu la politique de confidentialité')), secondary: _legal('/legal/confidentialite')),
            const SizedBox(height: 12),
            BusyButton(tr('Créer mon compte professionnel'), key: const Key('pro-submit'), busy: busy, onPressed: terms && privacy ? submit : null),
          ]),
        ),
      ),
    );
  }

  Widget _legal(String path) => IconButton(tooltip: tr('Lire'), icon: const Icon(Icons.open_in_new, size: 20), onPressed: () => launchUrl(Uri.parse('${AppConfig.webUrl}$path'), mode: LaunchMode.externalApplication));
}

class _KindCard extends StatelessWidget {
  final IconData icon;
  final String title, text;
  final VoidCallback onTap;
  const _KindCard({super.key, required this.icon, required this.title, required this.text, required this.onTap});
  @override
  Widget build(BuildContext context) => Card(
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Row(children: [
              CircleAvatar(radius: 26, backgroundColor: Brand.coral.withValues(alpha: .12), child: Icon(icon, color: Brand.coral, size: 28)),
              const SizedBox(width: 14),
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(title, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16, color: Brand.petrol)),
                const SizedBox(height: 2),
                Text(text, style: const TextStyle(color: Colors.black54)),
              ])),
              const Icon(Icons.chevron_right),
            ]),
          ),
        ),
      );
}
