// node scripts/build-guide.cjs
// Builds public/guide/<lang>.html from docs/USER-GUIDE.md (en) and docs/user-guide/<lang>.md.
// The Docs tab shows the page for the CRM's current language.
// Markdown subset used by the guide: # / ## headings, "1." lists, paragraphs, **bold**, `code`, [links](https://...).
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'public', 'guide');
const LANGS = ['en', 'fr', 'it', 'de', 'es', 'nl', 'pt', 'th'];

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const inline = (s) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  .replace(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');

function toHtml(md) {
  const out = [];
  let list = '';   // 'ol' (1. 2. 3.), 'ul' (- ) or none
  let title = '';
  for (const line of md.replace(/\r\n/g, '\n').split('\n')) {
    const t = line.trim();
    const li = t.match(/^\d+\.\s+(.*)$/) || t.match(/^-\s+(.*)$/);
    const kind = li ? (t.startsWith('-') ? 'ul' : 'ol') : '';
    if (list && list !== kind) { out.push(`</${list}>`); list = ''; }
    if (!t) continue;
    if (t.startsWith('## ')) out.push(`<h2>${inline(t.slice(3))}</h2>`);
    else if (t.startsWith('# ')) { title = t.slice(2); out.push(`<h1>${inline(title)}</h1>`); }
    else if (li) { if (!list) { out.push(`<${kind}>`); list = kind; } out.push(`<li>${inline(li[1])}</li>`); }
    else out.push(`<p>${inline(t)}</p>`);
  }
  if (list) out.push(`</${list}>`);
  return { title, body: out.join('\n') };
}

const CSS = `body{margin:0;padding:24px;background:#0F172A;color:#E2E8F0;font:15px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:760px;margin:0 auto}@media (max-width:480px){body{padding:12px 10px}}h1{font-size:1.6rem;color:#F8FAFC}h2{font-size:1.15rem;color:#38BDF8;margin-top:1.8em}
code{background:#1E293B;padding:1px 5px;border-radius:4px;font-size:0.9em}strong{color:#F8FAFC}li{margin:4px 0}a{color:#38BDF8}`;

const sourceOf = (lang) => (lang === 'en' ? path.join(ROOT, 'docs', 'USER-GUIDE.md') : path.join(ROOT, 'docs', 'user-guide', `${lang}.md`));

function page(lang) {
  const { title, body } = toHtml(fs.readFileSync(sourceOf(lang), 'utf8'));
  return `<!DOCTYPE html>\n<html lang="${lang}">\n<head>\n<meta charset="UTF-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n` +
    `<meta name="robots" content="noindex">\n<title>${esc(title)}</title>\n<style>${CSS}</style>\n</head>\n<body>\n<main>\n${body}\n</main>\n</body>\n</html>\n`;
}

// tests/docs.test.js checks the committed pages against page(), so an edited guide that was not rebuilt fails.
module.exports = { LANGS, sourceOf, page };

if (require.main === module) {
  fs.mkdirSync(OUT, { recursive: true });
  let built = 0;
  for (const lang of LANGS) {
    if (!fs.existsSync(sourceOf(lang))) { console.warn('missing', path.relative(ROOT, sourceOf(lang))); continue; }
    fs.writeFileSync(path.join(OUT, `${lang}.html`), page(lang));
    built++;
  }
  console.log(`built ${built} guide pages in public/guide/`);
}
