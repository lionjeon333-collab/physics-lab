import { LbmSolver, TAU_MIN } from '../src/simulators/fluid/lbmSolver';
import { applyObstacleShape } from '../src/simulators/fluid/obstacles';
import { FLUID_PRESETS } from '../src/simulators/fluid/presets';

const NX = 300;
const NY = 120;
const STEPS = 2000;

let failed = false;

for (const preset of FLUID_PRESETS) {
  const solver = new LbmSolver(NX, NY, {
    reynolds: preset.reynolds,
    uInPhys: preset.uInPhys,
    charLengthLat: NY * 0.17,
  });

  const charL = applyObstacleShape(solver, {
    shape: preset.shape,
    angleOfAttackDeg: preset.angleOfAttackDeg,
  });
  solver.updateParams({ charLengthLat: charL });
  solver.resetFlow();

  // Track wake transverse velocity oscillation downstream of obstacle
  const probeIdx = Math.round(NY * 0.5) * NX + Math.round(NX * 0.55);
  let minUy = Infinity;
  let maxUy = -Infinity;

  const t0 = performance.now();
  const ok = solver.step(STEPS);
  const elapsedMs = performance.now() - t0;

  // Sample oscillation over next 600 steps
  for (let s = 0; s < 600; s++) {
    if (!solver.step(1)) break;
    const uy = solver.uy[probeIdx];
    if (uy < minUy) minUy = uy;
    if (uy > maxUy) maxUy = uy;
  }

  const diag = solver.getDiagnostics();
  const uyOsc = maxUy - minUy;

  console.log(
    `[${preset.id}] ok=${ok && diag.isStable} | tau=${diag.tau.toFixed(4)} (clamped=${diag.tauClamped}) | Re_eff=${diag.effectiveRe.toFixed(1)} | rho_mean=${diag.meanDensity.toFixed(4)} | |u|_max=${diag.maxSpeedPhys.toFixed(2)} m/s | wake_uy_osc=${uyOsc.toExponential(2)} | ${STEPS} steps in ${elapsedMs.toFixed(0)}ms`
  );

  if (!ok || !diag.isStable || diag.tau < TAU_MIN - 1e-9 || !Number.isFinite(diag.maxSpeedPhys)) {
    console.error(`FAILED stability check for preset: ${preset.id}`);
    failed = true;
  }
}

// Stress-test extreme Re=300 cases across low/high U_in and shapes
for (const [label, nx, ny, uIn, shape] of [
  ['stress_Re300_lowU_200x80', 200, 80, 0.2, 'cylinder'],
  ['stress_Re300_highU_300x120', 300, 120, 3.0, 'square'],
  ['stress_Re300_airfoil_300x120', 300, 120, 2.5, 'airfoil'],
] as const) {
  const solver = new LbmSolver(nx, ny, {
    reynolds: 300,
    uInPhys: uIn,
    charLengthLat: ny * 0.17,
  });
  const charL = applyObstacleShape(solver, { shape, angleOfAttackDeg: 18 });
  solver.updateParams({ charLengthLat: charL });
  solver.resetFlow();
  const ok = solver.step(1500);
  const diag = solver.getDiagnostics();
  console.log(
    `[${label}] ok=${ok && diag.isStable} | tau=${diag.tau.toFixed(4)} (clamped=${diag.tauClamped}) | Re_eff=${diag.effectiveRe.toFixed(1)} | rho_mean=${diag.meanDensity.toFixed(4)} | |u|_max=${diag.maxSpeedPhys.toFixed(2)} m/s`
  );
  if (!ok || !diag.isStable || diag.tau < TAU_MIN - 1e-9) {
    console.error(`FAILED stress test: ${label}`);
    failed = true;
  }
}

if (failed) {
  process.exit(1);
}
console.log('ALL LBM STABILITY & PHYSICS CHECKS PASSED.');
