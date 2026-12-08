import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCustomEffectPlan } from '../public/custom-effect-maker.js';

const effects = [['pulse', 'Pulse'], ['wave', 'Wave']];

test('custom effect compiles ordered timed cues with capped rates and colors', () => {
  const plan = buildCustomEffectPlan([
    { effect: 'pulse', rate: 2, screenColor: '#112233', accentColor: '#445566', holdMs: 1_500 },
    { effect: 'wave', rate: 0.5, screenColor: '#abcdef', accentColor: '#fedcba', holdMs: 2_000 },
  ], effects, (effect) => effect === 'pulse' ? 1.25 : 1.5);

  assert.equal(plan.durationMs, 3_500);
  assert.deepEqual(plan.cues.map(({ at, effect, rate }) => ({ at, effect, rate })), [
    { at: 0, effect: 'pulse', rate: 1.25 },
    { at: 1_500, effect: 'wave', rate: 0.5 },
  ]);
  assert.equal(plan.cues[0].screenColor, '#112233');
  assert.equal(plan.cues[1].accentColor, '#fedcba');
});

test('custom effect rejects empty designs and plans longer than ten minutes', () => {
  assert.throws(() => buildCustomEffectPlan([], effects), /at least one look/);
  assert.throws(() => buildCustomEffectPlan(Array.from({ length: 11 }, () => ({ effect: 'pulse', holdMs: 60_000 })), effects), /under 10 minutes/);
});

test('custom effect clamps look count and normalizes unknown patterns and colors', () => {
  const plan = buildCustomEffectPlan(Array.from({ length: 30 }, () => ({
    effect: 'not-a-pattern', rate: 1, screenColor: 'red', accentColor: '#abcdef', holdMs: 1_000,
  })), effects);

  assert.equal(plan.cues.length, 24);
  assert.equal(plan.cues[0].effect, 'pulse');
  assert.equal(plan.cues[0].screenColor, '#25c3e8');
  assert.equal(plan.cues[0].accentColor, '#abcdef');
});
