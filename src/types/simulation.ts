export type SimulatorTabId = 'fluid' | 'dynamics' | 'pde' | 'thermo' | 'guide';

export interface SimulatorTabMeta {
  id: SimulatorTabId;
  label: string;
  shortLabel: string;
  subtitle: string;
  phase: number;
  ready: boolean;
}

export const SIMULATOR_TABS: SimulatorTabMeta[] = [
  {
    id: 'fluid',
    label: '2D 유동 (LBM)',
    shortLabel: '2D 유동',
    subtitle: 'D2Q9 카르만 와열 · 에어포일 유동',
    phase: 1,
    ready: true,
  },
  {
    id: 'dynamics',
    label: '다물체 동역학',
    shortLabel: '동역학',
    subtitle: '이중 진자 · 감쇠 조화 진동자',
    phase: 2,
    ready: true,
  },
  {
    id: 'pde',
    label: '2D PDE 샌드박스',
    shortLabel: '2D PDE',
    subtitle: '열전도 · 파동 방정식 FDM',
    phase: 3,
    ready: true,
  },
  {
    id: 'thermo',
    label: '열역학 사이클',
    shortLabel: '열역학',
    subtitle: '랭킨 · 브레이턴 · 냉동/열펌프 · 엑서지 분석',
    phase: 4,
    ready: true,
  },
  {
    id: 'guide',
    label: '사용설명',
    shortLabel: '설명서',
    subtitle: 'Phase별 목표 · 조작 가이드 · 수치 안정성 안내',
    phase: 0,
    ready: true,
  },
];

export interface TheorySection {
  title: string;
  equations: { label: string; formula: string; note?: string }[];
  bullets: string[];
}
