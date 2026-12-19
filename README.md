# Physics Lab — 실시간 60 FPS 공학 물리 시뮬레이션 웹 앱

[![Live Demo](https://img.shields.io/badge/Live_Demo-Vercel-000000?logo=vercel&logoColor=fff)](https://physics-lab-mu-henna.vercel.app/)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=000)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=fff)
![Vite](https://img.shields.io/badge/Vite-6-646CFF?logo=vite&logoColor=fff)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=fff)

> **유체역학 · 동역학 · 편미분방정식(PDE) · 열역학 2** 의 핵심 지배방정식을 브라우저에서 **60 FPS**로 실시간 해석·시각화하고, 마우스와 SI 단위 파라미터로 직접 실험할 수 있는 인터랙티브 공학 워크벤치입니다.

🔗 **Live Demo**: https://physics-lab-mu-henna.vercel.app/

---

## 목차
1. [프로젝트 개요 및 구성](#-프로젝트-개요-및-구성)
2. [기술 스택 및 성능 아키텍처](#-기술-스택-및-성능-아키텍처)
3. [정량적 수치 검증 (Numerical Verification)](#-정량적-수치-검증-numerical-verification)
4. [주요 엔지니어링 트러블슈팅](#-주요-엔지니어링-트러블슈팅)
5. [프로젝트 구조](#-프로젝트-구조)
6. [로컬 실행 및 검증 방법](#-로컬-실행-및-검증-방법)
7. [배포 가이드](#-배포-가이드)
8. [향후 확장 계획](#-향후-확장-계획)

---

## 🔬 프로젝트 개요 및 구성

하나의 다크 모드 공학 대시보드 안에 **4개의 공학 시뮬레이터**와 **전용 사용설명서 탭**을 통합했습니다. 모든 입력 슬라이더와 실시간 텔레메트리는 명확한 **SI 단위**(`m`, `kg`, `s`, `m/s`, `N/m`, `N·s/m`, `rad`, `J`, `kPa`, `MPa`, `kJ/kg`, `°C`, `K`, `Hz`, 무차원 `Re`, `ζ`, `CFL`, `COP`)로 표기됩니다.

| 탭 | 주제 | 수치해석 기법 | 핵심 기능 및 상호작용 |
| :--- | :--- | :--- | :--- |
| **Phase 1 · 2D 유동** | 카르만 와열 · 에어포일 유동 | **LBM (D2Q9 BGK)** | • 와도($\omega$, RdBu) / 속도 크기($\|\mathbf{u}\|$, Viridis) 컬러맵<br>• RK2 추적 입자 & 유선(Streamlines) 오버레이<br>• 원통 · 사각형 · NACA 0012 에어포일(받음각 $\alpha$) + 마우스 자유 브러시<br>• 이완시간 안정성 가드($\tau \ge 0.528$) & 국소 유속·와도 프로브 |
| **Phase 2 · 동역학** | 이중 진자 · 감쇠 강제 진동자 | **4차 룬게-쿠타 (RK4)** | • 라그랑지안 이중 진자 + **쌍둥이 진자(`+0.01 rad`) 카오스 비교**<br>• 감쇠 강제 조화 진동자($m, k, c, F_0, \omega_d$) & 감쇠비($\zeta$) 영역 판별<br>• 캔버스에서 추($m_1, m_2$)·질량 블록 직접 드래그로 초기조건 설정<br>• 실시간 **위상공간**($\theta$ vs $\dot{\theta}$, $x$ vs $\dot{x}$) & **역학적 에너지**($T, V, E$) 차트 |
| **Phase 3 · 2D PDE** | 2D 열전도 · 2D 파동 샌드박스 | **Explicit FTCS / 2차 중심차분 FDM** | • 열전도: 고온/저온 열원(디리클레) · 단열벽(노이만 무열유속) 브러시<br>• 파동: 이중 슬릿 간섭 · 단일 슬릿 회절 · 점 파원 펄스 · 흡수 경계(Sponge + Mur ABC)<br>• **실시간 CFL 안정성 모니터** 및 $\Delta t$ 자동 제한 가드 |
| **Phase 4 · 열역학 2** | 랭킨 · 브레이턴 · 냉동/열펌프 | **NIST 보정 증기·냉매표 + 엑서지 해석** | • 인터랙티브 **`T-s` / `P-h` 선도** (실제 포화곡선 · 등엔트로피 비교선 · 유동 입자)<br>• 랭킨 재열(건도 침식 경고), 브레이턴 재생, R-134a 냉동/열펌프 과냉각<br>• 상태점 물성표(호버 연동) & 기기별 **엑서지 파괴량($X_{\mathrm{dest}} = T_0 s_{\mathrm{gen}}$)** 분석 |
| **사용설명** | Phase별 학습 가이드 | — | • 각 Phase별 학습 목표, 핵심 관찰 포인트, 추천 실험 시나리오, 수치 안정성 요약표 및 원클릭 이동 |

---

## ⚙ 기술 스택 및 성능 아키텍처

- **Frontend**: React 19, TypeScript 5.7, Vite 6, Tailwind CSS v4, Lucide Icons
- **Rendering & Physics**: HTML5 `<canvas>`, `requestAnimationFrame`, `Float32Array` / `Uint8Array`

### 60 FPS 실시간성 확보 전략
1. **React 렌더링과 물리 루프의 완전 분리**
   - 모든 솔버 상태, 입자 버퍼, 차트 히스토리를 `useRef`와 정적 크기 TypedArray(`Float32Array`)로 관리하여 물리 루프 내 가비지 컬렉션(GC)과 불필요한 React 리렌더링을 제거했습니다.
   - 상단 텔레메트리 및 FPS 표시만 약 5~6 Hz(150~180 ms 간격)로 스로틀링해 UI에 반영합니다.
2. **Structure-of-Arrays (SoA) 핑퐁 버퍼 & 256색 LUT**
   - D2Q9 LBM 분포함수를 9개 방향별 `Float32Array` 핑퐁 버퍼로 분리해 캐시 지역성을 극대화하고, 사전 계산된 256단계 RGB Lookup Table(LUT)로 오프스크린 `ImageData`에 픽셀을 직접 기록합니다.
3. **물리 격자와 고해상도 벡터 장애물 레이어 분리**
   - 유동장 계산은 `300×120` 격자에서 60 FPS로 수행하고, 장애물(원통·사각형·180점 코사인 분할 NACA 0012 익형·사용자 브러시)은 별도의 `1250×500` 안티앨리어싱 벡터 캔버스에 합성해 계단 현상을 제거했습니다.

---

## 📊 정량적 수치 검증 (Numerical Verification)

단순 시각화가 아닌 물리적·수치적 신뢰성을 확인하기 위해 각 Phase별 독립 검증 스크립트(`scripts/verify-*.ts`)를 작성하고 모든 프리셋 및 극한 스트레스 조건을 검증했습니다.

| 검증 대상 | 테스트 조건 | 측정 결과 | 판정 |
| :--- | :--- | :--- | :---: |
| **LBM 층류 / 카르만 와열** | `300×120`, 2,600스텝 (`Re=30` vs `Re=120`) | `Re=30` 정상 대칭 후류(`uy_osc = 2.66e-4`), `Re=120` 주기적 와류 방출(`uy_osc = 7.55e-3`, 28배 증폭), `ρ_mean ≈ 0.998` | ✅ PASS |
| **LBM 극한 안정성 가드** | `Re=300`, 저속 `0.2 m/s` (`200×80`) & 고속 `3.0 m/s` | `τ = 0.5280` 자동 클램핑 작동, NaN/발산 0건 | ✅ PASS |
| **이중 진자 RK4 에너지 보존** | 무감쇠 카오스 12초 연속 적분 (6,000스텝, `Δt=2 ms`) | 최대 상대 에너지 오차 **`5.97 × 10⁻⁸`** (`ΔE < 0.00001%`), 쌍둥이(`+0.01 rad`) 발산 `3.141 rad` 확인 | ✅ PASS |
| **조화 진동자 RK4 해석해 비교** | 부족감쇠 자유진동 10초 (`m=1, k=16, c=1`) | 닫힌형 해석해 $x_{\mathrm{exact}}(t)$ 대비 최대 절대 오차 **`1.52 × 10⁻¹⁰ m`** | ✅ PASS |
| **2D 열전도 CFL 자동 제한** | `α=1.5e-4 m²/s`, `Δt=50 ms` (안정 한계 20배 초과 입력) | `r = 0.2400 ≤ 0.25` (`Δt_eff = 2.50 ms`) 자동 클램핑, 발산 0건 | ✅ PASS |
| **2D 파동 CFL 자동 제한** | `c=2.0 m/s`, `Δt=20 ms` (가드 없을 시 `CFL=4.0`) | `CFL = 0.6800 ≤ 0.7071` 자동 클램핑, 발산 0건 | ✅ PASS |
| **열역학 2 1·2법칙 & 벤치마크** | 이상 브레이턴(`r_p=10`), 랭킨(10 MPa/500°C/10 kPa), R-134a 냉동 | 브레이턴 이론식 일치(`48.205%`), 랭킨 교과서 벤치마크 일치, 전 사이클 1법칙 에너지 평형 & $X_{\mathrm{dest}} \ge 0$ 통과 | ✅ PASS |

---

## 🛠 주요 엔지니어링 트러블슈팅

1. **LBM 저이완시간($\tau \approx 0.528$) 입구 체커보드 발산 해결**
   - **원인**: `200×80` 격자·`Re=300` 스트레스 테스트 중 929스텝 부근에서 좌측 Zou-He 속도 입구(`x = 0`)의 횡방향 비평형 항이 반사 음향파와 결합해 체커보드 발산을 유발함.
   - **해결**: 좌측 입구를 비반사 평형 유입 경계(`f_eq(1.0, u_lb, 0)`)로 교체하고 $\tau_{\min} = 0.528$ 하한 가드를 적용하여 모든 해상도·`Re=300` 조건에서 무발산 안정성 확보.

2. **2D 파동 단일 슬릿 프리셋의 파브리-페로(Fabry-Pérot) 공진 증폭 해결**
   - **원인**: 연속 평면 파원을 고정값 대입(Hard Source, `u = A sin(ωt)`)으로 구현했을 때, 장벽에서 반사된 파동이 파원 벽면과 반복 반사되며 진폭이 `7.04 m`까지 비정상 증폭됨.
   - **해결**: 반사파가 파원을 그대로 투과해 좌측 스펀지 흡수층으로 소산되도록 **투명 소프트 파원(Soft Additive Source)** 으로 변경해 진폭을 정상 범위(`0.92 m`)로 안정화.

3. **LBM 격자 장애물 계단 현상(Pixelation) 개선**
   - **원인**: `300×120` 유동장 `ImageData` 내부에 고체 셀을 직접 칠해 업스케일링하면서 원통·에어포일 외곽선이 거칠게 표현됨.
   - **해결**: 유동장 `ImageData`의 고체 셀에는 인접 유체 셀의 평균값을 외삽해 경계 할로(Halo)를 제거하고, `1250×500` 전용 벡터 캔버스에 해석적 원통·사각형·NACA 0012 곡선과 둥근 브러시 스트로크를 합성 렌더링.

---

## 📁 프로젝트 구조

```text
physics-lab/
├── index.html
├── package.json
├── vite.config.ts
├── scripts/
│   ├── verify-lbm.ts                 # Phase 1 LBM 수치 안정성·와류 방출 검증
│   ├── verify-dynamics.ts            # Phase 2 RK4 에너지 보존·해석해 오차 검증
│   ├── verify-pde.ts                 # Phase 3 열전도·파동 CFL 자동 제한 검증
│   └── verify-thermo.ts              # Phase 4 열역학 1·2법칙 및 교과서 벤치마크 검증
└── src/
    ├── App.tsx                       # 상단 5탭 전환 및 공통 레이아웃
    ├── types/simulation.ts           # 시뮬레이터 탭·이론 아코디언 공통 타입
    ├── utils/format.ts               # 수치·SI 단위 포맷 및 클램핑 유틸
    ├── components/
    │   ├── common/                   # SliderControl (SI), ColorbarLegend
    │   ├── layout/                   # TopNav, ControlPanel, TheoryAccordion
    │   └── guide/UserGuide.tsx       # Phase별 학습 목표·조작 가이드 페이지
    └── simulators/
        ├── fluid/                    # Phase 1: LbmSolver, Obstacles, Colormaps, Tracers
        ├── dynamics/                 # Phase 2: DoublePendulum, Oscillator, RealtimeCharts
        ├── pde/                      # Phase 3: HeatSolver2D, WaveSolver2D, Colormaps
        └── thermo/                   # Phase 4: Steam/R-134a/Air Properties, CycleSolvers, T-s/P-h Diagrams
```

---

## 🚀 로컬 실행 및 검증 방법

### 요구 사항
- Node.js 20+ (권장: LTS)

### 설치 및 실행
```bash
# 1. 의존성 설치
npm install

# 2. 로컬 개발 서버 실행 (http://localhost:5173)
npm run dev

# 3. 타입 체크 및 프로덕션 빌드
npm run build
```

### 수치 검증 스크립트 실행
```bash
# 전체 시뮬레이터 수치 안정성 · 정밀도 일괄 검증
npm run verify:all

# 개별 검증
npm run verify:lbm
npm run verify:dynamics
npm run verify:pde
npm run verify:thermo
```

---

## 🌐 배포 가이드

백엔드가 없는 정적 SPA이므로 무료로 즉시 배포할 수 있습니다.

- **Netlify Drop (가장 빠름)**: `npm run build` 후 생성된 `dist/` 폴더를 [Netlify Drop](https://app.netlify.com/drop)에 드래그 앤 드롭.
- **Vercel (GitHub 연동 권장)**: GitHub 저장소를 Vercel에 Import하면 Vite 프로젝트가 자동 감지되어 커밋마다 자동 배포됩니다.

---

## 🗺 향후 확장 계획

- **압축성 유동 확장**: 드 라발(de Laval) 초음속 노즐 1D 압축성 유동 및 수직 충격파(Normal Shock) 해석기
- **제어공학 확장**: 역진자 / 2D 로켓 수직 착륙 PID·LQR 제어 실험실
- **정량 분석 도구**: 카르만 와열 후류 속도 FFT 기반 스트로할 수($St = fD/U$) 자동 측정 및 시뮬레이션 데이터 CSV / PNG 내보내기
