import {
  ParseResult,
  ParseWarning,
  RobotArchitecture,
  TimelineAction,
} from './types';

interface StripResult {
  cleaned: string;
  lines: string[];
}

interface ParsedCall {
  objectName: string;
  methodName: string;
  argsRaw: string;
  fullText: string;
  lineNumber: number;
}

const DRIVE_LEFT_KEYWORDS = ['left', 'sol', 'fl', 'bl', 'frontleft', 'backleft', 'rearleft'];
const DRIVE_RIGHT_KEYWORDS = ['right', 'sag', 'fr', 'br', 'frontright', 'backright', 'rearright'];
const ARM_KEYWORDS = ['arm', 'kol', 'wrist', 'bilek', 'pivot', 'shoulder'];
const ELEVATOR_KEYWORDS = ['elevator', 'asansor', 'lift', 'telescop', 'mast', 'carriage'];
const INTAKE_KEYWORDS = ['intake', 'shooter', 'atis', 'claw', 'kiskac', 'roller', 'feeder', 'indexer', 'flywheel'];
const DRIVE_OBJ_KEYWORDS = ['drive', 'drivetrain', 'chassis', 'swerve', 'm_drive', 'm_robotdrive', 'surus'];
const IGNORED_HELPERS = new Set([
  'timer',
  'm_timer',
  'system',
  'math',
  'mathutil',
  'smartdashboard',
  'networktableinstance',
  'driverstation',
  'apriltag',
  'commands',
  'commandscheduler',
  'camera',
  'cameraserver',
  'port',
  'motortype',
  'super',
]);

/**
 * Strips Java line and block comments while keeping newlines intact
 * so character indices map cleanly to 1-based line numbers.
 */
function stripCommentsPreserveLines(source: string): StripResult {
  let out = '';
  let i = 0;
  const n = source.length;
  let inString = false;
  let inChar = false;

  while (i < n) {
    const ch = source[i];
    const next = i + 1 < n ? source[i + 1] : '';

    if (!inString && !inChar && ch === '/' && next === '/') {
      while (i < n && source[i] !== '\n') {
        out += ' ';
        i++;
      }
      continue;
    }

    if (!inString && !inChar && ch === '/' && next === '*') {
      out += '  ';
      i += 2;
      while (i < n && !(source[i] === '*' && source[i + 1] === '/')) {
        out += source[i] === '\n' ? '\n' : ' ';
        i++;
      }
      if (i < n) {
        out += '  ';
        i += 2;
      }
      continue;
    }

    if (ch === '"' && !inChar && source[i - 1] !== '\\') {
      inString = !inString;
    } else if (ch === "'" && !inString && source[i - 1] !== '\\') {
      inChar = !inChar;
    }

    out += ch;
    i++;
  }

  return {
    cleaned: out,
    lines: source.split(/\r?\n/),
  };
}

function getLineNumberAt(text: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i++) {
    if (text[i] === '\n') line++;
  }
  return line;
}

function findMatchingDelimiter(
  text: string,
  openIndex: number,
  openChar: string,
  closeChar: string
): number {
  let depth = 0;
  let inString = false;
  let inChar = false;

  for (let i = openIndex; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"' && !inChar && text[i - 1] !== '\\') {
      inString = !inString;
      continue;
    }
    if (ch === "'" && !inString && text[i - 1] !== '\\') {
      inChar = !inChar;
      continue;
    }
    if (inString || inChar) continue;

    if (ch === openChar) depth++;
    else if (ch === closeChar) {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function splitTopLevelArgs(argsStr: string): string[] {
  const args: string[] = [];
  let current = '';
  let parenDepth = 0;
  let braceDepth = 0;
  let bracketDepth = 0;
  let inString = false;
  let inChar = false;

  for (let i = 0; i < argsStr.length; i++) {
    const ch = argsStr[i];
    if (ch === '"' && !inChar && argsStr[i - 1] !== '\\') inString = !inString;
    else if (ch === "'" && !inString && argsStr[i - 1] !== '\\') inChar = !inChar;

    if (!inString && !inChar) {
      if (ch === '(') parenDepth++;
      else if (ch === ')') parenDepth--;
      else if (ch === '{') braceDepth++;
      else if (ch === '}') braceDepth--;
      else if (ch === '[') bracketDepth++;
      else if (ch === ']') bracketDepth--;
      else if (ch === ',' && parenDepth === 0 && braceDepth === 0 && bracketDepth === 0) {
        if (current.trim()) args.push(current.trim());
        current = '';
        continue;
      }
    }
    current += ch;
  }
  if (current.trim()) args.push(current.trim());
  return args;
}

function parseNumericExpr(raw: string | undefined, fallback = 0): number {
  if (!raw) return fallback;
  const cleaned = raw
    .trim()
    .replace(/[fFdDlL]$/, '')
    .replace(/Math\.toRadians\(([^)]+)\)/g, '($1)')
    .replace(/Rotation2d\.fromDegrees\(([^)]+)\)/g, '($1)');

  if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(cleaned)) {
    const val = parseFloat(cleaned);
    return Number.isFinite(val) ? val : fallback;
  }

  // Handle simple arithmetic like "2.0 + 1.5" or "-0.6"
  if (/^[0-9+\-*/().\s]+$/.test(cleaned)) {
    try {
      const fn = new Function(`"use strict"; return (${cleaned});`);
      const res = fn();
      if (typeof res === 'number' && Number.isFinite(res)) return res;
    } catch {
      return fallback;
    }
  }
  return fallback;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function formatSec(sec: number): string {
  return Number.isInteger(sec) ? sec.toFixed(1) : sec.toFixed(2).replace(/0$/, '');
}

