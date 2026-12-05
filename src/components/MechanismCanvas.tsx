import React, { useEffect, useRef } from 'react';
import { SimFrame } from '../engine/types';

interface MechanismCanvasProps {
  frame: SimFrame;
}

export const MechanismCanvas: React.FC<MechanismCanvasProps> = ({ frame }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameRef = useRef(frame);
  frameRef.current = frame;

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const draw = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(180, Math.floor(rect.width));
      const height = Math.max(150, Math.floor(rect.height));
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

      // Background
      ctx.fillStyle = '#0D1118';
      ctx.fillRect(0, 0, width, height);

      // Subtle engineering blueprint grid
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.06)';
      ctx.lineWidth = 1;
      for (let gx = 20; gx < width; gx += 20) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, height);
        ctx.stroke();
      }
      for (let gy = 20; gy < height; gy += 20) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(width, gy);
        ctx.stroke();
      }

      const f = frameRef.current;
      const groundY = height - 42;
      const topSafeY = 46;
      const robotCenterX = width * 0.38;
      const baseW = Math.min(126, width * 0.44);
      const baseH = 22;

      // Ground line
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(14, groundY);
      ctx.lineTo(width - 14, groundY);
      ctx.stroke();

      // Chassis / bumper side profile
      const wheelRadius = 10;
      const chassisY = groundY - wheelRadius - baseH + 4;
      ctx.fillStyle = '#1E293B';
      ctx.strokeStyle = '#3B82F6';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(robotCenterX - baseW / 2, chassisY, baseW, baseH, 5);
      ctx.fill();
      ctx.stroke();

      // Wheels with rotation spokes
      const wheelTravelAngle =
        ((f.x + f.y) * 5 + f.time * (f.leftSpeed + f.rightSpeed) * 4) % (Math.PI * 2);
      [-baseW * 0.34, 0, baseW * 0.34].forEach((offsetX) => {
        const wx = robotCenterX + offsetX;
        const wy = groundY - wheelRadius;
        ctx.fillStyle = '#0F172A';
        ctx.strokeStyle = '#64748B';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(wx, wy, wheelRadius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(
          wx + Math.cos(wheelTravelAngle) * (wheelRadius - 3),
          wy + Math.sin(wheelTravelAngle) * (wheelRadius - 3)
        );
        ctx.lineTo(
          wx - Math.cos(wheelTravelAngle) * (wheelRadius - 3),
          wy - Math.sin(wheelTravelAngle) * (wheelRadius - 3)
        );
        ctx.stroke();
      });

      // Elevator mast (vertical telescoping stage) scaled so 100% elevator + 120° arm never clips top
      const mastX = robotCenterX - baseW * 0.16;
      const armLen = Math.min(68, width * 0.24);
      const usableVertical = Math.max(80, chassisY - topSafeY - armLen - 16);
      const maxTravelPx = usableVertical;
      const mastFixedH = Math.max(48, usableVertical + 18);
      const carriageRisePx = (f.elevatorHeightPct / 100) * maxTravelPx;

      // Fixed outer rail
      ctx.fillStyle = '#1E293B';
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.5;
      ctx.fillRect(mastX - 5, chassisY - mastFixedH, 10, mastFixedH);
      ctx.strokeRect(mastX - 5, chassisY - mastFixedH, 10, mastFixedH);

      // Moving elevator stage
      const stageTopY = chassisY - 18 - carriageRisePx;
      ctx.fillStyle = '#0284C7';
      ctx.fillRect(mastX - 3.5, stageTopY - 14, 7, chassisY - (stageTopY - 14));

      // Arm pivot carriage
      const pivotX = mastX + 2;
      const pivotY = stageTopY;
      ctx.fillStyle = '#38BDF8';
      ctx.beginPath();
      ctx.arc(pivotX, pivotY, 6, 0, Math.PI * 2);
      ctx.fill();

      // Angle arc indicator
      const armRad = (f.armAngleDeg * Math.PI) / 180;
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(pivotX, pivotY, 22, -armRad, 0);
      ctx.stroke();

      // Arm beam extending forward (+X = right) and upward (-armRad)
      const tipX = pivotX + Math.cos(armRad) * armLen;
      const tipY = pivotY - Math.sin(armRad) * armLen;

      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(pivotX, pivotY);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();

      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(pivotX, pivotY);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();

      // Intake / Shooter head at arm tip
      const isIntaking = Math.abs(f.intakeSpeed) > 0.04;
      const isShooting = f.shooterSpeed > 0.04;
      const rollerColor = isShooting ? '#F59E0B' : isIntaking ? '#10B981' : '#64748B';

      ctx.save();
      ctx.translate(tipX, tipY);
      ctx.rotate(-armRad);

      // Claw jaws if open/closed
      const jawSpread = f.clawOpen ? 10 : 5;
      ctx.strokeStyle = f.clawOpen ? '#22D3EE' : '#94A3B8';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, -jawSpread);
      ctx.lineTo(18, -jawSpread - (f.clawOpen ? 3 : -1));
      ctx.moveTo(0, jawSpread);
      ctx.lineTo(18, jawSpread + (f.clawOpen ? 3 : -1));
      ctx.stroke();

      // Spinning roller(s)
      const drawRoller = (rx: number, ry: number, r: number) => {
        ctx.fillStyle = '#0F172A';
        ctx.strokeStyle = rollerColor;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(rx, ry, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = rollerColor;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(rx + Math.cos(f.rollerAngleRad) * r, ry + Math.sin(f.rollerAngleRad) * r);
        ctx.lineTo(rx - Math.cos(f.rollerAngleRad) * r, ry - Math.sin(f.rollerAngleRad) * r);
        ctx.stroke();
      };

      drawRoller(9, -6, 6);
      drawRoller(9, 6, 6);

      // Visual particle stream when shooting or intaking
      if (isShooting || isIntaking) {
        const dir = isShooting || f.intakeSpeed < 0 ? 1 : -1;
        const phase = (f.time * 4) % 1;
        ctx.fillStyle = isShooting ? '#FBBF24' : '#34D399';
        for (let p = 0; p < 3; p++) {
          const dist = 18 + ((phase + p * 0.33) % 1) * 26;
          const px = dir > 0 ? dist : 44 - dist;
          ctx.globalAlpha = 0.85;
          ctx.beginPath();
          ctx.arc(px, 0, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      ctx.restore();
      ctx.restore();
    };

    draw();
    const observer = new ResizeObserver(() => draw());
    observer.observe(container);
    return () => observer.disconnect();
  }, [frame]);

  const intakeLabel =
    frame.shooterSpeed > 0.05
      ? `Atış %${Math.round(frame.shooterSpeed * 100)}`
      : Math.abs(frame.intakeSpeed) > 0.05
      ? `${frame.intakeSpeed > 0 ? 'Alım' : 'Bırakma'} %${Math.round(Math.abs(frame.intakeSpeed) * 100)}`
      : 'Beklemede';

  return (
    <div
      ref={containerRef}
      className="relative w-full sm:w-[290px] xl:w-[320px] shrink-0 h-[190px] sm:h-full bg-[#0D1118] border-t sm:border-t-0 sm:border-l border-[#1F2735] overflow-hidden"
    >
      <canvas ref={canvasRef} className="block w-full h-full" />

      {/* Title badge */}
      <div className="absolute top-2.5 left-3 pointer-events-none">
        <span className="px-2 py-0.5 rounded bg-[#0E131D]/90 border border-[#232D3F] text-[11px] font-semibold uppercase tracking-wider text-slate-300">
          Yan Görünüm (Mekanizma)
        </span>
      </div>

      {/* Live mechanism metrics */}
      <div className="absolute bottom-2 left-2.5 right-2.5 pointer-events-none flex items-center justify-between gap-1.5 text-[10.5px] font-mono-tabular bg-[#0B0E14]/90 border border-[#212A39] rounded px-2.5 py-1.5">
        <div>
          <span className="text-slate-500">Kol: </span>
          <span className="text-sky-300 font-semibold">{Math.round(frame.armAngleDeg)}°</span>
        </div>
        <div>
          <span className="text-slate-500">Asansör: </span>
          <span className="text-emerald-300 font-semibold">{Math.round(frame.elevatorHeightPct)}%</span>
        </div>
        <div>
          <span className="text-slate-500">Silindir: </span>
          <span
            className={`font-semibold ${
              frame.shooterSpeed > 0.05
                ? 'text-amber-300'
                : Math.abs(frame.intakeSpeed) > 0.05
                ? 'text-emerald-300'
                : 'text-slate-400'
            }`}
          >
            {intakeLabel}
          </span>
        </div>
      </div>
    </div>
  );
};
