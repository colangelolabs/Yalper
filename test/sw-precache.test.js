import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const appDir = fileURLToPath(new URL('../app/', import.meta.url));

function filesUnder(dir, prefix = '') {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name.startsWith('.')) return [];
    const path = prefix + entry.name;
    return entry.isDirectory() ? filesUnder(join(dir, entry.name), `${path}/`) : [path];
  });
}

const deployed = filesUnder(appDir).filter((file) => file !== 'sw.js');
const source = readFileSync(join(appDir, 'sw.js'), 'utf8');
const match = source.match(/const PRECACHE = (\[[\s\S]*?\]);/);
assert.ok(match, 'sw.js has a PRECACHE array');
const precache = JSON.parse(match[1]);

test('every deployed file is precached', () => {
  const missing = deployed.filter((file) => !precache.includes(file));
  assert.deepEqual(missing, []);
});

test('every precache entry is a deployed file, or "./" for the page itself', () => {
  const unknown = precache.filter((entry) => entry !== './' && !deployed.includes(entry));
  assert.deepEqual(unknown, []);
});

test('the start URL "./" is precached so the installed app opens offline', () => {
  assert.ok(precache.includes('./'));
});

test('entries are relative and listed once', () => {
  assert.deepEqual(precache.filter((entry) => entry.startsWith('/') || entry.includes('://')), []);
  assert.equal(new Set(precache).size, precache.length);
});
