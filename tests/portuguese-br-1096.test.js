import { describe, it, expect } from 'vitest';
import fs from 'fs';
import { AFTERCARE_TRANSLATIONS, addAftercareTranslations } from '../src/aftercare-texts.js';

// 1.0.96: Portuguese is Brazilian everywhere a studio or a client reads it every day.
// The tools' long help pages (documentation-pt.html) are still European and are not checked here.
const root = new URL('../', import.meta.url);
const read = (p) => fs.readFileSync(new URL(p, root), 'utf8');
const EUROPEAN = /(?<![\p{L}-])(utilizador(es|a)?|ficheiros?|ecrãs?|telemóve(l|is)|palavras?-passe|registos?|registad[oa]s?|registar|contactos?|equipas?|receção|secções|secção|definições|descarreg(ar|ue|ado)|maquilhagem|morada|joalharia|húmid[oa]s?|connosco|partilhar|aluguer|infeção|desinfeção|encriptad[oa]s?|cópia de segurança|em linha de)(?!\p{L})/giu;
const block = (s, from) => s.slice(s.indexOf(from), s.indexOf('\n  th: {', s.indexOf(from)));

describe('Brazilian Portuguese (1.0.96)', () => {
  it('no European words in the menus, the server texts, the guide, the forms and the tools', () => {
    const texts = {
      menus: Object.values(JSON.parse(read('public/i18n/pt.json'))).join('\n'),
      aftercare: Object.values(AFTERCARE_TRANSLATIONS).map((t) => JSON.stringify(t.pt)).join('\n'),
      emails: block(read('src/email.js'), '\n  pt: {'),
      'sign-in': read('src/access.js').split('\n').find((l) => l.startsWith('  pt: {')),
      kiosk: read('public/kiosk.html').split('\n').find((l) => l.startsWith('    pt: {')),
      guide: read('docs/user-guide/pt.md'),
    };
    for (const dir of fs.readdirSync(new URL('public/tools/', root))) {
      for (const f of [`js/i18n/pt.js`, `js/locales/pt.js`, `js/locales/pt-timeline.js`, `js/i18n-pt.js`]) {
        // the values only: the names before the colon are not shown
        if (fs.existsSync(new URL(`public/tools/${dir}/${f}`, root))) texts[`${dir}/${f}`] = read(`public/tools/${dir}/${f}`).replace(/^\s*["'\w.\\-]+\s*:/gm, '');
      }
    }
    expect(Object.keys(texts).length).toBeGreaterThan(14);
    const found = Object.entries(texts).flatMap(([name, s]) => (s.match(EUROPEAN) || []).map((w) => `${name}: ${w}`));
    expect(found).toEqual([]);
  });

  it('in the piercing tools a tongue is a tongue, not a language', () => {
    for (const f of ['healing-tracker/js/locales/pt-timeline.js', 'jewelry-size-visualizer/js/i18n/pt.js']) {
      expect(read(`public/tools/${f}`)).toMatch(/[Ll]íngua/);
      expect(read(`public/tools/${f}`)).not.toMatch(/(do|no) idioma (é|dupla)|Inchaço[^"]*idioma/);
    }
  });

  it('a saved aftercare sheet with our old European text is updated, the studio\'s own text is not', () => {
    const old = { title: 'Cuidados após maquilhagem permanente: sobrancelhas e lábios', description: 'Orientações para manter o pigmento após microblading, sobrancelhas em pó e lip blush.', steps: ['Mantenha a zona seca (água, suor, vapor) durante 7 dias.', 'O nosso passo com o penso'] };
    const tpl = [{ id: 'pmu', title: 'PMU', steps: ['a'], translations: { pt: old } }];
    addAftercareTranslations(tpl);
    addAftercareTranslations(tpl);   // the CRM does this at every start
    const now = AFTERCARE_TRANSLATIONS.pmu.pt;
    expect(tpl[0].translations.pt).toMatchObject({ title: now.title, description: now.description, steps: [now.steps[1], 'O nosso passo com o penso'] });
  });
});

describe('tool texts are not half English (1.0.96)', () => {
  it('the tools that were machine-mixed: whole sentences are translated', () => {
    const bad = [];
    const english = /(?<![\p{L}/.@-])(the|with|and|from|which|your|after|when|every|must|should)(?![\p{L}/.@-])/giu;
    for (const l of ['fr', 'it', 'de', 'es', 'nl', 'pt']) {
      for (const f of [`piercing-angle-guide/js/i18n/${l}.js`, `autoclave-calculator/js/i18n/${l}.js`, `material-certification-checker/js/i18n/${l}.js`, `healing-tracker/js/locales/${l}-timeline.js`]) {
        for (const line of read(`public/tools/${f}`).split('\n')) {
          const v = line.replace(/^\s*"(?:[^"\\]|\\.)*"\s*:/, '');
          if (/^\s*(\/\/|\*|\/\*)/.test(line) || /"(full_name|organization)"/.test(line) || /<iframe|https?:/.test(v)) continue;
          // in the healing timelines one English word is enough: "Can change bijou at 6+ weeks", "Less gonflement"
          const one = f.endsWith('-timeline.js') && /(?<!\p{L})(can|less|heavy|decreas\w*|ensure|occasional|weeks?|months?|holes|swelling|jewelry|spray(?=[^"]*(into|outside|carefully)))(?!\p{L})/iu.test(v) && !/Week \d/.test(v);
          if (one || new Set((v.match(english) || []).map((w) => w.toLowerCase())).size > 1) bad.push(`${f}: ${v.trim().slice(0, 120)}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it('no text is written without its accents', () => {
    const plain = {
      pt: /(?<![\p{L}/.-])(nao|configuracao|informacao|relatorio|tambem|codigo|possivel|obrigatorio)(?![\p{L}/.:-])/giu,
      es: /(?<![\p{L}/.-])(configuracion|informacion|tambien|proteccion|sesion|codigo|segun|obligacion)(?![\p{L}/.:-])/giu,
      de: /(?<![\p{L}/.-])(fuer|ueber|koennen|pruefen|loeschen|bestaetigen)(?![\p{L}/.:-])/giu,
    };
    const found = [];
    const look = (name, lang, s) => found.push(...(s.match(plain[lang]) || []).map((w) => `${name}: ${w}`));
    const values = (s) => s.replace(/^\s*["'\w.\\-]+\s*:/gm, '');
    for (const lang of ['pt', 'es', 'de']) {
      look('menus', lang, Object.values(JSON.parse(read(`public/i18n/${lang}.json`))).join('\n'));
      look('ink decoder', lang, read('public/tools/ink-ingredient-decoder/assets/index-CLxceSbv.js').replace(/[\w$]+:/g, ''));
      for (const dir of fs.readdirSync(new URL('public/tools/', root))) for (const f of [`js/i18n/${lang}.js`, `js/locales/${lang}.js`]) {
        if (fs.existsSync(new URL(`public/tools/${dir}/${f}`, root))) look(`${dir}/${f}`, lang, values(read(`public/tools/${dir}/${f}`)));
      }
    }
    expect(found).toEqual([]);
  });
});
