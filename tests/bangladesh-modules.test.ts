import { describe, expect, it } from 'vitest';
import {
  calculateAmbulanceFareBdt,
  haversineDistanceKm,
  isGpsLocationStale,
  isValidEmergencyTransition,
  maskBangladeshPhone,
} from '../src/shared/bangladesh';

describe('Bangladesh Ambulance BDT Fare & Distance Calculations', () => {
  it('computes accurate itemized BDT fare including waiting hours', () => {
    const result = calculateAmbulanceFareBdt({
      baseFareBdt: 2500,
      perKmBdt: 95,
      waitingPerHourBdt: 500,
      distanceKm: 10,
      waitingHours: 2,
      oxygenIncluded: true,
    });
    expect(result.baseFareBdt).toBe(2500);
    expect(result.distanceCostBdt).toBe(950);
    expect(result.waitingCostBdt).toBe(1000);
    expect(result.oxygenFeeBdt).toBe(0);
    expect(result.totalEstimatedBdt).toBe(4450);
    expect(result.currency).toBe('BDT');
  });

  it('adds oxygen surcharge when ambulance does not include oxygen', () => {
    const result = calculateAmbulanceFareBdt({
      baseFareBdt: 800,
      perKmBdt: 40,
      waitingPerHourBdt: 200,
      distanceKm: 5,
      waitingHours: 0,
      oxygenIncluded: false,
    });
    expect(result.oxygenFeeBdt).toBe(300);
    expect(result.totalEstimatedBdt).toBe(1300);
  });

  it('calculates realistic Haversine distance inside Dhaka (Shahbagh to Uttara)', () => {
    const km = haversineDistanceKm(23.7389, 90.3958, 23.8685, 90.3983);
    expect(km).toBeGreaterThan(13);
    expect(km).toBeLessThan(16);
  });
});

describe('Emergency 8-Stage State Machine & GPS Safety', () => {
  it('enforces valid lifecycle transitions and blocks backward/completed transitions', () => {
    expect(isValidEmergencyTransition('CREATED', 'VERIFIED')).toBe(true);
    expect(isValidEmergencyTransition('ASSIGNED', 'ACCEPTED')).toBe(true);
    expect(isValidEmergencyTransition('RESPONDING', 'ARRIVED')).toBe(true);
    expect(isValidEmergencyTransition('ARRIVED', 'IN_PROGRESS')).toBe(true);
    expect(isValidEmergencyTransition('IN_PROGRESS', 'COMPLETED')).toBe(true);
    expect(isValidEmergencyTransition('COMPLETED', 'CREATED')).toBe(false);
    expect(isValidEmergencyTransition('CREATED', 'COMPLETED')).toBe(false);
  });

  it('flags GPS telemetry stale when older than 60 seconds', () => {
    const now = 1_700_000_000_000;
    expect(isGpsLocationStale(new Date(now - 30_000), now)).toBe(false);
    expect(isGpsLocationStale(new Date(now - 61_000), now)).toBe(true);
  });

  it('masks Bangladesh mobile phone numbers for public unauthenticated views', () => {
    expect(maskBangladeshPhone('+8801711223344')).toBe('+8801****344');
  });
});
