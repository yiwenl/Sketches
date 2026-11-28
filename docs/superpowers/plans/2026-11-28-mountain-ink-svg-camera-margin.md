# Mountain Ink SVG margin and interactive camera

**Goal:** Leave physical plotting margins and let the camera move while viewing the actual SVG, following mountain_fold interaction.
**Reference:** `/Users/yi-wenlin/Development/belfast/experiments/mountain_fold`; 10 mm default margin, printable-area aspect, drag to rotate, Shift-drag/middle-drag to pan, wheel to zoom.

- [x] Exporter: `paper.margin = 10`, NDC and radius map into the inner width/height, omit circles whose stroke crosses the margin. Validate nonnegative finite margins and positive inner area; retain explicit zero-margin fixtures and add boundary tests.
- [x] UI/integration: editable margin, snapshot at inner aspect, orbital input on stable paper parent in both modes, camera updates every frame. Reset recreates orbital state to restore pan centre.
- [x] Controller: single worker, throttled latest-camera snapshots while dragging, intermediate results only for current settings revision, exact requested download snapshots, cleanup/error handling. State-machine regression tests.
- [x] Browser verification: continuous drag shows updated SVG before release; pan/zoom/reset; margin/default/zero/custom/invalid settings; download matches settled preview; GPU/PNG and single/range switching; update sample/docs.

Keep unrelated pending changes, default mountain parameters and plotting occlusion. No Belfast source edits; commit together with the mountain range as subsequently requested.

Validation: 54 tests pass; production build and `git diff --check` pass. Chrome verified live dragging, pan/zoom/reset, exact preview/download agreement, 0/10/custom margins, invalid-margin recovery, mobile page ratio and 2160 × 3840 PNG export. Saved A5 SVG has 20,230 circles, all strokes within the 10 mm margin. Controller regression confirms a failed older camera frame cannot drop the final newer pose.
