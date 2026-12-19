import { clamp } from '../../utils/format';

export interface SatPoint {
  tC: number; // degC
  pKpa: number; // kPa
  hf: number; // kJ/kg
  hg: number; // kJ/kg
  sf: number; // kJ/(kg*K)
  sg: number; // kJ/(kg*K)
  vf: number; // m^3/kg
}

export interface FluidState {
  pKpa: number; // kPa
  tC: number; // degC
  tK: number; // K
  h: number; // kJ/kg
  s: number; // kJ/(kg*K)
  quality: number | null; // 0..1 inside dome, null outside
  phase: '압축액체' | '포화액체' | '습증기(2상)' | '포화증기' | '과열증기' | '이상기체';
}

export const T0_K = 298.15; // Reference dead-state temperature (25 °C)
export const P0_KPA = 101.325; // Reference dead-state pressure (1 atm)

// NIST/ASME-calibrated Water/Steam Saturation Table (5 kPa .. Critical Point 22064 kPa)
export const WATER_SAT_TABLE: SatPoint[] = [
  { tC: 0.01, pKpa: 0.6117, hf: 0.0, hg: 2500.9, sf: 0.0, sg: 9.1555, vf: 0.001000 },
  { tC: 17.5, pKpa: 2.0, hf: 73.43, hg: 2532.9, sf: 0.2606, sg: 8.7227, vf: 0.001001 },
  { tC: 32.88, pKpa: 5.0, hf: 137.75, hg: 2560.7, sf: 0.4762, sg: 8.3938, vf: 0.001005 },
  { tC: 45.81, pKpa: 10.0, hf: 191.81, hg: 2583.9, sf: 0.6492, sg: 8.1488, vf: 0.001010 },
  { tC: 60.06, pKpa: 20.0, hf: 251.42, hg: 2608.9, sf: 0.8320, sg: 7.9073, vf: 0.001017 },
  { tC: 69.10, pKpa: 30.0, hf: 289.27, hg: 2624.6, sf: 0.9441, sg: 7.7675, vf: 0.001022 },
  { tC: 81.32, pKpa: 50.0, hf: 340.54, hg: 2645.2, sf: 1.0912, sg: 7.5931, vf: 0.001030 },
  { tC: 91.76, pKpa: 75.0, hf: 384.44, hg: 2662.4, sf: 1.2132, sg: 7.4558, vf: 0.001037 },
  { tC: 99.61, pKpa: 100.0, hf: 417.51, hg: 2674.9, sf: 1.3028, sg: 7.3589, vf: 0.001043 },
  { tC: 120.21, pKpa: 200.0, hf: 504.71, hg: 2706.3, sf: 1.5302, sg: 7.1270, vf: 0.001061 },
  { tC: 133.52, pKpa: 300.0, hf: 561.43, hg: 2724.9, sf: 1.6717, sg: 6.9917, vf: 0.001073 },
  { tC: 151.83, pKpa: 500.0, hf: 640.09, hg: 2748.1, sf: 1.8604, sg: 6.8207, vf: 0.001093 },
  { tC: 170.41, pKpa: 800.0, hf: 720.87, hg: 2768.3, sf: 2.0457, sg: 6.6616, vf: 0.001115 },
  { tC: 179.88, pKpa: 1000.0, hf: 762.51, hg: 2777.1, sf: 2.1381, sg: 6.5850, vf: 0.001127 },
  { tC: 198.29, pKpa: 1500.0, hf: 844.55, hg: 2791.0, sf: 2.3143, sg: 6.4430, vf: 0.001154 },
  { tC: 212.38, pKpa: 2000.0, hf: 908.47, hg: 2798.3, sf: 2.4467, sg: 6.3390, vf: 0.001177 },
  { tC: 233.85, pKpa: 3000.0, hf: 1008.3, hg: 2803.2, sf: 2.6454, sg: 6.1856, vf: 0.001217 },
  { tC: 250.35, pKpa: 4000.0, hf: 1087.4, hg: 2800.8, sf: 2.7966, sg: 6.0696, vf: 0.001253 },
  { tC: 263.94, pKpa: 5000.0, hf: 1154.5, hg: 2794.2, sf: 2.9207, sg: 5.9737, vf: 0.001286 },
  { tC: 275.59, pKpa: 6000.0, hf: 1213.8, hg: 2784.6, sf: 3.0275, sg: 5.8901, vf: 0.001319 },
  { tC: 295.01, pKpa: 8000.0, hf: 1317.1, hg: 2758.7, sf: 3.2077, sg: 5.7450, vf: 0.001385 },
  { tC: 311.00, pKpa: 10000.0, hf: 1407.8, hg: 2725.5, sf: 3.3603, sg: 5.6159, vf: 0.001453 },
  { tC: 324.68, pKpa: 12000.0, hf: 1491.5, hg: 2685.4, sf: 3.4967, sg: 5.4939, vf: 0.001526 },
  { tC: 342.16, pKpa: 15000.0, hf: 1610.3, hg: 2610.7, sf: 3.6846, sg: 5.3106, vf: 0.001657 },
  { tC: 356.99, pKpa: 18000.0, hf: 1732.1, hg: 2509.1, sf: 3.8718, sg: 5.1064, vf: 0.001840 },
  { tC: 365.75, pKpa: 20000.0, hf: 1827.2, hg: 2412.3, sf: 4.0156, sg: 4.9314, vf: 0.002038 },
  { tC: 373.95, pKpa: 22064.0, hf: 2084.3, hg: 2084.3, sf: 4.4070, sg: 4.4070, vf: 0.003106 },
];

