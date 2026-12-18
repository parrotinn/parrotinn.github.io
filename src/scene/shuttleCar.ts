export interface ShuttleCarMotionState {
  z: number;
  dir: 1 | -1;
  minZ: number;
  maxZ: number;
  speed: number;
  halfTrips: number;
  parkTimer: number;
}

export const SHUTTLE_TRIPS_BEFORE_PARK = 3;
export const SHUTTLE_HALF_TRIPS_BEFORE_PARK = SHUTTLE_TRIPS_BEFORE_PARK * 2;
export const SHUTTLE_PARK_DURATION_SEC = 5;

/**
 * Advances the shuttle car along the road and parks automatically at one end
 * after 10 full back-and-forth round trips (20 boundary reversals), repeating cleanly.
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
