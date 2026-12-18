export interface DoublePendulumParams {
  m1: number; // kg
  m2: number; // kg
  l1: number; // m
  l2: number; // m
  g: number; // m/s^2
  damping: number; // N*m*s/rad (optional joint damping, 0 for conservative)
}

export interface DoublePendulumState {
  theta1: number; // rad (0 = straight down, CCW positive)
  omega1: number; // rad/s
  theta2: number; // rad
  omega2: number; // rad/s
}

export interface DoublePendulumEnergies {
  kinetic: number; // T (J)
  potential: number; // V (J), referenced so V=0 at lowest point (theta1=theta2=0)
  total: number; // E = T + V (J)
}

export interface DoublePendulumPositions {
  x1: number; // m (right positive)
  y1: number; // m (up positive, pivot at 0)
  x2: number; // m
  y2: number; // m
}

export const TWIN_ANGLE_OFFSET_RAD = 0.01;

export function wrapAngleRad(angle: number): number {
  let a = ((angle + Math.PI) % (2 * Math.PI));
  if (a < 0) a += 2 * Math.PI;
  return a - Math.PI;
}

export function getDoublePendulumPositions(
  state: DoublePendulumState,
  params: DoublePendulumParams
): DoublePendulumPositions {
  const x1 = params.l1 * Math.sin(state.theta1);
  const y1 = -params.l1 * Math.cos(state.theta1);
  const x2 = x1 + params.l2 * Math.sin(state.theta2);
  const y2 = y1 - params.l2 * Math.cos(state.theta2);
  return { x1, y1, x2, y2 };
}

export function computeDoublePendulumEnergies(
  state: DoublePendulumState,
  params: DoublePendulumParams
): DoublePendulumEnergies {
  const { m1, m2, l1, l2, g } = params;
  const { theta1, omega1, theta2, omega2 } = state;
  const delta = theta1 - theta2;

  const v1Sq = l1 * l1 * omega1 * omega1;
  const v2Sq =
    v1Sq + l2 * l2 * omega2 * omega2 + 2 * l1 * l2 * omega1 * omega2 * Math.cos(delta);

  const kinetic = 0.5 * m1 * v1Sq + 0.5 * m2 * v2Sq;

  // Potential energy relative to lowest configuration (theta1 = 0, theta2 = 0)
  const h1 = l1 * (1 - Math.cos(theta1));
  const h2 = l1 * (1 - Math.cos(theta1)) + l2 * (1 - Math.cos(theta2));
  const potential = m1 * g * h1 + m2 * g * h2;

  return {
    kinetic,
    potential,
    total: kinetic + potential,
  };
}

function derivatives(
  theta1: number,
  omega1: number,
  theta2: number,
  omega2: number,
  p: DoublePendulumParams
): [number, number, number, number] {
  const { m1, m2, l1, l2, g, damping } = p;
  const delta = theta1 - theta2;
  const sinD = Math.sin(delta);
  const cosD = Math.cos(delta);
  const denomBase = 2 * m1 + m2 - m2 * Math.cos(2 * delta);

  let alpha1 =
    (-g * (2 * m1 + m2) * Math.sin(theta1) -
      m2 * g * Math.sin(theta1 - 2 * theta2) -
      2 * sinD * m2 * (omega2 * omega2 * l2 + omega1 * omega1 * l1 * cosD)) /
    (l1 * denomBase);

  let alpha2 =
    (2 *
      sinD *
      (omega1 * omega1 * l1 * (m1 + m2) +
        g * (m1 + m2) * Math.cos(theta1) +
        omega2 * omega2 * l2 * m2 * cosD)) /
    (l2 * denomBase);

  if (damping > 0) {
    alpha1 -= (damping / (m1 * l1 * l1 + m2 * l1 * l1)) * omega1;
    alpha2 -= (damping / (m2 * l2 * l2)) * omega2;
  }

  return [omega1, alpha1, omega2, alpha2];
}

/**
 * Advances a double pendulum state in-place using classical 4th-order Runge-Kutta (RK4).
 */
export function stepDoublePendulumRK4(
  state: DoublePendulumState,
  params: DoublePendulumParams,
  dt: number
): void {
  const { theta1: y1, omega1: y2, theta2: y3, omega2: y4 } = state;

  const [k1_1, k1_2, k1_3, k1_4] = derivatives(y1, y2, y3, y4, params);

  const [k2_1, k2_2, k2_3, k2_4] = derivatives(
    y1 + 0.5 * dt * k1_1,
    y2 + 0.5 * dt * k1_2,
    y3 + 0.5 * dt * k1_3,
    y4 + 0.5 * dt * k1_4,
    params
  );

  const [k3_1, k3_2, k3_3, k3_4] = derivatives(
    y1 + 0.5 * dt * k2_1,
    y2 + 0.5 * dt * k2_2,
    y3 + 0.5 * dt * k2_3,
    y4 + 0.5 * dt * k2_4,
    params
  );

  const [k4_1, k4_2, k4_3, k4_4] = derivatives(
    y1 + dt * k3_1,
    y2 + dt * k3_2,
    y3 + dt * k3_3,
    y4 + dt * k3_4,
    params
  );

  const dt6 = dt / 6;
  state.theta1 = y1 + dt6 * (k1_1 + 2 * k2_1 + 2 * k3_1 + k4_1);
  state.omega1 = y2 + dt6 * (k1_2 + 2 * k2_2 + 2 * k3_2 + k4_2);
  state.theta2 = y3 + dt6 * (k1_3 + 2 * k2_3 + 2 * k3_3 + k4_3);
  state.omega2 = y4 + dt6 * (k1_4 + 2 * k2_4 + 2 * k3_4 + k4_4);
}