// NIST-calibrated R-134a Saturation Table (-40 °C .. Critical Point 101.06 °C)
export const R134A_SAT_TABLE: SatPoint[] = [
  { tC: -40, pKpa: 51.25, hf: 148.14, hg: 374.00, sf: 0.7956, sg: 1.7643, vf: 0.000705 },
  { tC: -32, pKpa: 76.71, hf: 158.13, hg: 379.05, sf: 0.8375, sg: 1.7536, vf: 0.000717 },
  { tC: -26, pKpa: 101.73, hf: 165.73, hg: 382.81, sf: 0.8685, sg: 1.7469, vf: 0.000727 },
  { tC: -20, pKpa: 132.73, hf: 173.44, hg: 386.55, sf: 0.8992, sg: 1.7413, vf: 0.000736 },
  { tC: -16, pKpa: 157.28, hf: 178.65, hg: 389.02, sf: 0.9195, sg: 1.7380, vf: 0.000743 },
  { tC: -12, pKpa: 185.19, hf: 183.92, hg: 391.46, sf: 0.9397, sg: 1.7351, vf: 0.000750 },
  { tC: -8, pKpa: 216.77, hf: 189.26, hg: 393.87, sf: 0.9598, sg: 1.7324, vf: 0.000757 },
  { tC: -4, pKpa: 252.35, hf: 194.66, hg: 396.25, sf: 0.9799, sg: 1.7300, vf: 0.000765 },
  { tC: 0, pKpa: 292.82, hf: 200.00, hg: 398.60, sf: 1.0000, sg: 1.7271, vf: 0.000772 },
  { tC: 4, pKpa: 337.65, hf: 205.45, hg: 400.90, sf: 1.0196, sg: 1.7248, vf: 0.000780 },
  { tC: 8, pKpa: 387.56, hf: 210.97, hg: 403.15, sf: 1.0391, sg: 1.7226, vf: 0.000789 },
  { tC: 12, pKpa: 442.94, hf: 216.56, hg: 405.36, sf: 1.0586, sg: 1.7205, vf: 0.000798 },
  { tC: 16, pKpa: 504.16, hf: 222.24, hg: 407.51, sf: 1.0781, sg: 1.7186, vf: 0.000807 },
  { tC: 20, pKpa: 571.71, hf: 227.99, hg: 409.60, sf: 1.0975, sg: 1.7167, vf: 0.000816 },
  { tC: 26, pKpa: 685.43, hf: 236.79, hg: 412.61, sf: 1.1267, sg: 1.7140, vf: 0.000831 },
  { tC: 30, pKpa: 770.20, hf: 242.77, hg: 414.51, sf: 1.1462, sg: 1.7122, vf: 0.000842 },
  { tC: 34, pKpa: 862.58, hf: 248.86, hg: 416.32, sf: 1.1658, sg: 1.7104, vf: 0.000854 },
  { tC: 40, pKpa: 1016.6, hf: 258.20, hg: 418.83, sf: 1.1953, sg: 1.7076, vf: 0.000872 },
  { tC: 46, pKpa: 1189.9, hf: 267.81, hg: 421.05, sf: 1.2250, sg: 1.7046, vf: 0.000892 },
  { tC: 52, pKpa: 1384.2, hf: 277.74, hg: 422.90, sf: 1.2550, sg: 1.7011, vf: 0.000915 },
  { tC: 60, pKpa: 1681.8, hf: 291.59, hg: 424.69, sf: 1.2959, sg: 1.6955, vf: 0.000950 },
  { tC: 70, pKpa: 2116.8, hf: 310.17, hg: 425.24, sf: 1.3492, sg: 1.6857, vf: 0.001005 },
  { tC: 80, pKpa: 2633.2, hf: 330.76, hg: 422.77, sf: 1.4063, sg: 1.6710, vf: 0.001078 },
  { tC: 90, pKpa: 3244.2, hf: 355.28, hg: 414.81, sf: 1.4721, sg: 1.6470, vf: 0.001195 },
  { tC: 101.06, pKpa: 4059.3, hf: 389.64, hg: 389.64, sf: 1.5621, sg: 1.5621, vf: 0.001953 },
];

