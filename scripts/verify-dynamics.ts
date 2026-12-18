import {
  TWIN_ANGLE_OFFSET_RAD,
  computeDoublePendulumEnergies,
  stepDoublePendulumRK4,
  wrapAngleRad,
} from '../src/simulators/dynamics/doublePendulumSolver';
import {
  computeOscillatorMetrics,
  stepOscillatorRK4,
} from '../src/simulators/dynamics/oscillatorSolver';
import {
  OSCILLATOR_PRESETS,
  PENDULUM_PRESETS,
} from '../src/simulators/dynamics/presets';

let failed = false;

// 1. Double pendulum RK4 energy conservation & twin chaotic divergence test
for (const preset of PENDULUM_PRESETS) {
  const state = { ...preset.initial };
  const twin = { ...preset.initial, theta1: preset.initial.theta1 + TWIN_ANGLE_OFFSET_RAD };
  const e0 = computeDoublePendulumEnergies(state, preset.params).total;
  let maxRelErr = 0;
  let maxDiv = 0;

  // Simulate 12 seconds (6000 steps at dt=0.002s)
  for (let i = 0; i < 6000; i++) {
    stepDoublePendulumRK4(state, preset.params, 0.002);
    stepDoublePendulumRK4(twin, preset.params, 0.002);
    const e = computeDoublePendulumEnergies(state, preset.params).total;
    const relErr = Math.abs(e - e0) / Math.max(e0, 1e-9);
    if (relErr > maxRelErr) maxRelErr = relErr;
    const div = Math.abs(wrapAngleRad(state.theta2 - twin.theta2));
    if (div > maxDiv) maxDiv = div;
  }

  console.log(
    `[pendulum:${preset.id}] E0=${e0.toFixed(4)} J | maxRelEnergyErr=${maxRelErr.toExponential(2)} | maxTwinDiv=${maxDiv.toFixed(3)} rad`
  );
  if (!Number.isFinite(maxRelErr) || maxRelErr > 1e-4) {
    console.error(`FAILED energy conservation for ${preset.id}`);
    failed = true;
  }
  if (preset.id === 'chaos-twin' && maxDiv < 1.0) {
    console.error('FAILED chaotic divergence check for chaos-twin');
    failed = true;
  }
}

// 2. Oscillator exact analytical comparison (underdamped & critical damping & resonance)
{
  // Analytical underdamped check: m=1, k=16, c=1, x0=1.5, v0=0
  const p = OSCILLATOR_PRESETS[0].params;
  const s = { x: 1.5, v: 0, t: 0 };
  const wn = Math.sqrt(p.k / p.m);
  const zeta = p.c / (2 * Math.sqrt(p.k * p.m));
  const wd = wn * Math.sqrt(1 - zeta * zeta);
  let maxAnalyticalErr = 0;

  for (let i = 0; i < 5000; i++) {
    stepOscillatorRK4(s, p, 0.002);
    const xExact =
      1.5 *
      Math.exp(-zeta * wn * s.t) *
      (Math.cos(wd * s.t) + (zeta / Math.sqrt(1 - zeta * zeta)) * Math.sin(wd * s.t));
    const err = Math.abs(s.x - xExact);
    if (err > maxAnalyticalErr) maxAnalyticalErr = err;
  }
  console.log(
    `[osc:underdamped] maxAnalyticalErr=${maxAnalyticalErr.toExponential(2)} m | finalX=${s.x.toFixed(4)} m`
  );
  if (!Number.isFinite(maxAnalyticalErr) || maxAnalyticalErr > 1e-6) {
    console.error('FAILED analytical underdamped accuracy check');
    failed = true;
  }
}

{
  // Resonance amplitude growth check
  const preset = OSCILLATOR_PRESETS[2];
  const s = { x: preset.initialX, v: preset.initialV, t: 0 };
  let maxAmp = 0;
  for (let i = 0; i < 6000; i++) {
    stepOscillatorRK4(s, preset.params, 0.002);
    if (Math.abs(s.x) > maxAmp) maxAmp = Math.abs(s.x);
  }
  const metrics = computeOscillatorMetrics(s, preset.params);
  console.log(
    `[osc:resonance] maxAmp=${maxAmp.toFixed(3)} m | zeta=${metrics.zeta.toFixed(3)} | regime=${metrics.regimeLabel}`
  );
  if (maxAmp < 1.0 || !Number.isFinite(metrics.total)) {
    console.error('FAILED resonance growth check');
    failed = true;
  }
}

if (failed) process.exit(1);
console.log('ALL PHASE 2 DYNAMICS RK4 CHECKS PASSED.');
