import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { renderArchitecture, mermaidBlock } from '../docs/gen-architecture.mjs';

const read = (path) => readFileSync(path, 'utf8');
const packageJson = JSON.parse(read('package.json'));
const rules = JSON.parse(read('config/rules.json')).rules;

const LANGUAGES = ['README.md', 'README.ar.md', 'README.zh-CN.md', 'README.es.md', 'README.ja.md', 'README.ko.md', 'README.pt-BR.md'];

test('docs/ARCHITECTURE.md is generated from the module tree, not edited by hand', () => {
  assert.equal(read('docs/ARCHITECTURE.md'), renderArchitecture(), 'run `npm run architecture`');
});

test('every README carries the same generated diagram', () => {
  const block = mermaidBlock();
  for (const file of LANGUAGES) {
    const source = read(file);
    assert.ok(source.includes('<!-- architecture:start -->'), `${file} has no architecture markers`);
    const start = source.indexOf('<!-- architecture:start -->');
    const end = source.indexOf('<!-- architecture:end -->');
    assert.equal(source.slice(start, end).trim(), `<!-- architecture:start -->\n${block}`.trim(), `${file} has a stale diagram`);
  }
});

test('all seven READMEs exist and link to each other', () => {
  for (const file of LANGUAGES) {
    assert.ok(existsSync(file), `${file} is missing`);
    const source = read(file);
    for (const other of LANGUAGES) {
      if (other === file) continue;
      assert.ok(source.includes(`(${other})`), `${file} does not link to ${other}`);
    }
  }
});

test('the README badges point at real things', () => {
  const readme = read('README.md');
  const version = packageJson.version;
  assert.ok(readme.includes(`badge/version-${version}-`), 'the version badge does not match package.json');
  assert.ok(readme.includes(`/releases/tag/v${version}`), 'the version badge does not link to the release tag');
  assert.ok(readme.includes(`badge/rules-${rules.length}-`), 'the rules badge does not match config/rules.json');
  assert.ok(readme.includes('badge/license-MIT-'), 'no MIT badge');
  assert.ok(!/badge\/(downloads|stars|rank|trending)/.test(readme), 'a badge that nothing backs');
});

test('the changelog starts at the version in package.json', () => {
  const changelog = read('CHANGELOG.md');
  const top = changelog.match(/^## ([\d.]+)$/m);
  assert.ok(top, 'no version heading in CHANGELOG.md');
  assert.equal(top[1], packageJson.version.split('.').slice(0, 2).join('.'), 'the changelog top entry is not this version');
});

test('every documented script exists in package.json', () => {
  for (const script of ['start', 'mock', 'test', 'send', 'send-template', 'architecture', 'bench']) {
    assert.ok(packageJson.scripts[script], `package.json has no "${script}" script`);
  }
});

test('the repository ships no dependencies', () => {
  assert.deepEqual(packageJson.dependencies ?? {}, {});
  assert.deepEqual(packageJson.devDependencies ?? {}, {});
});

test('the README files list every screenshot the docs folder carries', () => {
  const images = readdirSync('docs').filter((file) => /\.(png|gif|mp4)$/.test(file));
  const readme = read('README.md');
  for (const image of images) {
    assert.ok(readme.includes(`docs/${image}`), `docs/${image} is not referenced by the README`);
  }
});
