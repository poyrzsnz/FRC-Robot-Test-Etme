import React, { useEffect, useRef } from 'react';
import {
  FIELD_LENGTH_M,
  FIELD_WIDTH_M,
  ROBOT_LENGTH_M,
  ROBOT_WIDTH_M,
} from '../engine/simulator';
import { SimFrame, TrailPoint } from '../engine/types';

interface FieldCanvasProps {
  frame: SimFrame;
  trail: TrailPoint[];
}

export const FieldCanvas: React.FC<FieldCanvasProps> = ({ frame, trail }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameRef = useRef(frame);
  const trailRef = useRef(trail);

  frameRef.current = frame;
  trailRef.current = trail;

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const draw = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(200, Math.floor(rect.width));
      const height = Math.max(160, Math.floor(rect.height));
      const dpr = window.devicePixelRatio || 1;

      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.scale(dpr, dpr);

      // Clear background
      ctx.fillStyle = '#0A0D13';
      ctx.fillRect(0, 0, width, height);

      const padX = 24;
      const topPad = 60;
      const bottomPad = 16;
      const availW = width - padX * 2;
      const availH = height - topPad - bottomPad;
      const scale = Math.min(availW / FIELD_LENGTH_M, availH / FIELD_WIDTH_M);
      const fieldPxW = FIELD_LENGTH_M * scale;
      const fieldPxH = FIELD_WIDTH_M * scale;
      const originX = (width - fieldPxW) / 2;
      const originY = topPad + (availH - fieldPxH) / 2;

      const toPx = (mx: number, my: number) => ({
        px: originX + mx * scale,
        py: originY + (FIELD_WIDTH_M - my) * scale,
      });

      // Field carpet base
      ctx.fillStyle = '#121720';
      ctx.fillRect(originX, originY, fieldPxW, fieldPxH);

      // Alliance zones (Blue left, Red right)
      const allianceDepthPx = 1.9 * scale;
      ctx.fillStyle = 'rgba(37, 99, 235, 0.08)';
      ctx.fillRect(originX, originY, allianceDepthPx, fieldPxH);
      ctx.fillStyle = 'rgba(220, 38, 38, 0.08)';
      ctx.fillRect(originX + fieldPxW - allianceDepthPx, originY, allianceDepthPx, fieldPxH);

      // 1-meter grid lines
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.11)';
      ctx.lineWidth = 1;
      for (let m = 1; m < FIELD_LENGTH_M; m += 1) {
        const x = originX + m * scale;
        ctx.beginPath();
        ctx.moveTo(x, originY);
        ctx.lineTo(x, originY + fieldPxH);
        ctx.stroke();
      }
      for (let m = 1; m < FIELD_WIDTH_M; m += 1) {
        const y = originY + fieldPxH - m * scale;
        ctx.beginPath();
        ctx.moveTo(originX, y);
        ctx.lineTo(originX + fieldPxW, y);
        ctx.stroke();
      }

      // Center field line
      const centerX = originX + fieldPxW / 2;
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
      ctx.setLineDash([6, 6]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(centerX, originY);
      ctx.lineTo(centerX, originY + fieldPxH);
      ctx.stroke();
      ctx.setLineDash([]);

      // Blue alliance starting line & Red alliance starting line
      const blueLineX = originX + 1.9 * scale;
      ctx.strokeStyle = '#3B82F6';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(blueLineX, originY);
      ctx.lineTo(blueLineX, originY + fieldPxH);
      ctx.stroke();

      const redLineX = originX + fieldPxW - 1.9 * scale;
      ctx.strokeStyle = '#EF4444';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(redLineX, originY);
      ctx.lineTo(redLineX, originY + fieldPxH);
      ctx.stroke();

      // Field perimeter wall
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 2;
      ctx.strokeRect(originX, originY, fieldPxW, fieldPxH);

      // Zone labels
      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.fillStyle = 'rgba(96, 165, 250, 0.75)';
      ctx.fillText('MAVİ İTTİFAK', originX + 8, originY + 14);
      ctx.fillStyle = 'rgba(248, 113, 113, 0.75)';
      const redTextW = ctx.measureText('KIRMIZI İTTİFAK').width;
      ctx.fillText('KIRMIZI İTTİFAK', originX + fieldPxW - redTextW - 8, originY + 14);

      // Scale legend
      ctx.fillStyle = 'rgba(148, 163, 184, 0.6)';
      ctx.fillText('16.54m × 8.21m FRC SAHA', originX + 8, originY + fieldPxH - 8);

      // Trajectory trail
      const pts = trailRef.current;
      if (pts.length > 1) {
        ctx.save();
        ctx.beginPath();
        const first = toPx(pts[0].x, pts[0].y);
        ctx.moveTo(first.px, first.py);
        for (let i = 1; i < pts.length; i++) {
          const p = toPx(pts[i].x, pts[i].y);
          ctx.lineTo(p.px, p.py);
        }
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
        ctx.lineWidth = 2.5;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.stroke();

        // Start marker dot
        ctx.fillStyle = '#34D399';
        ctx.beginPath();
        ctx.arc(first.px, first.py, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Draw Robot
      const f = frameRef.current;
      const rPos = toPx(f.x, f.y);
      const rLenPx = Math.max(24, ROBOT_LENGTH_M * scale);
      const rWidPx = Math.max(20, ROBOT_WIDTH_M * scale);

      ctx.save();
      ctx.translate(rPos.px, rPos.py);
      // Canvas Y is downward, math headingDeg is CCW from +X => rotate by -headingRad
      ctx.rotate((-f.headingDeg * Math.PI) / 180);

      // Subtle glow shadow
      ctx.shadowColor = 'rgba(59, 130, 246, 0.35)';
      ctx.shadowBlur = 12;

      // Bumper frame
      ctx.fillStyle = '#1E293B';
      ctx.strokeStyle = '#3B82F6';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(-rLenPx / 2, -rWidPx / 2, rLenPx, rWidPx, 5);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Inner chassis plate
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(-rLenPx / 2 + 5, -rWidPx / 2 + 5, rLenPx - 10, rWidPx - 10);

      // Left & Right Wheel Speed Indicator Bars (Left = top in local space (-Y), Right = bottom (+Y))
      const drawWheelBar = (localY: number, speed: number) => {
        const barW = rLenPx * 0.62;
        const barH = 4.5;
        ctx.fillStyle = '#1E293B';
        ctx.fillRect(-barW / 2, localY - barH / 2, barW, barH);
        const fillW = (barW / 2) * Math.min(1, Math.abs(speed));
        ctx.fillStyle = speed >= 0 ? '#10B981' : '#F59E0B';
        if (speed >= 0) {
          ctx.fillRect(0, localY - barH / 2, fillW, barH);
        } else {
          ctx.fillRect(-fillW, localY - barH / 2, fillW, barH);
        }
      };

      drawWheelBar(-rWidPx / 2 + 2.5, f.leftSpeed);
      drawWheelBar(rWidPx / 2 - 2.5, f.rightSpeed);

      // Intake front indicator if active
      if (Math.abs(f.intakeSpeed) > 0.05 || f.shooterSpeed > 0.05) {
        ctx.fillStyle = f.shooterSpeed > 0.05 ? '#F59E0B' : '#22D3EE';
        ctx.fillRect(rLenPx / 2 - 3, -rWidPx * 0.32, 4, rWidPx * 0.64);
      }

      // Direction Arrow (+X front of robot)
      ctx.strokeStyle = '#F8FAFC';
      ctx.fillStyle = '#38BDF8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-rLenPx * 0.2, 0);
      ctx.lineTo(rLenPx * 0.26, 0);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(rLenPx * 0.34, 0);
      ctx.lineTo(rLenPx * 0.14, -5.5);
      ctx.lineTo(rLenPx * 0.14, 5.5);
      ctx.closePath();
      ctx.fill();

      ctx.restore();
      ctx.restore();
    };

    draw();

    const observer = new ResizeObserver(() => draw());
    observer.observe(container);
    return () => observer.disconnect();
  }, [frame, trail]);

  const normalizedHeading = ((frame.headingDeg % 360) + 360) % 360;

  return (
    <div className="relative flex-1 min-w-0 h-full bg-[#0A0D13] overflow-hidden" ref={containerRef}>
      <canvas ref={canvasRef} className="block w-full h-full" />

      {/* Top HUD Row: View label + Live Telemetry Box */}
      <div className="absolute top-2 left-3 right-3 pointer-events-none flex items-start justify-between gap-2">
        <span className="px-2 py-0.5 rounded bg-[#0E131D]/90 border border-[#232D3F] text-[10.5px] font-semibold uppercase tracking-wider text-slate-300 whitespace-nowrap shrink-0">
          Kuş Bakışı Saha
        </span>

        <div className="bg-[#0E131D]/92 backdrop-blur-sm border border-[#232D3F] rounded-md px-2.5 py-1.5 shadow-lg">
          <div className="grid grid-cols-5 gap-2.5 text-[11px] font-mono-tabular">
            <div>
              <div className="text-[9px] uppercase tracking-wider text-slate-500">X Konum</div>
              <div className="text-slate-100 font-semibold">{frame.x.toFixed(2)} m</div>
            </div>
            <div>
              <div className="text-[9px] uppercase tracking-wider text-slate-500">Y Konum</div>
              <div className="text-slate-100 font-semibold">{frame.y.toFixed(2)} m</div>
            </div>
            <div>
              <div className="text-[9px] uppercase tracking-wider text-slate-500">Açı</div>
              <div className="text-sky-300 font-semibold">{normalizedHeading.toFixed(1)}°</div>
            </div>
            <div>
              <div className="text-[9px] uppercase tracking-wider text-slate-500">Sol / Sağ Hız</div>
              <div className="text-emerald-300 font-semibold">
                {frame.leftSpeed.toFixed(2)} / {frame.rightSpeed.toFixed(2)}
              </div>
            </div>
            <div>
              <div className="text-[9px] uppercase tracking-wider text-slate-500">Geçen Süre</div>
              <div className="text-amber-300 font-semibold">{frame.time.toFixed(2)}s</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
