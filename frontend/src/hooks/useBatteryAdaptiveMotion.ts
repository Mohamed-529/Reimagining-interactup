import { useEffect, useState } from 'react';
import { useReducedMotion } from './useReducedMotion';

interface BatteryManagerLike extends EventTarget {
  readonly charging: boolean;
  readonly level: number;
}

interface NavigatorWithBattery extends Navigator {
  getBattery?: () => Promise<BatteryManagerLike>;
}

export interface MotionBudgetState {
  readonly shouldAnimate3D: boolean;
  readonly reducedMotion: boolean;
  readonly lowPowerMode: boolean;
  readonly reason: 'active' | 'prefers-reduced-motion' | 'low-battery';
}

export function useBatteryAdaptiveMotion(): MotionBudgetState {
  const reducedMotion = useReducedMotion();
  const [lowPowerMode, setLowPowerMode] = useState<boolean>(false);

  useEffect(() => {
    const nav = navigator as NavigatorWithBattery;
    if (typeof nav.getBattery !== 'function') {
      return;
    }

    let cancelled = false;
    let activeBattery: BatteryManagerLike | null = null;

    const evaluateBattery = (battery: BatteryManagerLike): void => {
      if (!cancelled) {
        setLowPowerMode(!battery.charging && battery.level <= 0.25);
      }
    };

    const handleBatteryChange = (): void => {
      if (activeBattery !== null) {
        evaluateBattery(activeBattery);
      }
    };

    void nav
      .getBattery()
      .then((battery) => {
        if (cancelled) {
          return;
        }
        activeBattery = battery;
        evaluateBattery(battery);
        battery.addEventListener('levelchange', handleBatteryChange);
        battery.addEventListener('chargingchange', handleBatteryChange);
      })
      .catch(() => {
        // Gracefully ignore restricted Battery API permissions.
      });

    return () => {
      cancelled = true;
      if (activeBattery !== null) {
        activeBattery.removeEventListener('levelchange', handleBatteryChange);
        activeBattery.removeEventListener('chargingchange', handleBatteryChange);
      }
    };
  }, []);

  if (reducedMotion) {
    return {
      shouldAnimate3D: false,
      reducedMotion: true,
      lowPowerMode,
      reason: 'prefers-reduced-motion',
    };
  }

  if (lowPowerMode) {
    return {
      shouldAnimate3D: false,
      reducedMotion: false,
      lowPowerMode: true,
      reason: 'low-battery',
    };
  }

  return {
    shouldAnimate3D: true,
    reducedMotion: false,
    lowPowerMode: false,
    reason: 'active',
  };
}
