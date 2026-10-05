import {
  MercatorCoordinate,
  type CustomLayerInterface,
  type CustomRenderMethodInput,
  type Map as MlMap,
} from 'maplibre-gl';
import type { LngLat } from '@/lib/geo';

/**
 * The floor's plan drawing, as a textured quad at the floor's REAL altitude.
 *
 * WHY THIS EXISTS AT ALL. MapLibre drapes every raster on the ground plane;
 * there is no altitude on an image source. That single limitation is what used
 * to split the floor view in two — a flat "Plan" with the drawing on the grass
 * next to the tower, and a "Section" with the unit plates at their true height
 * and no drawing under them. Neither was the thing a buyer wants, which is
 * their own floor, drawn, at the height it is really at. A custom layer is the
 * only way MapLibre offers to draw at altitude, so this is one — MapLibre's own
 * `CustomLayerInterface`, its own GL context, ~40 lines of GLSL, no dependency.
 *
 * HOW IT IS POSITIONED. The four corners are exactly the four the unit polygons
 * are projected through — `floorToLngLat(project, building, floor, …)` at the
 * plan's own pixel corners — so the raster and the polygons cannot drift apart:
 * they are the same transform, not two transforms kept in step. Altitude is
 * `levelAltitude(building, floor.level)`, converted to mercator z with
 * `meterInMercatorCoordinateUnits()` taken once at the quad's centre, so the
 * quad stays exactly planar instead of bending by a nanometre per corner.
 *
 * THE PRECISION TRAP (this is the one that will bite whoever edits this next).
 * `defaultProjectionData.mainMatrix` maps mercator 0..1 to clip space, so its
 * scale terms are ~3e5 at this zoom. A uniform is float32. Uploading that
 * matrix raw and feeding it absolute mercator coordinates (~0.72) loses about
 * 14 PIXELS — the huge scale term and the huge translation term have to cancel,
 * and float32 cannot hold either to the precision the cancellation needs. So:
 * the vertices are stored LOCAL to the quad's centre (values ~1e-6), and the
 * centre's translation is folded into the matrix in JS doubles BEFORE the
 * upload. MapLibre hands the matrix over as a Float64Array precisely so this is
 * possible. Never pass raw mercator coordinates through this uniform.
 *
 * DEPTH AND BLEND. `renderingMode: '3d'` makes MapLibre give us the same depth
 * mode it gives `fill-extrusion`: LEQUAL, read AND write, in the shared 3D
 * depth range. The quad WRITES depth on purpose — it is a floor slab, and the
 * tower mass below it must be hidden by it while a neighbouring tower in front
 * must hide it. That is not the trap recorded in ProjectMap: a translucent
 * SHELL writing depth is a hole you look through into nothing, whereas here
 * everything the quad occludes is meant to be occluded. Fully transparent
 * texels are `discard`ed rather than blended, so a plan with a cut-out margin
 * does not stamp an invisible depth rectangle over the tower. Colour is emitted
 * PREMULTIPLIED, because MapLibre leaves the blend func at
 * `(ONE, ONE_MINUS_SRC_ALPHA)` for custom layers.
 */

export const ELEVATED_PLAN_LAYER_ID = 'floorplan-3d';

/** Top-left, top-right, bottom-right, bottom-left of the plan's pixel box. */
export type PlanCorners = [LngLat, LngLat, LngLat, LngLat];

export interface ElevatedPlanConfig {
  imageUrl: string;
  corners: PlanCorners;
  /** Metres above the site's ground plane. */
  altitude: number;
  opacity?: number;
}

export interface ElevatedPlanOptions {
  /** Insert below this layer when it exists — keeps the plan under the plates. */
  beforeId?: string;
  /**
   * Called once with `false` if the plan cannot be drawn at altitude (no GL
   * program, no texture, image blocked). The caller is expected to fall back to
   * a ground-level overlay rather than show nothing.
   */
  onFail?: () => void;
}

export interface ElevatedPlanHandle {
  update(config: ElevatedPlanConfig): void;
  /** Idempotent. Removing the layer is what frees the GL resources. */
  remove(): void;
}

const VERTEX_SRC = `
uniform mat4 u_matrix;
attribute vec3 a_pos;
attribute vec2 a_uv;
varying vec2 v_uv;
void main() {
  v_uv = a_uv;
  gl_Position = u_matrix * vec4(a_pos, 1.0);
}`;

