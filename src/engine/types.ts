export type ActionCategory = 'drive' | 'turn' | 'arm' | 'elevator' | 'intake' | 'wait';

export interface ActionParams {
  leftSpeed?: number;
  rightSpeed?: number;
  speed?: number;
  rotation?: number;
  targetAngleDeg?: number;
  elevatorHeightPct?: number;
  elevatorPower?: number;
  intakePower?: number;
  shooterPower?: number;
  clawOpen?: boolean;
  methodName?: string;
  rawArgs?: string;
  isParallel?: boolean;
}

export interface TimelineAction {
  id: string;
  startTime: number;
  duration: number;
  lineNumber: number;
  category: ActionCategory;
  params: ActionParams;
  turkishDescription: string;
  isCustom?: boolean;
}

export interface ParseWarning {
  id: string;
  lineNumber: number;
  methodName: string;
  message: string;
}

export type RobotArchitecture = 'TimedRobot' | 'Command-Based' | 'Karma / Genel';

export interface ParseResult {
  actions: TimelineAction[];
  warnings: ParseWarning[];
  totalDuration: number;
  architecture: RobotArchitecture;
  detectedDevices: string[];
}

export interface TrailPoint {
  x: number;
  y: number;
  time: number;
}

export interface SimFrame {
  time: number;
  x: number; // meters, 0..16.54
  y: number; // meters, 0..8.21
  headingDeg: number; // degrees, 0 = +X (right toward Red alliance)
  leftSpeed: number; // -1..1
  rightSpeed: number; // -1..1
  armAngleDeg: number; // 0..120
  elevatorHeightPct: number; // 0..100
  intakeSpeed: number; // -1..1
  shooterSpeed: number; // 0..1
  rollerAngleRad: number;
  clawOpen: boolean;
  activeActions: TimelineAction[];
  activeLineNumbers: number[];
}

export interface SimulationData {
  frames: SimFrame[];
  dt: number;
  totalDuration: number;
  actions: TimelineAction[];
}
