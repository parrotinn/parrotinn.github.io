import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SHUTTLE_HALF_TRIPS_BEFORE_PARK,
  SHUTTLE_PARK_DURATION_SEC,
  stepShuttleCarMotion,
  type ShuttleCarMotionState,
} from './shuttleCar';

const makeCar = (overrides: Partial<ShuttleCarMotionState> = {}): ShuttleCarMotionState => ({
  z: -1.15,
  dir: 1,
  minZ: -1.15,
  maxZ: 1.15,
  speed: 1.15,
  halfTrips: 0,
  parkTimer: 0,
  ...overrides,
});

test('cycle: park 5s → 5 one-way runs → park 5s → repeats', () => {
  assert.equal(SHUTTLE_HALF_TRIPS_BEFORE_PARK, 5);
  assert.equal(SHUTTLE_PARK_DURATION_SEC, 5);
  const car = makeCar({ parkTimer: SHUTTLE_PARK_DURATION_SEC });

  // 一趟單程 2 秒；一輪 = 停 5 秒 + 5 段單程 10 秒 = 15 秒。模擬 60 秒，應停車開始 4 次。
  let parkStarts = 0;
  let parkedSec = 0;
  const dt = 0.25;
  for (let t = 0; t < 60; t += dt) {
    const wasParked = car.parkTimer > 0;
    const dist = stepShuttleCarMotion(car, dt);
    if (!wasParked && car.parkTimer > 0) {
      parkStarts += 1;
      assert.ok(car.z === car.minZ || car.z === car.maxZ, `park at road end, got z=${car.z}`);
    }
    if (wasParked) {
      parkedSec += dt;
      assert.equal(dist, 0, 'car must not move while parked');
    }
  }
  assert.equal(parkStarts, 4);
  assert.ok(parkedSec >= 19 && parkedSec <= 21, `parked ${parkedSec}s`);
});

test('half-trip counter reaches exact threshold before parking', () => {
  const car = makeCar({ z: 1.1, halfTrips: SHUTTLE_HALF_TRIPS_BEFORE_PARK - 1 });
  stepShuttleCarMotion(car, 0.1);
  assert.equal(car.z, car.maxZ);
  assert.equal(car.halfTrips, 0);
  assert.equal(car.parkTimer, SHUTTLE_PARK_DURATION_SEC);
});
