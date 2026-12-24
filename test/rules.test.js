import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildReply, matchRule, render, validateRules } from '../src/rules.js';

const rules = validateRules(JSON.parse(readFileSync('config/rules.json', 'utf8')));

function message(text, { type = 'text', name = 'Nour Hassan', from = '15550100001' } = {}) {
  return { id: 'wamid.test', from, name, type, text, timestamp: 1700000000 };
}

test('the shipped rules file is valid and in priority order', () => {
  assert.ok(rules.length >= 5);
  assert.deepEqual(rules.map((r) => r.name), [
    'greeting',
    'menu',
    'catalog',
    'catalog-pick',
    'share-location',
    'store-location',
    'opening-hours',
    'delivery',
    'order-status',
    'human-handoff-closed',
    'human-handoff',
    'shop-contact',
    'order-received',
    'flow-done',
    'location-received',
    'media-received',
    'fallback',
  ]);
  assert.equal(rules.at(-1).name, 'fallback', 'the catch-all is last');
});

test('a greeting matches, in English and in Arabic', () => {
  assert.equal(matchRule(rules, message('hi')).name, 'greeting');
  assert.equal(matchRule(rules, message('HELLO')).name, 'greeting');
  assert.equal(matchRule(rules, message('مرحبا')).name, 'greeting');
});

test('a delivery question matches the delivery rule, not the fallback', () => {
  const rule = matchRule(rules, message('Do you deliver to Alexandria?'));
  assert.equal(rule.name, 'delivery');
});

test('an order question becomes a template reply with its parameters rendered', () => {
  const rule = matchRule(rules, message('order status please'));
  assert.equal(rule.name, 'order-status');
  const reply = buildReply(rule, message('order status please'));
  assert.equal(reply.kind, 'template');
  assert.equal(reply.template.name, 'order_update');
  assert.equal(reply.template.language, 'en_US');
  assert.deepEqual(reply.template.bodyParams, ['Nour', '#1042', 'out for delivery today']);
});

test('text replies fill in the placeholders', () => {
  const rule = matchRule(rules, message('hi'));
  const reply = buildReply(rule, message('hi'));
  assert.equal(reply.kind, 'text');
  assert.match(reply.text, /^Hi Nour! /);
});

test('anything else falls through to the fallback', () => {
  assert.equal(matchRule(rules, message('zxcvbnm')).name, 'fallback');
});

test('a photo matches the media rule, and a photo is not answered with the text fallback', () => {
  const rule = matchRule(rules, message('', { type: 'image' }));
  assert.equal(rule.name, 'media-received');
});

test('order matters: the first matching rule wins', () => {
  const ordered = validateRules({
    rules: [
      { name: 'first', match: { contains_any: ['hello'] }, reply: { kind: 'text', text: 'one' } },
      { name: 'second', match: { always: true }, reply: { kind: 'text', text: 'two' } },
    ],
  });
  assert.equal(matchRule(ordered, message('hello there')).name, 'first');
  assert.equal(matchRule(ordered, message('something else')).name, 'second');
});

test('a disabled rule is skipped', () => {
  const withDisabled = validateRules({
    rules: [
      { name: 'off', enabled: false, match: { always: true }, reply: { kind: 'text', text: 'never' } },
      { name: 'on', match: { always: true }, reply: { kind: 'text', text: 'always' } },
    ],
  });
  assert.equal(matchRule(withDisabled, message('hi')).name, 'on');
});

test('matching is case-insensitive unless a rule says otherwise', () => {
  const strict = validateRules({
    rules: [{ name: 'strict', match: { contains_any: ['Hi'], case_sensitive: true }, reply: { kind: 'text', text: 'x' } }],
  });
  assert.equal(matchRule(strict, message('hi there')), null);
  assert.equal(matchRule(strict, message('Hi there')).name, 'strict');
});

test('regex rules work and are anchored only where the author anchors them', () => {
  const withRegex = validateRules({
    rules: [{ name: 'order-number', match: { regex: '#\\d{4}' }, reply: { kind: 'text', text: 'looking it up' } }],
  });
  assert.equal(matchRule(withRegex, message('my order is #1042')).name, 'order-number');
  assert.equal(matchRule(withRegex, message('my order is 1042')), null);
});

test('a broken rules file is refused with the reason and the rule', () => {
  assert.throws(() => validateRules({}), /no rules/);
  assert.throws(() => validateRules({ rules: [] }), /no rules/);
  assert.throws(() => validateRules({ rules: [{ name: 'x', reply: { kind: 'text', text: 'hi' } }] }), /no match condition/);
  assert.throws(
    () => validateRules({ rules: [{ name: 'x', match: { always: true }, reply: { kind: 'text', text: 'hi' } }, { name: 'x', match: { always: true }, reply: { kind: 'text', text: 'hi' } }] }),
    /duplicate rule name/
  );
  assert.throws(() => validateRules({ rules: [{ name: 'x', match: { regex: '(' }, reply: { kind: 'text', text: 'hi' } }] }), /does not compile/);
  assert.throws(() => validateRules({ rules: [{ name: 'x', match: { alway: true }, reply: { kind: 'text', text: 'hi' } }] }), /unknown match key/);
  assert.throws(() => validateRules({ rules: [{ name: 'x', match: { always: true }, reply: { kind: 'carousel' } }] }), /reply.kind/);
  assert.throws(
    () => validateRules({ rules: [{ name: 'x', match: { always: true }, reply: { kind: 'template', template: {} } }] }),
    /template.name/
  );
});

test('render leaves an unknown placeholder alone instead of printing undefined', () => {
  assert.equal(render('Hi {{first_name}} {{nope}}', { first_name: 'Nour' }), 'Hi Nour {{nope}}');
});
