# Mountain Ink Update Implementation Plan

**Goal:** Add footprint ink, small z jitter, and ink-wash inversion to the existing single mountain.
**Architecture:** Extend the deterministic CPU sampling; add a depth-tested flat dot draw with a shader height band. Pass wash inversion as a uniform.
**Tech Stack:** Existing JavaScript, Belfast WASM, WGSL, lil-gui and node:test.
**Spec:** docs/superpowers/specs/2026-11-27-mountain-ink-design.md (follow-up section).

## Constraints and review focus
User has authorized these updates. Preserve shared raw-height clipping, seed stability, export and existing controls. No changes to Belfast. Footprint samples must not become a full rectangular ground field; z jitter must follow the displaced surface height; inversion must affect only the wash.

- [x] Extend src/mountain.js and test/mountain.test.js with dotZJitter (default 0 at module level) and createFootDots(shape,{footSpacing}). Test bounds, deterministic independent RNG, height reevaluation and bounded density before implementation.
- [x] Update src/main.js, src/shaders.js and src/controls.js: defaults jitter 0.003, foot band 0.006, foot spacing 0.02; new draw/resources/rebuild/cleanup; visibility, width, density, jitter and invert controls. Threshold and invert changes stay uniform-only.
- [x] Run tests/build, verify actual WebGPU controls/empty clipping/invert isolation/export, inspect screenshot; update README and saved artwork.


## Results
- Sampling TDD: five new tests failed before implementation; complete app suite 21/21 passes.
- Browser test first failed on the absent jitter control, then passed after integration.
- Production build passes. Chrome WebGPU reports no page/console errors.
- Browser checks cover foot ring visibility, zero band, density, z jitter/reset, footprint-only ring, high threshold/offset clipping, raised threshold, wash inversion isolation and PNG export/restoration.
- Independent code review found no actionable correctness issues.
- Foot spacing tuned from 0.01 to 0.02 after image inspection so the default ring retains visible dot separation (10,000 candidates).
- Refreshed screenshot.png and 2160 × 3840 artwork.png in the app folder.
