import {
  HEAT_CFL_LIMIT,
  HEAT_CFL_SAFE_MAX,
  HeatSolver2D,
} from '../src/simulators/pde/heatSolver';
import {
  WAVE_CFL_LIMIT,
  WAVE_CFL_SAFE_MAX,
  WaveSolver2D,
} from '../src/simulators/pde/waveSolver';
import { HEAT_PRESETS, WAVE_PRESETS } from '../src/simulators/pde/presets';

let failed = false;

// 1. Heat Conduction Presets & CFL Auto-Clamp Stress Test
for (const preset of HEAT_PRESETS) {
  const hs = new HeatSolver2D(200, 128, 0.25, preset.params);
  preset.setup(hs);
  const ok = hs.step(1500);
  const d = hs.getDiagnostics();
  console.log(
    `[heat:${preset.id}] ok=${ok && d.isStable} | r=${d.cflValue.toFixed(4)} (clamped=${d.cflClamped}) | T=[${d.minTempC.toFixed(1)}, ${d.maxTempC.toFixed(1)}] C | T_avg=${d.meanTempC.toFixed(1)} C`
  );
  if (
    !ok ||
    !d.isStable ||
    d.cflValue > HEAT_CFL_LIMIT ||
    d.minTempC < preset.params.tCold - 1e-4 ||
    d.maxTempC > preset.params.tHot + 1e-4
  ) {
    console.error(`FAILED heat preset: ${preset.id}`);
    failed = true;
  }
}

{
  // Extreme CFL violation attempt -> must auto-clamp and stay stable
  const hs = new HeatSolver2D(200, 128, 0.25, {
    alpha: 1.5e-4,
    dtRequested: 0.05, // 20x over stability limit!
    tHot: 150,
    tCold: 0,
    tAmbient: 20,
  });
  HEAT_PRESETS[0].setup(hs);
  const ok = hs.step(1000);
  const d = hs.getDiagnostics();
  console.log(
    `[heat:cfl_stress] ok=${ok && d.isStable} | r=${d.cflValue.toFixed(4)} (clamped=${d.cflClamped}) | dtEff=${(d.dtEffective * 1000).toFixed(2)} ms`
  );
  if (!ok || !d.isStable || !d.cflClamped || d.cflValue > HEAT_CFL_SAFE_MAX + 1e-6) {
    console.error('FAILED heat CFL clamp stress test');
    failed = true;
  }
}

// 2. Wave Equation Presets & CFL Auto-Clamp Stress Test
for (const preset of WAVE_PRESETS) {
  const ws = new WaveSolver2D(200, 128, 2.0, preset.params);
  preset.setup(ws);
  const ok = ws.step(800);
  const d = ws.getDiagnostics();
  console.log(
    `[wave:${preset.id}] ok=${ok && d.isStable} | CFL=${d.cflValue.toFixed(4)} (clamped=${d.cflClamped}) | maxAmp=${d.maxAmplitude.toFixed(3)} m | lambda=${(d.wavelengthMeters * 100).toFixed(1)} cm`
  );
  if (!ok || !d.isStable || d.cflValue > WAVE_CFL_LIMIT || d.maxAmplitude < 0.05) {
    console.error(`FAILED wave preset: ${preset.id}`);
    failed = true;
  }
}

{
  // Extreme wave CFL violation attempt -> must auto-clamp and stay stable
  const ws = new WaveSolver2D(200, 128, 2.0, {
    waveSpeed: 2.0,
    dtRequested: 0.02, // CFL = 4.0 without guard!
    damping: 0.0,
    absorbingBoundary: true,
    sourceFrequencyHz: 10.0,
    sourceEnabled: true,
  });
  WAVE_PRESETS[0].setup(ws);
  ws.injectPulse(120, 64, 1.5, 3);
  const ok = ws.step(800);
  const d = ws.getDiagnostics();
  console.log(
    `[wave:cfl_stress] ok=${ok && d.isStable} | CFL=${d.cflValue.toFixed(4)} (clamped=${d.cflClamped}) | maxAmp=${d.maxAmplitude.toFixed(3)} m`
  );
  if (!ok || !d.isStable || !d.cflClamped || d.cflValue > WAVE_CFL_SAFE_MAX + 1e-6) {
    console.error('FAILED wave CFL clamp stress test');
    failed = true;
  }
}

if (failed) process.exit(1);
console.log('ALL PHASE 3 PDE CFL & STABILITY CHECKS PASSED.');
