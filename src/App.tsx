import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bot, Compass } from 'lucide-react';
import { parseFRCCode } from './engine/parser';
import { buildSimulation, getFrameAtTime, getTrailUpToTime } from './engine/simulator';
import { CODE_TEMPLATES } from './engine/templates';
import { CodeEditorPanel } from './components/CodeEditorPanel';
import { FieldCanvas } from './components/FieldCanvas';
import { MechanismCanvas } from './components/MechanismCanvas';
import { PlaybackBar } from './components/PlaybackBar';
import { ActionLogPanel } from './components/ActionLogPanel';

export function App() {
  const [activeTemplateId, setActiveTemplateId] = useState<string | null>(CODE_TEMPLATES[0].id);
  const [code, setCode] = useState<string>(CODE_TEMPLATES[0].code);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);

  const parseResult = useMemo(() => parseFRCCode(code), [code]);
  const simulation = useMemo(
    () => buildSimulation(parseResult.actions, parseResult.totalDuration),
    [parseResult.actions, parseResult.totalDuration]
  );

  const lastTickRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isPlaying) {
      lastTickRef.current = null;
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      return;
    }

    const tick = (now: number) => {
      if (lastTickRef.current === null) {
        lastTickRef.current = now;
      }
      const deltaSec = (now - lastTickRef.current) / 1000;
      lastTickRef.current = now;

      setCurrentTime((prev) => {
        const next = prev + deltaSec * playbackSpeed;
        if (next >= simulation.totalDuration) {
          setIsPlaying(false);
          return simulation.totalDuration;
        }
        return next;
      });

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [isPlaying, playbackSpeed, simulation.totalDuration]);

  const handleTogglePlay = useCallback(() => {
    setIsPlaying((prev) => {
      if (!prev && currentTime >= simulation.totalDuration - 0.02) {
        setCurrentTime(0);
      }
      return !prev;
    });
  }, [currentTime, simulation.totalDuration]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable ||
          target.closest('.cm-editor'))
      ) {
        return;
      }
      e.preventDefault();
      handleTogglePlay();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleTogglePlay]);

  const handleReset = useCallback(() => {
    setIsPlaying(false);
    setCurrentTime(0);
  }, []);

  const handleSeek = useCallback(
    (time: number) => {
      const clamped = Math.max(0, Math.min(simulation.totalDuration, time));
      setCurrentTime(clamped);
    },
    [simulation.totalDuration]
  );

  const handleCodeChange = useCallback((newCode: string) => {
    setActiveTemplateId(null);
    setCode(newCode);
    setIsPlaying(false);
    setCurrentTime(0);
  }, []);

  const handleSelectTemplate = useCallback((templateId: string) => {
    const tpl = CODE_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return;
    setActiveTemplateId(tpl.id);
    setCode(tpl.code);
    setIsPlaying(false);
    setCurrentTime(0);
  }, []);

  const currentFrame = useMemo(
    () => getFrameAtTime(simulation, currentTime),
    [simulation, currentTime]
  );

  const trail = useMemo(
    () => getTrailUpToTime(simulation, currentTime),
    [simulation, currentTime]
  );

  const hasCustomActive = currentFrame.activeActions.some((a) => a.isCustom);

  return (
    <div className="min-h-screen lg:h-screen w-full lg:overflow-hidden flex flex-col bg-[#0B0E14] text-slate-100">
      {/* Top Engineering Header */}
      <header className="h-12 px-4 border-b border-[#1F2735] bg-[#0D1118] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded bg-[#17253B] border border-[#3B82F6]/50 flex items-center justify-center">
            <Bot className="w-4 h-4 text-[#38BDF8]" />
          </div>
          <div className="flex items-baseline gap-2.5">
            <h1 className="text-sm font-bold tracking-tight text-white">
              FRC Otonom Kod Simülatörü
            </h1>
            <span className="hidden md:inline text-xs text-slate-400">
              WPILib Java Canlı Görselleştirme ve Türkçe Anlatım Motoru
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3 text-xs">
          <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#131924] border border-[#222B3B] text-slate-300 font-mono-tabular">
            <Compass className="w-3.5 h-3.5 text-emerald-400" />
            <span>{parseResult.actions.length} Aksiyon</span>
            <span className="text-slate-600">•</span>
            <span>{parseResult.totalDuration.toFixed(1)}sn Toplam</span>
          </div>
          <span className="px-2 py-1 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-[11px] font-medium">
            Tarayıcı İçi • 60 FPS
          </span>
        </div>
      </header>

      {/* Main Split Workspace */}
      <main className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12">
        {/* Left Panel: CodeMirror Java Editor & Templates */}
        <div className="lg:col-span-5 xl:col-span-4 min-h-0 h-[380px] lg:h-full overflow-hidden">
          <CodeEditorPanel
            code={code}
            onChange={handleCodeChange}
            activeLineNumbers={currentFrame.activeLineNumbers}
            hasCustomActive={hasCustomActive}
            architecture={parseResult.architecture}
            detectedDevices={parseResult.detectedDevices}
            warnings={parseResult.warnings}
            activeTemplateId={activeTemplateId}
            onSelectTemplate={handleSelectTemplate}
          />
        </div>

        {/* Right Panel: Top Dual Canvases + Controls + Bottom Live Turkish Log */}
        <div className="lg:col-span-7 xl:col-span-8 flex flex-col min-h-0 lg:h-full overflow-hidden">
          {/* Top-right Dual Canvas Area */}
          <div className="h-[310px] sm:h-[345px] xl:h-[380px] shrink-0 flex flex-col sm:flex-row min-w-0">
            <FieldCanvas frame={currentFrame} trail={trail} />
            <MechanismCanvas frame={currentFrame} />
          </div>

          {/* Playback Controls & Scrubber */}
          <PlaybackBar
            isPlaying={isPlaying}
            currentTime={currentTime}
            totalDuration={simulation.totalDuration}
            playbackSpeed={playbackSpeed}
            actions={parseResult.actions}
            onTogglePlay={handleTogglePlay}
            onReset={handleReset}
            onSpeedChange={setPlaybackSpeed}
            onSeek={handleSeek}
          />

          {/* Bottom Panel: Live Turkish Action Log */}
          <div className="flex-1 min-h-[260px] lg:min-h-0 flex flex-col overflow-hidden">
            <ActionLogPanel
              actions={parseResult.actions}
              warnings={parseResult.warnings}
              currentTime={currentTime}
              onJumpToTime={handleSeek}
            />
          </div>
        </div>
      </main>
    </div>
  );
}

export default App;
