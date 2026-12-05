import React from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { ActionCategory, TimelineAction } from '../engine/types';

interface PlaybackBarProps {
  isPlaying: boolean;
  currentTime: number;
  totalDuration: number;
  playbackSpeed: number;
  actions: TimelineAction[];
  onTogglePlay: () => void;
  onReset: () => void;
  onSpeedChange: (speed: number) => void;
  onSeek: (time: number) => void;
}

const CATEGORY_COLORS: Record<ActionCategory, string> = {
  drive: 'bg-blue-500/75',
  turn: 'bg-cyan-400/75',
  arm: 'bg-amber-400/75',
  elevator: 'bg-emerald-400/75',
  intake: 'bg-rose-400/75',
  wait: 'bg-slate-600/70',
};

const SPEEDS = [0.5, 1, 2];

export const PlaybackBar: React.FC<PlaybackBarProps> = ({
  isPlaying,
  currentTime,
  totalDuration,
  playbackSpeed,
  actions,
  onTogglePlay,
  onReset,
  onSpeedChange,
  onSeek,
}) => {
  const safeTotal = Math.max(totalDuration, 0.1);
  const progressPct = Math.min(100, Math.max(0, (currentTime / safeTotal) * 100));

  return (
    <div className="flex flex-wrap items-center gap-3 px-4 py-2.5 bg-[#10141D] border-y border-[#1F2735] shrink-0">
      {/* Transport controls */}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={onTogglePlay}
          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded text-xs font-semibold transition-all cursor-pointer border ${
            isPlaying
              ? 'bg-amber-500/15 text-amber-300 border-amber-500/40 hover:bg-amber-500/25'
              : 'bg-[#2563EB] text-white border-[#3B82F6] hover:bg-[#1D4ED8]'
          }`}
        >
          {isPlaying ? (
            <>
              <Pause className="w-3.5 h-3.5" />
              <span>Duraklat</span>
            </>
          ) : (
            <>
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Başlat</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onReset}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium bg-[#161C27] text-slate-300 border border-[#263042] hover:bg-[#1D2533] hover:text-white transition-all cursor-pointer"
          title="Sıfırla"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Sıfırla</span>
        </button>
      </div>

      {/* Speed selector */}
      <div className="flex items-center rounded bg-[#0B0E14] border border-[#222B3B] p-0.5">
        {SPEEDS.map((spd) => (
          <button
            key={spd}
            type="button"
            onClick={() => onSpeedChange(spd)}
            className={`px-2 py-1 rounded text-[11px] font-mono-tabular font-semibold transition-colors cursor-pointer ${
              playbackSpeed === spd
                ? 'bg-[#2563EB] text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {spd}x
          </button>
        ))}
      </div>

      {/* Interactive timeline scrubber */}
      <div className="relative flex-1 min-w-[180px] flex items-center h-6">
        {/* Track background + colored segments */}
        <div className="relative w-full h-2 rounded-full bg-[#19202D] overflow-hidden border border-[#242E40]">
          {actions.map((act) => {
            const leftPct = (act.startTime / safeTotal) * 100;
            const widthPct = Math.max(0.8, (act.duration / safeTotal) * 100);
            return (
              <div
                key={act.id}
                style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                className={`absolute top-0 bottom-0 opacity-45 ${CATEGORY_COLORS[act.category]}`}
              />
            );
          })}
          {/* Played progress overlay */}
          <div
            style={{ width: `${progressPct}%` }}
            className="absolute top-0 bottom-0 left-0 bg-[#3B82F6]/90"
          />
        </div>

        <input
          type="range"
          min={0}
          max={safeTotal}
          step={0.02}
          value={Math.min(currentTime, safeTotal)}
          onChange={(e) => onSeek(parseFloat(e.target.value))}
          aria-label="Simülasyon zaman çubuğu"
          className="sim-scrubber absolute inset-0 w-full h-full m-0"
        />
      </div>

      {/* Time readout */}
      <div className="font-mono-tabular text-xs text-slate-300 shrink-0 min-w-[108px] text-right">
        <span className="text-white font-semibold">{currentTime.toFixed(2)}s</span>
        <span className="text-slate-500"> / {totalDuration.toFixed(2)}s</span>
      </div>
    </div>
  );
};
