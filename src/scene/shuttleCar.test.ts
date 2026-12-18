import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SHUTTLE_HALF_TRIPS_BEFORE_PARK,
  SHUTTLE_PARK_DURATION_SEC,
  stepShuttleCarMotion,
  type ShuttleCarMotionState,
} from './shuttleCar';

test('shuttle car reverses at road ends and parks for 5s after 3 round-trips (6 traversals), then resumes', () => {
  const car: ShuttleCarMotionState = {
    z: 0,
    dir: 1,
    minZ: -1.15,
    maxZ: 1.15,
    speed: 1.15,
    halfTrips: 0,
    parkTimer: 0,
  };

  let parkedCount = 0;
  let movedAfterPark = false;

  // Step through 20 seconds in 0.5s increments (1 traversal takes ~2s, 6 traversals ~11s, 5s park -> resumes ~16s)
  for (let step = 0; step < 40; step++) {
    const wasParked = car.parkTimer > 0;
    const dist = stepShuttleCarMotion(car, 0.5);
    if (!wasParked && car.parkTimer > 0) {
      parkedCount += 1;
      assert.ok(
        car.z === car.minZ || car.z === car.maxZ,
        `expected car to park cleanly at a road end, got z=${car.z}`,
      );
      assert.equal(car.halfTrips, 0);
      assert.equal(car.parkTimer, SHUTTLE_PARK_DURATION_SEC);
      assert.equal(SHUTTLE_PARK_DURATION_SEC, 5);
    }
    if (wasParked && car.parkTimer > 0) {
      assert.equal(dist, 0, 'wheels should not spin while parked');
    }
    if (parkedCount > 0 && car.parkTimer === 0 && dist > 0) {
      movedAfterPark = true;
    }
  }

  assert.equal(parkedCount, 1, 'car should auto-park once after completing 3 round-trips');
  assert.equal(movedAfterPark, true, 'car should resume moving after 5s parking pause ends');
});

test('half-trip counter reaches exact threshold before parking', () => {
  const car: ShuttleCarMotionState = {
    z: 1.1,
    dir: 1,
    minZ: -1.15,
    maxZ: 1.15,
    speed: 1.15,
    halfTrips: SHUTTLE_HALF_TRIPS_BEFORE_PARK - 1,
    parkTimer: 0,
  };

  stepShuttleCarMotion(car, 0.1);
  assert.equal(car.z, car.maxZ);
  assert.equal(car.halfTrips, 0);
  assert.equal(car.parkTimer, SHUTTLE_PARK_DURATION_SEC);
});
