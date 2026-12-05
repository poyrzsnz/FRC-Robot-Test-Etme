import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock, ListChecks, PlayCircle } from 'lucide-react';
import { ActionCategory, ParseWarning, TimelineAction } from '../engine/types';

interface ActionLogPanelProps {
  actions: TimelineAction[];
  warnings: ParseWarning[];
  currentTime: number;
  onJumpToTime: (time: number) => void;
}

const CATEGORY_META: Record<ActionCategory, { label: string; badgeClass: string }> = {
  drive: {
    label: 'SÜRÜŞ',
    badgeClass: 'bg-blue-500/15 text-blue-300 border-blue-500/30',
  },
  turn: {
    label: 'DÖNÜŞ',
    badgeClass: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
  },
  arm: {
    label: 'KOL',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  },
  elevator: {
    label: 'ASANSÖR',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  },
  intake: {
    label: 'MEKANİZMA',
    badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  },
  wait: {
    label: 'BEKLEME',
    badgeClass: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
  },
};

function formatTimeRange(start: number, duration: number): string {
  const s = start.toFixed(2).padStart(5, '0');
  const e = (start + duration).toFixed(2).padStart(5, '0');
  return `[${s}s - ${e}s]`;
}

export const ActionLogPanel: React.FC<ActionLogPanelProps> = ({
  actions,
  warnings,
  currentTime,
  onJumpToTime,
}) => {
  const [activeTab, setActiveTab] = useState<'log' | 'warnings'>('log');
  const activeRowRef = useRef<HTMLButtonElement | null>(null);
  const lastScrolledIdRef = useRef<string | null>(null);

  const firstActiveId =
    actions.find(
      (a) => currentTime >= a.startTime - 1e-4 && currentTime < a.startTime + a.duration - 1e-4
    )?.id ?? null;

  useEffect(() => {
    if (activeTab !== 'log') return;
    if (firstActiveId && firstActiveId !== lastScrolledIdRef.current && activeRowRef.current) {
      lastScrolledIdRef.current = firstActiveId;
      activeRowRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [firstActiveId, activeTab]);

  const completedCount = actions.filter((a) => currentTime >= a.startTime + a.duration - 1e-4).length;

  return (
    <section className="flex flex-col flex-1 min-h-0 bg-[#0D1017]">
      {/* Tab Header */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-[#1F2735] bg-[#10141C] shrink-0">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('log')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-semibold transition-colors cursor-pointer border ${
              activeTab === 'log'
                ? 'bg-[#17253B] text-sky-200 border-[#3B82F6]/50'
                : 'bg-transparent text-slate-400 border-transparent hover:text-slate-200'
            }`}
          >
            <ListChecks className="w-3.5 h-3.5" />
            <span>Canlı Türkçe Aksiyon Günlüğü</span>
            <span className="ml-1 px-1.5 py-0.2 rounded-full bg-[#0B0E14] text-[10.5px] font-mono-tabular text-slate-300">
              {completedCount}/{actions.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('warnings')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-semibold transition-colors cursor-pointer border ${
              activeTab === 'warnings'
                ? 'bg-amber-950/50 text-amber-200 border-amber-500/40'
                : 'bg-transparent text-slate-400 border-transparent hover:text-slate-200'
            }`}
          >
            <AlertTriangle
              className={`w-3.5 h-3.5 ${warnings.length > 0 ? 'text-amber-400' : 'text-slate-500'}`}
            />
            <span>Ayrıştırıcı Uyarıları</span>
            <span
              className={`ml-1 px-1.5 py-0.2 rounded-full text-[10.5px] font-mono-tabular ${
                warnings.length > 0
                  ? 'bg-amber-500/20 text-amber-300'
                  : 'bg-[#0B0E14] text-slate-500'
              }`}
            >
              {warnings.length}
            </span>
          </button>
        </div>

        <span className="hidden sm:inline text-[11px] text-slate-500">
          Herhangi bir satıra tıklayarak o saniyeye atlayabilirsiniz
        </span>
      </div>

      {/* Content body */}
      <div className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-1.5">
        {activeTab === 'log' ? (
          actions.length === 0 ? (
            <div className="flex items-center justify-center h-full text-xs text-slate-500">
              Kodda çalıştırılabilir bir otonom komut bulunamadı. Sol panelden Java kodu yazın veya şablon seçin.
            </div>
          ) : (
            actions.map((action) => {
              const isActive =
                currentTime >= action.startTime - 1e-4 &&
                currentTime < action.startTime + action.duration - 1e-4;
              const isCompleted = currentTime >= action.startTime + action.duration - 1e-4;
              const meta = CATEGORY_META[action.category];
              const isFirstActive = action.id === firstActiveId;

              return (
                <button
                  key={action.id}
                  ref={isFirstActive ? activeRowRef : null}
                  type="button"
                  onClick={() => onJumpToTime(action.startTime)}
                  className={`w-full text-left flex items-center justify-between gap-3 px-3 py-2 rounded-md border transition-all cursor-pointer ${
                    isActive
                      ? 'bg-[#162338] border-[#3B82F6] shadow-[0_0_0_1px_rgba(59,130,246,0.3)]'
                      : isCompleted
                      ? 'bg-[#111620] border-[#1E2736] opacity-85 hover:opacity-100 hover:border-[#2C394F]'
                      : 'bg-[#0F131B] border-[#1A212E] hover:border-[#2B374C]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {/* Status Icon */}
                    {isCompleted ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    ) : isActive ? (
                      <PlayCircle className="w-4 h-4 text-sky-400 shrink-0 animate-pulse" />
                    ) : (
                      <Clock className="w-4 h-4 text-slate-600 shrink-0" />
                    )}

                    {/* Time range */}
                    <span
                      className={`font-mono-tabular text-[11.5px] shrink-0 ${
                        isActive
                          ? 'text-sky-300 font-semibold'
                          : isCompleted
                          ? 'text-slate-400'
                          : 'text-slate-500'
                      }`}
                    >
                      {formatTimeRange(action.startTime, action.duration)}
                    </span>

                    {/* Turkish Description */}
                    <span
                      className={`text-xs leading-snug truncate ${
                        isActive
                          ? 'text-white font-medium'
                          : isCompleted
                          ? 'text-slate-300'
                          : 'text-slate-400'
                      }`}
                      title={action.turkishDescription}
                    >
                      {action.turkishDescription}
                    </span>
                  </div>

                  {/* Right metadata badges */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    {isActive && (
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold tracking-wider bg-[#2563EB] text-white">
                        AKTİF
                      </span>
                    )}
                    {action.isCustom && (
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                        ÖZEL
                      </span>
                    )}
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${meta.badgeClass}`}
                    >
                      {meta.label}
                    </span>
                    <span className="font-mono-tabular text-[10.5px] text-slate-500 min-w-[34px] text-right">
                      L{action.lineNumber}
                    </span>
                  </div>
                </button>
              );
            })
          )
        ) : warnings.length === 0 ? (
          <div className="flex items-center justify-center h-full text-xs text-emerald-400/90">
            Tüm komutlar standart WPILib kalıplarıyla tam uyumlu olarak ayrıştırıldı.
          </div>
        ) : (
          warnings.map((w) => (
            <button
              key={w.id}
              type="button"
              onClick={() => {
                const matchAction = actions.find((a) => a.lineNumber === w.lineNumber);
                if (matchAction) {
                  setActiveTab('log');
                  onJumpToTime(matchAction.startTime);
                }
              }}
              className="w-full text-left flex items-start gap-2.5 px-3 py-2 rounded-md border border-amber-500/30 bg-amber-950/20 hover:bg-amber-950/35 transition-colors cursor-pointer"
            >
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div className="text-xs text-amber-200 leading-snug">
                <span className="font-mono-tabular font-semibold text-amber-300 mr-1.5">
                  [Satır {w.lineNumber}]
                </span>
                {w.message}
              </div>
            </button>
          ))
        )}
      </div>
    </section>
  );
};
