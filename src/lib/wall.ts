/*
  The geometry behind "View on your wall" (src/components/WallView.tsx).

  The painting is a flat rectangle on an upright wall, seen by a camera:
  - on a phone, the real camera. The phone's motion sensor says which way it
    points, so once the painting is set it keeps its place on the wall while
    the phone turns. (The sensor knows turning, not walking.)
  - in a room picture, a still camera looking straight at the wall.

  World axes: x right, y into the wall, z up. Camera axes: x right, y up, z backwards.
*/
import type { Painting } from '@/types';

type Vec = [number, number, number];
/** Rotation as a quaternion [x, y, z, w]. */
export type Quat = [number, number, number, number];

/** The painting on the wall: top-left corner, and one step right / down per element pixel. */
export interface Pose {
  o: Vec;
  u: Vec;
  v: Vec;
}

/** What the picture area looks like now, in CSS pixels. */
export interface Lens {
  width: number;
  height: number;
  /** Focal length: larger = narrower view. */
  f: number;
}

/** Maps element pixels to picture pixels: columns for u, v and the origin, each [x, y, w]. */
export type Projection = [Vec, Vec, Vec];

// ---------- who sees it ----------

/** false: only staff who opened the test link see the button. Set to true to show it to everyone. */
const PUBLIC = false;
const TEST_KEY = 'hue-wall-test';

/*
  Staff test link: any page with ?wall=test (e.g. /paintings?wall=test) turns
  the button on in that browser, and ?wall=off turns it off again.
*/
function testing(): boolean {
  const asked = new URLSearchParams(window.location.search).get('wall');
  try {
    if (asked === 'test') localStorage.setItem(TEST_KEY, '1');
    if (asked === 'off') localStorage.removeItem(TEST_KEY);
    return localStorage.getItem(TEST_KEY) === '1';
  } catch {
    return asked === 'test'; // storage blocked
  }
}

/** Is "View on your wall" switched on for this visitor? Read once, when the site opens. */
export const WALL_ON = testing() || PUBLIC;

// ---------- vectors and rotations ----------

const add = (a: Vec, b: Vec, k = 1): Vec => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mul = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec) => mul(a, 1 / (Math.hypot(...a) || 1));

function times(a: Quat, b: Quat): Quat {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}

function rotate(q: Quat, v: Vec): Vec {
  const axis: Vec = [q[0], q[1], q[2]];
  const t = mul(cross(axis, v), 2);
  return add(add(v, t, q[3]), cross(axis, t));
}

const inverse = (q: Quat): Quat => [-q[0], -q[1], -q[2], q[3]];

/** Looking straight at the wall, held level. */
export const STRAIGHT: Quat = [Math.SQRT1_2, 0, 0, Math.SQRT1_2];

/** Camera rotation from a deviceorientation event (degrees) and the screen's rotation. */
export function fromDevice(alpha: number, beta: number, gamma: number, screenAngle: number): Quat {
  const half = (deg: number) => (deg * Math.PI) / 360;
  const z = (deg: number): Quat => [0, 0, Math.sin(half(deg)), Math.cos(half(deg))];
  const x: Quat = [Math.sin(half(beta)), 0, 0, Math.cos(half(beta))];
  const y: Quat = [0, Math.sin(half(gamma)), 0, Math.cos(half(gamma))];
  return times(times(times(z(alpha), x), y), z(-screenAngle));
}

/** Moves part of the way (0..1) from one rotation to another: takes out sensor jitter. */
export function blend(from: Quat, to: Quat, k: number): Quat {
  const sign = from[0] * to[0] + from[1] * to[1] + from[2] * to[2] + from[3] * to[3] < 0 ? -1 : 1;
  const q = from.map((c, i) => c + (to[i] * sign - c) * k) as Quat;
  const n = Math.hypot(...q);
  return q.map((c) => c / n) as Quat;
}

// ---------- placing and projecting ----------

const MAX_TILT = (50 * Math.PI) / 180;

/**
  Hangs the painting where the picture point (x, y) is: level, on an upright
  wall facing the camera. `width` and `height` are its size in picture pixels
  (seen straight on), `w` and `h` the element's own size.
*/
export function hang(lens: Lens, camera: Quat, x: number, y: number, width: number, height: number, w: number, h: number): Pose {
  const forward = rotate(camera, [0, 0, -1]);
  const flat = Math.hypot(forward[0], forward[1]);
  // Pointing almost straight up or down there is no "level": follow the phone.
  const level: Vec = flat > 0.08 ? [forward[0] / flat, forward[1] / flat, 0] : unit(cross([0, 0, 1], rotate(camera, [1, 0, 0])));
  const right = cross(level, [0, 0, 1]);
  // Past 50° up or down the wall tilts along, so the painting never turns edge-on.
  const pitch = Math.atan2(forward[2], flat);
  const tilt = pitch - Math.max(-MAX_TILT, Math.min(MAX_TILT, pitch));
  const facing = add(mul(level, Math.cos(tilt)), [0, 0, 1], Math.sin(tilt));
  const up = cross(right, facing);

  const ray = rotate(camera, [(x - lens.width / 2) / lens.f, (lens.height / 2 - y) / lens.f, -1]);
  const centre = mul(ray, 1 / Math.max(0.15, dot(ray, facing)));
  const o = add(add(centre, right, -width / lens.f / 2), up, height / lens.f / 2);
  return { o, u: mul(right, width / lens.f / w), v: mul(up, -height / lens.f / h) };
}

