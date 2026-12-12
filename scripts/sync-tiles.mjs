// Compare committed blobs only. Never execute code or follow links in the artwork checkout.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const link = /\[engraved designs at revision ([0-9a-f]{7})\]\(https:\/\/github\.com\/hiroshi-manabe\/mahjong-tiles\/tree\/([0-9a-f]{40})\/engraved\)/;
const base = fileURLToPath(new URL('../', import.meta.url));

function git(repo, ...args) {
  return execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 });
}

function sources(repo, ref) {
  const files = new Map();
  for (const entry of git(repo, 'ls-tree', '-rz', ref + ':engraved').split('\0')) {
    if (!/\.svg$/i.test(entry)) continue;
    const match = /^100644 blob ([0-9a-f]{40})\t([0-9][mps]|[1-7]z)\.svg$/.exec(entry);
    assert(match, 'Unexpected file or link in engraved/. Review the new tile format.');
    files.set(match[2], match[1]);
  }
  assert.equal(files.size, 37, 'Expected 37 regular engraved SVG files');
  return files;
}

export async function syncTiles(repo, { root = base, check = false } = {}) {
  const creditsPath = join(root, 'third_party/tiles.md');
  const atlasPath = join(root, 'public/tiles/faces.svg');
  const credits = readFileSync(creditsPath, 'utf8');
  const pin = credits.match(link);
  assert(pin && pin[2].startsWith(pin[1]), 'Missing or inconsistent revision in third_party/tiles.md');
  const revision = git(repo, 'rev-parse', 'HEAD').trim();
  assert.match(revision, /^[0-9a-f]{40}$/);
  const old = sources(repo, pin[2]);
  const current = sources(repo, revision);
  const changed = new Set([...current.keys()].filter(code => old.get(code) !== current.get(code)));
  if (!changed.size) return null;
  git(repo, 'merge-base', '--is-ancestor', pin[2], revision);
  if (!check) {
    const { buildAtlas } = await import('./import-tiles.mjs');
    const previous = readFileSync(atlasPath, 'utf8');
    const atlas = buildAtlas(code => git(repo, 'cat-file', 'blob', current.get(code)), { previous, changed });
    const updated = credits.replace(link,
      `[engraved designs at revision ${revision.slice(0, 7)}](https://github.com/hiroshi-manabe/mahjong-tiles/tree/${revision}/engraved)`);
    writeFileSync(atlasPath, atlas);
    writeFileSync(creditsPath, updated);
  }
  return { revision, changed: [...changed] };
}

if (import.meta.main) {
  const [, , repo, option] = process.argv;
  assert(repo && (!option || option === '--check'), 'Usage: node scripts/sync-tiles.mjs <tile checkout> [--check]');
  try {
    const result = await syncTiles(repo, { check: option === '--check' });
    const message = result
      ? `Engraved tiles at [${result.revision.slice(0, 7)}](https://github.com/hiroshi-manabe/mahjong-tiles/commit/${result.revision}) changed: ${result.changed.join(', ')}.`
      : 'Engraved tiles are up to date. No publication needed.';
    console.log(message);
    if (process.env.GITHUB_STEP_SUMMARY && (!result || option !== '--check')) {
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, message + '\n');
    }
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, 'revision=' + (result?.revision ?? '') + '\n');
  } catch (error) {
    console.error('Tile synchronization stopped. Review the upstream files and importer before publishing.', error);
    process.exitCode = 1;
  }
}
