import { describe, it, expect } from 'vitest';
import fs from 'fs';
import { AFTERCARE_TRANSLATIONS, addAftercareTranslations } from '../src/aftercare-texts.js';

// 1.0.95: mistakes in the translated consent forms. The wording before is kept in each entry (`es_before_1095`):
// a form a studio saved in its own language holds the old sentence, and is corrected when it is opened.
const page = { exports: {} }; // a browser script: run with a `module` to read what it exports
new Function('module', fs.readFileSync(new URL('../public/tools/form-builder/js/form-translator.js', import.meta.url), 'utf8'))(page);
const { FormTranslator, TRANSLATION_DICTIONARY } = page.exports;
const langs = ['en', 'fr', 'it', 'de', 'es', 'nl', 'pt', 'th'];
const olds = Object.entries(TRANSLATION_DICTIONARY).flatMap(([en, entry]) =>
  Object.keys(entry).filter((k) => !langs.includes(k)).map((k) => ({ en, entry, k, lang: k.slice(0, 2) })));
const say = (start, lang) => TRANSLATION_DICTIONARY[Object.keys(TRANSLATION_DICTIONARY).find((k) => k.startsWith(start))][lang];

describe('consent form wording (1.0.95)', () => {
  it('a saved form with the old wording gets the corrected one, and still changes language', () => {
    expect(olds.length).toBeGreaterThan(40);
    for (const { en, entry, k, lang } of olds) {
      expect(k).toBe(`${lang}_before_1095`);
      expect(entry[k], en).not.toBe(entry[lang]);
      const form = (l) => FormTranslator.translateForm({ name: 'x', sections: [{ title: 'x', fields: [{ type: 'checkbox', label: entry[k], options: [entry[k]] }] }] }, l).sections[0].fields[0];
      for (const l of [lang, 'en']) expect(form(l)).toMatchObject({ label: entry[l], options: [entry[l]] });
    }
  });

  it('the declarations say what the English says', () => {
    expect(say('DECLARATION OF REFLECTION: I affirm that I am of sound mind, in full capacity of reflection, not under', 'es')).toMatch(/alcohol ni de las drogas/);
    expect(say('CAPACITY OF REFLECTION: I affirm', 'nl')).not.toMatch(/medicijnen/);
    expect(say('I understand the inherent risks of tattooing', 'es')).toMatch(/cicatrices/);
    expect(say('LEGAL CUSTODY CERTIFICATION', 'de')).toMatch(/^SORGERECHTLICHE.*Sorgerecht habe/);
  });

  it('the English: a doctor "may" be needed, retinol 4 weeks everywhere', () => {
    const templates = fs.readFileSync(new URL('../public/tools/form-builder/js/templates.js', import.meta.url), 'utf8');
    expect(templates).not.toMatch(/legally required to obtain|within 14 days\)|Mandatory Physician \/ Doctor/);
    for (const start of ['IMPORTANT: Clients with conditions', 'Physician / Doctor Clearance', 'Accutane (within 12 months)']) {
      const key = Object.keys(TRANSLATION_DICTIONARY).find((k) => k.startsWith(start));
      expect(templates, start).toContain(`'${key}'`);   // the form and the dictionary use the same sentence
      expect(TRANSLATION_DICTIONARY[key].en).toBe(key);
    }
    for (const l of langs) expect(say('Accutane (within 12 months)', l), l).not.toMatch(/14/);
  });

  it('a saved aftercare sheet: our wrong sentence is corrected, the studio\'s own is kept', () => {
    const es = AFTERCARE_TRANSLATIONS.pmu ? 'pmu' : Object.keys(AFTERCARE_TRANSLATIONS).find((id) => /microblading/.test(AFTERCARE_TRANSLATIONS[id].es.description));
    const sheet = { id: es, translations: { es: { title: 'x', description: 'Pautas para conservar el pigmento tras microblading, cejas empolvadas y lip blush.', steps: ['El paso de nuestro estudio.'] } } };
    addAftercareTranslations([sheet]);
    expect(sheet.translations.es.description).toBe(AFTERCARE_TRANSLATIONS[es].es.description);
    expect(sheet.translations.es.steps).toEqual(['El paso de nuestro estudio.']);
  });

  it('the medical questions keep one answer per English answer', () => {
    const t = JSON.parse(fs.readFileSync(new URL('../public/tools/form-builder/i18n.json', import.meta.url), 'utf8'));
    expect(JSON.stringify(t)).not.toMatch(/ณ์หยุดยาก|ละลายละลาย/);
    for (const l of langs) expect(t[l].medical.conditions.options, l).toHaveLength(t.en.medical.conditions.options.length);
  });
});