function formatNum(n: number): string {
  return n.toFixed(2);
}

function detectDevices(cleaned: string): string[] {
  const devices = new Set<string>();
  const deviceRegex =
    /\b(DifferentialDrive|CANSparkMax|SparkMax|TalonFX|TalonSRX|VictorSPX|PWMSparkMax|WPI_TalonFX|WPI_TalonSRX|Timer|SequentialCommandGroup|ParallelCommandGroup)\b/g;
  let m: RegExpExecArray | null;
  while ((m = deviceRegex.exec(cleaned)) !== null) {
    devices.add(m[1]);
  }
  return Array.from(devices);
}

function detectArchitecture(cleaned: string): RobotArchitecture {
  const hasTimed =
    /\bextends\s+TimedRobot\b/.test(cleaned) ||
    /\bautonomousPeriodic\b/.test(cleaned) ||
    /\bautonomousInit\b/.test(cleaned);
  const hasCommand =
    /\b(SequentialCommandGroup|ParallelCommandGroup|ParallelRaceGroup|ParallelDeadlineGroup|Commands\.sequence|Commands\.parallel|RunCommand|InstantCommand|WaitCommand|addCommands)\b/.test(
      cleaned
    );

  if (hasTimed && hasCommand) return 'Karma / Genel';
  if (hasCommand) return 'Command-Based';
  if (hasTimed) return 'TimedRobot';
  return 'Karma / Genel';
}

