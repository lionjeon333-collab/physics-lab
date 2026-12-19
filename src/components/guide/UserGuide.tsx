import {
  ArrowRight,
  Atom,
  BookOpen,
  Compass,
  Flame,
  Gauge,
  MousePointerClick,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Waves,
  Wind,
} from 'lucide-react';
import type { SimulatorTabId } from '../../types/simulation';

interface UserGuideProps {
  onOpenSimulator: (tab: SimulatorTabId) => void;
}

interface PhaseGuideCard {
  id: Exclude<SimulatorTabId, 'guide'>;
  phaseLabel: string;
  title: string;
  subjectTag: string;
  accent: 'cyan' | 'rose' | 'amber' | 'emerald';
  icon: typeof Wind;
  goal: string;
  whatYouLearn: string[];
  howToUse: string[];
  recommendedExperiment: string;
  numericalNote: string;
}

const PHASE_GUIDES: PhaseGuideCard[] = [
  {
    id: 'fluid',
    phaseLabel: 'PHASE 1',
    title: '2D 실시간 유동 시뮬레이터 (카르만 와열)',
    subjectTag: '유체역학 · LBM (D2Q9)',
    accent: 'cyan',
    icon: Wind,
    goal: '레이놀즈 수(Re)와 물체 형상에 따라 층류에서 비정상 와류 방출(카르만 와열) 및 에어포일 유동 박리로 전이되는 과정을 실시간으로 관찰하고 체험하는 것이 목표입니다.',
    whatYouLearn: [
      '임계 레이놀즈 수(Re ≈ 47)를 경계로 대칭 정상 후류(층류)와 교대 와류 방출(카르만 와열)의 차이 이해',
      '와도(ω = ∂u_y/∂x - ∂u_x/∂y) 부호에 따른 시계/반시계 소용돌이 구조 및 속도장(|u|) 비교',
      'NACA 0012 에어포일의 받음각(α) 증가에 따른 상면 유동 박리(Separation)와 후류 변화 확인',
    ],
    howToUse: [
      '우측 "추천 프리셋"에서 층류(Re=30), 카르만 와열(Re=120), 에어포일 받음각 유동을 바로 전환해 비교합니다.',
      '와도(RdBu) ↔ 속도(Viridis) 컬러맵을 바꾸고, 추적 입자 또는 유선(Streamlines) 오버레이를 켜 유동 경로를 확인합니다.',
      '캔버스 위를 좌클릭 드래그하면 장애물을 직접 그릴 수 있고, 우클릭 드래그로 지울 수 있습니다. 마우스를 올리면 국소 유속 |u| [m/s]와 와도 ω [1/s]가 실시간 표시됩니다.',
    ],
    recommendedExperiment:
      '카르만 와열(Re=120)에서 레이놀즈 수 슬라이더를 30 → 120 → 240으로 천천히 올려보며 후류가 진동하기 시작하는 순간과 와류 방출 빈도 변화를 관찰해 보세요.',
    numericalNote:
      'D2Q9 BGK 격자 볼츠만법(LBM) 사용 · 이완시간 τ = 3ν_lb + 0.5 에 안전 하한(τ ≥ 0.528) 클램핑을 적용해 고레이놀즈수에서도 발산을 방지합니다.',
  },
  {
    id: 'dynamics',
    phaseLabel: 'PHASE 2',
    title: '다물체 / 카오스 동역학 실험실',
    subjectTag: '동역학 · 라그랑지안 & RK4',
    accent: 'rose',
    icon: Atom,
    goal: '비선형 연성계(이중 진자)의 카오스적 초기조건 민감성과 선형 진동계(감쇠 강제 조화 진동자)의 감쇠비·공진 응답을 위상공간 및 에너지 관점에서 직관적으로 이해하는 것이 목표입니다.',
    whatYouLearn: [
      '이중 진자에서 초기각 0.01 rad 차이가 수 초 만에 완전히 다른 궤도로 발산하는 카오스(양의 리아푸노프 지수) 확인',
      '무감쇠 조건에서 운동에너지(T)와 위치에너지(V)가 교환되면서 총에너지(E = T + V)가 일정하게 보존되는 RK4 적분 정밀도 확인',
      '조화 진동자의 감쇠비 ζ = c / (2√(km))에 따른 부족감쇠(나선)·임계감쇠·과감쇠 및 강제 공진(ω_d ≈ ω_n) 극한주기 비교',
    ],
    howToUse: [
      '우측 상단에서 "이중 진자" 또는 "조화 진동자" 모드를 선택하고, 추천 프리셋으로 대표 현상을 바로 실행합니다.',
      '이중 진자에서는 추(m₁, m₂)를 마우스로 직접 끌어 원하는 초기각도를 설정하고, "쌍둥이 진자 비교 (+0.01 rad)"를 켜 두 궤적의 분리를 관찰합니다.',
      '조화 진동자에서는 질량 블록을 좌우로 끌어 초기 변위 x₀ [m]를 설정하고, 하단 위상공간(x vs ẋ)과 에너지 시계열 그래프를 함께 확인합니다.',
    ],
    recommendedExperiment:
      '이중 진자 "카오스 쌍둥이 비교"와 "소진폭 준주기 운동"을 번갈아 실행해 보세요. 같은 계라도 초기 에너지에 따라 위상공간이 규칙적 토러스에서 카오스로 변하는 차이를 바로 볼 수 있습니다.',
    numericalNote:
      '4차 룬게-쿠타(RK4, Δt = 0.002 s, 프레임당 8 서브스텝) 적분 적용 · 무감쇠 이중 진자에서 총에너지 상대 오차 ΔE < 10⁻⁶ 수준을 유지합니다.',
  },
  {
    id: 'pde',
    phaseLabel: 'PHASE 3',
    title: '2D 열전도 / 파동 방정식 샌드박스',
    subjectTag: '편미분방정식 · Explicit FDM & CFL',
    accent: 'amber',
    icon: Waves,
    goal: '포물형 PDE(열전도 확산)와 쌍곡형 PDE(파동 전파·간섭·회절)의 물리적 거동 차이를 직접 경계조건을 그리며 실험하고, 명시적 차분법의 CFL 수치 안정성 조건을 체감하는 것이 목표입니다.',
    whatYouLearn: [
      '열전도 방정식(∂T/∂t = α∇²T)에서 디리클레(고정 온도 열원/냉각원)와 노이만(단열벽 ∂T/∂n = 0) 경계조건이 정상상태 온도 분포에 미치는 영향',
      '파동 방정식(∂²u/∂t² = c²∇²u)에서 이중 슬릿 간섭 무늬, 단일 슬릿 회절, 경계 흡수(Sponge + Mur ABC) ON/OFF에 따른 반사파 차이 확인',
      '격자 간격 Δx, 시간 간격 Δt, 물성치(α, c)가 CFL 안정성 한계(열전도 r ≤ 0.25, 파동 CFL ≤ 0.707)에 미치는 영향 이해',
    ],
    howToUse: [
      '우측 상단에서 "2D 파동" 또는 "2D 열전도" 모드를 선택하고, 마우스 브러시로 열원·냉각원·단열벽 또는 점 파원·반사 벽·이중 슬릿을 직접 배치합니다.',
      '우측 "CFL 수치 안정성 모니터"에서 현재 CFL 값과 유효 시간 간격 Δt_eff를 확인하세요. Δt 슬라이더를 안정 한계 이상으로 올리면 자동 제한 가드가 작동합니다.',
      '캔버스에 마우스를 올리면 해당 좌표의 온도 T [°C / K] 또는 파동 변위 u [m]를 실시간으로 읽을 수 있습니다.',
    ],
    recommendedExperiment:
      '2D 파동 "이중 슬릿 간섭"에서 "연속 파원 진동수(f)"를 4 Hz ↔ 12 Hz로 바꿔 파장 λ = c/f 에 따라 간섭 무늬 간격이 어떻게 달라지는지 확인하고, "경계 흡수" 체크박스를 꺼서 반사파 간섭도 비교해 보세요.',
    numericalNote:
      'Explicit FTCS(열전도) 및 2차 중심차분 Leapfrog(파동) 적용 · 열전도 r ≤ 0.24, 파동 CFL ≤ 0.68 범위로 Δt를 자동 클램핑해 수치 발산을 원천 차단합니다.',
  },
  {
    id: 'thermo',
    phaseLabel: 'PHASE 4',
    title: '열역학 2 사이클 설계기 & 엑서지 분석',
    subjectTag: '열역학 2 · H₂O / R-134a / Air 물성표',
    accent: 'emerald',
    icon: Flame,
    goal: '랭킨(재열), 브레이턴(재생), 증기압축 냉동·열펌프 사이클의 설계 변수가 T-s / P-h 선도, 열효율(COP), 그리고 각 기기별 제2법칙 엑서지(Exergy) 파괴량에 미치는 영향을 직관적으로 파악하는 것이 목표입니다.',
    whatYouLearn: [
      'T-s 및 P-h(로그 압력) 선도 위에서 실제 비가역 팽창/압축(Δs > 0)과 이상 등엔트로피 기준선(점선) 비교',
      '랭킨 재열(Reheat)을 통한 터빈 출구 건도(x ≥ 88%) 확보 및 브레이턴 재생기(Regenerator)의 열회수 한계(T₄ > T₂) 이해',
      '구이-스토돌라 정리(X_dest = T₀·s_gen)로 보일러·연소실·팽창밸브 등 어느 기기에서 가장 큰 비가역 손실이 발생하는지 정량 파악',
    ],
    howToUse: [
      '우측 상단에서 "랭킨", "브레이턴", "냉동/HP" 사이클을 전환하고, 좌측 캔버스 상단 버튼으로 T-s 선도와 P-h 선도를 자유롭게 바꿉니다.',
      '선도 위의 상태점 번호(1, 2, 3, 4…)나 하단 상태점 물성표 행에 마우스를 올리면 압력·온도·엔탈피·엔트로피·건도가 강조 표시됩니다.',
      '압력비, 보일러 압력, 등엔트로피 효율, 재열/재생/과냉각 슬라이더를 조절하며 열효율·COP와 하단 엑서지 파괴량 막대 변화를 실시간 비교합니다.',
    ],
    recommendedExperiment:
      '랭킨 사이클 "습증기 침식 비교 (재열 OFF)" 프리셋에서 출구 건도 경고를 확인한 뒤, "재열 사이클(Reheat) 활성화" 체크박스를 켜 보세요. T-s 선도가 우측으로 이동하며 건도와 열효율이 동시에 개선되는 것을 확인할 수 있습니다.',
    numericalNote:
      'NIST/ASME 보정 증기표(H₂O) 및 R-134a 포화·과열 냉매표 보간, 공기 표준 이상기체 모델 적용 · 모든 사이클에서 제1법칙 에너지 평형 및 제2법칙 비음수 엑서지 파괴 조건을 검증했습니다.',
  },
];

