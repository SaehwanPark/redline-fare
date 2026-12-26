import GUI from 'lil-gui';
import {
  DRIVING_MODE_ORDER,
  VEHICLE_PRESET_ORDER,
  cloneVehiclePreset,
  parseVehiclePreset,
  type DrivingMode,
  type VehicleId,
  type VehiclePreset,
} from '../shared/presets';

export interface TuningPanelCallbacks {
  getPreset(): Readonly<VehiclePreset>;
  getDrivingMode(): DrivingMode;
  onApplyPreset(preset: VehiclePreset): void;
  onSelectPresetId(id: VehicleId): void;
  onSelectMode(mode: DrivingMode): void;
  onExportReplay(): string;
}

/**
 * Interactive lil-gui physics tuning panel with live parameter updates and
 * JSON preset export/import validated through `parseVehiclePreset`.
 */
export class TuningPanel {
  private readonly gui: GUI;
  private readonly callbacks: TuningPanelCallbacks;
  private working: VehiclePreset;
  private readonly state = {
    presetId: 'ff_compact' as VehicleId,
    drivingMode: 'Comfort' as DrivingMode,
  };
  private visible = false;

  constructor(callbacks: TuningPanelCallbacks) {
    this.callbacks = callbacks;
    this.working = cloneVehiclePreset(callbacks.getPreset());
    this.state.presetId = this.working.id;
    this.state.drivingMode = callbacks.getDrivingMode();

    this.gui = new GUI({ title: 'Physics Tuning (T)' });
    this.gui.domElement.style.top = '58px';
    this.gui.domElement.style.right = '16px';
    this.gui.hide();

    this.buildControls();
  }

  toggle(): boolean {
    this.visible = !this.visible;
    if (this.visible) {
      this.syncFromSource();
      this.gui.show();
    } else {
      this.gui.hide();
    }
    return this.visible;
  }

  syncFromSource(): void {
    this.working = cloneVehiclePreset(this.callbacks.getPreset());
    this.state.presetId = this.working.id;
    this.state.drivingMode = this.callbacks.getDrivingMode();
    for (const ctrl of this.gui.controllersRecursive()) {
      ctrl.updateDisplay();
    }
  }

  dispose(): void {
    this.gui.destroy();
  }

  private pushUpdate(): void {
    this.callbacks.onApplyPreset(cloneVehiclePreset(this.working));
  }

