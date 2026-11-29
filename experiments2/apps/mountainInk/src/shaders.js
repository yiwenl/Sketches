// Mountain mesh and surface dots share the pre-offset height predicate.
const shared = /* wgsl */ `
struct Scene {
  viewProj: mat4x4<f32>,
  right: vec4<f32>,
  up: vec4<f32>,
  settings: vec4<f32>, // threshold, y offset, ink radius, ink wash strength
  paper: vec4<f32>, // render width, height, seed, srgb target flag
  effects: vec4<f32>, // footprint height band, invert wash, hide base ink, padding
  fog: vec4<f32>, // effective density, starting view depth, padding, padding
}
@group(0) @binding(0) var<uniform> scene: Scene;
fn keepHeight(h: f32) -> bool { return h > scene.settings.x; }
fn keepFootHeight(h: f32) -> bool {
  return h > 0.0 && scene.effects.x > 0.0 && abs(h - scene.settings.x) <= scene.effects.x;
}
fn hash(p: vec2<f32>) -> f32 {
  return fract(sin(dot(p, vec2<f32>(127.1, 311.7))) * 43758.5453);
}
fn noise(p: vec2<f32>) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2<f32>(1, 0)), u.x),
    mix(hash(i + vec2<f32>(0, 1)), hash(i + vec2<f32>(1, 1)), u.x), u.y);
}
fn fbm(p: vec2<f32>) -> f32 {
  return noise(p)*0.54 + noise(p*2.03+5.7)*0.27 + noise(p*4.09+13.1)*0.13 + noise(p*8.1)*0.06;
}
fn outputColor(c: vec3<f32>) -> vec4<f32> {
  return vec4<f32>(select(c, pow(max(c, vec3<f32>(0)), vec3<f32>(2.2)), scene.paper.w > 0.5), 1);
}
// Screen-space coordinates keep the invisible occluder identical to the paper,
// including grain, resize/export resolution and the white outside its edges.
fn paperColor(pixel: vec2<f32>) -> vec3<f32> {
  let uv = pixel / scene.paper.xy;
  let p = uv * vec2<f32>(2160, 3840);
  let edgeX = (noise(vec2<f32>(p.y*.15, 7))-.5)*.0015 + (noise(vec2<f32>(p.y*.021, 3))-.5)*.002;
  let edgeY = (noise(vec2<f32>(p.x*.16, 11))-.5)*.0008 + (noise(vec2<f32>(p.x*.023, 9))-.5)*.0012;
  if (uv.x < .048+edgeX || uv.x > .952+edgeX || uv.y < .027+edgeY || uv.y > .973+edgeY) { return vec3<f32>(1); }
  let mottling = (fbm(p*.024)-.5)*.027 + (fbm(p*.1)-.5)*.018;
  let fibers = (noise(p*vec2<f32>(.4,.13))-.5)*.012;
  let grain = (hash(p)-.5)*.009;
  return vec3<f32>(.894, .894, .862) + mottling + fibers + grain;
}
fn fogColor(color: vec3<f32>, depth: f32, pixel: vec2<f32>) -> vec3<f32> {
  if (scene.fog.x <= 0.0 || depth <= scene.fog.y) { return color; }
  let distance = max(depth - scene.fog.y, 0.0) * scene.fog.x;
  let amount = 1.0 - exp(-distance * distance);
  return mix(color, paperColor(pixel), amount);
}
`;

export const paperShader =
  shared +
  /* wgsl */ `
@vertex fn vs_main(@location(0) pos: vec2<f32>) -> @builtin(position) vec4<f32> {
  return vec4<f32>(pos, 0.99999, 1);
}
@fragment fn fs_main(@builtin(position) position: vec4<f32>) -> @location(0) vec4<f32> {
  return outputColor(paperColor(position.xy));
}
`;

export const mountainShader =
  shared +
  /* wgsl */ `
struct Out {
  @builtin(position) position: vec4<f32>,
  @location(0) uv: vec2<f32>,
  @location(1) normal: vec3<f32>,
  @location(2) height: f32,
  @location(3) ink: f32,
  @location(4) viewDepth: f32,
}
@vertex fn vs_main(@location(0) pos: vec3<f32>, @location(1) uv: vec2<f32>, @location(2) normalInk: vec4<f32>) -> Out {
  let clip = scene.viewProj*vec4<f32>(pos, 1);
  // The perspective camera's clip w is linear view depth, unlike clip z/w.
  return Out(clip, uv, normalInk.xyz, pos.y, normalInk.w, clip.w);
}
@fragment fn fs_main(input: Out) -> @location(0) vec4<f32> {
  let ink = select(input.ink, 1.0-input.ink, scene.effects.y > 0.5);
  if (!keepHeight(input.height)) { discard; }
  // Belfast's canvas path has no color-write mask. Paint the exact background
  // while still writing mountain depth, without transparent blending/sorting.
  if (scene.effects.z > 0.5) { return outputColor(paperColor(input.position.xy)); }
  let n = normalize(input.normal);
  let shade = 1.0 - max(dot(n, normalize(vec3<f32>(-.7, 1, 1.1))), 0.0);
  let fibers = (fbm(input.uv*vec2<f32>(280, 16))-.5)*.018;
  let wash = (1.0-ink)*scene.settings.w;
  let grain = (hash(input.position.xy)-.5)*.008;
  let color = vec3<f32>(.987, .984, .954) - wash - shade*.035 + fibers + grain;
  return outputColor(fogColor(color, input.viewDepth, input.position.xy));
}
`;

function createInkShader(foot = false) {
  return (
    shared +
    /* wgsl */ `
struct Out {
  @builtin(position) position: vec4<f32>,
  @location(0) uv: vec2<f32>,
  @location(1) params: vec4<f32>,
  @location(2) @interpolate(flat) height: f32,
  @location(3) viewDepth: f32,
}
@vertex fn vs_main(@location(0) corner: vec2<f32>, @location(1) point: vec4<f32>, @location(2) params: vec4<f32>) -> Out {
  var center = point.xyz;
  ${foot ? "center.y = scene.settings.x + scene.settings.y;" : "center.y += scene.settings.y;"}
  let radius = point.w * scene.settings.z;
  let position = center + (scene.right.xyz*corner.x + scene.up.xyz*corner.y)*radius;
  let clip = scene.viewProj*vec4<f32>(position, 1);
  return Out(clip, corner, params, point.y, clip.w);
}
@fragment fn fs_main(input: Out) -> @location(0) vec4<f32> {
  if (${foot ? "!keepFootHeight(input.height)" : "!keepHeight(input.height)"}) { discard; }
  let angle = input.params.y;
  let c = cos(angle); let s = sin(angle);
  let uv = vec2<f32>(c*input.uv.x - s*input.uv.y, s*input.uv.x + c*input.uv.y) * vec2<f32>(1, input.params.z);
  let a = atan2(uv.y, uv.x);
  let rim = .79 + sin(a*5.0 + input.params.w*19.0)*.09 + sin(a*9.0+input.params.w*7.0)*.05;
  if (length(uv) > rim) { discard; }
  let grain = (noise(uv*13.0 + input.params.w*30.0)-.5)*.065;
  let ink = mix(vec3<f32>(.22,.175,.158), vec3<f32>(.37,.31,.28), input.params.x) + grain;
  return outputColor(fogColor(ink, input.viewDepth, input.position.xy));
}
`
  );
}

export const dotsShader = createInkShader();
export const footDotsShader = createInkShader(true);
