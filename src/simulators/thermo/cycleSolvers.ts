import { clamp } from '../../utils/format';
import {
  AIR_CP,
  AIR_GAMMA,
  P0_KPA,
  R134A_SAT_TABLE,
  T0_K,
  WATER_SAT_TABLE,
  airStateFromPT,
  r134aStateFromPH,
  r134aStateFromPS,
  r134aStateFromPT,
  satByPressure,
  satByTemp,
  waterStateFromPH,
  waterStateFromPS,
  waterStateFromPT,
  type FluidState,
} from './properties';

export type ThermoCycleType = 'brayton' | 'rankine' | 'refrigeration';

export interface CycleStateNode {
  id: string;
  label: string;
  state: FluidState;
}

export interface DiagramPoint {
  s: number; // kJ/(kg*K)
  tC: number; // degC
  tK: number; // K
  h: number; // kJ/kg
  pKpa: number; // kPa
}

export interface ExergyLossItem {
  component: string;
  lossKjPerKg: number;
  sharePct: number;
  color: string;
}

export interface CycleSolution {
  cycleType: ThermoCycleType;
  nodes: CycleStateNode[];
  idealReferenceSegments: [DiagramPoint, DiagramPoint][]; // dashed isentropic 1->2s, 3->4s
  loopCurve: DiagramPoint[]; // dense smooth curve along all processes for T-s & P-h rendering
  // Primary performance metrics
  primaryMetricLabel: string;
  primaryMetricValue: string;
  carnotLimitLabel: string;
  carnotLimitValue: string;
  secondLawEffPct: number; // eta_II (%)
  netWorkKjPerKg: number; // w_net (power) or w_in (refrigeration)
  heatInKjPerKg: number; // q_in (power) or q_L (refrigeration)
  heatOutKjPerKg: number; // q_out (power) or q_H (refrigeration)
  extraMetrics: { label: string; value: string; tone?: 'normal' | 'good' | 'warn' }[];
  exergyLosses: ExergyLossItem[];
  totalExergyDestKjPerKg: number;
  warnings: string[];
}

// =========================================================================
// 1. Brayton Cycle (Gas Turbine — Simple & Regenerative)
// =========================================================================
export interface BraytonParams {
  pressureRatio: number; // r_p = P2 / P1 (2..24)
  t1K: number; // Compressor inlet temp (280..320 K)
  t3K: number; // Turbine inlet temp (900..1750 K)
  etaComp: number; // Compressor isentropic efficiency (0.65..1.0)
  etaTurb: number; // Turbine isentropic efficiency (0.65..1.0)
  regenEff: number; // Regenerator effectiveness (0..0.90)
}