/** Where a hung painting appears now; null when it is behind the camera. */
export function project(lens: Lens, camera: Quat, pose: Pose, w: number, h: number): Projection | null {
  const back = inverse(camera);
  const see = (p: Vec): Vec => {
    const [X, Y, Z] = rotate(back, p);
    return [-Z * (lens.width / 2) + lens.f * X, -Z * (lens.height / 2) - lens.f * Y, -Z];
  };
  const cols: Projection = [see(pose.u), see(pose.v), see(pose.o)];
  const depth = cols[0][2] * (w / 2) + cols[1][2] * (h / 2) + cols[2][2];
  if (depth < 0.05) return null;
  return cols.map((c) => mul(c, 1 / depth)) as Projection;
}

export function apply(p: Projection, x: number, y: number): { x: number; y: number } {
  const w = p[0][2] * x + p[1][2] * y + p[2][2];
  return { x: (p[0][0] * x + p[1][0] * y + p[2][0]) / w, y: (p[0][1] * x + p[1][1] * y + p[2][1]) / w };
}

/** The same mapping as a CSS transform (transform-origin 0 0). */
export function toCss([u, v, o]: Projection): string {
  const n = (k: number) => k.toFixed(9);
  return `matrix3d(${[u[0], u[1], 0, u[2], v[0], v[1], 0, v[2], 0, 0, 1, 0, o[0], o[1], 0, o[2]].map(n).join(',')})`;
}

// ---------- sizes ----------

/** Sculptures are entered without a width and height; only works with both can hang on a wall. */
export function canHang(p: Pick<Painting, 'width_cm' | 'height_cm'>): boolean {
  return !!p.width_cm && !!p.height_cm && p.width_cm > 0 && p.height_cm > 0;
}

/**
  The size to draw, in cm: always the photo's own proportions, so the work is
  never stretched, with the area of the size entered in the admin.
*/
export function drawnSize(widthCm: number, heightCm: number, photoRatio: number): { w: number; h: number } {
  const area = widthCm * heightCm;
  return { w: Math.sqrt(area * photoRatio), h: Math.sqrt(area / photoRatio) };
}

/** Phone cameras: focal length as a share of the picture's long side (about a 66° view). */
const PHONE_FOCAL = 0.77;

/** The live camera picture, filling the area edge to edge. */
export function cameraLens(width: number, height: number, videoW: number, videoH: number): Lens {
  // Until the camera has started (or the area is measured) assume it has the area's shape.
  const [vw, vh] = [videoW || width || 1, videoH || height || 1];
  return { width, height, f: Math.max(1, PHONE_FOCAL * Math.max(vw, vh) * Math.max(width / vw, height / vh)) };
}

/** How far from the wall (m, to the half metre) the painting is life size and fits the screen. */
export function standBack(lens: Lens, size: { w: number; h: number }): number {
  const fit = Math.max((size.w * lens.f) / (lens.width * 0.86), (size.h * lens.f) / (lens.height * 0.56)) / 100;
  return Math.max(2, Math.ceil(fit * 2) / 2);
}

// ---------- the room pictures (public/rooms/) ----------

export type RoomId = 'living' | 'bedroom' | 'hallway' | 'hall';

interface RoomView {
  /** Picture size. */
  w: number;
  h: number;
  /** Width of wall shown, in cm: this is what makes paintings life size. */
  wall: number;
  /** Height above the floor of the picture's centre, in cm. */
  centre: number;
}

export interface Room {
  id: RoomId;
  land: RoomView;
  port: RoomView;
  /** Top of the furniture (and lamp) below, and the highest a painting hangs, in cm above the floor. */
  clear: number;
  top: number;
}

const view = (w: number, h: number, wall: number, centre: number): RoomView => ({ w, h, wall, centre });