function extractMethodCalls(
  blockText: string,
  baseOffset: number,
  fullCleaned: string
): ParsedCall[] {
  const calls: ParsedCall[] = [];
  // Match obj.method(args) or bare method(args)
  const callRegex = /(?:\b([A-Za-z_]\w*)\s*\.\s*)?([A-Za-z_]\w*)\s*\(/g;
  let m: RegExpExecArray | null;

  while ((m = callRegex.exec(blockText)) !== null) {
    const objectName = m[1] || '';
    const methodName = m[2];
    const openIdx = m.index + m[0].length - 1;

    // Skip control flow keywords or constructors handled elsewhere
    if (
      ['if', 'else', 'for', 'while', 'switch', 'catch', 'return', 'new', 'super', 'this'].includes(
        methodName
      ) &&
      !objectName
    ) {
      continue;
    }

    // Skip method declarations like "public void autonomousPeriodic(" or constructor calls "new CANSparkMax("
    const beforeSlice = blockText.slice(Math.max(0, m.index - 24), m.index);
    if (
      /\b(void|public|private|protected|static|boolean|double|int|Command|new)\s+$/.test(
        beforeSlice
      )
    ) {
      continue;
    }

    const closeIdx = findMatchingDelimiter(blockText, openIdx, '(', ')');
    if (closeIdx === -1) continue;

    const argsRaw = blockText.slice(openIdx + 1, closeIdx);
    const fullText = blockText.slice(m.index, closeIdx + 1);
    const lineNumber = getLineNumberAt(fullCleaned, baseOffset + m.index);

    // Skip chained .withTimeout(...) / .andThen(...) helper calls here; they're handled at command level
    const prevChar = m.index > 0 ? blockText[m.index - 1] : '';
    if (prevChar === ')' && !objectName) {
      continue;
    }

    // Skip timer control calls like m_timer.reset(), m_timer.start(), m_timer.get()
    if (
      IGNORED_HELPERS.has(objectName.toLowerCase()) &&
      ['reset', 'start', 'stop', 'get', 'restart', 'hasElapsed'].includes(methodName)
    ) {
      continue;
    }

    // Skip System.out.println etc.
    if (objectName.toLowerCase() === 'out' || objectName.toLowerCase() === 'system') {
      continue;
    }

    calls.push({
      objectName,
      methodName,
      argsRaw,
      fullText,
      lineNumber,
    });
  }

  return calls;
}

function classifyAndBuildActions(
  calls: ParsedCall[],
  startTime: number,
  duration: number,
  idPrefix: string,
  warnings: ParseWarning[],
  isParallel = false
): TimelineAction[] {
  const actions: TimelineAction[] = [];
  let idx = 0;

  // Check if there are paired left/right motor .set(...) calls in the same block
  let leftMotorCall: ParsedCall | null = null;
  let rightMotorCall: ParsedCall | null = null;
  const consumedIndices = new Set<number>();

  calls.forEach((c, i) => {
    const objLower = c.objectName.toLowerCase();
    const methLower = c.methodName.toLowerCase();
    if (
      (methLower === 'set' || methLower === 'setcontrol') &&
      !ARM_KEYWORDS.some((k) => objLower.includes(k)) &&
      !ELEVATOR_KEYWORDS.some((k) => objLower.includes(k)) &&
      !INTAKE_KEYWORDS.some((k) => objLower.includes(k))
    ) {
      if (DRIVE_LEFT_KEYWORDS.some((k) => objLower.includes(k)) && !leftMotorCall) {
        leftMotorCall = c;
        consumedIndices.add(i);
      } else if (DRIVE_RIGHT_KEYWORDS.some((k) => objLower.includes(k)) && !rightMotorCall) {
        rightMotorCall = c;
        consumedIndices.add(i);
      }
    }
  });

  if (leftMotorCall || rightMotorCall) {
    const lc = leftMotorCall as ParsedCall | null;
    const rc = rightMotorCall as ParsedCall | null;
    const lSpeed = lc ? clamp(extractMotorSpeed(lc.argsRaw), -1, 1) : 0;
    const rSpeed = rc ? clamp(extractMotorSpeed(rc.argsRaw), -1, 1) : 0;
    const lineNum = lc?.lineNumber ?? rc?.lineNumber ?? 1;
    actions.push(
      buildDriveAction(
        `${idPrefix}-pair`,
        startTime,
        duration,
        lineNum,
        lSpeed,
        rSpeed,
        isParallel
      )
    );
  }

  calls.forEach((call, i) => {
    if (consumedIndices.has(i)) return;
    const objLower = call.objectName.toLowerCase();
    const methLower = call.methodName.toLowerCase();
    const args = splitTopLevelArgs(call.argsRaw);
    const id = `${idPrefix}-${idx++}`;

    // 1. Wait / Sleep
    if (
      methLower === 'waitcommand' ||
      methLower === 'waitseconds' ||
      methLower === 'delay' ||
      methLower === 'wait'
    ) {
      const waitSec = args.length > 0 ? Math.max(0.1, parseNumericExpr(args[0], duration)) : duration;
      actions.push({
        id,
        startTime,
        duration: waitSec,
        lineNumber: call.lineNumber,
        category: 'wait',
        params: { isParallel },
        turkishDescription: `${formatSec(waitSec)} saniye bekleniyor (Robot sabit)`,
      });
      return;
    }

    // 2. DifferentialDrive: tankDrive(left, right)
    if (methLower === 'tankdrive') {
      const left = clamp(parseNumericExpr(args[0], 0), -1, 1);
      const right = clamp(parseNumericExpr(args[1], 0), -1, 1);
      actions.push(buildDriveAction(id, startTime, duration, call.lineNumber, left, right, isParallel));
      return;
    }

    // 3. DifferentialDrive: arcadeDrive(speed, rot) or curvatureDrive
    if (methLower === 'arcadedrive' || methLower === 'curvaturedrive') {
      const fwd = clamp(parseNumericExpr(args[0], 0), -1, 1);
      const rot = clamp(parseNumericExpr(args[1], 0), -1, 1);
      const left = clamp(fwd + rot, -1, 1);
      const right = clamp(fwd - rot, -1, 1);
      actions.push(
        buildDriveAction(id, startTime, duration, call.lineNumber, left, right, isParallel, fwd, rot)
      );
      return;
    }

    // 4. Arm / Kol / Wrist mechanism
    if (
      ARM_KEYWORDS.some((k) => objLower.includes(k) || methLower.includes(k)) &&
      !DRIVE_OBJ_KEYWORDS.some((k) => objLower.includes(k))
    ) {
      let angle = 60;
      if (methLower.includes('lower') || methLower.includes('down') || methLower.includes('indir') || methLower.includes('home')) {
        angle = 10;
      } else if (methLower.includes('raise') || methLower.includes('up') || methLower.includes('kaldir')) {
        angle = 75;
      } else if (args.length > 0) {
        const num = parseNumericExpr(args[0], 45);
        angle = Math.abs(num) <= 1.0 && (methLower === 'set' || methLower === 'setpower')
          ? clamp(45 + num * 45, 0, 120)
          : clamp(num, 0, 120);
      }

      actions.push({
        id,
        startTime,
        duration,
        lineNumber: call.lineNumber,
        category: 'arm',
        params: { targetAngleDeg: angle, methodName: call.methodName, isParallel },
        turkishDescription: `${formatSec(duration)} saniye boyunca kol ${Math.round(angle)}° açısına ${
          angle >= 40 ? 'yükseltiliyor' : 'indiriliyor'
        }`,
      });
      return;
    }

    // 5. Elevator / Asansör / Lift
    if (ELEVATOR_KEYWORDS.some((k) => objLower.includes(k) || methLower.includes(k))) {
      let heightPct = 65;
      let power = 0.6;
      if (methLower.includes('down') || methLower.includes('lower') || methLower.includes('indir') || methLower.includes('home')) {
        heightPct = 0;
        power = -0.4;
      } else if (args.length > 0) {
        const val = parseNumericExpr(args[0], 0.5);
        if (Math.abs(val) <= 1.05) {
          power = val;
          heightPct = clamp(Math.round(Math.max(0, val) * 100), 0, 100);
        } else {
          // Height in meters/inches/ticks normalized
          heightPct = val <= 2.0 ? clamp(Math.round(val * 60), 0, 100) : clamp(Math.round(val), 0, 100);
          power = heightPct > 0 ? 0.65 : 0;
        }
      }

      actions.push({
        id,
        startTime,
        duration,
        lineNumber: call.lineNumber,
        category: 'elevator',
        params: { elevatorHeightPct: heightPct, elevatorPower: power, methodName: call.methodName, isParallel },
        turkishDescription:
          heightPct === 0
            ? `${formatSec(duration)} saniye boyunca asansör başlangıç konumuna indiriliyor`
            : `${formatSec(duration)} saniye boyunca asansör %${heightPct} seviyesine yükseltiliyor`,
      });
      return;
    }

    // 6. Intake / Shooter / Claw / Atış / Kıskaç
    if (INTAKE_KEYWORDS.some((k) => objLower.includes(k) || methLower.includes(k))) {
      const isShooter = objLower.includes('shooter') || objLower.includes('atis') || methLower.includes('shoot') || methLower.includes('fire');
      const isClaw = objLower.includes('claw') || objLower.includes('kiskac') || methLower.includes('grab') || methLower.includes('release');
      let power = args.length > 0 ? clamp(parseNumericExpr(args[0], 0.75), -1, 1) : 0.75;
      let clawOpen: boolean | undefined;
      let desc = '';

      if (isClaw) {
        const opening = methLower.includes('open') || methLower.includes('release') || methLower.includes('ac');
        clawOpen = opening;
        power = opening ? -0.4 : 0.4;
        desc = `${formatSec(duration)} saniye boyunca kıskaç ${opening ? 'açılıyor' : 'kapatılıyor'}`;
      } else if (isShooter) {
        if (methLower.includes('stop') || power === 0) {
          power = 0;
          desc = `${formatSec(duration)} saniye boyunca atış mekanizması durduruluyor`;
        } else {
          desc = `${formatSec(duration)} saniye boyunca atış mekanizması %${Math.round(
            Math.abs(power) * 100
          )} güçle çalıştırılıyor`;
        }
      } else {
        if (methLower.includes('stop') || power === 0) {
          power = 0;
          desc = `${formatSec(duration)} saniye boyunca intake durduruluyor`;
        } else if (methLower.includes('eject') || methLower.includes('out') || power < 0) {
          power = -Math.abs(power || 0.75);
          desc = `${formatSec(duration)} saniye boyunca oyun parçası bırakılıyor (Eject %${Math.round(
            Math.abs(power) * 100
          )})`;
        } else {
          desc = `${formatSec(duration)} saniye boyunca intake %${Math.round(
            Math.abs(power) * 100
          )} güçle parça alıyor`;
        }
      }

      actions.push({
        id,
        startTime,
        duration,
        lineNumber: call.lineNumber,
        category: 'intake',
        params: {
          intakePower: isShooter ? 0 : power,
          shooterPower: isShooter ? Math.abs(power) : 0,
          clawOpen,
          methodName: call.methodName,
          isParallel,
        },
        turkishDescription: desc,
      });
      return;
    }

    // 7. Generic motor/drive .set(...) or .setControl(...)
    if (methLower === 'set' || methLower === 'setcontrol' || DRIVE_OBJ_KEYWORDS.some((k) => objLower.includes(k))) {
      const speed = clamp(extractMotorSpeed(call.argsRaw), -1, 1);
      actions.push(buildDriveAction(id, startTime, duration, call.lineNumber, speed, speed, isParallel));
      return;
    }

    // 8. Unknown / Custom method — graceful fallback with warning (never crash!)
    const displayMethod = call.objectName ? `${call.objectName}.${call.methodName}` : call.methodName;
    if (
      ['addcommands', 'sequence', 'parallel', 'run', 'runonce', 'withtimeout', 'andthen', 'alongwith'].includes(
        methLower
      )
    ) {
      return;
    }

    warnings.push({
      id: `warn-${id}`,
      lineNumber: call.lineNumber,
      methodName: displayMethod,
      message: `Satır ${call.lineNumber}: "${displayMethod}()" standart FRC sürüş/mekanizma kalıplarıyla eşleşmedi; özel işlem olarak zaman çizelgesine eklendi.`,
    });

    actions.push({
      id,
      startTime,
      duration,
      lineNumber: call.lineNumber,
      category: 'wait',
      params: { methodName: displayMethod, rawArgs: call.argsRaw, isParallel },
      isCustom: true,
      turkishDescription: `${formatSec(duration)} saniye boyunca özel işlem çalıştırılıyor: ${displayMethod}`,
    });
  });

  // If a TimedRobot time block had no recognized actions, emit a wait block
  if (actions.length === 0 && calls.length === 0) {
    actions.push({
      id: `${idPrefix}-idle`,
      startTime,
      duration,
      lineNumber: 1,
      category: 'wait',
      params: {},
      turkishDescription: `${formatSec(duration)} saniye bekleniyor (Robot sabit)`,
    });
  }

  return actions;
}

function extractMotorSpeed(argsRaw: string): number {
  const args = splitTopLevelArgs(argsRaw);
  if (args.length === 0) return 0;
  // Handle CTRE Phoenix6 e.g. new DutyCycleOut(0.6) or m_request.withOutput(0.6)
  const nestedNum = args[0].match(/\(\s*([+-]?\d*\.?\d+)/);
  if (nestedNum) {
    return parseFloat(nestedNum[1]);
  }
  return parseNumericExpr(args[0], 0);
}

function buildDriveAction(
  id: string,
  startTime: number,
  duration: number,
  lineNumber: number,
  left: number,
  right: number,
  isParallel: boolean,
  arcadeFwd?: number,
  arcadeRot?: number
): TimelineAction {
  const avg = (left + right) / 2;
  const diff = left - right;
  const isStopped = Math.abs(left) < 0.02 && Math.abs(right) < 0.02;
  const isTurn = !isStopped && (Math.abs(diff) > 0.25 || (Math.abs(avg) < 0.15 && Math.abs(diff) > 0.05));

  if (isStopped) {
    return {
      id,
      startTime,
      duration,
      lineNumber,
      category: 'wait',
      params: { leftSpeed: 0, rightSpeed: 0, isParallel },
      turkishDescription: `${formatSec(duration)} saniye boyunca sürüş durduruluyor (Sol: 0.00, Sağ: 0.00)`,
    };
  }

  if (isTurn) {
    const turningRight = diff > 0 || (arcadeRot !== undefined && arcadeRot > 0);
    return {
      id,
      startTime,
      duration,
      lineNumber,
      category: 'turn',
      params: { leftSpeed: left, rightSpeed: right, speed: arcadeFwd, rotation: arcadeRot, isParallel },
      turkishDescription: `${formatSec(duration)} saniye boyunca ${
        turningRight ? 'sağa' : 'sola'
      } dönülüyor (Sol: ${formatNum(left)}, Sağ: ${formatNum(right)})`,
    };
  }

  const pct = Math.round(Math.abs(avg) * 100);
  const direction = avg >= 0 ? 'ileri' : 'geri';
  return {
    id,
    startTime,
    duration,
    lineNumber,
    category: 'drive',
    params: { leftSpeed: left, rightSpeed: right, speed: arcadeFwd, rotation: arcadeRot, isParallel },
    turkishDescription: `${formatSec(duration)} saniye boyunca %${pct} güçle ${direction} gidiliyor (Sol: ${formatNum(
      left
    )}, Sağ: ${formatNum(right)})`,
  };
}

// ============================================================================
// 1. TimedRobot Parser
// ============================================================================
function parseTimedRobot(
  cleaned: string,
  warnings: ParseWarning[]
): TimelineAction[] | null {
  // Look for autonomousPeriodic body or global timer conditions
  const autoMatch = /\bautonomousPeriodic\s*\([^)]*\)\s*\{/.exec(cleaned);
  let body = cleaned;
  let bodyOffset = 0;

  if (autoMatch) {
    const openBrace = autoMatch.index + autoMatch[0].length - 1;
    const closeBrace = findMatchingDelimiter(cleaned, openBrace, '{', '}');
    if (closeBrace !== -1) {
      body = cleaned.slice(openBrace + 1, closeBrace);
      bodyOffset = openBrace + 1;
    }
  }

  // Match if / else if timer chains using balanced parentheses so nested calls like m_timer.get() work
  const ifRegex = /(?:\belse\s+)?\bif\s*\(/g;

  const blocks: {
    startTime: number;
    endTime: number;
    blockText: string;
    blockOffset: number;
    lineNumber: number;
  }[] = [];

  let prevEndTime = 0;
  let m: RegExpExecArray | null;

  while ((m = ifRegex.exec(body)) !== null) {
    const openParen = m.index + m[0].length - 1;
    const closeParen = findMatchingDelimiter(body, openParen, '(', ')');
    if (closeParen === -1) continue;

    const condExpr = body.slice(openParen + 1, closeParen);
    if (!/(?:get|getFPGATimestamp|timer|time|elapsed)/i.test(condExpr)) {
      continue;
    }

    // Find opening '{' after condition
    const afterCond = body.slice(closeParen + 1);
    const braceRel = afterCond.search(/^\s*\{/);
    if (braceRel === -1) continue;
    const openBrace = closeParen + 1 + afterCond.indexOf('{');
    const closeBrace = findMatchingDelimiter(body, openBrace, '{', '}');
    if (closeBrace === -1) continue;

    const blockText = body.slice(openBrace + 1, closeBrace);
    const blockOffset = bodyOffset + openBrace + 1;
    const lineNumber = getLineNumberAt(cleaned, bodyOffset + m.index);

    // Parse threshold from "< X" or "<= X" or "> X && ... < Y"
    const rangeMatch = condExpr.match(/>\s*=?\s*([0-9.]+).*<\s*=?\s*([0-9.]+)/);
    const ltMatch = condExpr.match(/<\s*=?\s*([0-9.]+)/);

    let startT = prevEndTime;
    let endT = prevEndTime + 1.5;

    if (rangeMatch) {
      startT = parseFloat(rangeMatch[1]);
      endT = parseFloat(rangeMatch[2]);
    } else if (ltMatch) {
      endT = parseFloat(ltMatch[1]);
      if (endT <= prevEndTime) {
        endT = prevEndTime + 1.0;
      }
    }

    if (endT > startT) {
      blocks.push({ startTime: startT, endTime: endT, blockText, blockOffset, lineNumber });
      prevEndTime = endT;
    }

    ifRegex.lastIndex = closeBrace + 1;
  }

  if (blocks.length === 0) return null;

  const actions: TimelineAction[] = [];
  blocks.forEach((blk, idx) => {
    const duration = Math.max(0.1, Number((blk.endTime - blk.startTime).toFixed(3)));
    const calls = extractMethodCalls(blk.blockText, blk.blockOffset, cleaned);
    if (calls.length === 0) {
      actions.push({
        id: `timed-${idx}-wait`,
        startTime: blk.startTime,
        duration,
        lineNumber: blk.lineNumber,
        category: 'wait',
        params: {},
        turkishDescription: `${formatSec(duration)} saniye bekleniyor (Robot sabit)`,
      });
    } else {
      const built = classifyAndBuildActions(
        calls,
        blk.startTime,
        duration,
        `timed-${idx}`,
        warnings,
        calls.length > 1
      );
      actions.push(...built);
    }
  });

  return actions;
}

// ============================================================================
// 2. Command-Based Recursive Parser
// ============================================================================
interface CommandEval {
  actions: TimelineAction[];
  duration: number;
}

function parseCommandExpr(
  exprRaw: string,
  exprOffset: number,
  cleaned: string,
  startTime: number,
  idPrefix: string,
  warnings: ParseWarning[]
): CommandEval {
  const expr = exprRaw.trim();
  if (!expr) return { actions: [], duration: 0 };

  // Detect trailing .withTimeout(sec)
  let explicitTimeout: number | null = null;
  let coreExpr = expr;

  const timeoutMatch = coreExpr.match(/\.withTimeout\s*\(\s*([^)]+)\s*\)\s*$/);
  if (timeoutMatch && timeoutMatch.index !== undefined) {
    explicitTimeout = Math.max(0.1, parseNumericExpr(timeoutMatch[1], 1.5));
    coreExpr = coreExpr.slice(0, timeoutMatch.index).trim();
  }

  // Handle SequentialCommandGroup / Commands.sequence(...) / addCommands(...)
  const seqMatch = coreExpr.match(
    /^(?:new\s+SequentialCommandGroup|Commands\.sequence|addCommands)\s*\(/
  );
  if (seqMatch) {
    const openIdx = coreExpr.indexOf('(');
    const closeIdx = findMatchingDelimiter(coreExpr, openIdx, '(', ')');
    if (closeIdx !== -1) {
      const inner = coreExpr.slice(openIdx + 1, closeIdx);
      const argStrings = splitTopLevelArgs(inner);
      let cursor = startTime;
      const allActions: TimelineAction[] = [];

      argStrings.forEach((argStr, idx) => {
        const localPos = exprRaw.indexOf(argStr);
        const argOffset = exprOffset + (localPos >= 0 ? localPos : 0);
        const res = parseCommandExpr(
          argStr,
          argOffset,
          cleaned,
          cursor,
          `${idPrefix}-s${idx}`,
          warnings
        );
        allActions.push(...res.actions);
        cursor += res.duration;
      });

      const total = explicitTimeout !== null ? Math.min(cursor - startTime, explicitTimeout) : cursor - startTime;
      return { actions: allActions, duration: total };
    }
  }

  // Handle ParallelCommandGroup / ParallelRaceGroup / ParallelDeadlineGroup / Commands.parallel(...)
  const parMatch = coreExpr.match(
    /^(?:new\s+(?:ParallelCommandGroup|ParallelRaceGroup|ParallelDeadlineGroup)|Commands\.parallel|Commands\.race|Commands\.deadline)\s*\(/
  );
  if (parMatch) {
    const openIdx = coreExpr.indexOf('(');
    const closeIdx = findMatchingDelimiter(coreExpr, openIdx, '(', ')');
    if (closeIdx !== -1) {
      const inner = coreExpr.slice(openIdx + 1, closeIdx);
      const argStrings = splitTopLevelArgs(inner);
      let maxDur = 0;
      const allActions: TimelineAction[] = [];

      argStrings.forEach((argStr, idx) => {
        const localPos = exprRaw.indexOf(argStr);
        const argOffset = exprOffset + (localPos >= 0 ? localPos : 0);
        const res = parseCommandExpr(
          argStr,
          argOffset,
          cleaned,
          startTime,
          `${idPrefix}-p${idx}`,
          warnings
        );
        res.actions.forEach((a) => {
          a.params.isParallel = true;
        });
        allActions.push(...res.actions);
        if (res.duration > maxDur) maxDur = res.duration;
      });

      const finalDur = explicitTimeout !== null ? explicitTimeout : maxDur;
      return { actions: allActions, duration: finalDur };
    }
  }

  // Handle WaitCommand(s) / Commands.waitSeconds(s)
  const waitMatch = coreExpr.match(/^(?:new\s+WaitCommand|Commands\.waitSeconds)\s*\(\s*([^)]+)\s*\)/);
  if (waitMatch) {
    const dur = Math.max(0.1, parseNumericExpr(waitMatch[1], 1.0));
    const lineNum = getLineNumberAt(cleaned, exprOffset);
    return {
      duration: dur,
      actions: [
        {
          id: `${idPrefix}-wait`,
          startTime,
          duration: dur,
          lineNumber: lineNum,
          category: 'wait',
          params: {},
          turkishDescription: `${formatSec(dur)} saniye bekleniyor (Robot sabit)`,
        },
      ],
    };
  }

  // Handle InstantCommand / RunCommand / Commands.run / Commands.runOnce
  const isInstant = /\b(InstantCommand|Commands\.runOnce)\b/.test(coreExpr);
  const defaultDur = isInstant ? 0.8 : 1.5;
  const dur = explicitTimeout !== null ? explicitTimeout : defaultDur;

  const calls = extractMethodCalls(coreExpr, exprOffset, cleaned).filter((c) => {
    const objLower = c.objectName.toLowerCase();
    const methLower = c.methodName.toLowerCase();
    if (methLower === 'withtimeout') return false;
    if (
      (!objLower || objLower === 'commands') &&
      ['runcommand', 'instantcommand', 'run', 'runonce', 'sequence', 'parallel'].includes(methLower)
    ) {
      return false;
    }
    return true;
  });

  if (calls.length > 0) {
    const built = classifyAndBuildActions(calls, startTime, dur, idPrefix, warnings, false);
    return { actions: built, duration: dur };
  }

  // Fallback for unknown command class e.g. new ShootNoteCommand(shooter)
  const lineNum = getLineNumberAt(cleaned, exprOffset);
  const customMatch = coreExpr.match(/new\s+([A-Za-z_]\w*)\s*\(/);
  const customName = customMatch ? customMatch[1] : coreExpr.slice(0, 32);
  warnings.push({
    id: `warn-${idPrefix}`,
    lineNumber: lineNum,
    methodName: customName,
    message: `Satır ${lineNum}: "${customName}" özel komut olarak zaman çizelgesine eklendi.`,
  });

  return {
    duration: dur,
    actions: [
      {
        id: `${idPrefix}-custom`,
        startTime,
        duration: dur,
        lineNumber: lineNum,
        category: 'wait',
        params: { methodName: customName },
        isCustom: true,
        turkishDescription: `${formatSec(dur)} saniye boyunca özel işlem çalıştırılıyor: ${customName}`,
      },
    ],
  };
}

function parseCommandBased(
  cleaned: string,
  warnings: ParseWarning[]
): TimelineAction[] | null {
  // Look for addCommands(...) or Commands.sequence(...) or new SequentialCommandGroup(...)
  const entryRegex = /(?:addCommands|Commands\.sequence|new\s+SequentialCommandGroup)\s*\(/g;
  const m = entryRegex.exec(cleaned);
  if (!m) return null;

  const openIdx = m.index + m[0].length - 1;
  const closeIdx = findMatchingDelimiter(cleaned, openIdx, '(', ')');
  if (closeIdx === -1) return null;

  const fullExpr = cleaned.slice(m.index, closeIdx + 1);
  const res = parseCommandExpr(fullExpr, m.index, cleaned, 0, 'cmd', warnings);
  return res.actions.length > 0 ? res.actions : null;
}

// ============================================================================
// 3. Linear Sequential Fallback Parser
// ============================================================================
function parseLinearFallback(cleaned: string, warnings: ParseWarning[]): TimelineAction[] {
  const calls = extractMethodCalls(cleaned, 0, cleaned);
  if (calls.length === 0) return [];

  const actions: TimelineAction[] = [];
  let cursor = 0;

  calls.forEach((call, idx) => {
    const dur =
      call.methodName.toLowerCase().includes('wait') || call.methodName.toLowerCase().includes('delay')
        ? Math.max(0.2, parseNumericExpr(splitTopLevelArgs(call.argsRaw)[0], 1.0))
        : 1.5;

    const built = classifyAndBuildActions([call], cursor, dur, `lin-${idx}`, warnings, false);
    built.forEach((a) => {
      actions.push(a);
    });
    if (built.length > 0) {
      cursor += built[0].duration;
    }
  });

  return actions;
}

// ============================================================================
// Public Entry Point
// ============================================================================
export function parseFRCCode(sourceCode: string): ParseResult {
  const { cleaned } = stripCommentsPreserveLines(sourceCode);
  const warnings: ParseWarning[] = [];
  const architecture = detectArchitecture(cleaned);
  const detectedDevices = detectDevices(cleaned);

  let actions: TimelineAction[] | null = null;

  if (architecture === 'Command-Based') {
    actions = parseCommandBased(cleaned, warnings);
    if (!actions) actions = parseTimedRobot(cleaned, warnings);
  } else {
    actions = parseTimedRobot(cleaned, warnings);
    if (!actions) actions = parseCommandBased(cleaned, warnings);
  }

  if (!actions || actions.length === 0) {
    actions = parseLinearFallback(cleaned, warnings);
  }

  // Sort chronologically by startTime, then lineNumber
  actions.sort((a, b) => a.startTime - b.startTime || a.lineNumber - b.lineNumber);

  const totalDuration = actions.reduce(
    (max, a) => Math.max(max, a.startTime + a.duration),
    0
  );

  return {
    actions,
    warnings,
    totalDuration: Number(totalDuration.toFixed(2)),
    architecture,
    detectedDevices,
  };
}
