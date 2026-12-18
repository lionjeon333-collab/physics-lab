import type { TheorySection } from '../../types/simulation';
import {
  HEAT_CELL_COLD,
  HEAT_CELL_HOT,
  HEAT_CELL_INSULATOR,
  type HeatParams,
  type HeatSolver2D,
} from './heatSolver';
import type { WaveParams, WaveSolver2D } from './waveSolver';

export type PdeMode = 'heat' | 'wave';

export interface HeatPreset {
  id: string;
  name: string;
  badge: string;
  description: string;
  params: HeatParams;
  setup: (solver: HeatSolver2D) => void;
}

export interface WavePreset {
  id: string;
  name: string;
  badge: string;
  description: string;
  params: WaveParams;
  setup: (solver: WaveSolver2D) => void;
}

export const HEAT_PRESETS: HeatPreset[] = [
  {
    id: 'baffle-maze',
    name: '단열 배플 열전달 미로',
    badge: '알루미늄 α=9.7e-5',
    description:
      '좌측 고온 열원(100 °C)과 우측 냉각원(0 °C) 사이에 엇갈린 단열벽을 배치해 우회하는 등온선과 열유속 경로를 관찰합니다.',
    params: {
      alpha: 9.7e-5,
      dtRequested: 0.0038,
      tHot: 100,
      tCold: 0,
      tAmbient: 20,
    },
    setup: (solver) => {
      const { nx, ny } = solver;
      solver.clearAllCells();
      // Left Hot strip & Right Cold strip
      for (let y = 10; y < ny - 10; y++) {
        for (let x = 6; x <= 11; x++) solver.setCell(x, y, HEAT_CELL_HOT);
        for (let x = nx - 12; x <= nx - 7; x++) solver.setCell(x, y, HEAT_CELL_COLD);
      }
      // Staggered adiabatic insulator baffles
      const x1 = Math.round(nx * 0.36);
      const x2 = Math.round(nx * 0.64);
      for (let y = 0; y < Math.round(ny * 0.68); y++) {
        for (let dx = -2; dx <= 2; dx++) solver.setCell(x1 + dx, y, HEAT_CELL_INSULATOR);
      }
      for (let y = Math.round(ny * 0.32); y < ny; y++) {
        for (let dx = -2; dx <= 2; dx++) solver.setCell(x2 + dx, y, HEAT_CELL_INSULATOR);
      }
      solver.resetField();
    },
  },
  {
    id: 'chip-heatsink',
    name: '중앙 발열체 & 4방 냉각',
    badge: '단열 차폐 포함',
    description:
      '중앙 고온 칩(100 °C)에서 사방 냉각원으로 열이 퍼지며, 하단 단열 차폐막 뒤편의 온도 보호 효과를 확인합니다.',
    params: {
      alpha: 1.11e-4,
      dtRequested: 0.0034,
      tHot: 100,
      tCold: 0,
      tAmbient: 22,
    },
    setup: (solver) => {
      const { nx, ny } = solver;
      solver.clearAllCells();
      const cx = Math.round(nx * 0.5);
      const cy = Math.round(ny * 0.45);
      // Center hot core
      solver.paintBrush(cx, cy, cx, cy, 10, HEAT_CELL_HOT);
      // 4 corner cold sinks
      const m = 14;
      solver.paintBrush(m, m, m, m, 7, HEAT_CELL_COLD);
      solver.paintBrush(nx - m, m, nx - m, m, 7, HEAT_CELL_COLD);
      solver.paintBrush(m, ny - m, m, ny - m, 7, HEAT_CELL_COLD);
      solver.paintBrush(nx - m, ny - m, nx - m, ny - m, 7, HEAT_CELL_COLD);
      // Insulating thermal shield below center chip
      const sy = Math.round(ny * 0.68);
      for (let x = cx - 28; x <= cx + 28; x++) {
        for (let dy = -2; dy <= 2; dy++) solver.setCell(x, sy + dy, HEAT_CELL_INSULATOR);
      }
      solver.resetField();
    },
  },
  {
    id: 'thermal-bridge',
    name: '좁은 열교(Thermal Bridge)',
    badge: '강철 α=1.2e-5',
    description:
      '단열벽 중앙의 좁은 통로를 통해서만 고온 영역에서 저온 영역으로 열이 병목 전달되는 현상을 관찰합니다.',
    params: {
      alpha: 4.5e-5,
      dtRequested: 0.008,
      tHot: 100,
      tCold: 0,
      tAmbient: 20,
    },
    setup: (solver) => {
      const { nx, ny } = solver;
      solver.clearAllCells();
      const midX = Math.round(nx * 0.5);
      const midY = Math.round(ny * 0.5);
      // Central insulator with narrow gap
      for (let y = 0; y < ny; y++) {
        if (Math.abs(y - midY) <= 7) continue;
        for (let dx = -3; dx <= 3; dx++) solver.setCell(midX + dx, y, HEAT_CELL_INSULATOR);
      }
      // Left hot chamber, right cold wall
      solver.paintBrush(nx * 0.22, midY, nx * 0.22, midY, 13, HEAT_CELL_HOT);
      for (let y = 12; y < ny - 12; y++) {
        for (let x = nx - 12; x <= nx - 8; x++) solver.setCell(x, y, HEAT_CELL_COLD);
      }
      solver.resetField();
    },
  },
];

