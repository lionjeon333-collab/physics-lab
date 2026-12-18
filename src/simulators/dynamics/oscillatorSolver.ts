export interface OscillatorParams {
  m: number; // mass (kg)
  k: number; // spring stiffness (N/m)
  c: number; // damping coefficient (N*s/m)
  f0: number; // driving force amplitude (N)
  omegaDrive: number; // driving angular frequency (rad/s)
}

export interface OscillatorState {
  x: number; // displacement (m)
  v: number; // velocity (m/s)
  t: number; // time (s)
}

export interface OscillatorMetrics {
  omegaN: number; // natural angular frequency sqrt(k/m) (rad/s)
  zeta: number; // damping ratio c / (2*sqrt(k*m)) (-)
  regimeLabel: string;
  kinetic: number; // T = 0.5*m*v^2 (J)
  potential: number; // V = 0.5*k*x^2 (J)
  total: number; // E = T + V (J)
  drivingForce: number; // F(t) = F0*cos(omega_d * t) (N)
}

export function computeOscillatorMetrics(
  state: OscillatorState,
  params: OscillatorParams
): OscillatorMetrics {
  const { m, k, c, f0, omegaDrive } = params;
  const omegaN = Math.sqrt(k / m);
  const zeta = c / (2 * Math.sqrt(k * m));

  let regimeLabel = '부족감쇠 (ζ < 1)';
  if (f0 > 0.05 && Math.abs(omegaDrive - omegaN) / omegaN < 0.08) {
    regimeLabel = '공진 근접 (ω_d ≈ ω_n)';
  } else if (zeta < 1e-4) {
    regimeLabel = '무감쇠 조화진동 (ζ = 0)';
  } else if (Math.abs(zeta - 1) < 0.03) {
    regimeLabel = '임계감쇠 (ζ ≈ 1)';
  } else if (zeta > 1) {
    regimeLabel = '과감쇠 (ζ > 1)';
  }

  const kinetic = 0.5 * m * state.v * state.v;
  const potential = 0.5 * k * state.x * state.x;
  const drivingForce = f0 * Math.cos(omegaDrive * state.t);

  return {
    omegaN,
    zeta,
    regimeLabel,
    kinetic,
    potential,
    total: kinetic + potential,
    drivingForce,
  };
}

function accel(t: number, x: number, v: number, p: OscillatorParams): number {
  return (p.f0 * Math.cos(p.omegaDrive * t) - p.c * v - p.k * x) / p.m;
}

/**
 * Advances damped driven harmonic oscillator state in-place using RK4.
 */
export function stepOscillatorRK4(
  state: OscillatorState,
  params: OscillatorParams,
  dt: number
): void {
  const { x, v, t } = state;

  const k1x = v;
  const k1v = accel(t, x, v, params);

  const k2x = v + 0.5 * dt * k1v;
  const k2v = accel(t + 0.5 * dt, x + 0.5 * dt * k1x, k2x, params);

  const k3x = v + 0.5 * dt * k2v;
  const k3v = accel(t + 0.5 * dt, x + 0.5 * dt * k2x, k3x, params);

  const k4x = v + dt * k3v;
  const k4v = accel(t + dt, x + dt * k3x, k4x, params);

  const dt6 = dt / 6;
  state.x = x + dt6 * (k1x + 2 * k2x + 2 * k3x + k4x);
  state.v = v + dt6 * (k1v + 2 * k2v + 2 * k3v + k4v);
  state.t = t + dt;
}
