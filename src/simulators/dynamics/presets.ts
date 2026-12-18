import type { TheorySection } from '../../types/simulation';
import type { DoublePendulumParams, DoublePendulumState } from './doublePendulumSolver';
import type { OscillatorParams } from './oscillatorSolver';

export type DynamicsMode = 'pendulum' | 'oscillator';

export interface PendulumPreset {
  id: string;
  name: string;
  badge: string;
  description: string;
  params: DoublePendulumParams;
  initial: DoublePendulumState;
  twinMode: boolean;
}

export interface OscillatorPreset {
  id: string;
  name: string;
  badge: string;
  description: string;
  params: OscillatorParams;
  initialX: number; // m
  initialV: number; // m/s
}

export const PENDULUM_PRESETS: PendulumPreset[] = [
  {
    id: 'chaos-twin',
    name: '카오스 쌍둥이 비교',
    badge: 'Δθ₀ = 0.01 rad',
    description:
      '초기각이 단 0.01 rad(0.57°) 다른 두 이중 진자가 수 초 뒤 완전히 다른 궤도로 갈라지는 카오스 민감성을 관찰합니다.',
    params: { m1: 1.5, m2: 1.5, l1: 1.0, l2: 1.0, g: 9.81, damping: 0.0 },
    initial: { theta1: 2.25, omega1: 0, theta2: 2.25, omega2: 0 },
    twinMode: true,
  },
  {
    id: 'high-energy',
    name: '고에너지 연속 회전',
    badge: 'E = const · RK4',
    description:
      '거의 직립 상태에서 출발해 역동적인 회전을 반복하며, 무감쇠 조건에서 총에너지 E = T + V가 보존되는 것을 확인합니다.',
    params: { m1: 1.0, m2: 1.2, l1: 1.1, l2: 0.9, g: 9.81, damping: 0.0 },
    initial: { theta1: 2.95, omega1: 0, theta2: 2.75, omega2: 0 },
    twinMode: false,
  },
  {
    id: 'normal-mode',
    name: '소진폭 준주기 운동',
    badge: '선형 근사 영역',
    description:
      '작은 초기각에서는 비선형성이 약해져 위상공간이 규칙적인 닫힌 궤도(준주기 토러스)를 그립니다.',
    params: { m1: 1.5, m2: 1.0, l1: 1.0, l2: 1.0, g: 9.81, damping: 0.0 },
    initial: { theta1: 0.42, omega1: 0, theta2: 0.42, omega2: 0 },
    twinMode: false,
  },
];

export const OSCILLATOR_PRESETS: OscillatorPreset[] = [
  {
    id: 'underdamped',
    name: '부족감쇠 자유진동',
    badge: 'ζ = 0.125',
    description:
      '위상공간에서 원점을 향해 말려 들어가는 나선(Spiral)과 역학적 에너지의 지수적 감쇠를 확인합니다.',
    params: { m: 1.0, k: 16.0, c: 1.0, f0: 0.0, omegaDrive: 4.0 },
    initialX: 1.5,
    initialV: 0.0,
  },
  {
    id: 'critical',
    name: '임계감쇠 응답',
    badge: 'ζ = 1.00',
    description:
      '오버슈트(진동) 없이 평형점 x = 0 m 으로 가장 빠르게 수렴하는 임계감쇠 조건(c = 2√(km))입니다.',
    params: { m: 1.0, k: 16.0, c: 8.0, f0: 0.0, omegaDrive: 4.0 },
    initialX: 1.5,
    initialV: 0.0,
  },
  {
    id: 'resonance',
    name: '강제 조화 공진',
    badge: 'ω_d = ω_n = 4 rad/s',
    description:
      '외력 진동수가 고유진동수(ω_n = √(k/m))와 일치할 때 진폭이 증폭되어 정상상태 극한주기(Limit Cycle)에 도달합니다.',
    params: { m: 1.0, k: 16.0, c: 0.7, f0: 3.5, omegaDrive: 4.0 },
    initialX: 0.1,
    initialV: 0.0,
  },
];

export const PENDULUM_THEORY: TheorySection = {
  title: '지배방정식 & 수치해석 기법 (이중 진자 · RK4)',
  equations: [
    {
      label: '라그랑지안 & 오일러-라그랑주 방정식',
      formula: 'L = T - V,   d/dt(∂L/∂θ̇ᵢ) - ∂L/∂θᵢ = Qᵢ   (i = 1, 2)',
      note: '일반화 좌표 θ₁, θ₂에 대한 비선형 연성 2계 상미분방정식(ODE)',
    },
    {
      label: '역학적 에너지 (SI: J)',
      formula:
        'T = ½(m₁+m₂)L₁²θ̇₁² + ½m₂L₂²θ̇₂² + m₂L₁L₂θ̇₁θ̇₂cos(θ₁-θ₂)\nV = m₁gL₁(1-cosθ₁) + m₂g[L₁(1-cosθ₁) + L₂(1-cosθ₂)]',
      note: '무감쇠(b = 0)일 때 총에너지 E = T + V 보존으로 수치 적분 정밀도를 검증할 수 있습니다.',
    },
    {
      label: '4차 룬게-쿠타 (RK4) 적분',
      formula: 'yₙ₊₁ = yₙ + (Δt/6)(k₁ + 2k₂ + 2k₃ + k₄),   Δt = 0.002 s',
      note: '프레임당 8 서브스텝 적분으로 국소 절단오차 O(Δt⁵)의 높은 에너지 보존성을 확보합니다.',
    },
  ],
  bullets: [
    '쌍둥이 비교 모드: 초기각이 Δθ₁ = 0.01 rad 다른 두 진자의 궤적이 지수적으로 발산(양의 리아푸노프 지수)하는 카오스를 관찰할 수 있습니다.',
    '캔버스에서 추(m₁ 또는 m₂)를 마우스로 직접 끌어 원하는 초기각도를 설정할 수 있습니다.',
  ],
};

export const OSCILLATOR_THEORY: TheorySection = {
  title: '지배방정식 & 수치해석 기법 (감쇠 강제 진동자)',
  equations: [
    {
      label: '감쇠 강제 조화 진동자 운동방정식',
      formula: 'm·ẍ + c·ẋ + k·x = F₀·cos(ω_d·t)',
      note: '질량 m [kg], 감쇠계수 c [N·s/m], 스프링 상수 k [N/m], 외력 진폭 F₀ [N]',
    },
    {
      label: '고유진동수 & 감쇠비 (무차원)',
      formula: 'ω_n = √(k / m) [rad/s]\nζ = c / (2√(k·m)) [-]',
      note: 'ζ < 1 부족감쇠, ζ = 1 임계감쇠, ζ > 1 과감쇠',
    },
    {
      label: '역학적 에너지 (SI: J)',
      formula: 'T = ½ m ẋ²,   V = ½ k x²,   E = T + V',
      note: '감쇠력에 의한 에너지 소산률 dE/dt = -c·ẋ² + F(t)·ẋ',
    },
  ],
  bullets: [
    '4차 룬게-쿠타(RK4, Δt = 0.002 s)로 변위 x와 속도 ẋ를 적분합니다.',
    '캔버스에서 질량 블록을 좌우로 직접 드래그해 초기 변위 x₀를 설정할 수 있습니다.',
  ],
};
