# Mountain Ink Implementation Plan

> **For agentic workers:** Use continuous execution of the user-approved design; parallelize the pure sampling module and read-only Belfast API investigation. Checkboxes track completed deliverables.

**Goal:** A working adjustable Belfast single-mountain artwork matching the supplied reference.
**Architecture:** CPU River-style height field creates mesh and seeded x/z dot samples. New Belfast renders mesh, ink billboards, and paper using shared height clipping and depth.
**Tech Stack:** JavaScript, Vite, @belfast/wasm, WGSL, lil-gui, node:test.
**Spec:** `docs/superpowers/specs/2026-11-27-mountain-ink-design.md`

## Global Constraints
Create `experiments2/apps/mountainInk`. Use current `@belfast/wasm`. Shared pre-offset height threshold, irregular x/z intervals. Preserve user's files. No commit or publication.

## Review Focus
- Threshold zero must remove the base plane; high threshold may validly produce an empty mountain.
- Offset must never resurrect discarded dots.
- Gap changes must not hang or allocate unlimited points.
- Mesh/dot depth and texture must work in real WebGPU.
- Resize, reset, and PNG export retain the portrait artwork.

## Tasks
- [x] 1. `src/mountain.js`, `test/mountain.test.js`: implement deterministic `heightAt`, `createMountainMesh`, and `createInkDots`; test bounds, irregular spacing, seed stability, finite output and bad spacing before implementation. Mesh data packs x,y,z,u,v,nx,ny,nz; dot instances pack x,h,z,size,shade,angle,aspect,seed. Return indices and counts. Filtering is performed by the same WGSL fragment helper in both draw layers.
- [x] 2. `package.json`, `index.html`, `vite.config.js`, `src/main.js`, `src/shaders.js`, `src/style.css`, `public/ink.jpg`: integrate current Belfast device, camera, mesh, instances, shared clip, paper and UI controls. Build the app.
- [x] 3. Compare real browser screenshot to reference, adjust composition and materials, verify controls and export, save `screenshot.png` and README with start command and parameters. Review and resolve material issues.

## Execution notes
User explicitly requested implementation after the design discussion; continue without another design approval round. New app files are isolated from existing experiments in the requested checkout. Keep shared package edits limited to dependency registration if needed.


## Validation results
- `npm test`: 16/16 pass (height, mesh, row/point sampling, bounded density, CPU ink-map sampling).
- `npm run build`: pass; production bundle includes the current Belfast WASM.
- Chrome WebGPU production preview: no console/page errors; validated shared threshold at zero and above mountain height, offset exclusion, line/point spacing, layer toggles, deterministic settings/view reset, orbit, PNG export and restored display.
- Default 6,579 samples; sparse-line setting 1,910 and sparse-point setting 1,771.
- Export verified as nonempty RGB PNG, 2160 × 3840; `artwork.png` and `screenshot.png` saved in the app folder.
- Mobile viewport 390 px: page width 390 px, canvas 362 × 644, no horizontal overflow.
- Independent source review found no actionable core functionality issues. `git diff --check` passed.
- Belfast currently restricts combined uniform/image resources to its shadow layout. The River ink bitmap is bilinearly baked into mesh vertex data, avoiding an unnecessary shadow pass or Belfast source changes.