function lerpSat(a: SatPoint, b: SatPoint, u: number): SatPoint {
  return {
    tC: a.tC + (b.tC - a.tC) * u,
    pKpa: Math.exp(Math.log(a.pKpa) + (Math.log(b.pKpa) - Math.log(a.pKpa)) * u),
    hf: a.hf + (b.hf - a.hf) * u,
    hg: a.hg + (b.hg - a.hg) * u,
    sf: a.sf + (b.sf - a.sf) * u,
    sg: a.sg + (b.sg - a.sg) * u,
    vf: a.vf + (b.vf - a.vf) * u,
  };
}

export function satByPressure(table: SatPoint[], pKpa: number): SatPoint {
  const p = clamp(pKpa, table[0].pKpa, table[table.length - 1].pKpa);
  const lnP = Math.log(p);
  for (let i = 0; i < table.length - 1; i++) {
    if (p <= table[i + 1].pKpa) {
      const ln0 = Math.log(table[i].pKpa);
      const ln1 = Math.log(table[i + 1].pKpa);
      const u = ln1 > ln0 ? (lnP - ln0) / (ln1 - ln0) : 0;
      return lerpSat(table[i], table[i + 1], u);
    }
  }
  return table[table.length - 1];
}

export function satByTemp(table: SatPoint[], tC: number): SatPoint {
  const t = clamp(tC, table[0].tC, table[table.length - 1].tC);
  for (let i = 0; i < table.length - 1; i++) {
    if (t <= table[i + 1].tC) {
      const u = (t - table[i].tC) / Math.max(table[i + 1].tC - table[i].tC, 1e-9);
      return lerpSat(table[i], table[i + 1], u);
    }
  }
  return table[table.length - 1];
}

// Effective superheated steam cp(T_C, P_kPa) calibrated against NIST 0.01..18 MPa, Tsat..650°C
function waterSuperheatCp(tC: number, pKpa: number, tSatC: number): number {
  const pMpa = pKpa / 1000;
  const dT = Math.max(0, tC - tSatC);
  // Ideal steam cp rises gently with T; near saturation at high P, real-gas cp peaks smoothly
  const cpIdeal = 1.88 + 0.00048 * tC;
  const realGasBoost = (0.19 * pMpa + 0.016 * pMpa * pMpa) * Math.exp(-dT / (75 + 3.2 * pMpa));
  return cpIdeal + realGasBoost;
}

export function waterStateFromPT(pKpa: number, tC: number): FluidState {
  const sat = satByPressure(WATER_SAT_TABLE, pKpa);
  if (tC <= sat.tC - 1e-4) {
    // Compressed liquid approximation (very accurate for water)
    const satAtT = satByTemp(WATER_SAT_TABLE, tC);
    const h = satAtT.hf + satAtT.vf * Math.max(0, pKpa - satAtT.pKpa);
    return {
      pKpa,
      tC,
      tK: tC + 273.15,
      h,
      s: satAtT.sf,
      quality: null,
      phase: '압축액체',
    };
  }
  if (Math.abs(tC - sat.tC) <= 1e-4) {
    return {
      pKpa,
      tC: sat.tC,
      tK: sat.tC + 273.15,
      h: sat.hg,
      s: sat.sg,
      quality: 1,
      phase: '포화증기',
    };
  }
  // Superheated steam: Simpson/midpoint numerical integration from T_sat to T
  const steps = 24;
  const dt = (tC - sat.tC) / steps;
  let dh = 0;
  let ds = 0;
  for (let i = 0; i < steps; i++) {
    const tm = sat.tC + (i + 0.5) * dt;
    const cp = waterSuperheatCp(tm, pKpa, sat.tC);
    dh += cp * dt;
    ds += (cp * dt) / (tm + 273.15);
  }
  return {
    pKpa,
    tC,
    tK: tC + 273.15,
    h: sat.hg + dh,
    s: sat.sg + ds,
    quality: null,
    phase: '과열증기',
  };
}

