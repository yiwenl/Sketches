# River single mountain / Belfast

Approved in conversation: create a single mountain under `experiments2`, using the new Belfast, matching the user's `2023.7.7-10.27.58.jpg` as the visual reference.

## Approach
Use River's sine-envelope height field plus seeded noise. Mesh and ink dots share the same unoffset height. Lines run along x at fixed z; line and point gaps vary. Draw textured mountain first, then ink dots using shared depth. Discard height <= heightThreshold in both layers, and add the dot y offset only after evaluating height. Finish with a warm paper background, quiet shading, irregular dark brown ink dots, and large portrait margins.

Alternatives discussed: pure Canvas 2D, and geometry with surface curves. User supplied the River sampling/two-layer approach and chose new Belfast. Use `@belfast/wasm` from the current local Belfast package, not the legacy dist symlink.

## Scope
- App: `experiments2/apps/mountainInk`.
- Adjustable height threshold, line gap min/max, point gap min/max, dot y offset. Seeded randomness remains stable during parameter changes.
- Small additional controls for shape, ink size, and view reset help match the reference.
- Single mountain, static artwork with optional orbit inspection, PNG export, default portrait composition.
- Reuse a River ink texture with attribution in the app README.
- Preserve prior work and do not change River or shared Belfast source.
- No Git commit/push or gallery integration requested.

## Validation
Meaningful sampling tests, app production build, real browser WebGPU render, slider changes (including empty threshold), screenshot comparison to the supplied image, fresh review.

## Follow-up: footprint ink, z jitter, inverted wash
User requested these three updates directly. Extend the existing render path:
- Add a seeded, scattered point cloud over the xz domain. Render centers on y = dotOffset; retain only raw height > 0 and abs(raw height - heightThreshold) <= footBand. Keeping a bounded band (rather than all lower heights) avoids a rectangular field of dots around the mountain. Use the existing depth buffer.
- Add independently seeded per-dot z jitter, recomputing unoffset height at the displaced xz coordinate. Default amplitude 0.003; zero restores the previous sampling.
- Add an invert color toggle for the sampled ink wash only, using 1 - ink before applying wash strength.
Expose footprint visibility, band width and sample spacing. Default footBand 0.002, footSpacing 0.02. No Belfast changes or new dependencies.


## Follow-up: hidden wash with retained occlusion
User requested a toggle that hides the mountain wash while retaining occlusion of rear ink dots. Add a top-level `hideBaseInk` toggle, default false, replacing the old visibility switch that removed the mesh draw entirely. Always draw the mountain and preserve the existing height cutoff and depth writes. Current Belfast WASM has no canvas color-write mask; its depthOnly target is incompatible with canvas depth. The app-only implementation shares `paperColor(pixelXY)` between background and hidden mountain, including white outside the paper boundary. This produces the dots-only appearance without alpha blending/sorting. Validation compares raw canvas ink pixel masks before/after hiding and checks pure-paper equality, threshold changes, geometry rebuilds, resize and export.
