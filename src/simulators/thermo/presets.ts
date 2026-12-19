import type { TheorySection } from '../../types/simulation';
import type {
  BraytonParams,
  RankineParams,
  RefrigerationParams,
} from './cycleSolvers';

export interface ThermoPreset<T> {
  id: string;
  name: string;
  badge: string;
  description: string;
  params: T;
}

export const BRAYTON_PRESETS: ThermoPreset<BraytonParams>[] = [
  {
    id: 'brayton-regen',
    name: '고효율 재생 가스터빈',
    badge: 'r_p=8 · ε=0.80',
    description:
      '고온 터빈 배기열을 재생기(Regenerator)로 회수해 연료 투입량을 줄이고 열효율을 크게 끌어올립니다.',
    params: {
      pressureRatio: 8,
      t1K: 300,
      t3K: 1400,
      etaComp: 0.85,
      etaTurb: 0.88,
      regenEff: 0.8,
    },
  },
  {
    id: 'brayton-simple',
    name: '단순 산업용 가스터빈',
    badge: 'r_p=12 · 단순',
    description:
      '재생기 없이 압력비 12로 운전하는 기본 브레이턴 사이클입니다. 연소실과 배기에서 큰 엑서지 손실이 발생합니다.',
    params: {
      pressureRatio: 12,
      t1K: 300,
      t3K: 1350,
      etaComp: 0.84,
      etaTurb: 0.87,
      regenEff: 0.0,
    },
  },
  {
    id: 'brayton-jet',
    name: '고압비 항공 터빈 엔진',
    badge: 'r_p=20 · T₃=1650 K',
    description:
      '높은 압력비와 터빈 입구 온도(1650 K)로 높은 비출력(w_net)과 열효율을 동시에 확보하는 설계입니다.',
    params: {
      pressureRatio: 20,
      t1K: 288,
      t3K: 1650,
      etaComp: 0.88,
      etaTurb: 0.9,
      regenEff: 0.0,
    },
  },
];

export const RANKINE_PRESETS: ThermoPreset<RankineParams>[] = [
  {
    id: 'rankine-reheat',
    name: '재열 화력발전 플랜트',
    badge: '15 MPa · Reheat',
    description:
      '고압터빈 출구 증기를 재열기로 다시 가열해 열효율을 높이고 저압터빈 출구 건도를 90% 이상으로 유지합니다.',
    params: {
      pBoilerMpa: 15.0,
      pCondKpa: 10,
      tMaxC: 560,
      etaTurb: 0.88,
      etaPump: 0.82,
      reheatEnabled: true,
      pReheatMpa: 3.0,
    },
  },
  {
    id: 'rankine-standard',
    name: '표준 단순 랭킨 사이클',
    badge: '10 MPa · 500°C',
    description:
      '열역학 교과서 대표 조건(10 MPa, 500 °C, 복수기 10 kPa)의 단순 랭킨 사이클입니다. 출구 건도를 확인해 보세요.',
    params: {
      pBoilerMpa: 10.0,
      pCondKpa: 10,
      tMaxC: 500,
      etaTurb: 0.85,
      etaPump: 0.8,
      reheatEnabled: false,
      pReheatMpa: 2.0,
    },
  },
  {
    id: 'rankine-wet-warning',
    name: '습증기 침식 비교 (재열 OFF)',
    badge: '16 MPa · 건도 경고',
    description:
      '재열 없이 보일러 압력만 높이면 터빈 출구가 습증기 영역 깊숙이 들어가 블레이드 침식 경고가 발생합니다.',
    params: {
      pBoilerMpa: 16.0,
      pCondKpa: 10,
      tMaxC: 460,
      etaTurb: 0.9,
      etaPump: 0.85,
      reheatEnabled: false,
      pReheatMpa: 3.0,
    },
  },
];

export const REFRIGERATION_PRESETS: ThermoPreset<RefrigerationParams>[] = [
  {
    id: 'ref-standard',
    name: '표준 R-134a 냉동기',
    badge: '-15°C / 40°C',
    description:
      '표준 냉장·냉동 운전 조건입니다. 팽창밸브의 등엔탈피 교축(h₄=h₃)으로 인한 엔트로피 생성과 엑서지 손실을 확인합니다.',
    params: {
      tEvapC: -15,
      tCondC: 40,
      etaComp: 0.82,
      superheatK: 4,
      subcoolK: 3,
    },
  },
  {
    id: 'ref-heatpump',
    name: '겨울철 히트펌프 (난방)',
    badge: '0°C / 50°C · COP_HP',
    description:
      '외기(0 °C)에서 열을 퍼올려 실내(50 °C)로 공급하는 열펌프 운전입니다. COP_HP = COP_R + 1 관계를 확인해 보세요.',
    params: {
      tEvapC: 0,
      tCondC: 50,
      etaComp: 0.85,
      superheatK: 5,
      subcoolK: 4,
    },
  },
  {
    id: 'ref-subcool',
    name: '고효율 과냉각 냉방기',
    badge: '+5°C / 35°C · 과냉각',
    description:
      '증발-응축 온도차를 줄이고 응축기 출구 과냉각(8 K)을 적용해 냉동효과 q_L과 COP를 극대화한 조건입니다.',
    params: {
      tEvapC: 5,
      tCondC: 35,
      etaComp: 0.88,
      superheatK: 3,
      subcoolK: 8,
    },
  },
];