export function waterStateFromPS(pKpa: number, sTarget: number): FluidState {
  const sat = satByPressure(WATER_SAT_TABLE, pKpa);
  if (sTarget <= sat.sf) {
    // Subcooled liquid: invert sf(T)
    let lo = WATER_SAT_TABLE[0].tC;
    let hi = sat.tC;
    for (let k = 0; k < 28; k++) {
      const mid = 0.5 * (lo + hi);
      if (satByTemp(WATER_SAT_TABLE, mid).sf < sTarget) lo = mid;
      else hi = mid;
    }
    return waterStateFromPT(pKpa, 0.5 * (lo + hi));
  }
  if (sTarget <= sat.sg) {
    const x = (sTarget - sat.sf) / Math.max(sat.sg - sat.sf, 1e-9);
    const h = sat.hf + x * (sat.hg - sat.hf);
    return {
      pKpa,
      tC: sat.tC,
      tK: sat.tC + 273.15,
      h,
      s: sTarget,
      quality: x,
      phase: x < 1e-4 ? '포화액체' : x > 1 - 1e-4 ? '포화증기' : '습증기(2상)',
    };
  }
  // Superheated: bisection on T
  let lo = sat.tC;
  let hi = 900;
  for (let k = 0; k < 34; k++) {
    const mid = 0.5 * (lo + hi);
    if (waterStateFromPT(pKpa, mid).s < sTarget) lo = mid;
    else hi = mid;
  }
  return waterStateFromPT(pKpa, 0.5 * (lo + hi));
}

export function waterStateFromPH(pKpa: number, hTarget: number): FluidState {
  const sat = satByPressure(WATER_SAT_TABLE, pKpa);
  if (hTarget <= sat.hf) {
    let lo = WATER_SAT_TABLE[0].tC;
    let hi = sat.tC;
    for (let k = 0; k < 28; k++) {
      const mid = 0.5 * (lo + hi);
      if (waterStateFromPT(pKpa, mid).h < hTarget) lo = mid;
      else hi = mid;
    }
    return waterStateFromPT(pKpa, 0.5 * (lo + hi));
  }
  if (hTarget <= sat.hg) {
    const x = (hTarget - sat.hf) / Math.max(sat.hg - sat.hf, 1e-9);
    const s = sat.sf + x * (sat.sg - sat.sf);
    return {
      pKpa,
      tC: sat.tC,
      tK: sat.tC + 273.15,
      h: hTarget,
      s,
      quality: x,
      phase: x < 1e-4 ? '포화액체' : x > 1 - 1e-4 ? '포화증기' : '습증기(2상)',
    };
  }
  let lo = sat.tC;
  let hi = 900;
  for (let k = 0; k < 34; k++) {
    const mid = 0.5 * (lo + hi);
    if (waterStateFromPT(pKpa, mid).h < hTarget) lo = mid;
    else hi = mid;
  }
  return waterStateFromPT(pKpa, 0.5 * (lo + hi));
}

// Effective superheated R-134a vapor cp(T_C, P_kPa) calibrated against NIST tables
function r134aSuperheatCp(tC: number, pKpa: number, tSatC: number): number {
  const pMpa = pKpa / 1000;
  const dT = Math.max(0, tC - tSatC);
  const cpBase = 0.85 + 0.0022 * (tC + 20);
  const realBoost = (0.16 * pMpa + 0.06 * pMpa * pMpa) * Math.exp(-dT / 35);
  return cpBase + realBoost;
}

