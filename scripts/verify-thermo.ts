import {
  solveBraytonCycle,
  solveRankineCycle,
  solveRefrigerationCycle,
} from '../src/simulators/thermo/cycleSolvers';
import {
  BRAYTON_PRESETS,
  RANKINE_PRESETS,
  REFRIGERATION_PRESETS,
} from '../src/simulators/thermo/presets';

let failed = false;

// 1. Ideal Brayton exact textbook formula verification: eta = 1 - r_p^(-(gamma-1)/gamma)
{
  const sol = solveBraytonCycle({
    pressureRatio: 10,
    t1K: 300,
    t3K: 1400,
    etaComp: 1.0,
    etaTurb: 1.0,
    regenEff: 0.0,
  });
  const etaExact = (1 - Math.pow(10, -0.4 / 1.4)) * 100; // 48.205%
  const etaNum = (sol.netWorkKjPerKg / sol.heatInKjPerKg) * 100;
  const firstLawErr = Math.abs(sol.netWorkKjPerKg - (sol.heatInKjPerKg - sol.heatOutKjPerKg));
  console.log(
    `[brayton:ideal_rp10] eta=${etaNum.toFixed(3)}% (exact=${etaExact.toFixed(3)}%) | 1stLawErr=${firstLawErr.toExponential(2)} kJ/kg`
  );
  if (Math.abs(etaNum - etaExact) > 1e-4 || firstLawErr > 1e-6) {
    console.error('FAILED ideal Brayton textbook check!');
    failed = true;
  }
}

for (const preset of BRAYTON_PRESETS) {
  const sol = solveBraytonCycle(preset.params);
  const firstLawErr = Math.abs(sol.netWorkKjPerKg - (sol.heatInKjPerKg - sol.heatOutKjPerKg));
  const negEx = sol.exergyLosses.some((x) => x.lossKjPerKg < -1e-6 || !Number.isFinite(x.lossKjPerKg));
  console.log(
    `[brayton:${preset.id}] ${sol.primaryMetricValue} | eta_II=${sol.secondLawEffPct.toFixed(1)}% | w_net=${sol.netWorkKjPerKg.toFixed(1)} kJ/kg | X_dest=${sol.totalExergyDestKjPerKg.toFixed(1)} kJ/kg | 1stLawErr=${firstLawErr.toExponential(2)}`
  );
  if (firstLawErr > 1e-4 || negEx) {
    console.error(`FAILED Brayton preset: ${preset.id}`);
    failed = true;
  }
}

// 2. Textbook Ideal Rankine Benchmark (Cengel & Boles: 10 MPa, 500°C, 10 kPa -> eta ≈ 40.2%, x4 ≈ 0.793)
{
  const sol = solveRankineCycle({
    pBoilerMpa: 10,
    pCondKpa: 10,
    tMaxC: 500,
    etaTurb: 1.0,
    etaPump: 1.0,
    reheatEnabled: false,
    pReheatMpa: 2.0,
  });
  const etaNum = (sol.netWorkKjPerKg / sol.heatInKjPerKg) * 100;
  const x4 = sol.nodes[3].state.quality ?? 1;
  const firstLawErr = Math.abs(sol.netWorkKjPerKg - (sol.heatInKjPerKg - sol.heatOutKjPerKg));
  console.log(
    `[rankine:cengel_10MPa_500C] eta=${etaNum.toFixed(2)}% (ref ~40.2%) | x4=${(x4 * 100).toFixed(1)}% (ref ~79.3%) | w_net=${sol.netWorkKjPerKg.toFixed(1)} kJ/kg | 1stLawErr=${firstLawErr.toExponential(2)}`
  );
  if (Math.abs(etaNum - 40.2) > 1.2 || Math.abs(x4 - 0.793) > 0.03 || firstLawErr > 1e-3) {
    console.error('FAILED Rankine textbook benchmark!');
    failed = true;
  }
}

for (const preset of RANKINE_PRESETS) {
  const sol = solveRankineCycle(preset.params);
  const firstLawErr = Math.abs(sol.netWorkKjPerKg - (sol.heatInKjPerKg - sol.heatOutKjPerKg));
  const negEx = sol.exergyLosses.some((x) => x.lossKjPerKg < -1e-6 || !Number.isFinite(x.lossKjPerKg));
  console.log(
    `[rankine:${preset.id}] ${sol.primaryMetricValue} | eta_II=${sol.secondLawEffPct.toFixed(1)}% | w_net=${sol.netWorkKjPerKg.toFixed(1)} kJ/kg | X_dest=${sol.totalExergyDestKjPerKg.toFixed(1)} kJ/kg | 1stLawErr=${firstLawErr.toExponential(2)}`
  );
  if (firstLawErr > 1e-2 || negEx) {
    console.error(`FAILED Rankine preset: ${preset.id}`);
    failed = true;
  }
}

// 3. Vapor-Compression R-134a First-Law Energy Balance & COP_HP = COP_R + 1 Identity
for (const preset of REFRIGERATION_PRESETS) {
  const sol = solveRefrigerationCycle(preset.params);
  // First Law for refrigeration: q_H = q_L + w_c
  const firstLawErr = Math.abs(sol.heatOutKjPerKg - (sol.heatInKjPerKg + sol.netWorkKjPerKg));
  const copR = parseFloat(sol.primaryMetricValue);
  const copHP = parseFloat(sol.carnotLimitValue);
  const copIdentityErr = Math.abs(copHP - (copR + 1));
  const negEx = sol.exergyLosses.some((x) => x.lossKjPerKg < -1e-6 || !Number.isFinite(x.lossKjPerKg));
  console.log(
    `[ref:${preset.id}] COP_R=${copR.toFixed(2)} | COP_HP=${copHP.toFixed(2)} | eta_II=${sol.secondLawEffPct.toFixed(1)}% | X_dest=${sol.totalExergyDestKjPerKg.toFixed(2)} kJ/kg | 1stLawErr=${firstLawErr.toExponential(2)}`
  );
  if (firstLawErr > 1e-4 || copIdentityErr > 0.02 || negEx) {
    console.error(`FAILED Refrigeration preset: ${preset.id}`);
    failed = true;
  }
}

if (failed) process.exit(1);
console.log('ALL PHASE 4 THERMODYNAMICS 1ST/2ND LAW & BENCHMARK CHECKS PASSED.');
