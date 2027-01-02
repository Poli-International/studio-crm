// 1.1.2: the Content-Security-Policy refuses fonts from outside the CRM computer, so a tool that asks Google for
// them shows every font the same. Each tool brings its own.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const PUBLIC = path.join(__dirname, '..', 'public');
const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : [path.join(dir, e.name)]));

describe('fonts come from the CRM computer', () => {
  it('no page, script or style asks Google for a font', () => {
    const asks = files(PUBLIC).filter((f) => /\.(html|js|css)$/.test(f) && /fonts\.(googleapis|gstatic)\.com/.test(fs.readFileSync(f, 'utf8')));
    expect(asks).toEqual([]);
  });

  it('the Tattoo Font Previewer has every font it lists', () => {
    const tool = path.join(PUBLIC, 'tools', 'tattoo-font-previewer');
    const js = files(path.join(tool, 'assets')).filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(f, 'utf8')).join('');
    const css = fs.readFileSync(path.join(tool, 'fonts', 'fonts.css'), 'utf8');
    const listed = [...js.matchAll(/googleFont:`([^`:]+)/g)].map((m) => m[1].replace(/\+/g, ' '));
    expect(listed.length).toBeGreaterThan(100);
    expect(listed.filter((name) => !css.includes(`font-family: '${name}'`))).toEqual([]);
    for (const [, file] of css.matchAll(/url\(\.\/([^)]+)\)/g)) expect(fs.readFileSync(path.join(tool, 'fonts', file)).subarray(0, 4).toString()).toBe('wOF2');
  });
});
