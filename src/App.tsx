import { useCallback, useState } from 'react';
import { TopNav } from './components/layout/TopNav';
import { UserGuide } from './components/guide/UserGuide';
import { FluidSimulator } from './simulators/fluid/FluidSimulator';
import { DynamicsSimulator } from './simulators/dynamics/DynamicsSimulator';
import { PdeSimulator } from './simulators/pde/PdeSimulator';
import { ThermoSimulator } from './simulators/thermo/ThermoSimulator';
import type { SimulatorTabId } from './types/simulation';

export default function App() {
  const [activeTab, setActiveTab] = useState<SimulatorTabId>('fluid');
  const [fps, setFps] = useState(60);
  const [statusBadge, setStatusBadge] = useState<{
    label: string;
    tone: 'ok' | 'warn' | 'error';
  }>({ label: '초기화 중', tone: 'ok' });

  const handleFpsUpdate = useCallback((nextFps: number) => {
    setFps(nextFps);
  }, []);

  const handleStatusChange = useCallback(
    (badge: { label: string; tone: 'ok' | 'warn' | 'error' }) => {
      setStatusBadge(badge);
    },
    []
  );

  return (
    <div className="h-screen w-screen flex flex-col bg-slate-950 text-slate-100 overflow-hidden">
      <TopNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        fps={fps}
        statusBadge={activeTab !== 'guide' ? statusBadge : undefined}
      />

      {activeTab === 'fluid' ? (
        <FluidSimulator
          onFpsUpdate={handleFpsUpdate}
          onStatusChange={handleStatusChange}
        />
      ) : activeTab === 'dynamics' ? (
        <DynamicsSimulator
          onFpsUpdate={handleFpsUpdate}
          onStatusChange={handleStatusChange}
        />
      ) : activeTab === 'pde' ? (
        <PdeSimulator
          onFpsUpdate={handleFpsUpdate}
          onStatusChange={handleStatusChange}
        />
      ) : activeTab === 'thermo' ? (
        <ThermoSimulator
          onFpsUpdate={handleFpsUpdate}
          onStatusChange={handleStatusChange}
        />
      ) : (
        <UserGuide onOpenSimulator={setActiveTab} />
      )}
    </div>
  );
}