export function UserGuide({ onOpenSimulator }: UserGuideProps) {
  return (
    <div className="flex-1 min-h-0 overflow-y-auto lab-scroll bg-slate-950">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-8">
        {/* Hero Header */}
        <section className="rounded-2xl border border-slate-800 bg-gradient-to-br from-slate-900 via-slate-900/95 to-cyan-950/35 p-6 sm:p-7 shadow-xl">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="space-y-2 max-w-3xl">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider px-2.5 py-1 rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                <BookOpen className="w-3.5 h-3.5" />
                Physics Lab 사용설명서
              </div>
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-100">
                공학 물리 시뮬레이션 워크벤치 가이드
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed break-keep">
                <strong className="text-cyan-300">Physics Lab</strong>은 유체역학, 동역학, 편미분방정식, 열역학 2에서
                배우는 지배방정식을 브라우저에서 60 FPS로 직접 조작·관찰할 수 있도록 만든 실시간 공학 실험실입니다.
                아래에서 공통 조작법과 각 Phase별 학습 목표·추천 실험을 확인하고 원하는 시뮬레이터를 바로 열어보세요.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenSimulator('fluid')}
              className="self-start md:self-center shrink-0 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-cyan-500 text-slate-950 hover:bg-cyan-400 shadow-lg shadow-cyan-500/20 transition-colors cursor-pointer"
            >
              Phase 1부터 시작하기
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </section>

        {/* Common Controls Quick Reference */}
        <section className="space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
            <Compass className="w-4 h-4 text-cyan-400" />
            공통 인터페이스 & 조작 방법
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-100">
                <SlidersHorizontal className="w-4 h-4 text-cyan-400" />
                재생 · 1스텝 · 리셋
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed break-keep">
                <strong className="text-slate-200">일시정지</strong> 후{' '}
                <strong className="text-slate-200">1스텝</strong>으로 프레임별 변화를 정밀 분석할 수 있습니다.{' '}
                <strong className="text-slate-200">리셋</strong>은 현재 슬라이더 설정을 유지한 채 시간만 t=0으로 되돌립니다.
              </p>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-100">
                <RefreshCw className="w-4 h-4 text-rose-400" />
                설정값 초기화
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed break-keep">
                파라미터나 장애물을 다양하게 바꾼 뒤 원래 상태로 돌아가고 싶을 때 우측 상단의{' '}
                <strong className="text-slate-200">설정값 초기화 (기본값 복원)</strong> 버튼을 누르면 모든 항목이 한 번에 복원됩니다.
              </p>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-100">
                <MousePointerClick className="w-4 h-4 text-amber-400" />
                캔버스 직접 상호작용
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed break-keep">
                유동·PDE에서는 마우스 <strong className="text-slate-200">좌클릭 그리기 / 우클릭 지우기</strong> 및
                커서 프로브(국소 물리량 측정)를, 동역학에서는 <strong className="text-slate-200">추·질량 블록 직접 드래그</strong>를 지원합니다.
              </p>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-100">
                <Gauge className="w-4 h-4 text-emerald-400" />
                SI 단위 · 안정성 배지
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed break-keep">
                모든 슬라이더와 텔레메트리는 SI 단위(<code className="text-cyan-300">m, kg, s, m/s, J, °C</code>)로 표기되며,
                상단 배지에서 실시간 FPS와 솔버 안정성(<code className="text-emerald-300">τ, ΔE, CFL</code>)을 확인할 수 있습니다.
              </p>
            </div>
          </div>
        </section>

        {/* Per-Phase Detailed Guides */}
        <section className="space-y-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Phase별 학습 목표 및 상세 사용법
          </h3>

          <div className="space-y-4">
            {PHASE_GUIDES.map((phase) => {
              const Icon = phase.icon;
              const badgeStyles =
                phase.accent === 'cyan'
                  ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/35'
                  : phase.accent === 'rose'
                    ? 'bg-rose-500/15 text-rose-300 border-rose-500/35'
                    : phase.accent === 'emerald'
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                      : 'bg-amber-500/15 text-amber-300 border-amber-500/35';

              const buttonStyles =
                phase.accent === 'cyan'
                  ? 'bg-cyan-500/15 text-cyan-200 border-cyan-500/40 hover:bg-cyan-500/25'
                  : phase.accent === 'rose'
                    ? 'bg-rose-500/15 text-rose-200 border-rose-500/40 hover:bg-rose-500/25'
                    : phase.accent === 'emerald'
                      ? 'bg-emerald-500/15 text-emerald-200 border-emerald-500/40 hover:bg-emerald-500/25'
                      : 'bg-amber-500/15 text-amber-200 border-amber-500/40 hover:bg-amber-500/25';

              return (
                <article
                  key={phase.id}
                  className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5 sm:p-6 space-y-4 shadow-lg"
                >
                  {/* Card Header */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800/80">
                    <div className="flex items-start sm:items-center gap-3">
                      <div
                        className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${badgeStyles}`}
                      >
                        <Icon className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded border ${badgeStyles}`}
                          >
                            {phase.phaseLabel}
                          </span>
                          <span className="text-[11px] font-mono text-slate-400">
                            {phase.subjectTag}
                          </span>
                        </div>
                        <h4 className="text-base font-bold text-slate-100 mt-1">
                          {phase.title}
                        </h4>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenSimulator(phase.id)}
                      className={`self-start sm:self-center shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${buttonStyles}`}
                    >
                      시뮬레이터 열기
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Goal */}
                  <div className="rounded-xl bg-slate-950/75 border border-slate-800/90 px-4 py-3">
                    <div className="text-[11px] font-semibold text-cyan-400 mb-1">
                      🎯 학습 목표
                    </div>
                    <p className="text-xs text-slate-200 leading-relaxed break-keep">
                      {phase.goal}
                    </p>
                  </div>

                  {/* Two-column Details: What You Learn + How To Use */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <h5 className="text-xs font-semibold text-slate-200">
                        핵심 관찰 포인트
                      </h5>
                      <ul className="space-y-1.5 text-xs text-slate-300 list-disc pl-4 leading-relaxed break-keep">
                        {phase.whatYouLearn.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="space-y-2">
                      <h5 className="text-xs font-semibold text-slate-200">
                        조작 방법
                      </h5>
                      <ol className="space-y-1.5 text-xs text-slate-300 list-decimal pl-4 leading-relaxed break-keep">
                        {phase.howToUse.map((step, idx) => (
                          <li key={idx}>{step}</li>
                        ))}
                      </ol>
                    </div>
                  </div>

                  {/* Recommended Experiment & Numerical Guard Note */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pt-1">
                    <div className="rounded-lg bg-cyan-950/25 border border-cyan-500/20 px-3.5 py-2.5 text-[11px] text-cyan-100/90 leading-relaxed break-keep">
                      <strong className="text-cyan-300">추천 실험: </strong>
                      {phase.recommendedExperiment}
                    </div>
                    <div className="rounded-lg bg-slate-950/70 border border-slate-800 px-3.5 py-2.5 text-[11px] text-slate-400 leading-relaxed break-keep">
                      <strong className="text-slate-200">수치해석 · 안정성: </strong>
                      {phase.numericalNote}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* Numerical Stability Reference Table */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            전체 시뮬레이터 수치해석 · 안정성 한눈에 보기
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] text-slate-400 font-mono">
                  <th className="py-2 pr-4">Phase</th>
                  <th className="py-2 pr-4">수치 기법</th>
                  <th className="py-2 pr-4">안정성 / 정밀도 기준</th>
                  <th className="py-2">주요 SI 단위</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 text-slate-300">
                <tr>
                  <td className="py-2.5 pr-4 font-semibold text-cyan-300">Phase 1 · 2D 유동</td>
                  <td className="py-2.5 pr-4 font-mono text-[11px]">LBM (D2Q9 BGK)</td>
                  <td className="py-2.5 pr-4 font-mono text-[11px]">τ ≥ 0.528, Ma_lb ≪ 1</td>
                  <td className="py-2.5 font-mono text-[11px]">Re [-], U_in [m/s], ω [1/s]</td>
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 font-semibold text-rose-300">Phase 2 · 동역학</td>
                  <td className="py-2.5 pr-4 font-mono text-[11px]">4차 룬게-쿠타 (RK4)</td>
                  <td className="py-2.5 pr-4 font-mono text-[11px]">Δt = 2 ms, ΔE &lt; 10⁻⁶</td>
                  <td className="py-2.5 font-mono text-[11px]">kg, m, rad, N/m, N·s/m, J</td>
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 font-semibold text-amber-300">Phase 3 · 2D 열전도</td>
                  <td className="py-2.5 pr-4 font-mono text-[11px]">Explicit FTCS (5-pt)</td>
                  <td className="py-2.5 pr-4 font-mono text-[11px]">r = αΔt/Δx² ≤ 0.25 (제한 0.24)</td>
                  <td className="py-2.5 font-mono text-[11px]">α [m²/s], T [°C / K], Δt [ms]</td>
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 font-semibold text-cyan-200">Phase 3 · 2D 파동</td>
                  <td className="py-2.5 pr-4 font-mono text-[11px]">2차 중심차분 + Mur ABC</td>
                  <td className="py-2.5 pr-4 font-mono text-[11px]">CFL = cΔt/Δx ≤ 0.707 (제한 0.68)</td>
                  <td className="py-2.5 font-mono text-[11px]">c [m/s], u [m], f [Hz], λ [cm]</td>
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 font-semibold text-emerald-300">Phase 4 · 열역학 2</td>
                  <td className="py-2.5 pr-4 font-mono text-[11px]">NIST 보정 증기·냉매표 + 엑서지</td>
                  <td className="py-2.5 pr-4 font-mono text-[11px]">1법칙 평형 · X_dest = T₀s_gen ≥ 0</td>
                  <td className="py-2.5 font-mono text-[11px]">MPa, kPa, °C/K, kJ/kg, kJ/kg·K</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
