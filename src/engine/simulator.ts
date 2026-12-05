import { SimFrame, SimulationData, TimelineAction, TrailPoint } from './types';

export const FIELD_LENGTH_M = 16.54;
export const FIELD_WIDTH_M = 8.21;
export const ROBOT_LENGTH_M = 0.82;
export const ROBOT_WIDTH_M = 0.72;

// Max physical speeds for believable FRC visual kinematics
const MAX_LINEAR_MPS = 2.6;
const MAX_ANGULAR_DEG_PER_SEC = 160;
const DT = 1 / 60;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function moveToward(current: number, target: number, maxDelta: number): number {
  if (Math.abs(target - current) <= maxDelta) return target;
  return current + Math.sign(target - current) * maxDelta;
}

/**
 * Pre-bakes deterministic 60 Hz simulation frames so scrubbing, jumping to log rows,
 * and variable playback speeds (0.5x / 1x / 2x) stay perfectly synchronized.
 */
export function buildSimulation(actions: TimelineAction[], totalDuration: number): SimulationData {
  const safeDuration = Math.max(totalDuration, 0.5);
  const totalSteps = Math.ceil(safeDuration / DT);
  const frames: SimFrame[] = [];

  // Initial robot state (Blue alliance side, facing +X toward center/Red)
  let x = 2.15;
  let y = 4.1;
  let headingDeg = 0;
  let armAngleDeg = 12;
  let targetArmAngleDeg = 12;
  let elevatorHeightPct = 0;
  let targetElevatorHeightPct = 0;
  let rollerAngleRad = 0;
  let clawOpen = false;

  for (let step = 0; step <= totalSteps; step++) {
    const t = Number((step * DT).toFixed(4));
    const activeActions = actions.filter(
      (a) => t >= a.startTime - 1e-4 && t < a.startTime + a.duration - 1e-4
    );

    let leftSpeed = 0;
    let rightSpeed = 0;
    let intakeSpeed = 0;
    let shooterSpeed = 0;

    for (const act of activeActions) {
      if (act.category === 'drive' || act.category === 'turn') {
        leftSpeed = act.params.leftSpeed ?? 0;
        rightSpeed = act.params.rightSpeed ?? 0;
      } else if (act.category === 'arm' && act.params.targetAngleDeg !== undefined) {
        targetArmAngleDeg = act.params.targetAngleDeg;
      } else if (act.category === 'elevator' && act.params.elevatorHeightPct !== undefined) {
        targetElevatorHeightPct = act.params.elevatorHeightPct;
      } else if (act.category === 'intake') {
        if (act.params.intakePower !== undefined) {
          intakeSpeed = act.params.intakePower;
        }
        if (act.params.shooterPower !== undefined) {
          shooterSpeed = act.params.shooterPower;
        }
        if (act.params.clawOpen !== undefined) {
          clawOpen = act.params.clawOpen;
        }
      }
    }

    const activeLineNumbers = Array.from(new Set(activeActions.map((a) => a.lineNumber)));

    frames.push({
      time: t,
      x,
      y,
      headingDeg,
      leftSpeed,
      rightSpeed,
      armAngleDeg,
      elevatorHeightPct,
      intakeSpeed,
      shooterSpeed,
      rollerAngleRad,
      clawOpen,
      activeActions,
      activeLineNumbers,
    });

    // Integrate kinematics for next step
    const linearNorm = (leftSpeed + rightSpeed) / 2;
    const turnNorm = (leftSpeed - rightSpeed) / 2; // positive left-right => clockwise (CW)

    const v = linearNorm * MAX_LINEAR_MPS;
    const omegaDeg = -turnNorm * MAX_ANGULAR_DEG_PER_SEC; // standard math: +deg is CCW, CW turn decreases heading or canvas y-down

    headingDeg += omegaDeg * DT;
    const rad = (headingDeg * Math.PI) / 180;
    x = clamp(x + v * Math.cos(rad) * DT, 0.55, FIELD_LENGTH_M - 0.55);
    y = clamp(y + v * Math.sin(rad) * DT, 0.55, FIELD_WIDTH_M - 0.55);

    // Smooth mechanism transitions
    armAngleDeg = moveToward(armAngleDeg, targetArmAngleDeg, 95 * DT);
    elevatorHeightPct = moveToward(elevatorHeightPct, targetElevatorHeightPct, 85 * DT);

    const spinRate = Math.max(Math.abs(intakeSpeed), shooterSpeed) * 18;
    rollerAngleRad = (rollerAngleRad + spinRate * DT) % (Math.PI * 2);
  }

  return {
    frames,
    dt: DT,
    totalDuration: safeDuration,
    actions,
  };
}

export function getFrameAtTime(sim: SimulationData, time: number): SimFrame {
  if (sim.frames.length === 0) {
    return {
      time: 0,
      x: 2.15,
      y: 4.1,
      headingDeg: 0,
      leftSpeed: 0,
      rightSpeed: 0,
      armAngleDeg: 12,
      elevatorHeightPct: 0,
      intakeSpeed: 0,
      shooterSpeed: 0,
      rollerAngleRad: 0,
      clawOpen: false,
      activeActions: [],
      activeLineNumbers: [],
    };
  }
  const idx = clamp(Math.round(time / sim.dt), 0, sim.frames.length - 1);
  return sim.frames[idx];
}

export function getTrailUpToTime(sim: SimulationData, time: number): TrailPoint[] {
  const maxIdx = clamp(Math.round(time / sim.dt), 0, sim.frames.length - 1);
  const trail: TrailPoint[] = [];
  // Subsample every 3 frames (20 Hz) for crisp & fast path rendering
  for (let i = 0; i <= maxIdx; i += 3) {
    const f = sim.frames[i];
    trail.push({ x: f.x, y: f.y, time: f.time });
  }
  if (maxIdx > 0) {
    const last = sim.frames[maxIdx];
    trail.push({ x: last.x, y: last.y, time: last.time });
  }
  return trail;
}
