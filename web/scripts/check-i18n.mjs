// Vérifie que chaque texte t('…') du site a sa traduction anglaise, avec les mêmes {variables}.
// Usage : npm run check:i18n
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', 'src');
const enSrc = fs.readFileSync(path.join(root, 'lib', 'i18n-en.ts'), 'utf8');
const en = new Map();
const visitEn = (n) => {
  if (ts.isPropertyAssignment(n) && ts.isStringLiteral(n.name) && ts.isStringLiteral(n.initializer)) en.set(n.name.text, n.initializer.text);
  ts.forEachChild(n, visitEn);
};
visitEn(ts.createSourceFile('i18n-en.ts', enSrc, ts.ScriptTarget.Latest, true));

// Traductions arabes (Maroc, Algérie, Tunisie) : mêmes clés que l'anglais, mêmes {variables}
const arSrc = fs.readFileSync(path.join(root, 'lib', 'i18n-ar.ts'), 'utf8');
const ar = new Map();
const visitAr = (n) => {
  if (ts.isPropertyAssignment(n) && ts.isStringLiteral(n.name) && ts.isStringLiteral(n.initializer)) ar.set(n.name.text, n.initializer.text);
  ts.forEachChild(n, visitAr);
};
visitAr(ts.createSourceFile('i18n-ar.ts', arSrc, ts.ScriptTarget.Latest, true));

const problems = [];
const vars = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
const walk = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.tsx?$/.test(e.name) && !p.endsWith('i18n-en.ts')) scan(p);
  }
};
// Tables de libellés traduites à l'affichage (t(variable)) : chaque texte doit aussi être traduit.
const TABLES = new Set(['STATUS_UI', 'UNSUITABLE_WHY', 'BASIS', 'MESSAGES', 'AVAIL', 'KINDS', 'STEPS', 'SERVICES', 'SAFETY_TIPS', 'HOW_IT_WORKS']);
const TABLE_FIELDS = new Set(['label', 'title', 'text', 'alt']);
const isText = (s) => /\p{L}/u.test(s) && !/^[A-Z_]+$/.test(s) && !/^#|^[a-z]+(-[a-z0-9]+)*$/.test(s);
function checkTable(sf, file, decl) {
  const visit = (n) => {
    if (ts.isStringLiteral(n) && isText(n.text)) {
      const p = n.parent;
      const keyOfObject = ts.isPropertyAssignment(p) && p.name === n;
      const field = ts.isPropertyAssignment(p) && p.initializer === n ? p.name.getText(sf) : null;
      const inArray = ts.isArrayLiteralExpression(p);
      const wanted = !keyOfObject && (inArray ? !(ts.isArrayLiteralExpression(p) && p.elements.indexOf(n) === 0 && decl.name.getText(sf) === 'STEPS' && file.includes('onboarding')) : field == null || TABLE_FIELDS.has(field) || /^[A-Z_]+$/.test(field));
      if (wanted && (field == null || !['tone', 'color', 'icon', 'photo'].includes(field)) && !en.has(n.text)) {
        problems.push(`${path.relative(root, file)}:${sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1} sans traduction (${decl.name.getText(sf)}) : ${n.text}`);
      }
    }
    ts.forEachChild(n, visit);
  };
  if (decl.initializer) visit(decl.initializer);
}
function scan(file) {
  const sf = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  for (const st of sf.statements) {
    if (ts.isVariableStatement(st)) for (const d of st.declarationList.declarations) if (TABLES.has(d.name.getText(sf))) checkTable(sf, file, d);
  }
  const visit = (n) => {
    if (ts.isCallExpression(n) && n.expression.getText(sf) === 't' && n.arguments[0]) {
      const a = n.arguments[0];
      if (ts.isStringLiteral(a) || ts.isNoSubstitutionTemplateLiteral(a)) {
        const where = `${path.relative(root, file)}:${sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1}`;
        const tr = en.get(a.text);
        if (tr == null) problems.push(`${where} sans traduction : ${a.text}`);
        else if (vars(tr) !== vars(a.text)) problems.push(`${where} variables différentes : ${a.text} → ${tr}`);
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
}
walk(root);
for (const [k, v] of en) {
  const a = ar.get(k);
  if (a == null) problems.push(`sans traduction arabe : ${k}`);
  else if (vars(a) !== vars(k)) problems.push(`variables différentes (arabe) : ${k} → ${a}`);
}
for (const k of ar.keys()) if (!en.has(k)) problems.push(`traduction arabe en trop : ${k}`);
if (problems.length) {
  console.error(problems.join('\n'));
  console.error(`\n${problems.length} problème(s) de traduction.`);
  process.exit(1);
}
console.log(`Traductions OK (${en.size} entrées, anglais et arabe).`);
