import type { Marker } from "../types";
import {
  llToVec, qmat, projectVec, turntable, aimAt, clampPitch, yawDelta,
  type Mat3, type Quat, type Vec3,
  terrainFade,
} from "./math";
import {
  loadEarthTextures, TEX_W, TEX_H, CLOUD_W, CLOUD_H,
  type EarthTextures, type TextureUrls,
} from "./textures";
import { INK, type Rgb } from "./palette";
import { sphereRes } from "./sphere-res";

const SPHERE_FRAME_BUDGET_MS = 11;
const MIN_SPHERE_BUDGET = 0.45;

export interface GlobeEngineOptions {
  /** Compact mode: auto-spin, no picking, no hover, no keyboard rotation. */
  compact?: boolean;
  /**
   * What the pointer/keyboard can do. Defaults to "none" when `compact` else
   * "full" — so a bare `{ compact: true }` (a picture) and a bare `{}`
   * (today's /pulse) both keep their pre-this-option behaviour unchanged.
   * "ambient" (the landing hero): drag, hover and tap-pick bind; wheel,
   * pinch and keyboard stay off.
   */
  interaction?: "full" | "none" | "ambient";
  textures?: TextureUrls;
}

export type GlobeEvent = "pick" | "hover";

interface PlacedMarker extends Marker {
  v: Vec3;
  phase: number;
  sx: number | null;
  sy: number | null;
  sr: number;
}

type PickListener = (id: string | null) => void;
type HoverListener = (id: string | null, x: number, y: number) => void;

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Sun direction in view space — fixed, so the terminator stays put as the globe turns. */
const LX = -0.42, LY = 0.44, LZ = 0.79;
const PAPER = "#EDE4CD";
const SHADE = 0.5;
const CLOUD_CUT = 215;
const rgb = (c: Rgb): string => `rgb(${c[0]},${c[1]},${c[2]})`;

const dist2 = (t: TouchList): number =>
  Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);