export const WAVE_PRESETS: WavePreset[] = [
  {
    id: 'double-slit',
    name: '이중 슬릿 간섭 (Double-Slit)',
    badge: '영의 간섭 무늬',
    description:
      '좌측 평면파가 두 개의 좁은 슬릿을 통과하며 보강·상쇄 간섭 무늬(방사형 마디선)를 형성합니다.',
    params: {
      waveSpeed: 1.0,
      dtRequested: 0.006,
      damping: 0.02,
      absorbingBoundary: true,
      sourceFrequencyHz: 8.0,
      sourceEnabled: true,
    },
    setup: (solver) => {
      const { nx, ny } = solver;
      solver.clearWalls();
      solver.resetWave();
      solver.stampSlitBarrier(Math.round(nx * 0.36), 2, 7, 26, 3);
      solver.sources = [
        {
          type: 'line',
          x: 18,
          y0: 16,
          y1: ny - 17,
          amplitude: 1.05,
        },
      ];
    },
  },
  {
    id: 'single-slit',
    name: '단일 슬릿 회절 (Diffraction)',
    badge: '호이겐스 원리',
    description:
      '평면파가 파장 크기에 근접한 단일 슬릿을 통과하면서 원형파로 퍼져 나가는 회절 현상을 확인합니다.',
    params: {
      waveSpeed: 1.0,
      dtRequested: 0.006,
      damping: 0.02,
      absorbingBoundary: true,
      sourceFrequencyHz: 7.5,
      sourceEnabled: true,
    },
    setup: (solver) => {
      const { nx, ny } = solver;
      solver.clearWalls();
      solver.resetWave();
      solver.stampSlitBarrier(Math.round(nx * 0.36), 1, 9, 0, 3);
      solver.sources = [
        {
          type: 'line',
          x: 18,
          y0: 16,
          y1: ny - 17,
          amplitude: 1.1,
        },
      ];
    },
  },
  {
    id: 'two-point',
    name: '2점 파원 간섭 & 공진실',
    badge: '쌍곡선 마디선',
    description:
      '동위상으로 진동하는 두 점 파원이 만드는 쌍곡선 간섭 패턴입니다. 경계 흡수를 끄면 반사 정상파도 관찰됩니다.',
    params: {
      waveSpeed: 1.0,
      dtRequested: 0.006,
      damping: 0.03,
      absorbingBoundary: true,
      sourceFrequencyHz: 7.0,
      sourceEnabled: true,
    },
    setup: (solver) => {
      const { nx, ny } = solver;
      solver.clearWalls();
      solver.resetWave();
      const cx = Math.round(nx * 0.42);
      const cy = Math.round(ny * 0.5);
      solver.sources = [
        { type: 'point', x: cx, y0: cy - 16, amplitude: 1.4 },
        { type: 'point', x: cx, y0: cy + 16, amplitude: 1.4 },
      ];
    },
  },
];

