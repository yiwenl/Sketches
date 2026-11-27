# Mountain Ink plotting SVG

User requested an SVG containing only visible ink dots, represented with concentric circles according to dot size. Larger dots get more rings. Rear mountain dots must be omitted. Default sheet is A5; an SVG preview toggle switches the displayed aspect ratio to the SVG ratio.

## Decisions
- A5 portrait: width 148 mm, height 210 mm; editable dimensions. Default ring spacing 0.1 mm and stroke width 0.1 mm, also editable.
- Use the current camera pose, with the export sheet aspect ratio. Share one generated SVG between preview and download. Preview has white paper, no mountain fill or bitmap.
- Retain CPU mesh and dot data already used for WebGPU. Project the same clipped mesh triangles and evaluate depth at dot centres with perspective-correct threshold interpolation. A projected spatial index avoids comparing every dot with every triangle.
- Surface dots and foot dots follow their existing visibility toggles, raw-height masks and y offsets. Hidden base ink does not disable occlusion.
- Each visible centre generates full circular rings with size derived from its billboard radius. Ring count is ceil(radius / ringSpacing); radii are evenly nested down to radius/count. This deliberately uses complete circles rather than partial outlines from irregular GPU ink sprites.
- Remove occluded and off-sheet dots from exported geometry, rather than covering them with white fills or SVG masks. SVG uses mm width/height, a matching viewBox, fill none and black strokes.
- Run SVG generation in a worker. Debounce settings updates; discard obsolete results. Preview uses the sheet ratio and freezes orbit interaction; turn preview off to adjust the view. Returning to WebGPU restores its 9:16 ratio.
- Keep PNG export behavior. No new dependencies, Belfast changes, commits or publishing.

## Validation
Synthetic projection/depth tests, front/back and clipped-mesh fixtures, ring-count scaling, physical size, deterministic SVG and empty output. Browser checks for A5 ratio, actual circles-only preview/download equality, regenerated settings, view reset, preview exit, SVG hidden-dot counts, PNG export and production build. Limit extreme circle counts with a clear error.
