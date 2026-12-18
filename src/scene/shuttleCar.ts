export interface ShuttleCarMotionState {
  z: number;
  dir: 1 | -1;
  minZ: number;
  maxZ: number;
  speed: number;
  halfTrips: number;
  parkTimer: number;
}

// 單程算 1 次（來回算 2 次）：跑滿 5 次就停 5 秒，反覆循環
export const SHUTTLE_HALF_TRIPS_BEFORE_PARK = 5;
export const SHUTTLE_PARK_DURATION_SEC = 5;

/**
 * Advances the shuttle car along the road and parks automatically at one end
 * after SHUTTLE_HALF_TRIPS_BEFORE_PARK one-way runs, stays parked for parkDuration seconds,
 * then sets off again — repeating forever.
 * Returns the linear distance traveled during this step (for wheel rotation).
 */
export function stepShuttleCarMotion(
  car: ShuttleCarMotionState,
  dt: number,
  parkDuration = SHUTTLE_PARK_DURATION_SEC,
): number {
  if (dt <= 0) return 0;

  if (car.parkTimer > 0) {
    car.parkTimer = Math.max(0, car.parkTimer - dt);
    return 0;
  }

  const prevZ = car.z;
  car.z += car.dir * car.speed * dt;

  if (car.z >= car.maxZ) {
    car.z = car.maxZ;
    car.dir = -1;
    car.halfTrips += 1;
    if (car.halfTrips >= SHUTTLE_HALF_TRIPS_BEFORE_PARK) {
      car.halfTrips = 0;
      car.parkTimer = parkDuration;
    }
  } else if (car.z <= car.minZ) {
    car.z = car.minZ;
    car.dir = 1;
    car.halfTrips += 1;
    if (car.halfTrips >= SHUTTLE_HALF_TRIPS_BEFORE_PARK) {
      car.halfTrips = 0;
      car.parkTimer = parkDuration;
    }
  }

  return Math.abs(car.z - prevZ);
}
