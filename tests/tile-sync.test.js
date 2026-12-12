import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { syncTiles } from '../scripts/sync-tiles.mjs';
import { checkPaint } from '../scripts/import-tiles.mjs';

test('sync compares committed engraved SVGs and leaves the game untouched on a failed import', async t => {
  const root = mkdtempSync(join(tmpdir(), 'tile-sync-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const repo = join(root, 'source');
  const art = join(repo, 'engraved');
  mkdirSync(art, { recursive: true });
  const git = (...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).trim();
  const commit = () => {
    git('add', '.');
    git('-c', 'user.name=Test', '-c', 'user.email=test@example.org', 'commit', '--no-gpg-sign', '-qm', 'Fixture');
    return git('rev-parse', 'HEAD');
  };
  git('init', '-q');
  for (const suit of 'mpsz') {
    for (const rank of suit === 'z' ? '1234567' : '0123456789') {
      writeFileSync(join(art, rank + suit + '.svg'), '<svg/>');
    }
  }
  const pin = commit();
  const credits = `[engraved designs at revision ${pin.slice(0, 7)}](https://github.com/hiroshi-manabe/mahjong-tiles/tree/${pin}/engraved)`;
  mkdirSync(join(root, 'third_party'));
  mkdirSync(join(root, 'public/tiles'), { recursive: true });
  const creditFile = join(root, 'third_party/tiles.md');
  const atlasFile = join(root, 'public/tiles/faces.svg');
  writeFileSync(creditFile, credits);
  writeFileSync(atlasFile, 'original');

  assert.equal(await syncTiles(repo, { root }), null);
  writeFileSync(join(art, 'README.md'), 'Docs only');
  mkdirSync(join(repo, 'flat'));
  writeFileSync(join(repo, 'flat/1m.svg'), 'Other finish');
  commit();
  writeFileSync(join(art, '1m.svg'), '<svg viewBox="0 0 120 180"/>');
  assert.equal(await syncTiles(repo, { root }), null, 'uncommitted art and unrelated changes are ignored');
  const revision = commit();
  assert.deepEqual(await syncTiles(repo, { root, check: true }), { revision, changed: ['1m'] });
  await assert.rejects(syncTiles(repo, { root }), /120 × 160/);
  rmSync(join(art, '5z.svg'));
  commit();
  await assert.rejects(syncTiles(repo, { root }), /37 regular/);
  assert.equal(readFileSync(creditFile, 'utf8'), credits);
  assert.equal(readFileSync(atlasFile, 'utf8'), 'original');
});

test('render checks reject blank, opaque, wrongly sized or non-red replacement artwork', () => {
  const pixels = Buffer.alloc(192 * 256 * 4);
  const image = { width: 192, height: 256, pixels };
  assert.throws(() => checkPaint({ ...image, width: 120 }, '1m'), /dimensions/);
  assert.throws(() => checkPaint(image, '1m'), /markings/);
  pixels.fill(255);
  assert.throws(() => checkPaint(image, '1m'), /transparent/);
  pixels.fill(0);
  pixels.fill(Buffer.from([20, 25, 30, 255]), 0, 8192);
  assert.throws(() => checkPaint(image, '0m'), /red five/);
  pixels.fill(Buffer.from([196, 30, 48, 255]), 0, 8192);
  checkPaint(image, '0m');
});