  private buildControls(): void {
    this.gui
      .add(this.state, 'presetId', [...VEHICLE_PRESET_ORDER])
      .name('Vehicle Preset')
      .onChange((id: VehicleId) => {
        this.callbacks.onSelectPresetId(id);
        this.syncFromSource();
      });

    this.gui
      .add(this.state, 'drivingMode', [...DRIVING_MODE_ORDER])
      .name('Driving Mode')
      .onChange((mode: DrivingMode) => {
        this.callbacks.onSelectMode(mode);
      });

    const tireFolder = this.gui.addFolder('Tire (Wide Slip Plateau)');
    tireFolder.add(this.working.tire, 'peakMu', 0.6, 1.8, 0.02).onChange(() => this.pushUpdate());
    tireFolder
      .add(this.working.tire, 'slipAnglePlateauStartRad', 0.05, 0.3, 0.01)
      .name('Plateau Start')
      .onChange(() => this.pushUpdate());
    tireFolder
      .add(this.working.tire, 'slipAnglePlateauEndRad', 0.12, 0.6, 0.01)
      .name('Plateau End')
      .onChange(() => this.pushUpdate());
    tireFolder
      .add(this.working.tire, 'slipAngleFloorFactor', 0.45, 0.98, 0.02)
      .name('Floor Factor')
      .onChange(() => this.pushUpdate());
    tireFolder
      .add(this.working.tire, 'frontGripBias', 0.8, 1.2, 0.01)
      .name('Front Bias')
      .onChange(() => this.pushUpdate());
    tireFolder
      .add(this.working.tire, 'loadSensitivity', 0.0, 0.08, 0.002)
      .name('Load Sens')
      .onChange(() => this.pushUpdate());

    const suspFolder = this.gui.addFolder('Suspension & Weight');
    suspFolder
      .add(this.working.suspension, 'springRateNm', 18000, 75000, 500)
      .name('Spring (N/m)')
      .onChange(() => this.pushUpdate());
    suspFolder
      .add(this.working.suspension, 'bumpDampingNsM', 1500, 9000, 100)
      .name('Bump Damp')
      .onChange(() => this.pushUpdate());
    suspFolder
      .add(this.working.suspension, 'reboundDampingNsM', 1500, 10000, 100)
      .name('Rebound Damp')
      .onChange(() => this.pushUpdate());
    suspFolder
      .add(this.working.suspension, 'antiRollFrontNm', 0, 16000, 200)
      .name('ARB Front')
      .onChange(() => this.pushUpdate());
    suspFolder
      .add(this.working.suspension, 'antiRollRearNm', 0, 16000, 200)
      .name('ARB Rear')
      .onChange(() => this.pushUpdate());
    suspFolder
      .add(this.working.suspension, 'visualExaggeration', 1.0, 1.8, 0.02)
      .name('Visual Roll/Pitch ×')
      .onChange(() => this.pushUpdate());

    const driveFolder = this.gui.addFolder('Drivetrain');
    driveFolder
      .add(this.working.drivetrain, 'frontTorqueSplit', 0.0, 1.0, 0.05)
      .name('Front Split')
      .onChange(() => this.pushUpdate());
    driveFolder
      .add(this.working.drivetrain, 'peakTorqueNm', 150, 700, 10)
      .name('Peak Torque')
      .onChange(() => this.pushUpdate());
    driveFolder
      .add(this.working.drivetrain, 'liftOffOversteerFactor', 0.0, 1.0, 0.05)
      .name('Lift-Off Oversteer')
      .onChange(() => this.pushUpdate());

    const assistFolder = this.gui.addFolder('Steering & Assists');
    assistFolder
      .add(this.working.assist, 'lowSpeedMaxSteerDeg', 20, 42, 1)
      .name('Low Speed Deg')
      .onChange(() => this.pushUpdate());
    assistFolder
      .add(this.working.assist, 'highSpeedMaxSteerDeg', 4, 14, 0.5)
      .name('High Speed Deg')
      .onChange(() => this.pushUpdate());
    assistFolder
      .add(this.working.assist, 'autoCountersteerGain', 0.0, 1.2, 0.05)
      .name('Countersteer')
      .onChange(() => this.pushUpdate());
    assistFolder
      .add(this.working.assist, 'maxDriftAngleDeg', 15, 60, 1)
      .name('Drift Cap Deg')
      .onChange(() => this.pushUpdate());
    assistFolder
      .add(this.working.assist, 'mouseSteerSensitivity', 0.4, 2.5, 0.05)
      .name('Mouse Sens')
      .onChange(() => this.pushUpdate());

    const actions = {
      exportPreset: () => {
        downloadJson(`${this.working.id}-preset.json`, JSON.stringify(this.working, null, 2));
      },
      importPreset: () => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json,application/json';
        input.onchange = async () => {
          const file = input.files?.[0];
          if (!file) return;
          try {
            const parsedJson: unknown = JSON.parse(await file.text());
            const validated = parseVehiclePreset(parsedJson);
            if (!validated) {
              console.warn('Rejected invalid vehicle preset JSON.');
              return;
            }
            this.working = cloneVehiclePreset(validated);
            this.callbacks.onApplyPreset(validated);
            this.syncFromSource();
          } catch {
            console.warn('Failed to parse preset JSON file.');
          }
        };
        input.click();
      },
      exportReplay: () => {
        downloadJson(`drive-lets-drive-replay-${Date.now()}.json`, this.callbacks.onExportReplay());
      },
    };

    const ioFolder = this.gui.addFolder('Preset & Replay IO');
    ioFolder.add(actions, 'exportPreset').name('Export Preset JSON');
    ioFolder.add(actions, 'importPreset').name('Import Preset JSON');
    ioFolder.add(actions, 'exportReplay').name('Download Replay JSON');

    tireFolder.close();
    suspFolder.close();
    driveFolder.close();
    assistFolder.close();
  }
}

function downloadJson(filename: string, contents: string): void {
  const blob = new Blob([contents], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
