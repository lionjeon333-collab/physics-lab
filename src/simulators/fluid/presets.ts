import type { FluidColorMode } from './colormaps';
import type { ObstacleShape } from './obstacles';
import type { OverlayMode } from './tracers';
import type { TheorySection } from '../../types/simulation';

export type GridResolutionId = 'low' | 'medium' | 'high';

export interface GridResolutionOption {
  id: GridResolutionId;
  label: string;
  nx: number;
  ny: number;
  substepsPerFrame: number;
}

export const GRID_RESOLUTIONS: GridResolutionOption[] = [
  { id: 'low', label: '200 × 80 (고속)', nx: 200, ny: 80, substepsPerFrame: 10 },
  { id: 'medium', label: '300 × 120 (권장)', nx: 300, ny: 120, substepsPerFrame: 8 },
  { id: 'high', label: '400 × 160 (고해상도)', nx: 400, ny: 160, substepsPerFrame: 5 },
];

export interface FluidPreset {
  id: string;
  name: string;
  badge: string;
  description: string;
  reynolds: number;
  uInPhys: number;
  shape: ObstacleShape;
  angleOfAttackDeg: number;
  colorMode: FluidColorMode;
  overlayMode: OverlayMode;
}

export const FLUID_PRESETS: FluidPreset[] = [
  {
    id: 'laminar',
    name: '층류 (Re=30)',
    badge: '정상 대칭 후류',
    description: '점성력이 지배적인 저레이놀즈수 영역에서 안정적인 쌍둥이 재순환 와류가 형성됩니다.',
    reynolds: 30,
    uInPhys: 0.8,
    shape: 'cylinder',
    angleOfAttackDeg: 0,
    colorMode: 'speed',
    overlayMode: 'streamlines',
  },
  {
    id: 'karman',
    name: '카르만 와열 (Re=120)',
    badge: '주기적 와류 방출',
    description: '임계 레이놀즈수(Re≈47)를 넘어 원통 뒤편에 양/음의 소용돌이가 교대로 떨어져 나갑니다.',
    reynolds: 120,
    uInPhys: 1.4,
    shape: 'cylinder',
    angleOfAttackDeg: 0,
    colorMode: 'vorticity',
    overlayMode: 'tracers',
  },
  {
    id: 'airfoil',
    name: '에어포일 받음각 유동',
    badge: 'NACA 0012 · α=12°',
    description: '받음각 12°의 NACA 0012 익형 상면에서 유동 박리(Separation)와 후연 와류가 관찰됩니다.',
    reynolds: 150,
    uInPhys: 1.6,
    shape: 'airfoil',
    angleOfAttackDeg: 12,
    colorMode: 'vorticity',
    overlayMode: 'streamlines',
  },
];

export const FLUID_THEORY: TheorySection = {
  title: '지배방정식 & 수치해석 기법 (D2Q9 LBM)',
  equations: [
    {
      label: '비압축성 Navier-Stokes (거시 극한)',
      formula: '∇·u = 0,   ∂u/∂t + (u·∇)u = -(1/ρ)∇p + ν∇²u',
      note: '저마하수 극한(Ma ≪ 1)에서 Chapman-Enskog 전개를 통해 LBM이 복원하는 방정식',
    },
    {
      label: 'BGK Lattice Boltzmann 방정식 (D2Q9)',
      formula: 'fᵢ(x + eᵢΔt, t + Δt) - fᵢ(x, t) = -(1/τ)[fᵢ - fᵢᵉᑫ(ρ, u)]',
      note: '충돌(Collision) → 전파(Streaming) → 경계조건(정규화 평형 유입 · Bounce-Back 무미끄럼)',
    },
    {
      label: '동점성계수 · 이완시간 · 안정성 조건',
      formula: 'ν_lb = (u_lb · L_lb) / Re,   τ = 3ν_lb + 0.5  (안전 하한 τ ≥ 0.528)',
      note: 'τ → 0.5에 가까워지면 수치 발산 위험이 커지므로 내부적으로 안전 클램핑을 적용합니다.',
    },
  ],
  bullets: [
    '와도(Vorticity): ω = ∂u_y/∂x - ∂u_x/∂y (양/음 회전 방향을 RdBu 컬러맵으로 시각화)',
    '상·하단 벽면은 풍동 벽면 간섭을 줄이기 위해 Free-slip(거울 반사) 조건을 사용합니다.',
    '격자 높이 H = 0.20 m 기준으로 Δx, Δt를 환산해 SI 단위(m/s, 1/s, s)로 표시합니다.',
  ],
};