/** 3D renders made for this site, each with a known scale. */
export const ROOMS: Room[] = [
  { id: 'living', land: view(1600, 1000, 480, 124), port: view(1080, 1620, 330, 133), clear: 90, top: 270 },
  { id: 'bedroom', land: view(1600, 1000, 460, 120), port: view(1080, 1620, 320, 130), clear: 108, top: 262 },
  { id: 'hallway', land: view(1600, 1000, 420, 115), port: view(1080, 1620, 300, 133), clear: 130, top: 240 },
  { id: 'hall', land: view(1600, 1000, 900, 195), port: view(1080, 1620, 660, 190), clear: 55, top: 400 },
];

/** Large works start in the gallery hall, the others in the living room. */
export function firstRoom(size: { w: number; h: number }): Room {
  return size.w > 280 || size.h > 170 ? ROOMS[3] : ROOMS[0];
}

/** Height of the painting's centre, in cm above the floor: about eye level, clear of the furniture. */
export function hangHeight(room: Room, h: number): number {
  const overFurniture = Math.max(room.id === 'hall' ? 160 : 150, room.clear + 10 + h / 2);
  return Math.max(room.clear + 10, Math.min(overFurniture, room.top - h / 2));
}

// ---------- the phone's motion sensor ----------

let motion: Promise<void> | null = null;

/**
  iPhones ask before sharing motion, and only right after a tap: call this
  from the click that opens the camera. Without it the view still works (the
  picture is held still when the painting is set).
*/
export function askForMotion(): Promise<void> {
  const api = (window as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } }).DeviceOrientationEvent;
  motion = typeof api?.requestPermission === 'function' ? api.requestPermission().then(() => undefined, () => undefined) : Promise.resolve();
  return motion;
}

export const motionAnswered = () => motion ?? Promise.resolve();

/** Phones and tablets use the camera; computers use the room pictures. */
export function isHandheld(): boolean {
  return window.matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

// ---------- the captured picture ----------

/** The painting's shadow on the wall, in cm: [down, blur, darkness]. Same in the view and in the capture. */
export const SHADOWS: [number, number, number][] = [
  [0.4, 1.2, 0.35],
  [2, 6, 0.3],
];

/**
  Draws the painting onto a canvas just as `toCss` shows it on screen. A canvas
  can't draw perspective, so the photo is laid down in small tiles.
  `q` = canvas pixels per picture pixel, `cm` = picture pixels per centimetre.
*/
export function drawPainting(ctx: CanvasRenderingContext2D, img: HTMLImageElement, p: Projection, w: number, h: number, q: number, cm: number) {
  const at = (x: number, y: number) => {
    const c = apply(p, x, y);
    return { x: c.x * q, y: c.y * q };
  };
  const corners = [at(0, 0), at(w, 0), at(w, h), at(0, h)];
  for (const [down, blur, dark] of SHADOWS) {
    ctx.save();
    ctx.shadowColor = `rgba(0,0,0,${dark})`;
    ctx.shadowOffsetY = down * cm * q;
    ctx.shadowBlur = blur * cm * q;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    corners.forEach((c, i) => (i ? ctx.lineTo(c.x, c.y) : ctx.moveTo(c.x, c.y)));
    ctx.fill();
    ctx.restore();
  }

  // First the photo at about its final size, so the tiles are small to draw.
  const long = Math.max(Math.hypot(corners[1].x - corners[0].x, corners[1].y - corners[0].y), Math.hypot(corners[2].x - corners[3].x, corners[2].y - corners[3].y));
  const src = document.createElement('canvas');
  src.width = Math.max(1, Math.round(Math.min(img.naturalWidth, long * 1.25)));
  src.height = Math.max(1, Math.round((src.width * img.naturalHeight) / img.naturalWidth));
  const sctx = src.getContext('2d')!;
  sctx.imageSmoothingQuality = 'high';
  sctx.drawImage(img, 0, 0, src.width, src.height);

  const flat = Math.abs(p[0][2] * w) + Math.abs(p[1][2] * h) < 1e-5;
  const n = flat ? 1 : 32;
  const [cw, ch] = [w / n, h / n];
  const [sw, sh] = [src.width / n, src.height / n];
  ctx.save();
  ctx.imageSmoothingQuality = 'high';
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const a = at(i * cw, j * ch);
      const b = at((i + 1) * cw, j * ch);
      const d = at(i * cw, (j + 1) * ch);
      ctx.setTransform((b.x - a.x) / sw, (b.y - a.y) / sw, (d.x - a.x) / sh, (d.y - a.y) / sh, a.x, a.y);
      // Each tile runs a little under the next one, so no seams show.
      const ex = Math.min(sw * (i < n - 1 ? 1.15 : 1), src.width - i * sw);
      const ey = Math.min(sh * (j < n - 1 ? 1.15 : 1), src.height - j * sh);
      ctx.drawImage(src, i * sw, j * sh, ex, ey, 0, 0, ex, ey);
    }
  }
  ctx.restore();
}
