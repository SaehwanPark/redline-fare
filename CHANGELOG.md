# Changelog

All notable changes to **Philly Fare** (`redline-fare`) are documented in this file.
Versioning follows `a.b.c`: `c++` per completed vertical slice, `b++` (`c=0`) for user-facing behavior milestones, `a++` for major releases.

## [0.2.0] - 2026-12-19

### Added (Phase 1 — Whitebox Driving Prototype & Headless MCP)

- 4-wheel raycast vehicle physics rig on single-threaded Rapier WASM (`120Hz` fixed timestep) with spring-damper suspension, anti-roll bars, load transfer, Wide Slip Plateau tire grip curves, combined slip circle, and anti-flip roll/pitch damping.
- Pure drivetrain and durability model: `FF`, `FR`, `AWD`, and `RR` presets with distinct weight/torque-split/lift-off characteristics, `Comfort` / `Sport` / `Drift` driving modes (ABS/TCS/stability assist scaling), and 100% performance durability policy publishing impulse events.
- Single-source-of-truth surface definitions (`asphalt` 1.0, `cobblestone` 0.78 + rumble, `trolley_rail` 0.55) shared across physics, audio, HUD, and whitebox track renderer.
- Pure input-assist pipeline supporting keyboard-only speed-sensitive steering (~35° low speed → ~6.5° high speed) + auto countersteer + drift angle cap, ETS2-style nonlinear mouse steering (with Pointer Lock auto-pause/recovery), mouse freelook with return-to-center, and Gamepad API.
- Velocity-aligned chase camera with speed-linked FOV (`55° → 68°`), surface micro-shake, visual pitch/roll exaggeration (`1.3×–1.5×`) strictly isolated to the render snapshot, and a ring-buffered skid-mark pool.
- Procedural zero-asset Web Audio synthesizer: 4-layer RPM engine crossfade with throttle lowpass filter, 2-stage tire friction (`Scrubbing` 75–95% grip → `Skid` >95% grip), surface rumble/rail hum, collision thuds, voice cap (`≤16`), and safe user-gesture resume.
- Whitebox test track (`src/data/whitebox-track.ts`) with straight acceleration pad, sweeping corners, slalom markers, 3 surface pads, curb bumpers, perimeter barriers, and destructible cones.
- Interactive `lil-gui` live tuning panel (`import.meta.env.DEV` / toggleable) with preset selector, driving mode, physics/assist/visual-exaggeration sliders, and JSON preset import/export.
- Minimal decoupled Preact DOM HUD (speed, gear, RPM bar, drivetrain/mode, surface tag, G-force dot, slip/ABS/TCS badges, input mode selector, pause/Pointer Lock recovery overlay, FPS/draw-call/memory/DRS debug overlay).
- Dev-only deterministic `stdio` MCP server (`dev/mcp/server.ts`) exposing `reset`, `step`, `get_snapshot`, `get_events`, `load_preset`, and `capture_replay`, plus automated AI playtest sweep runner (`dev/headless/playtest.ts`).

## [0.1.0] - 2026-12-19

### Added (Phase 0 — Engine Scaffold & Auto-Deploy)

- Vite + TypeScript (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) + Three.js (`WebGPURenderer` + WebGL2 fallback) + single-threaded `@dimforge/rapier3d-compat` + Preact DOM HUD scaffold.
- `120Hz` fixed-timestep accumulator with render interpolation, zero-allocation ring buffer/event bus utilities, and headless Node.js simulation core boundary (`src/core/`) with smoke runner (`dev/headless/smoke.ts`).
- `LICENSE` (MIT), `assets-manifest.json`, `ASSETS_LICENSE.md` generator (`scripts/generate-licenses.mjs`), module-boundary/bundle-isolation checker (`scripts/check-boundaries.mjs`), ESLint, Prettier, Vitest, and GitHub Actions GitHub Pages workflow (`.github/workflows/deploy-pages.yml`).
