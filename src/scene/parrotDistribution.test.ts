import test from 'node:test';
import assert from 'node:assert/strict';
import {
  allocateSmallColorCounts,
  buildShuffledSmallParrotColors,
  getSmallCageFacingYaw,
  LARGE_CAGE_SPECIES,
  SMALL_CAGE_COLOR_SPECS,
} from './parrotDistribution';

test('large cage sequence orders right-to-left: Macaw, Macaw, Cockatoo, Grey, Grey, Grey, Eclectus', () => {
  assert.deepEqual([...LARGE_CAGE_SPECIES], [
    'eclectus',
    'grey',
    'grey',
    'grey',
    'cockatoo',
    'macaw',
    'macaw',
  ]);
});

test('small cage color allocation matches requested percentages and covers all 11 colors for 31 cages', () => {
  const counts = allocateSmallColorCounts(31);
  const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
  assert.equal(total, 31);

  for (const spec of SMALL_CAGE_COLOR_SPECS) {
    assert.ok(counts[spec.species] >= 1, `${spec.label} should appear at least once`);
  }

  assert.equal(counts['small-green'], 9);
  assert.equal(counts['small-yellow'], 5);
  assert.equal(counts['small-blue'], 4);
  assert.equal(counts['small-grey'], 3);
  assert.equal(counts['small-white'], 3);
  assert.equal(counts['small-black'], 2);
  assert.equal(counts['small-brown'], 1);
  assert.equal(counts['small-orange'], 1);
  assert.equal(counts['small-red'], 1);
  assert.equal(counts['small-pink'], 1);
  assert.equal(counts['small-purple'], 1);
});

test('shuffled small cage color list avoids adjacent duplicates and ABAB repeating cycles', () => {
  const plan = buildShuffledSmallParrotColors(31);
  assert.equal(plan.length, 31);

  for (let i = 1; i < plan.length; i++) {
    assert.notEqual(
      plan[i],
      plan[i - 1],
      `Adjacent cages ${i - 1} and ${i} should not share color ${plan[i]}`,
    );
    if (i >= 3) {
      const isAbab = plan[i] === plan[i - 2] && plan[i - 1] === plan[i - 3];
      assert.equal(isAbab, false, `Repeating ABAB pattern detected at index ${i}`);
    }
  }
});

test('small cage facing yaw points strictly toward the two wide horizontal aisles', () => {
  assert.equal(getSmallCageFacingYaw('island-north'), Math.PI);
  assert.equal(getSmallCageFacingYaw('island-south'), 0);
  assert.equal(getSmallCageFacingYaw('south-wall'), Math.PI);
});
