export interface CodeTemplate {
  id: string;
  label: string;
  shortLabel: string;
  architecture: 'TimedRobot' | 'Command-Based';
  code: string;
}

export const CODE_TEMPLATES: CodeTemplate[] = [
  {
    id: 'timed-robot-20s',
    label: 'Örnek 1: 20sn Tank Drive + Kol (TimedRobot)',
    shortLabel: 'Örnek 1: TimedRobot (20sn)',
    architecture: 'TimedRobot',
    code: `package frc.robot;

import edu.wpi.first.wpilibj.TimedRobot;
import edu.wpi.first.wpilibj.Timer;
import edu.wpi.first.wpilibj.drive.DifferentialDrive;
import com.revrobotics.CANSparkMax;
import com.revrobotics.CANSparkLowLevel.MotorType;
import com.ctre.phoenix6.hardware.TalonFX;

public class Robot extends TimedRobot {
  private final CANSparkMax leftMotor = new CANSparkMax(1, MotorType.kBrushless);
  private final CANSparkMax rightMotor = new CANSparkMax(2, MotorType.kBrushless);
  private final DifferentialDrive drive = new DifferentialDrive(leftMotor, rightMotor);
  private final TalonFX elevatorMotor = new TalonFX(3);
  private final CANSparkMax armMotor = new CANSparkMax(4, MotorType.kBrushless);
  private final CANSparkMax intakeMotor = new CANSparkMax(5, MotorType.kBrushless);
  private final CANSparkMax shooterMotor = new CANSparkMax(6, MotorType.kBrushless);
  private final Timer m_timer = new Timer();

  @Override
  public void autonomousInit() {
    m_timer.reset();
    m_timer.start();
  }

  @Override
  public void autonomousPeriodic() {
    // 0.0s - 2.5s: İleri sürüş ve kolu kaldırma
    if (m_timer.get() < 2.5) {
      drive.tankDrive(0.60, 0.60);
      arm.setAngle(45);
    } else if (m_timer.get() < 4.0) {
      // 2.5s - 4.0s: Sağa dönüş ve asansör yükseltme
      drive.tankDrive(0.50, -0.50);
      elevatorMotor.set(0.75);
    } else if (m_timer.get() < 6.5) {
      // 4.0s - 6.5s: İleri yaklaşma ve kolu 85 dereceye çıkarma
      drive.tankDrive(0.55, 0.55);
      arm.setAngle(85);
    } else if (m_timer.get() < 8.0) {
      // 6.5s - 8.0s: Hedefe atış yapma
      drive.tankDrive(0.0, 0.0);
      shooterMotor.set(0.90);
      intake.run(0.80);
    } else if (m_timer.get() < 9.5) {
      // 8.0s - 9.5s: Sola dönüş ve mekanizmaları indirme
      drive.tankDrive(-0.45, 0.45);
      arm.setAngle(15);
      elevatorMotor.set(0.0);
    } else if (m_timer.get() < 12.5) {
      // 9.5s - 12.5s: Oyun parçası toplamak için ileri sürüş + intake
      drive.tankDrive(0.65, 0.65);
      intake.run(0.70);
      claw.open();
    } else if (m_timer.get() < 14.0) {
      // 12.5s - 14.0s: Kısa bekleme ve kıskacı kapatma
      claw.close();
      ledStrip.signalAutoStep();
    } else if (m_timer.get() < 17.0) {
      // 14.0s - 17.0s: Geri dönüş ve kolu atış pozisyonuna alma
      drive.tankDrive(-0.60, -0.60);
      arm.setAngle(75);
      elevatorMotor.set(0.60);
    } else if (m_timer.get() < 18.8) {
      // 17.0s - 18.8s: İkinci atış
      shooterMotor.set(0.95);
      intake.run(0.85);
    } else if (m_timer.get() < 20.0) {
      // 18.8s - 20.0s: Park ve sistemleri durdurma
      drive.tankDrive(0.0, 0.0);
      arm.setAngle(10);
      elevatorMotor.set(0.0);
    }
  }
}
`,
  },
  {
    id: 'command-based-auto',
    label: 'Örnek 2: Command-Based Otonom Görev',
    shortLabel: 'Örnek 2: Command-Based',
    architecture: 'Command-Based',
    code: `package frc.robot.commands;

import edu.wpi.first.wpilibj2.command.Command;
import edu.wpi.first.wpilibj2.command.Commands;
import edu.wpi.first.wpilibj2.command.InstantCommand;
import edu.wpi.first.wpilibj2.command.ParallelCommandGroup;
import edu.wpi.first.wpilibj2.command.RunCommand;
import edu.wpi.first.wpilibj2.command.SequentialCommandGroup;
import edu.wpi.first.wpilibj2.command.WaitCommand;
import edu.wpi.first.wpilibj.drive.DifferentialDrive;

public class AutoRoutine extends SequentialCommandGroup {
  public AutoRoutine(DifferentialDrive drive, ArmSubsystem arm, ElevatorSubsystem elevator, IntakeSubsystem intake) {
    addCommands(
      // 1. Başlangıç pozisyonu: Kolu ve asansörü paralel kaldır
      new ParallelCommandGroup(
        new InstantCommand(() -> arm.setAngle(75), arm),
        new RunCommand(() -> elevator.setHeight(0.80), elevator).withTimeout(1.8)
      ),

      // 2. İlk hedefe ilerle
      new RunCommand(() -> drive.arcadeDrive(0.70, 0.0), drive).withTimeout(2.4),

      // 3. Kısa bekleme ve atış
      new WaitCommand(0.8),
      new RunCommand(() -> intake.eject(0.90), intake).withTimeout(1.4),

      // 4. Sola dön ve mekanizmaları topla
      Commands.parallel(
        new RunCommand(() -> drive.arcadeDrive(0.0, -0.55), drive).withTimeout(1.3),
        new InstantCommand(() -> arm.setAngle(12), arm),
        new RunCommand(() -> elevator.setHeight(0.10), elevator).withTimeout(1.3)
      ),

      // 5. İleri sür ve yerden parça topla
      Commands.parallel(
        new RunCommand(() -> drive.tankDrive(0.65, 0.65), drive).withTimeout(2.8),
        new RunCommand(() -> intake.run(0.75), intake).withTimeout(2.8)
      ),

      // 6. 180 derece dönüş ve geri sürüş
      new RunCommand(() -> drive.tankDrive(0.55, -0.55), drive).withTimeout(1.6),
      new RunCommand(() -> drive.arcadeDrive(0.72, 0.08), drive).withTimeout(2.5),

      // 7. Atış pozisyonu ve final atış
      Commands.parallel(
        new InstantCommand(() -> arm.setAngle(80), arm),
        new RunCommand(() -> shooter.shoot(0.95), shooter).withTimeout(1.5)
      ),

      new WaitCommand(1.0)
    );
  }
}
`,
  },
];