export const THERMO_THEORY: Record<'brayton' | 'rankine' | 'refrigeration', TheorySection> = {
  brayton: {
    title: '지배방정식 & 엑서지 해석 (브레이턴 사이클)',
    equations: [
      {
        label: '압축기 · 터빈 등엔트로피 효율 & 재생기',
        formula:
          'T₂s/T₁ = r_p^((γ-1)/γ),   η_c = (T₂s - T₁)/(T₂ - T₁)\nη_t = (T₃ - T₄)/(T₃ - T₄s),   ε = (T₂x - T₂)/(T₄ - T₂)',
        note: '공기 표준 이상기체 가정 (c_p = 1.005 kJ/kg·K, γ = 1.40)',
      },
      {
        label: '열효율 & 배작업비 (BWR)',
        formula: 'η_th = w_net / q_in = (w_t - w_c) / [c_p(T₃ - T₂x)],   BWR = w_c / w_t',
        note: '이상 단순 브레이턴 열효율 η = 1 - r_p^(-(γ-1)/γ)',
      },
      {
        label: '구이-스토돌라(Gouy-Stodola) 엑서지 파괴',
        formula: 'X_dest = T₀ · s_gen   [kJ/kg]   (T₀ = 298.15 K)',
        note: '연소실의 유한 온도차 열전달과 고온 배기가스 방출이 전체 엑서지 손실의 대부분을 차지합니다.',
      },
    ],
    bullets: [
      '압력비를 너무 높이면 T₂ > T₄가 되어 재생기(Regenerator)를 사용할 수 없게 됩니다.',
      '노란 점선은 이상 등엔트로피 과정(s = const), 청록 실선은 비가역 엔트로피 증가(Δs > 0)를 반영한 실제 과정입니다.',
    ],
  },
  rankine: {
    title: '지배방정식 & 엑서지 해석 (랭킨 증기동력 사이클)',
    equations: [
      {
        label: '정상유동 에너지 방정식 (1법칙)',
        formula:
          'w_p = v₁(P_high - P_low)/η_p,   w_t = (h₃ - h₄) [+ (h₅ - h₆)]\nq_in = (h₃ - h₂) [+ (h₅ - h₄)],   η_th = (w_t - w_p) / q_in',
        note: 'NIST/ASME 포화·과열 증기표 보간 물성치 기반(임계점 373.95 °C, 22.06 MPa)',
      },
      {
        label: '터빈 출구 건도(Quality) & 재열 효과',
        formula: 'x = (h - h_f) / (h_g - h_f) = (s - s_f) / (s_g - s_f)',
        note: '실제 증기터빈에서는 블레이드 액적 침식을 막기 위해 출구 건도 x ≥ 88% 유지를 목표로 합니다.',
      },
      {
        label: '제2법칙 엑서지 파괴 (T₀ = 298.15 K)',
        formula: 'X_dest,k = T₀ · s_gen,k,   η_II = w_net / [q_in(1 - T₀/T_furnace)]',
        note: '보일러 로(Furnace)와 증기 사이의 큰 온도차가 가장 큰 비가역성(엑서지 파괴)을 만듭니다.',
      },
    ],
    bullets: [
      '재열(Reheat)을 켜면 팽창 과정이 2단으로 나뉘어 평균 흡열 온도가 오르고 출구 건도가 크게 개선됩니다.',
      'T-s 선도와 P-h 선도를 전환하며 포화곡선(Dome) 안팎의 상변화 구간을 비교해 보세요.',
    ],
  },
  refrigeration: {
    title: '지배방정식 & 엑서지 해석 (증기압축 냉동·열펌프)',
    equations: [
      {
        label: '성적계수 (COP) & 등엔탈피 팽창',
        formula:
          'q_L = h₁ - h₄,   w_c = h₂ - h₁,   h₄ = h₃ (등엔탈피 교축)\nCOP_R = q_L / w_c,   COP_HP = q_H / w_c = COP_R + 1',
        note: 'R-134a NIST 포화·과열 냉매 물성표 기반(임계점 101.06 °C, 4.06 MPa)',
      },
      {
        label: '팽창밸브 비가역성 (교축 손실)',
        formula: 's_gen,valve = s₄ - s₃ > 0   ⇒   X_dest,valve = T₀(s₄ - s₃)',
        note: 'P-h 선도에서는 3→4가 수직선(h=const)이지만 T-s 선도에서는 오른쪽(s 증가)으로 기울어집니다.',
      },
      {
        label: '제2법칙 효율 (카르노 대비)',
        formula: 'COP_Carnot,R = T_L / (T_H - T_L),   η_II = COP_R / COP_Carnot,R',
        note: '증발기와 응축기 온도차를 줄이고 과냉각을 적용할수록 COP가 상승합니다.',
      },
    ],
    bullets: [
      'P-h(몰리에르) 선도는 냉동·공조 실무 표준 선도로, 가로 길이가 곧 냉동효과(q_L)와 압축기 일(w_c)에 비례합니다.',
      '과냉각(ΔT_sub)을 늘리면 팽창밸브 출구 건도 x₄가 줄어들어 증발기 흡열량 q_L이 증가합니다.',
    ],
  },
};
