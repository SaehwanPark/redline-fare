import type { VehicleSnapshot } from '../../src/shared/types';
import type { TrackPosition, Track } from '../../src/shared/circuit/track';

export class TrackTelemetry {
  private cx = Infinity;
  private cz = Infinity;
  private transitions = 0;
  private missing = 0;
  private longestAir = 0;
  private airborne = 0;
  private readonly sections;
  private section = 0;
  constructor(track: Track) {
    this.sections = track.landmarks.map(([name, i]) => ({
      name,
      from: track.points[i]!.s,
      ticks: 0,
      peak: 0,
      low: Infinity,
      minLoad: Infinity,
      maxLoad: 0,
      allContact: 0,
      worstTilt: 1,
      vertical: 0,
      angular: 0,
      concrete: 0,
    }));
  }
  sample(v: Readonly<VehicleSnapshot>, loc: TrackPosition) {
    if (this.cx !== v.currentChunkCx || this.cz !== v.currentChunkCz) {
      this.cx = v.currentChunkCx;
      this.cz = v.currentChunkCz;
      this.transitions++;
    }
    if (!v.activeStaticColliders || v.activeChunkCount > 9) this.missing++;
    if (loc.s < this.sections[this.section]!.from) this.section = 0;
    while (
      this.section + 1 < this.sections.length &&
      loc.s >= this.sections[this.section + 1]!.from
    )
      this.section++;
    const row = this.sections[this.section]!;
    row.ticks++;
    row.low = Math.min(row.low, v.speedKmh);
    row.peak = Math.max(row.peak, v.speedKmh);
    row.worstTilt = Math.min(row.worstTilt, v.uprightDot);
    row.vertical = Math.max(row.vertical, Math.abs(v.linearVelocity.y));
    row.angular = Math.max(row.angular, Math.hypot(v.angularVelocity.x, v.angularVelocity.z));
    if (v.dominantSurface === 'concrete') row.concrete++;
    if (v.groundedWheels === 4) row.allContact++;
    for (let i = 0; i < 4; i++) {
      const wheel = v.wheels[i]!;
      const load = wheel.grounded ? wheel.normalLoadN : 0;
      row.minLoad = Math.min(row.minLoad, load);
      row.maxLoad = Math.max(row.maxLoad, load);
    }
    this.airborne = v.groundedWheels ? 0 : this.airborne + 1;
    this.longestAir = Math.max(this.longestAir, this.airborne);
  }
  result() {
    return {
      sections: this.sections,
      transitions: this.transitions,
      missing: this.missing,
      longestAir: this.longestAir,
    };
  }
}
