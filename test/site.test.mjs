import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { site } from '../scripts/site.mjs';

const docs = fileURLToPath(new URL('../docs/', import.meta.url)), plain = (b) => b.toString().replace(/\r/g, '');

test('the website shows the tool as it is now', async () => {
  for (const [f, want] of await site()) {
    const have = fs.readFileSync(path.join(docs, f)), same = f.endsWith('.woff2') ? have.equals(want) : plain(have) === plain(want);
    assert.ok(same, `docs/${f} is out of date. Run npm run site.`);
  }
});
test('everything the website and the README point to is there', () => {
  const there = (dir, link) => fs.existsSync(path.join(docs, dir, link.split(/[?#]/)[0]));
  const page = fs.readFileSync(path.join(docs, 'index.html'), 'utf8'), readme = fs.readFileSync(path.join(docs, '../README.md'), 'utf8');
  for (const [, link] of page.matchAll(/(?:href|src)="(?!https?:|#)([^"]+)"/g)) assert.ok(there('.', link), `docs/index.html points to ${link}`);
  for (const [, id] of page.matchAll(/href="#([^"]+)"/g)) assert.match(page, new RegExp(`id="${id}"`));
  for (const [, link] of readme.matchAll(/(?:\]\(|src="|srcset="|href=")(?:https:\/\/raw\.githubusercontent\.com\/garvrao80\/whoasked\/main\/)?(?!https?:|#|\.\.\/\.\.)([^)"\s]+)/g)) assert.ok(there('..', link), `README.md points to ${link}`);
});