export function solveBraytonCycle(p: BraytonParams): CycleSolution {
  const p1 = P0_KPA;
  const p2 = p1 * p.pressureRatio;
  const exp = (AIR_GAMMA - 1) / AIR_GAMMA;

  const s1 = airStateFromPT(p1, p.t1K);
  const t2s = p.t1K * Math.pow(p.pressureRatio, exp);
  const t2 = p.t1K + (t2s - p.t1K) / p.etaComp;
  const s2s = airStateFromPT(p2, t2s);
  const s2 = airStateFromPT(p2, t2);

  const s3 = airStateFromPT(p2, p.t3K);
  const t4s = p.t3K / Math.pow(p.pressureRatio, exp);
  const t4 = p.t3K - p.etaTurb * (p.t3K - t4s);
  const s4s = airStateFromPT(p1, t4s);
  const s4 = airStateFromPT(p1, t4);

  const regenActive = p.regenEff > 0.005 && t4 > t2 + 1;
  const t2x = regenActive ? t2 + p.regenEff * (t4 - t2) : t2;
  const t4x = regenActive ? t4 - (t2x - t2) : t4;
  const s2x = airStateFromPT(p2, t2x);
  const s4x = airStateFromPT(p1, t4x);

  const wComp = AIR_CP * (t2 - p.t1K);
  const wTurb = AIR_CP * (p.t3K - t4);
  const wNet = wTurb - wComp;
  const qIn = AIR_CP * (p.t3K - t2x);
  const qOut = AIR_CP * (t4x - p.t1K);

  const etaTh = qIn > 0 ? (wNet / qIn) * 100 : 0;
  const etaCarnot = (1 - p.t1K / p.t3K) * 100;
  const bwr = wTurb > 0 ? (wComp / wTurb) * 100 : 100;

  // Exergy destruction (Gouy-Stodola: X_dest = T0 * s_gen)
  // High-temp combustion reservoir modeled at T_source = T_3 + 150 K
  const tSourceK = p.t3K + 150;
  const xComp = Math.max(0, T0_K * (s2.s - s1.s));
  const xTurb = Math.max(0, T0_K * (s4.s - s3.s));
  const xRegen = regenActive
    ? Math.max(0, T0_K * ((s2x.s - s2.s) + (s4x.s - s4.s)))
    : 0;
  const xComb = Math.max(0, T0_K * ((s3.s - s2x.s) - qIn / tSourceK));
  const xExhaust = Math.max(0, T0_K * ((s1.s - s4x.s) + qOut / T0_K));

  const rawLosses = [
    { component: '연소실 (Combustor)', lossKjPerKg: xComb, color: '#f97316' },
    { component: '배기 열손실 (Exhaust)', lossKjPerKg: xExhaust, color: '#f43f5e' },
    { component: '압축기 (Compressor)', lossKjPerKg: xComp, color: '#38bdf8' },
    { component: '터빈 (Turbine)', lossKjPerKg: xTurb, color: '#a855f7' },
    ...(regenActive
      ? [{ component: '재생기 (Regenerator)', lossKjPerKg: xRegen, color: '#eab308' }]
      : []),
  ];
  const totalExDest = rawLosses.reduce((acc, item) => acc + item.lossKjPerKg, 0);
  const exergyLosses: ExergyLossItem[] = rawLosses.map((item) => ({
    ...item,
    sharePct: totalExDest > 1e-6 ? (item.lossKjPerKg / totalExDest) * 100 : 0,
  }));

  const xFuelSupply = qIn * (1 - T0_K / tSourceK);
  const etaII = xFuelSupply > 0 ? clamp((wNet / xFuelSupply) * 100, 0, 100) : 0;

  // Dense cycle curve for T-s & P-h plots
  const loopCurve: DiagramPoint[] = [];
  const pushState = (st: FluidState) =>
    loopCurve.push({ s: st.s, tC: st.tC, tK: st.tK, h: st.h, pKpa: st.pKpa });

  // 1 -> 2 (polytropic/irreversible compression)
  for (let i = 0; i <= 16; i++) {
    const f = i / 16;
    const pr = 1 + f * (p.pressureRatio - 1);
    const pCur = p1 * pr;
    const tS = p.t1K * Math.pow(pr, exp);
    const tCur = p.t1K + (tS - p.t1K) / p.etaComp;
    pushState(airStateFromPT(pCur, tCur));
  }
  // 2 -> 3 (isobaric heating at p2)
  for (let i = 1; i <= 24; i++) {
    const f = i / 24;
    pushState(airStateFromPT(p2, t2 + f * (p.t3K - t2)));
  }
  // 3 -> 4 (expansion)
  for (let i = 1; i <= 16; i++) {
    const f = i / 16;
    const pr = p.pressureRatio - f * (p.pressureRatio - 1);
    const pCur = p1 * pr;
    const tS = p.t3K * Math.pow(pr / p.pressureRatio, exp);
    const tCur = p.t3K - p.etaTurb * (p.t3K - tS);
    pushState(airStateFromPT(pCur, tCur));
  }
  // 4 -> 1 (isobaric cooling at p1)
  for (let i = 1; i <= 24; i++) {
    const f = i / 24;
    pushState(airStateFromPT(p1, t4 + f * (p.t1K - t4)));
  }

  const nodes: CycleStateNode[] = [
    { id: '1', label: '압축기 입구', state: s1 },
    { id: '2', label: '압축기 출구', state: s2 },
    ...(regenActive ? [{ id: '2x', label: '재생기 출구(고압)', state: s2x }] : []),
    { id: '3', label: '터빈 입구', state: s3 },
    { id: '4', label: '터빈 출구', state: s4 },
    ...(regenActive ? [{ id: '4x', label: '재생기 출구(배기)', state: s4x }] : []),
  ];

  const warnings: string[] = [];
  if (p.regenEff > 0.01 && !regenActive) {
    warnings.push(
      `압력비가 높아 압축기 출구 온도(T₂=${t2.toFixed(0)} K)가 터빈 배기 온도(T₄=${t4.toFixed(0)} K)보다 높아 재생기가 작동할 수 없습니다.`
    );
  }
  if (wNet <= 0) {
    warnings.push('압축기 소요 일이 터빈 출력을 초과해 순출력이 음수입니다. T₃를 높이거나 효율을 개선하세요.');
  }

  return {
    cycleType: 'brayton',
    nodes,
    idealReferenceSegments: [
      [
        { s: s1.s, tC: s1.tC, tK: s1.tK, h: s1.h, pKpa: s1.pKpa },
        { s: s2s.s, tC: s2s.tC, tK: s2s.tK, h: s2s.h, pKpa: s2s.pKpa },
      ],
      [
        { s: s3.s, tC: s3.tC, tK: s3.tK, h: s3.h, pKpa: s3.pKpa },
        { s: s4s.s, tC: s4s.tC, tK: s4s.tK, h: s4s.h, pKpa: s4s.pKpa },
      ],
    ],
    loopCurve,
    primaryMetricLabel: '열효율 (η_th)',
    primaryMetricValue: `${etaTh.toFixed(1)} %`,
    carnotLimitLabel: '카르노 한계 (η_C)',
    carnotLimitValue: `${etaCarnot.toFixed(1)} %`,
    secondLawEffPct: etaII,
    netWorkKjPerKg: wNet,
    heatInKjPerKg: qIn,
    heatOutKjPerKg: qOut,
    extraMetrics: [
      {
        label: '비출력 (w_net)',
        value: `${wNet.toFixed(1)} kJ/kg`,
        tone: wNet > 0 ? 'good' : 'warn',
      },
      {
        label: '배작업비 (BWR)',
        value: `${bwr.toFixed(1)} %`,
        tone: bwr > 65 ? 'warn' : 'normal',
      },
      {
        label: '재생 열회수',
        value: regenActive ? `${(AIR_CP * (t2x - t2)).toFixed(1)} kJ/kg` : '미사용',
      },
    ],
    exergyLosses,
    totalExergyDestKjPerKg: totalExDest,
    warnings,
  };
}