const FRAGMENT_SRC = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D u_image;
uniform float u_opacity;
uniform float u_contrast;
varying vec2 v_uv;
void main() {
  vec4 texel = texture2D(u_image, v_uv);
  float a = texel.a * u_opacity;
  // A transparent margin must not write depth: it would punch an invisible
  // hole through the tower behind it.
  if (a < 0.02) discard;
  vec3 rgb = clamp((texel.rgb - 0.5) * u_contrast + 0.5, 0.0, 1.0);
  gl_FragColor = vec4(rgb * a, a);
}`;

/** A plan is line art; a touch of contrast keeps walls crisp over a graded basemap. */
const CONTRAST = 1.12;
const DEFAULT_OPACITY = 0.97;
const FADE_MS = 420;
/** An image that never resolves must still hand the caller its fallback. */
const LOAD_TIMEOUT_MS = 9000;

const reducedMotion = () =>
  typeof window !== 'undefined'
  && typeof window.matchMedia === 'function'
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function compile(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function isPowerOfTwo(n: number): boolean {
  return n > 0 && (n & (n - 1)) === 0;
}

class ElevatedPlanLayer implements CustomLayerInterface {
  readonly id: string;
  readonly type = 'custom' as const;
  readonly renderingMode = '3d' as const;

  private map: MlMap | null = null;
  private program: WebGLProgram | null = null;
  private buffer: WebGLBuffer | null = null;
  private texture: WebGLTexture | null = null;
  private aPos = -1;
  private aUv = -1;
  private uMatrix: WebGLUniformLocation | null = null;
  private uImage: WebGLUniformLocation | null = null;
  private uOpacity: WebGLUniformLocation | null = null;
  private uContrast: WebGLUniformLocation | null = null;

  private image: HTMLImageElement | null = null;
  private pending: HTMLImageElement | null = null;
  private loadTimer: ReturnType<typeof setTimeout> | undefined;

  private config: ElevatedPlanConfig;
  private onFail: (() => void) | undefined;
  private failed = false;
  private gone = false;

  /** Interleaved x, y, z, u, v — four vertices, one triangle strip. */
  private readonly verts = new Float32Array(20);
  private readonly matrix = new Float32Array(16);
  /** The quad's centre in mercator units; folded into the matrix, not the verts. */
  private origin = { x: 0, y: 0 };
  private vertsDirty = true;
  private uploadDirty = false;
  private fadeStart = 0;

  constructor(id: string, config: ElevatedPlanConfig, onFail?: () => void) {
    this.id = id;
    this.config = config;
    this.onFail = onFail;
  }

  // ── lifecycle ──────────────────────────────────────────────────────────
  onAdd(map: MlMap, gl: WebGLRenderingContext | WebGL2RenderingContext) {
    this.map = map;
    this.buildProgram(gl);
    if (!this.program) { this.fail(); return; }
    this.loadImage(this.config.imageUrl);
  }

  onRemove(_map: MlMap, gl: WebGLRenderingContext | WebGL2RenderingContext) {
    this.gone = true;
    this.abortLoad();
    this.image = null;
    if (this.texture) gl.deleteTexture(this.texture);
    if (this.buffer) gl.deleteBuffer(this.buffer);
    if (this.program) gl.deleteProgram(this.program);
    this.texture = null;
    this.buffer = null;
    this.program = null;
    this.uMatrix = null;
    this.uImage = null;
    this.uOpacity = null;
    this.uContrast = null;
    this.map = null;
  }

  setConfig(next: ElevatedPlanConfig) {
    const prev = this.config;
    this.config = next;
    if (next.imageUrl !== prev.imageUrl) {
      this.failed = false;
      this.image = null;
      this.uploadDirty = false;
      this.fadeStart = 0;
      this.loadImage(next.imageUrl);
    }
    if (
      next.altitude !== prev.altitude
      || next.corners.some((c, i) => c[0] !== prev.corners[i][0] || c[1] !== prev.corners[i][1])
    ) {
      this.vertsDirty = true;
    }
    this.map?.triggerRepaint();
  }

  // ── the frame ──────────────────────────────────────────────────────────
  render(gl: WebGLRenderingContext | WebGL2RenderingContext, args: CustomRenderMethodInput) {
    if (this.gone) return;
    // Self-healing: a lost-and-restored context leaves every handle dead, and
    // MapLibre does not call onAdd again. Rebuilding here is cheaper than event
    // plumbing and cannot be forgotten.
    if (!this.program || !gl.isProgram(this.program)) {
      // Every handle from the old context is dead; drop them all rather than
      // hand a stale buffer or texture name to the new one.
      this.program = null;
      this.buffer = null;
      this.texture = null;
      this.buildProgram(gl);
      if (!this.program) { this.fail(); return; }
      this.vertsDirty = true;
      if (this.image) this.uploadDirty = true;
    }
    if (this.image && (this.uploadDirty || !this.texture || !gl.isTexture(this.texture))) {
      this.uploadTexture(gl);
    }
    // `image` is nulled the moment the floor changes, so the previous floor's
    // plan is never left hanging at the new floor's altitude while its
    // replacement downloads. Blank for a beat, then fade in.
    if (!this.image || !this.texture) return;

    if (this.vertsDirty) this.buildVerts(gl);

    const opacity = (this.config.opacity ?? DEFAULT_OPACITY) * this.fadeAmount();

    gl.useProgram(this.program);
    this.setMatrix(gl, args.defaultProjectionData.mainMatrix as ArrayLike<number>);
    gl.uniform1f(this.uOpacity, opacity);
    gl.uniform1f(this.uContrast, CONTRAST);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.uniform1i(this.uImage, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    const stride = 5 * 4;
    gl.enableVertexAttribArray(this.aPos);
    gl.vertexAttribPointer(this.aPos, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(this.aUv);
    gl.vertexAttribPointer(this.aUv, 2, gl.FLOAT, false, stride, 3 * 4);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // Leave the context as we found it. MapLibre calls `context.setDirty()`
    // after us, which re-syncs its own cache, but the attribute arrays and the
    // bindings are ours to tidy.
    gl.disableVertexAttribArray(this.aPos);
    gl.disableVertexAttribArray(this.aUv);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);

    if (opacity < (this.config.opacity ?? DEFAULT_OPACITY)) this.map?.triggerRepaint();
  }

  // ── internals ──────────────────────────────────────────────────────────
  private fadeAmount(): number {
    if (this.fadeStart === 0) return 1;
    const t = Math.min(1, (performance.now() - this.fadeStart) / FADE_MS);
    // ease-out cubic
    return 1 - (1 - t) ** 3;
  }

  private fail() {
    if (this.failed) return;
    this.failed = true;
    this.onFail?.();
  }

  private buildProgram(gl: WebGLRenderingContext | WebGL2RenderingContext) {
    const vs = compile(gl, gl.VERTEX_SHADER, VERTEX_SRC);
    const fs = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT_SRC);
    const program = vs && fs ? gl.createProgram() : null;
    if (!vs || !fs || !program) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      if (program) gl.deleteProgram(program);
      return;
    }
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    // The shaders are owned by the program once linked; flagging them for
    // deletion here means they go with it and cannot leak on their own.
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      return;
    }
    this.program = program;
    this.aPos = gl.getAttribLocation(program, 'a_pos');
    this.aUv = gl.getAttribLocation(program, 'a_uv');
    this.uMatrix = gl.getUniformLocation(program, 'u_matrix');
    this.uImage = gl.getUniformLocation(program, 'u_image');
    this.uOpacity = gl.getUniformLocation(program, 'u_opacity');
    this.uContrast = gl.getUniformLocation(program, 'u_contrast');
    if (!this.buffer) this.buffer = gl.createBuffer();
  }

  private loadImage(url: string) {
    this.abortLoad();
    const img = new Image();
    // MUST be set before `src`. The bucket is public and sends CORS headers;
    // without this the image is origin-tainted and `texImage2D` throws.
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => {
      if (this.gone || this.pending !== img) return;
      this.clearTimer();
      this.pending = null;
      this.image = img;
      this.uploadDirty = true;
      this.fadeStart = reducedMotion() ? 0 : performance.now();
      this.map?.triggerRepaint();
    };
    img.onerror = () => {
      if (this.gone || this.pending !== img) return;
      this.clearTimer();
      this.pending = null;
      this.fail();
    };
    this.pending = img;
    this.loadTimer = setTimeout(() => {
      if (this.gone || this.pending !== img) return;
      this.abortLoad();
      this.fail();
    }, LOAD_TIMEOUT_MS);
    img.src = url;
  }

  private clearTimer() {
    if (this.loadTimer !== undefined) clearTimeout(this.loadTimer);
    this.loadTimer = undefined;
  }

  private abortLoad() {
    this.clearTimer();
    const img = this.pending;
    this.pending = null;
    if (!img) return;
    img.onload = null;
    img.onerror = null;
    // Cancels the fetch in every browser that supports it; harmless elsewhere.
    img.src = '';
  }

  private uploadTexture(gl: WebGLRenderingContext | WebGL2RenderingContext) {
    const img = this.image;
    if (!img) return;
    this.uploadDirty = false;
    if (!this.texture || !gl.isTexture(this.texture)) this.texture = gl.createTexture();
    if (!this.texture) { this.fail(); return; }

    const max = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    let source: TexImageSource = img;
    let width = img.naturalWidth;
    let height = img.naturalHeight;
    if (width > max || height > max) {
      // A 6000 px plan on a 4096 px device is a silent GL error, not a big
      // texture. The image carries CORS headers, so the canvas is untainted.
      const scale = Math.min(max / width, max / height);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(width * scale));
      canvas.height = Math.max(1, Math.floor(height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) { this.fail(); return; }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      source = canvas;
      width = canvas.width;
      height = canvas.height;
    }

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    try {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    } catch {
      // Origin-tainted image, or a driver refusing the size.
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.deleteTexture(this.texture);
      this.texture = null;
      this.fail();
      return;
    }

    // NPOT mipmaps need WebGL2; without them the plan aliases badly the moment
    // the camera pulls back off the tower.
    const canMip = typeof WebGL2RenderingContext !== 'undefined'
      ? gl instanceof WebGL2RenderingContext || (isPowerOfTwo(width) && isPowerOfTwo(height))
      : isPowerOfTwo(width) && isPowerOfTwo(height);
    if (canMip) {
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
      if (aniso) {
        const cap = gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number;
        gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(4, cap));
      }
    } else {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    }
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  private buildVerts(gl: WebGLRenderingContext | WebGL2RenderingContext) {
    this.vertsDirty = false;
    const [tl, tr, br, bl] = this.config.corners;
    const centre: LngLat = [(tl[0] + br[0]) / 2, (tl[1] + br[1]) / 2];
    const anchor = MercatorCoordinate.fromLngLat(centre, 0);
    this.origin = { x: anchor.x, y: anchor.y };
    // ONE metre-to-mercator scale, taken at the centre, for all four corners:
    // per-corner conversion would tilt the quad by a nanometre and buy nothing.
    const z = this.config.altitude * anchor.meterInMercatorCoordinateUnits();

    // Strip order: top-left, bottom-left, top-right, bottom-right. Texture v
    // runs with image rows (UNPACK_FLIP_Y is false), so v = 0 is the plan's top.
    const put = (slot: number, corner: LngLat, u: number, v: number) => {
      const m = MercatorCoordinate.fromLngLat(corner, 0);
      const i = slot * 5;
      this.verts[i] = m.x - this.origin.x;
      this.verts[i + 1] = m.y - this.origin.y;
      this.verts[i + 2] = z;
      this.verts[i + 3] = u;
      this.verts[i + 4] = v;
    };
    put(0, tl, 0, 0);
    put(1, bl, 0, 1);
    put(2, tr, 1, 0);
    put(3, br, 1, 1);

    if (!this.buffer) this.buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.verts, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  /**
   * Upload `mainMatrix · translate(origin)`, composed in doubles.
   *
   * A translation only touches the last column, and that column is exactly
   * where the catastrophic cancellation lives — so doing this multiply in JS
   * (doubles) and quantising only the O(1) result is the whole fix. See the
   * precision note at the top of the file before changing any of this.
   */
  private setMatrix(gl: WebGLRenderingContext | WebGL2RenderingContext, m: ArrayLike<number>) {
    const out = this.matrix;
    for (let i = 0; i < 12; i++) out[i] = m[i];
    const { x, y } = this.origin;
    out[12] = m[0] * x + m[4] * y + m[12];
    out[13] = m[1] * x + m[5] * y + m[13];
    out[14] = m[2] * x + m[6] * y + m[14];
    out[15] = m[3] * x + m[7] * y + m[15];
    gl.uniformMatrix4fv(this.uMatrix, false, out);
  }
}

/**
 * Add the layer to a live map. Framework-free, like the site-plan layer: the
 * React component owns the lifecycle and calls `update` / `remove`.
 */
export function attachElevatedPlan(
  map: MlMap,
  config: ElevatedPlanConfig,
  options: ElevatedPlanOptions = {},
): ElevatedPlanHandle {
  const layer = new ElevatedPlanLayer(ELEVATED_PLAN_LAYER_ID, config, options.onFail);
  let added = false;
  try {
    const before = options.beforeId && map.getLayer(options.beforeId) ? options.beforeId : undefined;
    map.addLayer(layer, before);
    added = true;
  } catch {
    options.onFail?.();
  }

  return {
    update(next: ElevatedPlanConfig) {
      if (!added) return;
      layer.setConfig(next);
    },
    remove() {
      if (!added) return;
      added = false;
      try {
        if (map.getLayer(ELEVATED_PLAN_LAYER_ID)) map.removeLayer(ELEVATED_PLAN_LAYER_ID);
      } catch {
        // The map or its style went first; onRemove already ran.
      }
    },
  };
}