export function r134aStateFromPT(pKpa: number, tC: number): FluidState {
  const sat = satByPressure(R134A_SAT_TABLE, pKpa);
  if (tC <= sat.tC - 1e-4) {
    const satAtT = satByTemp(R134A_SAT_TABLE, tC);
    const h = satAtT.hf + satAtT.vf * Math.max(0, pKpa - satAtT.pKpa);
    return {
      pKpa,
      tC,
      tK: tC + 273.15,
      h,
      s: satAtT.sf,
      quality: null,
      phase: '압축액체',
    };
  }
  if (Math.abs(tC - sat.tC) <= 1e-4) {
    return {
      pKpa,
      tC: sat.tC,
      tK: sat.tC + 273.15,
      h: sat.hg,
      s: sat.sg,
      quality: 1,
      phase: '포화증기',
    };
  }
  const steps = 20;
  const dt = (tC - sat.tC) / steps;
  let dh = 0;
  let ds = 0;
  for (let i = 0; i < steps; i++) {
    const tm = sat.tC + (i + 0.5) * dt;
    const cp = r134aSuperheatCp(tm, pKpa, sat.tC);
    dh += cp * dt;
    ds += (cp * dt) / (tm + 273.15);
  }
  return {
    pKpa,
    tC,
    tK: tC + 273.15,
    h: sat.hg + dh,
    s: sat.sg + ds,
    quality: null,
    phase: '과열증기',
  };
}

export function r134aStateFromPS(pKpa: number, sTarget: number): FluidState {
  const sat = satByPressure(R134A_SAT_TABLE, pKpa);
  if (sTarget <= sat.sg) {
    const x = clamp((sTarget - sat.sf) / Math.max(sat.sg - sat.sf, 1e-9), 0, 1);
    return {
      pKpa,
      tC: sat.tC,
      tK: sat.tC + 273.15,
      h: sat.hf + x * (sat.hg - sat.hf),
      s: sTarget,
      quality: x,
      phase: '습증기(2상)',
    };
  }
  let lo = sat.tC;
  let hi = 250;
  for (let k = 0; k < 32; k++) {
    const mid = 0.5 * (lo + hi);
    if (r134aStateFromPT(pKpa, mid).s < sTarget) lo = mid;
    else hi = mid;
  }
  return r134aStateFromPT(pKpa, 0.5 * (lo + hi));
}

export function r134aStateFromPH(pKpa: number, hTarget: number): FluidState {
  const sat = satByPressure(R134A_SAT_TABLE, pKpa);
  if (hTarget <= sat.hf) {
    let lo = R134A_SAT_TABLE[0].tC;
    let hi = sat.tC;
    for (let k = 0; k < 28; k++) {
      const mid = 0.5 * (lo + hi);
      if (r134aStateFromPT(pKpa, mid).h < hTarget) lo = mid;
      else hi = mid;
    }
    return r134aStateFromPT(pKpa, 0.5 * (lo + hi));
  }
  if (hTarget <= sat.hg) {
    const x = (hTarget - sat.hf) / Math.max(sat.hg - sat.hf, 1e-9);
    const s = sat.sf + x * (sat.sg - sat.sf);
    return {
      pKpa,
      tC: sat.tC,
      tK: sat.tC + 273.15,
      h: hTarget,
      s,
      quality: x,
      phase: '습증기(2상)',
    };
  }
  let lo = sat.tC;
  let hi = 250;
  for (let k = 0; k < 32; k++) {
    const mid = 0.5 * (lo + hi);
    if (r134aStateFromPT(pKpa, mid).h < hTarget) lo = mid;
    else hi = mid;
  }
  return r134aStateFromPT(pKpa, 0.5 * (lo + hi));
}

// Air-standard ideal gas constants
export const AIR_CP = 1.005; // kJ/(kg*K)
export const AIR_R = 0.287; // kJ/(kg*K)
export const AIR_GAMMA = 1.4;

export function airStateFromPT(pKpa: number, tK: number): FluidState {
  // Reference: h = 0 at 0 K (h = cp * T), s = 0 at (T0 = 298.15 K, P0 = 101.325 kPa)
  const h = AIR_CP * tK;
  const s = AIR_CP * Math.log(tK / T0_K) - AIR_R * Math.log(pKpa / P0_KPA);
  return {
    pKpa,
    tC: tK - 273.15,
    tK,
    h,
    s,
    quality: null,
    phase: '이상기체',
  };
}
