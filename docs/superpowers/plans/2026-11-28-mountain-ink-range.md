# Mountain Ink Range Implementation Plan

**Goal:** Match the reference's staggered mountains with varied heights while retaining GPU/SVG occlusion and single-mountain mode.
**Architecture:** A pure scene assembler creates each mountain and merges world-space buffers. Existing render passes and SVG worker consume the combined data.
**Tech Stack:** JavaScript, Belfast WASM, WebGPU, lil-gui, node:test.
**Spec:** docs/superpowers/specs/2026-11-28-mountain-ink-range-design.md

## Constraints
- Keep heightThreshold 0.16, footBand 0.026, foot y = threshold + dotOffset.
- User follow-up: noiseFrequency default 2.4 in both modes.
- Preserve A5 SVG and fixed-resolution PNG export; no Belfast dependency edits.
- Independent mountain UVs/seeds and inverse-scaled normals; retain raw world heights.
- Bound scene dot counts; lower mesh resolution for multi-mountain scenes.
- Keep unrelated experiments changes out of this task; commit together with SVG margin and camera changes as subsequently requested.

## Tasks
- [x] `src/mountain-scene.js`, `test/mountain-scene.test.js`: deterministic layout, distinct heights, combined world buffers, single-mode equivalence, correct indices/normals, optional mesh/foot rebuilds and density limits. Test before implementation.
- [x] `src/main.js`: replace single geometry creation with scene assembler; rebuild shared mesh/dots, retain CPU data for SVG, switch camera for group/single modes and report mountain count.
- [x] `src/controls.js`, `index.html`: group mode/count/spacing/height variation controls; update labels.
- [x] Validate cross-mountain occlusion, run app tests/build, inspect actual browser render and tune layout/camera to reference. Check mode/reset, SVG preview/download and PNG. Save range samples and document controls.

## Review focus
Mesh indices after concatenation; normals under nonuniform xz scale; footprint raw heights; stale scene data after controls; GPU/SVG occlusion across mountains; near/edge clipping and runaway density.

## Verification
- 42 tests passed, including 7 scene tests and 3 cross-mountain occlusion tests; production build passed.
- Actual Chrome WebGPU checks: group/single switching, count/spacing/height variation, current defaults including noise 2.4, deterministic reset, A5 preview/download equality, cutoff, mobile ratio, full-resolution PNG.
- Review found a mixed-geometry recovery issue after a density-limit rejection. Fixed by forcing a complete rebuild after failure, and resetting the camera only when the new composition loads successfully. Browser reproduction now rejects the incompatible partial rebuild and recovers when density is lowered. Follow-up review found no outstanding issue.
- Saved group PNG, paper/UI screenshots and `plot-range-a5.svg`: 12,338 visible dot centres, 21,867 circles. Preview/download match.
