import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {exportFilename} from '../src/services/data-export.js';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('export filenames come only from a safe Content-Disposition value', () => {
  const headers = value => ({headers: {get: () => value}});
  assert.equal(exportFilename(headers('attachment; filename="queezo-export-20260101.json"'), 'x.json'), 'queezo-export-20260101.json');
  assert.equal(exportFilename(headers('attachment; filename="../../evil.sh"'), 'x.json'), 'x.json');
  assert.equal(exportFilename(headers(null), 'x.json'), 'x.json');
});

test('account settings offers the export section with loading, error and per-table downloads', () => {
  assert.match(read('src/components/ProfileSettings.vue'), /<ExportData\/>/);
  const section = read('src/components/ExportData.vue');
  assert.match(section, /Export My Data/);
  assert.match(section, /role="alert"/);
  assert.match(section, /skeleton/);
  assert.match(section, /data\.json/);
  assert.match(section, /summary\.tables/);
});