// =========================================================================
// 2. Rankine Cycle (Steam Power — Simple & Reheat)
// =========================================================================
export interface RankineParams {
  pBoilerMpa: number; // Boiler pressure (1.0..18.0 MPa)
  pCondKpa: number; // Condenser pressure (5..100 kPa)
  tMaxC: number; // Turbine inlet temperature (350..620 °C)
  etaTurb: number; // Turbine isentropic efficiency (0.70..1.0)
  etaPump: number; // Pump isentropic efficiency (0.65..1.0)
  reheatEnabled: boolean;
  pReheatMpa: number; // Reheat intermediate pressure (0.5..6.0 MPa)
}

export function solveRankineCycle(p: RankineParams): CycleSolution {
  const pHigh = p.pBoilerMpa * 1000; // kPa
  const pLow = p.pCondKpa; // kPa
  const satLow = satByPressure(WATER_SAT_TABLE, pLow);
  const satHigh = satByPressure(WATER_SAT_TABLE, pHigh);

  // State 1: Saturated liquid at condenser pressure
  const s1: FluidState = {
    pKpa: pLow,
    tC: satLow.tC,
    tK: satLow.tC + 273.15,
    h: satLow.hf,
    s: satLow.sf,
    quality: 0,
    phase: '포화액체',
  };

  // State 2: Compressed liquid after pump
  const wPumpS = satLow.vf * (pHigh - pLow); // kJ/kg (m^3/kg * kPa = kJ/kg)
  const wPump = wPumpS / p.etaPump;
  const h2 = s1.h + wPump;
  const s2Temp = s1.tC + ((wPump - wPumpS) / 4.186);
  const s2: FluidState = {
    pKpa: pHigh,
    tC: s2Temp,
    tK: s2Temp + 273.15,
    h: h2,
    s: s1.s + (wPump - wPumpS) / (s1.tK + 0.5),
    quality: null,
    phase: '압축액체',
  };

  // Ensure T_max is at least 15°C above saturation temp at boiler pressure
  const t3C = Math.max(p.tMaxC, satHigh.tC + 15);
  const s3 = waterStateFromPT(pHigh, t3C);

  const useReheat = p.reheatEnabled && p.pReheatMpa * 1000 < pHigh * 0.85 && p.pReheatMpa * 1000 > pLow * 2;
  const pMid = clamp(p.pReheatMpa * 1000, pLow * 2.5, pHigh * 0.8);

  const nodes: CycleStateNode[] = [
    { id: '1', label: '복수기 출구(포화액)', state: s1 },
    { id: '2', label: '펌프 출구(고압수)', state: s2 },
    { id: '3', label: '보일러 출구(과열증기)', state: s3 },
  ];

  const idealRefs: [DiagramPoint, DiagramPoint][] = [];
  const loopCurve: DiagramPoint[] = [];
  const pushPt = (st: FluidState) =>
    loopCurve.push({ s: st.s, tC: st.tC, tK: st.tK, h: st.h, pKpa: st.pKpa });

  // 1 -> 2 (pump)
  pushPt(s1);
  pushPt(s2);

  // 2 -> 3 (isobaric boiler: subcooled -> sat liq -> sat vap -> superheated)
  for (let i = 1; i <= 10; i++) {
    const tCur = s2.tC + (i / 10) * (satHigh.tC - s2.tC);
    pushPt(waterStateFromPT(pHigh, Math.min(tCur, satHigh.tC - 0.01)));
  }
  pushPt({
    pKpa: pHigh,
    tC: satHigh.tC,
    tK: satHigh.tC + 273.15,
    h: satHigh.hf,
    s: satHigh.sf,
    quality: 0,
    phase: '포화액체',
  });
  pushPt({
    pKpa: pHigh,
    tC: satHigh.tC,
    tK: satHigh.tC + 273.15,
    h: satHigh.hg,
    s: satHigh.sg,
    quality: 1,
    phase: '포화증기',
  });
  for (let i = 1; i <= 12; i++) {
    const tCur = satHigh.tC + (i / 12) * (t3C - satHigh.tC);
    pushPt(waterStateFromPT(pHigh, tCur));
  }

  let wTurb = 0;
  let qIn = s3.h - s2.h;
  let sExit: FluidState;
  let sGenTurb = 0;

  if (useReheat) {
    // 3 -> 4 (HP turbine)
    const s4s = waterStateFromPS(pMid, s3.s);
    const h4 = s3.h - p.etaTurb * (s3.h - s4s.h);
    const s4 = waterStateFromPH(pMid, h4);
    nodes.push({ id: '4', label: '고압터빈 출구', state: s4 });
    idealRefs.push([
      { s: s3.s, tC: s3.tC, tK: s3.tK, h: s3.h, pKpa: s3.pKpa },
      { s: s4s.s, tC: s4s.tC, tK: s4s.tK, h: s4s.h, pKpa: s4s.pKpa },
    ]);
    for (let i = 1; i <= 8; i++) {
      const f = i / 8;
      const pCur = Math.exp(Math.log(pHigh) + f * (Math.log(pMid) - Math.log(pHigh)));
      const hCur = s3.h + f * (s4.h - s3.h);
      pushPt(waterStateFromPH(pCur, hCur));
    }

    // 4 -> 5 (isobaric reheater back to T_max)
    const satMid = satByPressure(WATER_SAT_TABLE, pMid);
    const t5C = Math.max(t3C, satMid.tC + 20);
    const s5 = waterStateFromPT(pMid, t5C);
    nodes.push({ id: '5', label: '재열기 출구', state: s5 });
    for (let i = 1; i <= 10; i++) {
      const hCur = s4.h + (i / 10) * (s5.h - s4.h);
      pushPt(waterStateFromPH(pMid, hCur));
    }

    // 5 -> 6 (LP turbine to condenser)
    const s6s = waterStateFromPS(pLow, s5.s);
    const h6 = s5.h - p.etaTurb * (s5.h - s6s.h);
    const s6 = waterStateFromPH(pLow, h6);
    nodes.push({ id: '6', label: '저압터빈 출구', state: s6 });
    idealRefs.push([
      { s: s5.s, tC: s5.tC, tK: s5.tK, h: s5.h, pKpa: s5.pKpa },
      { s: s6s.s, tC: s6s.tC, tK: s6s.tK, h: s6s.h, pKpa: s6s.pKpa },
    ]);
    for (let i = 1; i <= 12; i++) {
      const f = i / 12;
      const pCur = Math.exp(Math.log(pMid) + f * (Math.log(pLow) - Math.log(pMid)));
      const hCur = s5.h + f * (s6.h - s5.h);
      pushPt(waterStateFromPH(pCur, hCur));
    }

    wTurb = (s3.h - s4.h) + (s5.h - s6.h);
    qIn += s5.h - s4.h;
    sExit = s6;
    sGenTurb = Math.max(0, s4.s - s3.s) + Math.max(0, s6.s - s5.s);
  } else {
    // 3 -> 4 (single turbine to condenser)
    const s4s = waterStateFromPS(pLow, s3.s);
    const h4 = s3.h - p.etaTurb * (s3.h - s4s.h);
    const s4 = waterStateFromPH(pLow, h4);
    nodes.push({ id: '4', label: '터빈 출구', state: s4 });
    idealRefs.push([
      { s: s3.s, tC: s3.tC, tK: s3.tK, h: s3.h, pKpa: s3.pKpa },
      { s: s4s.s, tC: s4s.tC, tK: s4s.tK, h: s4s.h, pKpa: s4s.pKpa },
    ]);
    for (let i = 1; i <= 14; i++) {
      const f = i / 14;
      const pCur = Math.exp(Math.log(pHigh) + f * (Math.log(pLow) - Math.log(pHigh)));
      const hCur = s3.h + f * (s4.h - s3.h);
      pushPt(waterStateFromPH(pCur, hCur));
    }

    wTurb = s3.h - s4.h;
    sExit = s4;
    sGenTurb = Math.max(0, s4.s - s3.s);
  }

  // Exit -> 1 (isobaric condenser back to saturated liquid)
  if (sExit.quality === null && sExit.tC > satLow.tC) {
    pushPt({
      pKpa: pLow,
      tC: satLow.tC,
      tK: satLow.tC + 273.15,
      h: satLow.hg,
      s: satLow.sg,
      quality: 1,
      phase: '포화증기',
    });
  }
  pushPt(s1);

  const wNet = wTurb - wPump;
  const qOut = sExit.h - s1.h;
  const etaTh = qIn > 0 ? (wNet / qIn) * 100 : 0;
  const etaCarnot = (1 - s1.tK / s3.tK) * 100;

  // Exergy destruction (Boiler furnace reservoir T_furnace = T_max + 200 K)
  const tFurnaceK = s3.tK + 200;
  const sGenPump = Math.max(0, s2.s - s1.s);
  const sGenCond = Math.max(0, (s1.s - sExit.s) + qOut / T0_K);
  const sGenBoiler = Math.max(
    0,
    (sExit.s - s2.s - sGenTurb) - qIn / tFurnaceK
  );

  const rawLosses = [
    { component: '보일러/재열기 (Boiler)', lossKjPerKg: T0_K * sGenBoiler, color: '#f97316' },
    { component: '터빈 (Turbine)', lossKjPerKg: T0_K * sGenTurb, color: '#a855f7' },
    { component: '복수기 (Condenser)', lossKjPerKg: T0_K * sGenCond, color: '#38bdf8' },
    { component: '펌프 (Pump)', lossKjPerKg: T0_K * sGenPump, color: '#10b981' },
  ];
  const totalExDest = rawLosses.reduce((acc, item) => acc + item.lossKjPerKg, 0);
  const exergyLosses: ExergyLossItem[] = rawLosses.map((item) => ({
    ...item,
    sharePct: totalExDest > 1e-6 ? (item.lossKjPerKg / totalExDest) * 100 : 0,
  }));

  const xHeatSupply = qIn * (1 - T0_K / tFurnaceK);
  const etaII = xHeatSupply > 0 ? clamp((wNet / xHeatSupply) * 100, 0, 100) : 0;

  const warnings: string[] = [];
  if (sExit.quality !== null && sExit.quality < 0.88) {
    warnings.push(
      `터빈 출구 건도 x = ${(sExit.quality * 100).toFixed(1)}% (< 88%)로 습증기 액적에 의한 블레이드 침식 위험이 있습니다. 재열(Reheat)을 켜거나 T_max를 높이세요.`
    );
  }

  return {
    cycleType: 'rankine',
    nodes,
    idealReferenceSegments: idealRefs,
    loopCurve,
    primaryMetricLabel: '열효율 (η_th)',
    primaryMetricValue: `${etaTh.toFixed(1)} %`,
    carnotLimitLabel: '카르노 한계 (η_C)',
    carnotLimitValue: `${etaCarnot.toFixed(1)} %`,
    secondLawEffPct: etaII,
    netWorkKjPerKg: wNet,
    heatInKjPerKg: qIn,
    heatOutKjPerKg: qOut,
    extraMetrics: [
      { label: '비출력 (w_net)', value: `${wNet.toFixed(0)} kJ/kg`, tone: 'good' },
      { label: '펌프 일 (w_p)', value: `${wPump.toFixed(1)} kJ/kg` },
      {
        label: '터빈 출구 건도 (x)',
        value: sExit.quality !== null ? `${(sExit.quality * 100).toFixed(1)} %` : '과열 (100%)',
        tone: sExit.quality !== null && sExit.quality < 0.88 ? 'warn' : 'good',
      },
    ],
    exergyLosses,
    totalExergyDestKjPerKg: totalExDest,
    warnings,
  };
}

