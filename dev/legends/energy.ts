import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { legendPreset, legends } from '../../src/shared/circuit/legends';
import { drive, readTrack } from './run';
import { devices } from '../circuit/devices';

const model = legends.find((k) => k === process.argv[2]);
assert(model);
const root = process.argv[3] ?? 'artifacts/legends';
const spec = legendPreset(model),
  cfg = spec.track!.electric!;
assert(cfg);
const results = [];
const table: Record<string, number>[] = [];
for (const laps of [1, 5])
  for (const id of ['gp', 'north', 'south']) {
    const track = readTrack(id);
    const keys: string[] = [...devices];
    if (laps === 1 && id === 'north') keys.push('14729', '58313', '91009');
    for (const key of keys) {
      const base = root + (laps === 5 ? '/long/' : '/') + model + '-' + id + '-' + key;
      const r: Awaited<ReturnType<typeof drive>>['report'] = JSON.parse(
        readFileSync(base + '.json', 'utf8'),
      );
      const tape = new Float64Array(
        Uint8Array.from(gunzipSync(readFileSync(base + '.f64.gz'))).buffer,
      );
      const { device, seed, pace } = r;
      let maxPower = 0,
        maxRecovery = 0,
        maxEnergyError = 0,
        maxBrakeError = 0,
        peakRpm = 0;
      let low = cfg.initialKWh,
        high = low,
        last = low,
        full = 0,
        open = 0,
        brake = 0,
        switches = 0;
      let peakEngine = 0,
        peakFront = 0,
        peakCrank = 0,
        peakSystem = 0,
        turbine = 0,
        regeneration = 0,
        compressor = 0;
      let started = 0,
        peakOpening = 0;
      const episodes: { tick: number; ticks: number; peak: number }[] = [];
      let delivered = 0,
        recovered = 0,
        losses = 0;
      let distance = track.length - 600;
      const gates: {
        tick: number;
        energy: number;
        delivered: number;
        recovered: number;
        losses: number;
      }[] = [];
      let prior = 0,
        mark = 0;
      const { report } = await drive(
        {
          track,
          spec,
          seed,
          laps,
          device,
          pace,
          inspect(v, s) {
            const d = v.track!,
              e = d.electric!;
            if (model === 'idr') {
              assert(v.gear === 1 && d.cylinders === 0 && v.engineRpm === e.motorRpm);
              assert(e.motorKW >= 0 && e.motorKW <= 500);
              const shaft =
                (d.axleFrontNm + d.axleRearNm) /
                spec.drivetrain.finalDriveRatio /
                spec.drivetrain.drivetrainEfficiency;
              assert(Math.abs((shaft * e.motorRpm * Math.PI) / 30000 - e.motorKW) < 1e-8);
            }
            const h = d.hybrid;
            if (spec.track!.hybrid) {
              assert(h);
              const limits = spec.track!.hybrid;
              assert(h.outputKW <= spec.track!.powerKW && h.engineKW <= limits.engineKW);
              assert(h.frontKW <= limits.frontKW && h.crankKW <= limits.crankKW);
              assert(
                h.generatorKW * h.compressorKW === 0 && h.generatorKW <= limits.generatorKW + 1e-9,
              );
              assert(Math.abs(h.frontKW + h.crankKW + h.compressorKW - e.motorKW) < 1e-8);
              const axleKW =
                (e.motorRpm * Math.PI) /
                (30000 * limits.frontRatio * spec.drivetrain.drivetrainEfficiency);
              assert(Math.abs(d.axleRearNm * axleKW - h.engineKW - h.crankKW) < 1e-8);
              assert(Math.abs(d.axleFrontNm * axleKW - h.frontKW) < 1e-8);
              peakEngine = Math.max(peakEngine, h.engineKW);
              peakCrank = Math.max(peakCrank, h.crankKW);
              peakFront = Math.max(peakFront, h.frontKW);
              peakSystem = Math.max(peakSystem, h.outputKW);
              turbine += h.generatorKW / 432000;
              regeneration += e.regenKW / 432000;
              compressor += h.compressorKW / 432000;
            }
            assert(e.energyKWh >= 0 && e.energyKWh <= cfg.capacityKWh);
            assert(
              e.regenKW >= 0 && e.regenKW <= cfg.chargeKW + 1e-9 && e.regenKW * e.motorKW === 0,
            );
            assert(
              e.opening >= 0 &&
                e.opening <= 1 &&
                Math.abs(e.wingRad - 0.37 + 0.335 * e.opening) < 1e-10,
            );
            if (e.serviceN > 0.001) {
              brake++;
              assert.equal(e.opening, 0);
            }
            const expected =
              last +
              ((e.regenKW + (h?.generatorKW ?? 0)) * cfg.recovery - e.motorKW / cfg.efficiency) /
                432000;
            const balance = cfg.initialKWh + e.recoveredKWh - e.deliveredKWh - e.lossesKWh;
            maxEnergyError = Math.max(
              maxEnergyError,
              Math.abs(balance - e.energyKWh),
              Math.abs(expected - e.energyKWh),
            );
            maxBrakeError = Math.max(maxBrakeError, Math.abs(e.serviceN - e.regenN - e.frictionN));
            maxPower = Math.max(maxPower, e.motorKW);
            maxRecovery = Math.max(maxRecovery, e.regenKW);
            peakRpm = Math.max(peakRpm, e.motorRpm);
            low = Math.min(low, e.energyKWh);
            high = Math.max(high, e.energyKWh);
            last = e.energyKWh;
            delivered = e.deliveredKWh;
            recovered = e.recoveredKWh;
            losses = e.lossesKWh;
            full += Number(e.opening === 1);
            open += e.opening;
            if (!prior && e.opening > 0) {
              switches++;
              if (gates.length > 0 && seed !== 731) started = v.tick;
            }
            if (started) {
              peakOpening = Math.max(peakOpening, e.opening);
              if (!e.opening) {
                episodes.push({ tick: started, ticks: v.tick - started, peak: peakOpening });
                started = peakOpening = 0;
              }
            }
            prior = e.opening;
            if (distance > s + track.length / 2)
              gates.push({ tick: v.tick, energy: last, delivered, recovered, losses });
            distance = s;
            if (seed !== 731 && gates.length === 1 && s >= mark) {
              table.push({
                seed,
                s,
                tick: v.tick,
                energy: last,
                rpm: e.motorRpm,
                speed: v.speedKmh,
                driveKW: e.motorKW,
                regenKW: e.regenKW,
                frontNm: d.axleFrontNm,
                rearNm: d.axleRearNm,
                angle: e.wingRad,
                ...(h
                  ? {
                      engineKW: h.engineKW,
                      crankKW: h.crankKW,
                      frontKW: h.frontKW,
                      generatorKW: h.generatorKW,
                      compressorKW: h.compressorKW,
                      vent: h.ventRad,
                    }
                  : {}),
                drag: d.dragN,
                frontDown: d.frontDownN,
                rearDown: d.rearDownN,
              });
              mark += 1000;
            }
          },
        },
        tape,
      );
      assert.deepEqual(report, r);
      assert.equal(gates.length, laps + 1);
      assert(maxEnergyError < 1e-7 && maxBrakeError < 1e-7);
      assert(maxPower > 0 && maxRecovery > 0 && brake > 0 && full > 0);
      const first = gates[0]!,
        end = gates.at(-1)!;
      const flying = {
        delivered: end.delivered - first.delivered,
        recovered: end.recovered - first.recovered,
        losses: end.losses - first.losses,
        net: first.energy - end.energy,
      };
      const row = {
        id,
        device,
        seed,
        laps,
        ticks: r.ticks,
        hash: r.input,
        maxPower,
        ...(spec.track!.hybrid
          ? { peakSystem, peakEngine, peakFront, peakCrank, turbine, regeneration, compressor }
          : {}),
        maxRecovery,
        peakRpm,
        maxEnergyError,
        maxBrakeError,
        low,
        high,
        last,
        delivered,
        recovered,
        losses,
        full,
        open,
        switches,
        episodes,
        brake,
        gates,
        flying,
      };
      results.push(row);
      console.log(id, key, laps, maxPower, maxRecovery, low, last, maxEnergyError);
    }
  }
writeFileSync(
  root + '/' + model + '-energy.json',
  JSON.stringify({ results, table }, null, 2) + '\n',
);