export class GlobeEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly sphereCanvas: HTMLCanvasElement;
  private readonly sctx: CanvasRenderingContext2D;
  private readonly compact: boolean;
  private readonly interaction: "full" | "none" | "ambient";
  /** Not readonly: the OS setting can change mid-session, and the host tells us. */
  private reduceMotion: boolean;
  private readonly cleanups: (() => void)[] = [];
  private readonly pickListeners = new Set<PickListener>();
  private readonly hoverListeners = new Set<HoverListener>();

  private markers: PlacedMarker[] = [];
  private textures: EarthTextures | null = null;
  private raf = 0;
  private destroyed = false;
  private frameErrorLogged = false;

  private yaw = aimAt(8, 22).yaw;      // open on Africa
  private pitch = aimAt(8, 22).pitch;
  private orient: Quat = turntable(this.yaw, this.pitch);
  private curM: Mat3 = qmat(this.orient);
  private target: { yaw: number; pitch: number } | null = null;
  private focusing = false;
  /** What the host asked for. What actually happens is `spinning`, below. */
  private spinRequested = true;
  private zoom = 1;
  private velX = 0;
  private velY = 0;
  private selected: string | null = null;
  private dragging = false;

  // viewport
  private W = 0; private H = 0; private DPR = 1;
  private CX = 0; private CY = 0; private R = 0;
  private stars: [number, number, number, number][] = [];

  // sphere raster
  private S = 0; private SHI = 0; private SLO = 0;
  /** 1 until turning frames run long, then stepped down and left there. */
  private budget = 1;
  private slowFrames = 0;
  private sphereImg: ImageData | null = null;
  private dirX: Float32Array | null = null;
  private dirY: Float32Array | null = null;
  private dirZ: Float32Array | null = null;
  private sphereDirty = true;
  /** When the terrain landed, so it can ramp in over the flat stand-in. */
  private terrainArrivedAt: number | null = null;
  private revealed = false;
  private lastKey = "";
  private frameNo = 0;
  private cloudDrift = 0;

  constructor(canvas: HTMLCanvasElement, options: GlobeEngineOptions = {}) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2d context unavailable");
    const sphereCanvas = document.createElement("canvas");
    const sctx = sphereCanvas.getContext("2d");
    if (!sctx) throw new Error("2d context unavailable");

    this.canvas = canvas;
    this.ctx = ctx;
    this.sphereCanvas = sphereCanvas;
    this.sctx = sctx;
    this.compact = options.compact ?? false;
    this.interaction = options.interaction ?? (options.compact ? "none" : "full");
    // An initial value only. The preference can be turned off mid-session, and
    // a constructor read would leave the globe refusing to spin under a button
    // the host has already re-enabled and relabelled "Pause".
    this.reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

    this.resize();
    this.bindEvents();

    this.startTextureLoad(options.textures, 1);

    this.raf = requestAnimationFrame(this.tick);
  }

  /** One retry after a short delay, because the failure mode is almost always
   *  a transient fetch drop on a cold connection — and a permanently textureless
   *  globe over the static poster reads as "the globe is broken/not spinning"
   *  (the poster is a finished-looking render, so the degraded state hides in
   *  plain sight). The final failure still lands honestly in `.failed`. */
  private startTextureLoad(urls: TextureUrls | undefined, retriesLeft: number): void {
    void loadEarthTextures(urls, (cloudData) => {
      // Second arrival, after the planet is already on screen: swap the
      // transparent stand-in for the real sheet and force one re-raster.
      // Guarded on `this.textures` because a cloud sheet that wins the race
      // against the planet has nothing to attach itself to yet — `build`
      // reads the same cache, so that copy gets the clouds anyway.
      if (this.destroyed || !this.textures) return;
      this.textures = { ...this.textures, cloudData };
      this.sphereDirty = true;
    })
      .then((t) => {
        if (this.destroyed) return;
        this.textures = t;
        this.sphereDirty = true;
        this.terrainArrivedAt = performance.now();
        this.canvas.classList.remove("failed");
        this.canvas.classList.add("ready");
      })
      // Without this the rejection is silent and the globe just draws stars,
      // halo and markers with no planet and no explanation. A wrong asset path
      // is the likeliest cause, so the URL in the error is the whole point.
      .catch((err: unknown) => {
        console.error("[GlobeEngine] earth textures failed to load", err);
        if (this.destroyed) return;
        // The canvas starts at opacity 0 and only `ready` reveals it, so without
        // this the degraded state — stars, halo and markers, no planet — is
        // drawn into a permanently invisible canvas. Markers over starfield is
        // an honest picture; nothing at all is not.
        this.canvas.classList.add("failed");
        if (retriesLeft > 0) {
          setTimeout(() => {
            if (!this.destroyed) this.startTextureLoad(urls, retriesLeft - 1);
          }, 4000);
        }
      });
  }

  /** Container-relative, NOT window-relative — this is what lets the teaser be
   *  a small box on a page that also has other content. */
  resize(): void {
    const host = this.canvas.parentElement;
    const rect = host ? host.getBoundingClientRect() : this.canvas.getBoundingClientRect();
    this.DPR = Math.min(devicePixelRatio || 1, 2);
    this.W = Math.max(1, Math.round(rect.width));
    this.H = Math.max(1, Math.round(rect.height));
    this.canvas.width = this.W * this.DPR;
    this.canvas.height = this.H * this.DPR;
    this.canvas.style.width = `${this.W}px`;
    this.canvas.style.height = `${this.H}px`;
    this.ctx.setTransform(this.DPR, 0, 0, this.DPR, 0, 0);

    const portrait = this.W / this.H < 0.95;
    this.R = Math.min(this.W, this.H) * (portrait ? 0.42 : 0.4) * this.zoom;
    this.CX = this.W / 2;
    this.CY = this.H / 2 + (portrait && !this.compact ? this.H * 0.14 : 0);

    this.stars = [];
    const n = Math.round((this.W * this.H) / 9000);
    let seed = 20260726;
    const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    for (let i = 0; i < n; i++) {
      this.stars.push([rnd() * this.W, rnd() * this.H, rnd() * 1.4 + 0.2, rnd()]);
    }

    this.applySphereBudget();
    this.setSphereRes(this.SHI);
    this.sphereDirty = true;
  }

  setMarkers(markers: Marker[]): void {
    this.markers = markers.map((m, i) => ({
      ...m,
      v: llToVec(m.lat, m.lon),
      phase: (i * 0.19) % 1,
      sx: null, sy: null, sr: 0,
    }));
  }

  setSelected(id: string | null): void { this.selected = id; }

  focus(lat: number, lon: number): void {
    this.target = aimAt(lat, lon);
    this.focusing = true;
    this.velX = 0;
    this.velY = 0;
  }

  setSpin(on: boolean): void { this.spinRequested = on; }
  /** Live, not latched at construction — the OS setting can change mid-session. */
  setReduceMotion(on: boolean): void { this.reduceMotion = on; }
  /** The request and the preference, resolved. Reduced motion always wins. */
  private get spin(): boolean { return this.spinRequested && !this.reduceMotion; }
  isSpinning(): boolean { return this.spin; }

  on(event: "pick", cb: PickListener): () => void;
  /** x/y are CSS pixels relative to the canvas's top-left — the same space the
   *  canvas draws in — so a tooltip positioned inside the globe's container can
   *  use them directly. */
  on(event: "hover", cb: HoverListener): () => void;
  on(event: GlobeEvent, cb: PickListener | HoverListener): () => void {
    if (event === "pick") {
      this.pickListeners.add(cb as PickListener);
      return () => this.pickListeners.delete(cb as PickListener);
    }
    this.hoverListeners.add(cb as HoverListener);
    return () => this.hoverListeners.delete(cb as HoverListener);
  }

  destroy(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    for (const off of this.cleanups) off();
    this.cleanups.length = 0;
    this.pickListeners.clear();
    this.hoverListeners.clear();
  }

  // ---- private ------------------------------------------------------------

  private listen<K extends keyof HTMLElementEventMap>(
    type: K,
    handler: (ev: HTMLElementEventMap[K]) => void,
    options?: AddEventListenerOptions
  ): void {
    this.canvas.addEventListener(type, handler as EventListener, options);
    this.cleanups.push(() =>
      this.canvas.removeEventListener(type, handler as EventListener, options)
    );
  }

  private bindEvents(): void {
    // "none" (a plain compact picture) binds nothing at all.
    if (this.interaction === "none") return;

    let moved = false;
    let lastX = 0;
    let lastY = 0;
    let pinch: number | null = null;

    this.listen("pointerdown", (e) => {
      this.dragging = true;
      moved = false;
      lastX = e.clientX;
      lastY = e.clientY;
      this.focusing = false;
      this.target = null;
      this.canvas.setPointerCapture(e.pointerId);
      this.canvas.classList.add("grabbing");
    });

    this.listen("pointermove", (e) => {
      if (this.dragging) {
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        lastX = e.clientX;
        lastY = e.clientY;
        if (Math.abs(dx) + Math.abs(dy) > 2) moved = true;
        // One radius of travel turns the globe one radian, so the place under
        // the pointer stays under the pointer.
        const k = 1 / Math.max(60, this.R);
        this.velX = dy * k;
        this.velY = dx * k;
        this.applySpin(this.velX, this.velY);
        return;
      }
      // "full" and "ambient" both hover — the hero uses it to show a card.
      const local = this.toLocal(e.clientX, e.clientY);
      const hit = this.pickAt(local[0], local[1]);
      this.canvas.classList.toggle("hot", !!hit);
      this.emitHover(hit, local[0], local[1]);
    });

    this.listen("pointerup", (e) => {
      // "full" and "ambient" both tap-pick — a stationary pointerup emits
      // whatever's under it, including null on empty space, which the hero
      // uses to dismiss its card.
      if (this.dragging && !moved) {
        const local = this.toLocal(e.clientX, e.clientY);
        this.emitPick(this.pickAt(local[0], local[1]));
      }
      this.dragging = false;
      this.canvas.classList.remove("grabbing");
    });

    // The ambient hero's canvas is touch-action: pan-y (the scroller has to be
    // able to claim a vertical gesture) — the OS can steal a drag mid-motion
    // and fire pointercancel instead of pointerup, leaving `dragging` (and the
    // cursor) stuck if this isn't reset the same way. Applies to both modes.
    this.listen("pointercancel", () => {
      this.dragging = false;
      this.canvas.classList.remove("grabbing");
    });

    this.listen("pointerleave", () => {
      this.canvas.classList.remove("hot");
      this.emitHover(null, 0, 0);
    });

    // Ambient stops here: no wheel zoom, no pinch, no keyboard rotation.
    if (this.interaction !== "full") return;

    this.listen("wheel", (e) => {
      e.preventDefault();
      this.zoom = clamp(this.zoom - e.deltaY * 0.0012, 0.7, 2.8);
      this.resize();
    }, { passive: false });

    this.listen("touchstart", (e) => {
      if (e.touches.length === 2) pinch = dist2(e.touches);
    }, { passive: true });

    this.listen("touchmove", (e) => {
      // Truthiness, not a null check — the prototype's guard rejected a zero
      // pinch distance too, and it must: d/0 is Infinity or NaN, and a NaN zoom
      // poisons R, then the raster size, then createImageData, permanently.
      if (e.touches.length !== 2 || !pinch) return;
      const d = dist2(e.touches);
      this.zoom = clamp(this.zoom * (d / pinch), 0.7, 2.8);
      pinch = d;
      this.resize();
    }, { passive: true });

    this.listen("touchend", () => { pinch = null; });

    this.listen("keydown", (e) => {
      const s = 0.12;
      let ax = 0;
      let ay = 0;
      if (e.key === "ArrowLeft") ay = -s;
      else if (e.key === "ArrowRight") ay = s;
      else if (e.key === "ArrowUp") ax = -s;
      else if (e.key === "ArrowDown") ax = s;
      else return;
      e.preventDefault();
      this.focusing = false;
      this.target = null;
      this.applySpin(ax, ay);
    });
  }

  /** Viewport coordinates → canvas CSS pixels, the space markers are drawn in. */
  private toLocal(clientX: number, clientY: number): [number, number] {
    const rect = this.canvas.getBoundingClientRect();
    return [clientX - rect.left, clientY - rect.top];
  }

  private emitPick(id: string | null): void {
    for (const cb of this.pickListeners) cb(id);
  }

  private emitHover(id: string | null, x: number, y: number): void {
    for (const cb of this.hoverListeners) cb(id, x, y);
  }

  private pickAt(x: number, y: number): string | null {
    let best: string | null = null;
    let bestD = Infinity;
    for (const m of this.markers) {
      if (m.sx == null || m.sy == null) continue;
      const d = Math.hypot(m.sx - x, m.sy - y);
      if (d < m.sr && d < bestD) { bestD = d; best = m.id; }
    }
    return best;
  }

  /** ax tips the globe toward the reader, ay turns it round its own axis.
   *  No roll, and the tilt is clamped, so north always reads up. */
  private applySpin(ax: number, ay: number): void {
    this.yaw += ay;
    this.pitch = clampPitch(this.pitch + ax);
  }

  // The whole body is wrapped: a single throw anywhere in here would skip the
  // trailing requestAnimationFrame and stall the loop permanently, turning one
  // bad frame into a dead globe for the rest of the session.
  private tick = (): void => {
    try {
      this.step();
    } catch (err) {
      // Latched: a persistently throwing frame would otherwise log ~60 times a
      // second for the whole session and bury everything else in the console.
      // One report per engine says the same thing.
      if (!this.frameErrorLogged) {
        this.frameErrorLogged = true;
        console.error("[GlobeEngine] frame failed; further frame errors suppressed", err);
      }
    }
    if (!this.destroyed) this.raf = requestAnimationFrame(this.tick);
  };

  private step(): void {
    if (this.focusing && this.target) {
      const dYaw = yawDelta(this.yaw, this.target.yaw);
      const dPitch = this.target.pitch - this.pitch;
      this.yaw += dYaw * 0.12;
      this.pitch += dPitch * 0.12;
      if (Math.abs(dYaw) + Math.abs(dPitch) < 0.002) { this.focusing = false; this.target = null; }
    } else if (!this.dragging) {
      if (Math.abs(this.velX) > 0.00004 || Math.abs(this.velY) > 0.00004) {
        this.applySpin(this.velX, this.velY);
        this.velX *= 0.94;
        this.velY *= 0.94;
      } else if (this.spin) {
        // −0.0032/frame ≈ one revolution per ~33s at 60fps — the old −0.0018
        // (~1 rev/min) read as a still image on the front page.
        this.yaw -= 0.0032;
      }
    }
    this.orient = turntable(this.yaw, this.pitch);
    this.frameNo++;
    const moving = this.dragging || this.focusing || this.spin
      || Math.abs(this.velX) > 0.00004 || Math.abs(this.velY) > 0.00004;
    // Lower the raster while moving for smoothness; go crisp the moment it rests.
    this.setSphereRes(moving ? this.SLO : this.SHI);

    const key = this.orient.map((n) => n.toFixed(4)).join() + "|" + this.R.toFixed(1);
    if (key !== this.lastKey) { this.sphereDirty = true; this.lastKey = key; }
    // Clouds drift a touch faster than the planet turns → living weather. When
    // moving they update every frame anyway; when idle, refresh a few times a
    // second so a rested globe stays cheap.
    if (this.textures && !this.reduceMotion && (moving || this.frameNo % 4 === 0)) {
      this.cloudDrift = (performance.now() / 1000) * 0.0032 % 1;
      this.sphereDirty = true;
    }
    this.draw();
  }

  private draw(): void {
    const { ctx, CX, CY, R } = this;
    ctx.clearRect(0, 0, this.W, this.H);
    ctx.fillStyle = PAPER;
    for (const s of this.stars) {
      ctx.globalAlpha = 0.12 + s[3] * 0.3;
      ctx.fillRect(s[0], s[1], s[2], s[2]);
    }
    ctx.globalAlpha = 1;

    // A flat sea-coloured disc, always. The terrain is 440KB and can take
    // fifteen seconds on a phone; the markers need none of it, so the globe
    // reads as a globe immediately and the land inks in on top when it lands.
    ctx.fillStyle = rgb(INK.sea);
    ctx.beginPath();
    ctx.arc(CX, CY, R, 0, 7);
    ctx.fill();

    if (this.textures) {
      if (this.sphereDirty) {
        const started = performance.now();
        this.renderSphere();
        this.sphereDirty = false;
        this.noteSphereCost(performance.now() - started);
      }
      ctx.imageSmoothingEnabled = true;
      ctx.globalAlpha = terrainFade(performance.now(), this.terrainArrivedAt);
      ctx.drawImage(this.sphereCanvas, CX - R, CY - R, R * 2, R * 2);
      ctx.globalAlpha = 1;
    }

    // Keyline round the planet and a hairline plate ring, as in the illustrations.
    ctx.strokeStyle = rgb(INK.keyline);
    ctx.lineWidth = Math.max(2, R * 0.014);
    ctx.beginPath();
    ctx.arc(CX, CY, R, 0, 7);
    ctx.stroke();
    ctx.strokeStyle = PAPER;
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(CX, CY, R * 1.06, 0, 7);
    ctx.stroke();
    ctx.globalAlpha = 1;

    this.curM = qmat(this.orient);
    const t = performance.now() / 1000;
    const drawable: [PlacedMarker, Vec3][] = [];
    for (const m of this.markers) {
      const base = projectVec(m.v, this.curM, CX, CY, R);
      if (base[2] > 0) drawable.push([m, base]);
    }
    drawable.sort((a, b) => a[1][2] - b[1][2]);

    // Markers are flat ink: a filled dot with a black keyline, no glow.
    const key = rgb(INK.keyline);
    for (const [m, base] of drawable) {
      // The engine knows nothing about hazards: colour and size come off the marker.
      const col = m.color;
      if (m.kind === "ember") {
        // Ambient texture: one small flat dot at the surface point. No stem, no
        // keyline, no pulse ring — and no hit target: sx stays null (from
        // setMarkers), so pickAt() and the hover path skip embers untouched.
        const rad = (2.2 + m.weight * 2.6) * (0.7 + base[2] * 0.3);
        ctx.fillStyle = col;
        ctx.globalAlpha = 0.82;
        ctx.beginPath();
        ctx.arc(base[0], base[1], rad, 0, 7);
        ctx.fill();
        ctx.globalAlpha = 1;
        if (this.selected === m.id) {
          // Selection arrives from the /pulse console list — an ember has no
          // hover target of its own, but a picked one still shows where it is.
          ctx.strokeStyle = PAPER;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(base[0], base[1], rad + 5, 0, 7);
          ctx.stroke();
        }
        continue;
      }
      const height = (0.05 + m.weight * 0.26) * R;
      const nx = base[0] - CX, ny = base[1] - CY, nl = Math.hypot(nx, ny) || 1;
      const tipx = base[0] + (nx / nl) * height * (0.4 + base[2] * 0.6);
      const tipy = base[1] + (ny / nl) * height * (0.4 + base[2] * 0.6);
      const rad = (3 + m.weight * 4.5) * (0.7 + base[2] * 0.3);
      ctx.strokeStyle = key;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(base[0], base[1]);
      ctx.lineTo(tipx, tipy);
      ctx.stroke();
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.fillStyle = col;
      ctx.strokeStyle = key;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(tipx, tipy, rad, 0, 7);
      ctx.fill();
      ctx.stroke();
      m.sx = tipx;
      m.sy = tipy;
      m.sr = Math.max(rad * 1.6, 9);
      if (m.weight >= 0.68 && !this.reduceMotion) {
        const phase = ((t * 0.5) + m.phase) % 1;
        ctx.strokeStyle = col;
        ctx.globalAlpha = (1 - phase) * 0.8;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(tipx, tipy, rad + phase * 26, 0, 7);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      if (this.selected === m.id) {
        ctx.strokeStyle = PAPER;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(tipx, tipy, rad + 6, 0, 7);
        ctx.stroke();
      }
    }
    const drawn = new Set(drawable.map((d) => d[0].id));
    for (const m of this.markers) if (!drawn.has(m.id)) m.sx = null;

    // Revealed on the first frame that has actually been painted, NOT when the
    // terrain resolves. The pins cost no bytes beyond the snapshot already in
    // the page, and gating their reveal on 440KB of planet meant a cold phone
    // sat for fifteen-plus seconds looking at the marker-free poster — which is
    // a finished-looking render, so it reads as "no events today" rather than
    // "still loading", and the only way anyone found the pins was refreshing
    // until the textures came out of cache.
    if (!this.revealed) {
      this.revealed = true;
      this.canvas.classList.add("ready");
    }
  }

  /**
   * (Re)allocate the sphere raster + per-pixel base directions at resolution `s`.
   * Lower `s` while the globe is moving keeps rotation buttery; higher when idle
   * keeps it crisp.
   */
  private setSphereRes(s: number): void {
    if (s === this.S) return;
    this.S = s;
    this.sphereCanvas.width = this.S;
    this.sphereCanvas.height = this.S;
    this.sphereImg = this.sctx.createImageData(this.S, this.S);
    const dirX = new Float32Array(this.S * this.S);
    const dirY = new Float32Array(this.S * this.S);
    const dirZ = new Float32Array(this.S * this.S);
    this.dirX = dirX;
    this.dirY = dirY;
    this.dirZ = dirZ;
    const half = (this.S - 1) / 2, rad = this.S / 2;
    for (let j = 0; j < this.S; j++) for (let i = 0; i < this.S; i++) {
      const idx = j * this.S + i, nx = (i - half) / rad, ny = (j - half) / rad, q = nx * nx + ny * ny;
      if (q > 1) { dirZ[idx] = -1; continue; }
      dirX[idx] = nx;
      dirY[idx] = -ny;
      dirZ[idx] = Math.sqrt(1 - q);
    }
    this.sphereDirty = true;
  }

  private applySphereBudget(): void {
    const at = { radius: this.R, dpr: this.DPR, budget: this.budget };
    this.SHI = sphereRes({ ...at, moving: false });
    this.SLO = sphereRes({ ...at, moving: true });
  }

  /**
   * A turning globe is redrawn every frame, so its raster has to fit a frame.
   * A few long frames in a row step the turning resolution down for good:
   * a slower machine gets a softer planet rather than a stuttering one.
   */
  private noteSphereCost(ms: number): void {
    if (this.S !== this.SLO || this.budget <= MIN_SPHERE_BUDGET) return;
    this.slowFrames = ms > SPHERE_FRAME_BUDGET_MS ? this.slowFrames + 1 : 0;
    if (this.slowFrames < 6) return;
    this.slowFrames = 0;
    this.budget = Math.max(MIN_SPHERE_BUDGET, this.budget * 0.8);
    this.applySphereBudget();
  }

  private renderSphere(): void {
    const tex = this.textures;
    const sphereImg = this.sphereImg;
    const dirX = this.dirX, dirY = this.dirY, dirZ = this.dirZ;
    if (!tex || !sphereImg || !dirX || !dirY || !dirZ) return;
    const { earthData, cloudData } = tex;
    const cloudDrift = this.cloudDrift;

    const data = sphereImg.data, m = qmat(this.orient);
    const m0 = m[0], m1 = m[1], m2 = m[2], m3 = m[3], m4 = m[4], m5 = m[5], m6 = m[6], m7 = m[7], m8 = m[8];
    const INV2PI = 0.1591549, INVPI = 0.3183099;
    const S = this.S, dotK = 0.7071 / Math.max(3, S / 84);
    for (let idx = 0; idx < dirX.length; idx++) {
      const o = idx * 4, dz = dirZ[idx];
      if (dz < 0) { data[o + 3] = 0; continue; }
      const dx = dirX[idx], dy = dirY[idx];
      // world = Mᵀ · d
      const wx = m0 * dx + m3 * dy + m6 * dz;
      const wy = m1 * dx + m4 * dy + m7 * dz;
      const wz = m2 * dx + m5 * dy + m8 * dz;
      const lon = Math.atan2(-wz, wx);
      const lat = Math.asin(wy < -1 ? -1 : wy > 1 ? 1 : wy);
      let u = lon * INV2PI + 0.5; u -= Math.floor(u);
      const tx = (u * TEX_W) | 0;
      const ty = clamp((0.5 - lat * INVPI) * TEX_H | 0, 0, TEX_H - 1);
      const t = (ty * TEX_W + tx) * 4;
      let r = earthData[t], g = earthData[t + 1], b = earthData[t + 2];
      // clouds — flat paper shapes, drifting east for a sense of weather
      let cu = u + cloudDrift; cu -= Math.floor(cu);
      const cx = (cu * CLOUD_W) | 0;
      const cy = clamp((0.5 - lat * INVPI) * CLOUD_H | 0, 0, CLOUD_H - 1);
      if (cloudData[((cy * CLOUD_W + cx) << 2) + 3] > CLOUD_CUT) {
        r = INK.cloud[0]; g = INK.cloud[1]; b = INK.cloud[2];
      }
      // Shadow is printed, not blended: halftone dots that grow towards the
      // dark limb until they close up into solid shade.
      const lam = dx * LX + dy * LY + dz * LZ;
      const need = lam > 0.62 ? 0 : lam < 0.08 ? 1 : (0.62 - lam) / 0.54;
      if (need > 0) {
        const i = idx % S, j = (idx / S) | 0;
        let fa = (i + j) * dotK; fa -= Math.floor(fa) + 0.5;
        let fb = (i - j) * dotK; fb -= Math.floor(fb) + 0.5;
        const reach = need * 0.74;
        if (fa * fa + fb * fb < reach * reach) { r *= SHADE; g *= SHADE; b *= SHADE; }
      }
      data[o] = r > 255 ? 255 : r;
      data[o + 1] = g > 255 ? 255 : g;
      data[o + 2] = b > 255 ? 255 : b;
      data[o + 3] = 255;
    }
    this.sctx.putImageData(sphereImg, 0, 0);
  }
}