// =========================================================================
// 3. Vapor-Compression Refrigeration / Heat Pump Cycle (R-134a)
// =========================================================================
export interface RefrigerationParams {
  tEvapC: number; // Evaporator saturation temp (-30..15 °C)
  tCondC: number; // Condenser saturation temp (25..65 °C)
  etaComp: number; // Compressor isentropic efficiency (0.65..1.0)
  superheatK: number; // Evaporator exit superheating (0..15 K)
  subcoolK: number; // Condenser exit subcooling (0..10 K)
}

export function solveRefrigerationCycle(p: RefrigerationParams): CycleSolution {
  const satEvap = satByTemp(R134A_SAT_TABLE, p.tEvapC);
  const satCond = satByTemp(R134A_SAT_TABLE, p.tCondC);
  const pLow = satEvap.pKpa;
  const pHigh = satCond.pKpa;

  // State 1: Evaporator exit (saturated vapor + optional superheating)
  const s1: FluidState =
    p.superheatK > 0.05
      ? r134aStateFromPT(pLow, satEvap.tC + p.superheatK)
      : {
          pKpa: pLow,
          tC: satEvap.tC,
          tK: satEvap.tC + 273.15,
          h: satEvap.hg,
          s: satEvap.sg,
          quality: 1,
          phase: '포화증기',
        };

  // State 2: Compressor exit
  const s2s = r134aStateFromPS(pHigh, s1.s);
  const h2 = s1.h + (s2s.h - s1.h) / p.etaComp;
  const s2 = r134aStateFromPH(pHigh, h2);

  // State 3: Condenser exit (saturated liquid - optional subcooling)
  const s3: FluidState =
    p.subcoolK > 0.05
      ? r134aStateFromPT(pHigh, satCond.tC - p.subcoolK)
      : {
          pKpa: pHigh,
          tC: satCond.tC,
          tK: satCond.tC + 273.15,
          h: satCond.hf,
          s: satCond.sf,
          quality: 0,
          phase: '포화액체',
        };

  // State 4: Isenthalpic throttling expansion valve (h4 = h3)
  const s4 = r134aStateFromPH(pLow, s3.h);

  const qL = Math.max(0, s1.h - s4.h); // Cooling effect (kJ/kg)
  const wComp = Math.max(1e-6, s2.h - s1.h); // Compressor work input (kJ/kg)
  const qH = s2.h - s3.h; // Condenser heat rejection (kJ/kg)

  const copR = qL / wComp;
  const copHP = qH / wComp;

  // Cold space & warm environment temps for Carnot & Exergy analysis
  const tLowSpaceK = satEvap.tC + 273.15 + 5; // cooled room slightly warmer than evap
  const tHighSpaceK = Math.max(T0_K, satCond.tC + 273.15 - 5);
  const copCarnotR = tLowSpaceK / Math.max(tHighSpaceK - tLowSpaceK, 1);

  // Component exergy destruction (Gouy-Stodola)
  const xComp = Math.max(0, T0_K * (s2.s - s1.s));
  const xValve = Math.max(0, T0_K * (s4.s - s3.s));
  const xCond = Math.max(0, T0_K * ((s3.s - s2.s) + qH / tHighSpaceK));
  const xEvap = Math.max(0, T0_K * ((s1.s - s4.s) - qL / tLowSpaceK));

  const rawLosses = [
    { component: '압축기 (Compressor)', lossKjPerKg: xComp, color: '#a855f7' },
    { component: '팽창밸브 (Throttling)', lossKjPerKg: xValve, color: '#f43f5e' },
    { component: '응축기 (Condenser)', lossKjPerKg: xCond, color: '#f97316' },
    { component: '증발기 (Evaporator)', lossKjPerKg: xEvap, color: '#38bdf8' },
  ];
  const totalExDest = rawLosses.reduce((acc, item) => acc + item.lossKjPerKg, 0);
  const exergyLosses: ExergyLossItem[] = rawLosses.map((item) => ({
    ...item,
    sharePct: totalExDest > 1e-6 ? (item.lossKjPerKg / totalExDest) * 100 : 0,
  }));

  const etaII = clamp((copR / copCarnotR) * 100, 0, 100);

  // Dense cycle loop curve for T-s & P-h
  const loopCurve: DiagramPoint[] = [];
  const pushPt = (st: FluidState) =>
    loopCurve.push({ s: st.s, tC: st.tC, tK: st.tK, h: st.h, pKpa: st.pKpa });

  // 1 -> 2 (compression)
  for (let i = 0; i <= 12; i++) {
    const f = i / 12;
    const pCur = Math.exp(Math.log(pLow) + f * (Math.log(pHigh) - Math.log(pLow)));
    const hCur = s1.h + f * (s2.h - s1.h);
    pushPt(r134aStateFromPH(pCur, hCur));
  }
  // 2 -> 3 (desuperheat -> sat vap -> sat liq -> subcool)
  if (s2.tC > satCond.tC + 0.1) {
    for (let i = 1; i <= 6; i++) {
      const tCur = s2.tC - (i / 6) * (s2.tC - satCond.tC);
      pushPt(r134aStateFromPT(pHigh, Math.max(tCur, satCond.tC + 0.01)));
    }
  }
  pushPt({
    pKpa: pHigh,
    tC: satCond.tC,
    tK: satCond.tC + 273.15,
    h: satCond.hg,
    s: satCond.sg,
    quality: 1,
    phase: '포화증기',
  });
  pushPt({
    pKpa: pHigh,
    tC: satCond.tC,
    tK: satCond.tC + 273.15,
    h: satCond.hf,
    s: satCond.sf,
    quality: 0,
    phase: '포화액체',
  });
  if (p.subcoolK > 0.05) pushPt(s3);

  // 3 -> 4 (isenthalpic throttling expansion)
  for (let i = 1; i <= 12; i++) {
    const f = i / 12;
    const pCur = Math.exp(Math.log(pHigh) + f * (Math.log(pLow) - Math.log(pHigh)));
    pushPt(r134aStateFromPH(pCur, s3.h));
  }

  // 4 -> 1 (isobaric evaporation + superheating)
  pushPt({
    pKpa: pLow,
    tC: satEvap.tC,
    tK: satEvap.tC + 273.15,
    h: satEvap.hg,
    s: satEvap.sg,
    quality: 1,
    phase: '포화증기',
  });
  if (p.superheatK > 0.05) pushPt(s1);

  const warnings: string[] = [];
  if (s2.tC > 105) {
    warnings.push(
      `압축기 토출 온도(T₂=${s2.tC.toFixed(1)} °C)가 높아 냉매 오일 열화 위험이 있습니다. 압력비 또는 과열도를 줄여보세요.`
    );
  }

  return {
    cycleType: 'refrigeration',
    nodes: [
      { id: '1', label: '증발기 출구', state: s1 },
      { id: '2', label: '압축기 출구', state: s2 },
      { id: '3', label: '응축기 출구', state: s3 },
      { id: '4', label: '팽창밸브 출구', state: s4 },
    ],
    idealReferenceSegments: [
      [
        { s: s1.s, tC: s1.tC, tK: s1.tK, h: s1.h, pKpa: s1.pKpa },
        { s: s2s.s, tC: s2s.tC, tK: s2s.tK, h: s2s.h, pKpa: s2s.pKpa },
      ],
    ],
    loopCurve,
    primaryMetricLabel: '냉동 COP_R',
    primaryMetricValue: copR.toFixed(2),
    carnotLimitLabel: '열펌프 COP_HP',
    carnotLimitValue: copHP.toFixed(2),
    secondLawEffPct: etaII,
    netWorkKjPerKg: wComp,
    heatInKjPerKg: qL,
    heatOutKjPerKg: qH,
    extraMetrics: [
      { label: '냉동효과 (q_L)', value: `${qL.toFixed(1)} kJ/kg`, tone: 'good' },
      { label: '압축기 일 (w_c)', value: `${wComp.toFixed(1)} kJ/kg` },
      {
        label: '팽창밸브 건도 (x₄)',
        value: s4.quality !== null ? `${(s4.quality * 100).toFixed(1)} %` : '—',
        tone: s4.quality !== null && s4.quality > 0.4 ? 'warn' : 'normal',
      },
    ],
    exergyLosses,
    totalExergyDestKjPerKg: totalExDest,
    warnings,
  };
}