export const HEAT_THEORY: TheorySection = {
  title: '지배방정식 & 수치해석 기법 (2D 열전도 · Explicit FDM)',
  equations: [
    {
      label: '2D 비정상 열전도 방정식 (포물형 PDE)',
      formula: '∂T/∂t = α·∇²T = α·(∂²T/∂x² + ∂²T/∂y²)',
      note: '열확산계수 α = k/(ρc_p) [m²/s], 온도 T [°C]',
    },
    {
      label: 'Explicit FTCS 차분식 (5점 스텐실)',
      formula: 'Tⁿ⁺¹ᵢ,ⱼ = Tⁿᵢ,ⱼ + r·(Tⁿᵢ₊₁,ⱼ + Tⁿᵢ₋₁,ⱼ + Tⁿᵢ,ⱼ₊₁ + Tⁿᵢ,ⱼ₋₁ - 4Tⁿᵢ,ⱼ)',
      note: '고온/저온 열원은 디리클레(T=const), 단열벽은 노이만 무열유속(∂T/∂n=0) 경계조건',
    },
    {
      label: '폰 노이만(CFL) 안정성 조건',
      formula: 'r = α·Δt / Δx² ≤ 0.25   (안전 자동 제한 r ≤ 0.24)',
      note: 'r > 0.25이면 체커보드 발산이 발생하므로 Δt가 자동으로 안전 범위 내로 제한됩니다.',
    },
  ],
  bullets: [
    '열확산계수 참고값: 강철 ≈ 1.2×10⁻⁵, 알루미늄 ≈ 9.7×10⁻⁵, 구리 ≈ 1.11×10⁻⁴ m²/s',
    '캔버스 위에서 마우스로 고온 열원·냉각원·단열벽을 실시간으로 그리거나 지울 수 있습니다.',
  ],
};

export const WAVE_THEORY: TheorySection = {
  title: '지배방정식 & 수치해석 기법 (2D 파동 방정식 · FDM)',
  equations: [
    {
      label: '2D 감쇠 파동 방정식 (쌍곡형 PDE)',
      formula: '∂²u/∂t² = c²·∇²u - γ·(∂u/∂t)',
      note: '파속 c [m/s], 파동 변위 u [m], 감쇠계수 γ [1/s]',
    },
    {
      label: '2차 중심차분 (Leapfrog) 이산화',
      formula: 'uⁿ⁺¹ᵢ,ⱼ = 2uⁿᵢ,ⱼ - uⁿ⁻¹ᵢ,ⱼ + CFL²·(uⁿᵢ₊₁,ⱼ + uⁿᵢ₋₁,ⱼ + uⁿᵢ,ⱼ₊₁ + uⁿᵢ,ⱼ₋₁ - 4uⁿᵢ,ⱼ)',
      note: '반사 벽은 u = 0(고정단), 경계 흡수 ON 시 스펀지 감쇠층 + Mur 1차 흡수 경계 적용',
    },
    {
      label: '2D 파동 CFL 안정성 조건',
      formula: 'CFL = c·Δt / Δx ≤ 1/√2 ≈ 0.7071   (자동 제한 ≤ 0.68)',
      note: 'CFL > 0.7071이면 수치 발산하므로 시간 간격 Δt가 자동으로 안전 상한에 클램핑됩니다.',
    },
  ],
  bullets: [
    '이중 슬릿 간섭 조건: 파장 λ = c / f 와 슬릿 간격 d 의 비율에 따라 간섭 무늬 간격이 달라집니다.',
    '점 파원 도구로 캔버스를 클릭·드래그하면 실시간으로 원형 파동 펄스를 생성할 수 있습니다.',
  ],
};
