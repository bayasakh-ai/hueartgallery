import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Camera, Download, ImagePlus, Lock, LockOpen, Minus, Plus, RotateCcw, Share2, Sofa, X } from 'lucide-react';
import type { Painting } from '@/types';
import { useLanguage, type StringKey } from '@/lib/i18n';
import {
  ROOMS, SHADOWS, STRAIGHT, apply, askForMotion, blend, cameraLens, drawPainting, drawnSize, firstRoom, fromDevice, hang, hangHeight,
  isHandheld, motionAnswered, project, standBack, toCss, type Lens, type Pose, type Quat, type Room, type RoomId,
} from '@/lib/wall';

interface WallViewProps {
  painting: Painting;
  onClose: () => void;
}

/** What is behind the painting. */
type Scene = { kind: 'camera' } | { kind: 'room'; room: Room } | { kind: 'photo'; src: string; w: number; h: number };
type CameraState = 'starting' | 'live' | 'blocked' | 'none';

const MIN_SCALE = 0.2;
const MAX_SCALE = 5;
const ROOM_LABEL: Record<RoomId, StringKey> = {
  living: 'wallLiving',
  bedroom: 'wallBedroom',
  hallway: 'wallHallway',
  hall: 'wallHall',
};

const limit = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/**
 * "View on your wall": the painting over the phone's camera, or over a room
 * picture on a computer (and on a phone without a camera).
 * One finger (or the mouse) moves it, two fingers (or the wheel, + and −)
 * resize it. "Set on wall" keeps it in place while the phone turns; "Capture"
 * makes a picture to save or share. Nothing leaves the visitor's device.
 * Geometry: src/lib/wall.ts.
 */
export default function WallView({ painting, onClose }: WallViewProps) {
  const { t } = useLanguage();
  const [ratio, setRatio] = useState<number | null>(null); // the photo's width / height
  const size = drawnSize(painting.width_cm!, painting.height_cm!, ratio ?? painting.width_cm! / painting.height_cm!);
  const [scene, setScene] = useState<Scene>(() => (isHandheld() ? { kind: 'camera' } : { kind: 'room', room: firstRoom(size) }));
  const [cameraState, setCameraState] = useState<CameraState>('starting');
  const [video, setVideo] = useState({ w: 0, h: 0 });
  const [area, setArea] = useState({ w: 0, h: 0, upright: false });
  const [isSet, setIsSet] = useState<false | 'held' | 'frozen'>(false);
  const [percent, setPercent] = useState(100);
  const [notice, setNotice] = useState<StringKey | null>(null);
  const [shot, setShot] = useState<{ url: string; file: File } | null>(null);

  const dialogRef = useRef<HTMLDivElement>(null);
  const areaRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const backRef = useRef<HTMLImageElement>(null);
  const paintingRef = useRef<HTMLImageElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // ---------- the picture area ----------

  useLayoutEffect(() => {
    const el = areaRef.current!;
    const measure = () => setArea({ w: el.clientWidth, h: el.clientHeight, upright: window.innerHeight > window.innerWidth });
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  const { upright } = area;
  const roomView = scene.kind === 'room' ? scene.room[upright ? 'port' : 'land'] : null;
  const back = scene.kind === 'photo' ? scene : roomView;
  // Camera: edge to edge. Pictures: all of the picture, as large as fits.
  const fit = back ? Math.min(area.w / back.w, area.h / back.h) : 1;
  const stage = back ? { w: back.w * fit, h: back.h * fit } : area;

  let lens: Lens;
  let cm: number; // picture pixels per centimetre at life size
  let distance = 0;
  if (scene.kind === 'camera') {
    lens = cameraLens(stage.w, stage.h, video.w, video.h);
    distance = stage.w && stage.h ? standBack(lens, size) : 2;
    cm = lens.f / (distance * 100);
  } else {
    lens = { width: stage.w, height: stage.h, f: Math.max(1, stage.w) };
    // A visitor's own photo has no known scale: start as if 4 m (upright 2.6 m) of wall is in it.
    cm = stage.w / (roomView ? roomView.wall : stage.w > stage.h ? 400 : 260);
  }
  const width = size.w * cm;
  const height = size.h * cm;
  const startScale = scene.kind === 'camera' ? 1 : Math.min(1, (stage.w * 0.94) / (width || 1), (stage.h * 0.9) / (height || 1));
  let startY = 0.44;
  if (scene.kind === 'photo') startY = 0.4;
  if (scene.kind === 'room' && roomView && stage.h) {
    const onWall = 0.5 - ((hangHeight(scene.room, size.h) - roomView.centre) * cm) / stage.h;
    startY = Math.max(onWall, (height * startScale) / 2 / stage.h + 0.02); // never cut off at the top
  }

  // ---------- drawing ----------

  // Where the painting is: a point of the stage (0..1), its scale, and, once set, its place on the wall.
  const at = useRef({ x: 0.5, y: 0.45, scale: 1, pose: null as Pose | null });
  const turned = useRef<Quat>(STRAIGHT); // the camera's rotation, smoothed
  const sensor = useRef<Quat | null>(null); // its latest reading
  const geo = useRef({ lens, width, height, cm });

  const place = useCallback(() => {
    const { lens, width, height } = geo.current;
    const { x, y, scale, pose } = at.current;
    const camera = turned.current;
    return project(lens, camera, pose ?? hang(lens, camera, x * lens.width, y * lens.height, width * scale, height * scale, width, height), width, height);
  }, []);

  const draw = useCallback(() => {
    const el = paintingRef.current;
    if (!el || !geo.current.width || !geo.current.height) return;
    const p = place();
    el.style.visibility = p ? 'visible' : 'hidden';
    if (p) el.style.transform = toCss(p);
  }, [place]);

  useLayoutEffect(() => {
    geo.current = { lens, width, height, cm };
    draw();
  });

  const reset = useCallback(() => {
    at.current = { x: 0.5, y: startY, scale: startScale, pose: null };
    setPercent(Math.round(startScale * 100));
    setIsSet(false);
    videoRef.current?.play().catch(() => undefined);
    draw();
  }, [startY, startScale, draw]);

  // Start position: on opening, for each room, and when the phone is turned in a room.
  const sceneKey = scene.kind === 'room' ? `${scene.room.id}-${upright}` : scene.kind === 'photo' ? scene.src : 'camera';
  const ready = ratio !== null && stage.w > 0 && stage.h > 0;
  const startedFor = useRef('');
  useLayoutEffect(() => {
    if (!ready || startedFor.current === sceneKey) return;
    startedFor.current = sceneKey;
    reset();
  }, [ready, sceneKey, reset]);

  // ---------- camera and motion ----------

  const usesCamera = scene.kind === 'camera';
  const frozen = useRef(false);
  frozen.current = isSet === 'frozen';

  useEffect(() => {
    if (!usesCamera) return;
    let stream: MediaStream | null = null;
    let closed = false;
    const stop = () => stream?.getTracks().forEach((track) => track.stop());

    const start = async () => {
      setCameraState('starting');
      await motionAnswered(); // one question at a time
      if (closed) return;
      if (!navigator.mediaDevices?.getUserMedia) return fail('none');
      try {
        const got = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        });
        stream = got;
        const el = videoRef.current;
        if (closed || !el) return stop();
        el.srcObject = got;
        await el.play();
        if (!closed) setCameraState('live');
      } catch (err) {
        if (closed) return;
        stop();
        fail((err as Error).name === 'NotAllowedError' ? 'blocked' : 'none');
      }
    };
    const fail = (why: 'blocked' | 'none') => {
      setCameraState(why);
      setNotice(why === 'blocked' ? 'wallCameraBlocked' : 'wallCameraNone');
      setScene({ kind: 'room', room: firstRoom(sizeRef.current) });
    };
    // Coming back from another app: the phone may have paused or ended the camera.
    const onVisible = () => {
      if (document.visibilityState !== 'visible' || !stream) return;
      if (stream.getVideoTracks().some((track) => track.readyState === 'ended')) {
        at.current.pose = null;
        setIsSet(false);
        start();
      } else if (!frozen.current) videoRef.current?.play().catch(() => undefined);
    };

    start();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      closed = true;
      document.removeEventListener('visibilitychange', onVisible);
      stop();
    };
  }, [usesCamera]);

  useEffect(() => {
    if (!usesCamera) return;
    sensor.current = null;
    turned.current = STRAIGHT;
    const onTurn = (e: DeviceOrientationEvent) => {
      if (e.beta === null || e.gamma === null) return; // no sensor
      const angle = window.screen.orientation?.angle ?? (window as { orientation?: number }).orientation ?? 0;
      const now = fromDevice(e.alpha ?? 0, e.beta, e.gamma, angle);
      if (!sensor.current) turned.current = now;
      sensor.current = now;
    };
    window.addEventListener('deviceorientation', onTurn);
    let last = performance.now();
    let frame = requestAnimationFrame(function tick(time) {
      if (sensor.current && !frozen.current) {
        turned.current = blend(turned.current, sensor.current, 1 - Math.exp(-Math.max(0, time - last) / 40));
      }
      last = time;
      draw();
      frame = requestAnimationFrame(tick);
    });
    return () => {
      window.removeEventListener('deviceorientation', onTurn);
      cancelAnimationFrame(frame);
      turned.current = STRAIGHT;
    };
  }, [usesCamera, draw]);

  const sizeRef = useRef(size);
  sizeRef.current = size;

  /** "Set on wall" / "Move". Without a motion sensor the camera picture is held still instead. */
  const toggleSet = () => {
    const a = at.current;
    const { lens, width, height } = geo.current;
    if (isSet) {
      // Carry on from where the painting is seen now.
      const p = place();
      if (p) {
        const c = apply(p, width / 2, height / 2);
        a.x = limit(c.x / lens.width, 0, 1);
        a.y = limit(c.y / lens.height, 0, 1);
      } else {
        a.x = 0.5;
        a.y = startY;
      }
      a.pose = null;
      setIsSet(false);
      videoRef.current?.play().catch(() => undefined);
    } else {
      a.pose = hang(lens, turned.current, a.x * lens.width, a.y * lens.height, width * a.scale, height * a.scale, width, height);
      if (sensor.current) setIsSet('held');
      else {
        videoRef.current?.pause();
        setIsSet('frozen');
      }
    }
    draw();
  };

  // ---------- moving and resizing ----------

  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const locked = isSet !== false;

  const moveBy = useCallback(
    (dx: number, dy: number, zoom = 1) => {
      const a = at.current;
      const { lens } = geo.current;
      if (a.pose || !lens.width || !lens.height) return;
      a.x = limit(a.x + dx / lens.width, 0, 1);
      a.y = limit(a.y + dy / lens.height, 0, 1);
      if (zoom !== 1) {
        a.scale = limit(a.scale * zoom, MIN_SCALE, MAX_SCALE);
        setPercent(Math.round(a.scale * 100));
      }
      draw();
    },
    [draw],
  );

  /** Middle of the fingers, and how far apart the first two are. */
  const grip = () => {
    const [a, b] = [...fingers.current.values()];
    return b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, apart: Math.hypot(a.x - b.x, a.y - b.y) } : { x: a.x, y: a.y, apart: 0 };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (fingers.current.size >= 2) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!fingers.current.has(e.pointerId)) return;
    const before = grip();
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const now = grip();
    moveBy(now.x - before.x, now.y - before.y, before.apart > 10 && now.apart > 10 ? now.apart / before.apart : 1);
  };
  const onPointerUp = (e: React.PointerEvent) => fingers.current.delete(e.pointerId);

  useEffect(() => {
    const el = stageRef.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const px = e.deltaY * (e.deltaMode === 1 ? 16 : 1);
      moveBy(0, 0, Math.exp(-limit(px, -100, 100) * (e.ctrlKey ? 0.01 : 0.0015)));
    };
    const stopPageZoom = (e: Event) => e.preventDefault(); // Safari
    el.addEventListener('wheel', onWheel, { passive: false });
    document.addEventListener('gesturestart', stopPageZoom);
    return () => {
      el.removeEventListener('wheel', onWheel);
      document.removeEventListener('gesturestart', stopPageZoom);
    };
  }, [moveBy]);

  // ---------- capture ----------

  const closeShot = useCallback(() => setShot(null), []);
  useEffect(() => () => { if (shot) URL.revokeObjectURL(shot.url); }, [shot]);

  const capture = async () => {
    const img = paintingRef.current!;
    const source = scene.kind === 'camera' ? videoRef.current! : backRef.current!;
    const [sw, sh] = source instanceof HTMLVideoElement ? [source.videoWidth, source.videoHeight] : [source.naturalWidth, source.naturalHeight];
    try {
      if (!sw || !sh || !img.naturalWidth) throw new Error('not loaded');
      const cover = Math.max(stage.w / sw, stage.h / sh);
      const q = Math.min(Math.max(1 / cover, window.devicePixelRatio || 1), 2400 / Math.max(stage.w, stage.h));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(stage.w * q);
      canvas.height = Math.round(stage.h * q);
      const ctx = canvas.getContext('2d')!;
      ctx.imageSmoothingQuality = 'high';
      const [dw, dh] = [sw * cover * q, sh * cover * q];
      ctx.drawImage(source, (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh);
      const p = place();
      if (p) drawPainting(ctx, img, p, width, height, q, cm * at.current.scale);
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.92));
      if (!blob) throw new Error('no picture');
      const file = new File([blob], `${painting.slug}-hue-art-gallery.jpg`, { type: 'image/jpeg' });
      setNotice(null);
      setShot({ url: URL.createObjectURL(blob), file });
    } catch {
      setNotice('wallCaptureFailed');
    }
  };

  const canShare = !!shot && !!navigator.canShare?.({ files: [shot.file] });
  const share = () => shot && navigator.share({ files: [shot.file] }).catch(() => undefined); // closed without sharing

  // ---------- rooms and the visitor's own photo ----------

  const show = (next: Scene) => {
    setNotice(null);
    setIsSet(false);
    startedFor.current = '';
    setScene(next);
  };
  const openCamera = () => {
    askForMotion();
    show({ kind: 'camera' });
  };
  const photoUrl = scene.kind === 'photo' ? scene.src : '';
  useEffect(() => () => { if (photoUrl) URL.revokeObjectURL(photoUrl); }, [photoUrl]);

  const onPhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const src = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => show({ kind: 'photo', src, w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => {
      URL.revokeObjectURL(src);
      setNotice('wallPhotoBad');
    };
    img.src = src;
  };

  // ---------- keyboard, focus, page behind ----------

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return shot ? closeShot() : onClose();
      if (e.key === 'Tab') {
        // Keep the keyboard inside the dialog.
        const all = [...dialogRef.current!.querySelectorAll<HTMLElement>('button:not([disabled]), a[href]')].filter((el) => getComputedStyle(el).visibility !== 'hidden');
        const i = all.indexOf(document.activeElement as HTMLElement);
        if (e.shiftKey ? i <= 0 : i === all.length - 1) {
          e.preventDefault();
          all[e.shiftKey ? all.length - 1 : 0]?.focus();
        }
        return;
      }
      if (shot || e.ctrlKey || e.metaKey || e.altKey) return;
      const step = e.shiftKey ? 40 : 10;
      const arrows: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      if (arrows[e.key]) {
        e.preventDefault();
        moveBy(...arrows[e.key]);
      } else if (e.key === '+' || e.key === '=') moveBy(0, 0, 1.05);
      else if (e.key === '-') moveBy(0, 0, 1 / 1.05);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [shot, closeShot, onClose, moveBy]);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialogRef.current?.focus();
    return () => {
      document.body.style.overflow = overflow;
      before?.focus?.({ preventScroll: true });
    };
  }, []);

  // ---------- view ----------

  const live = !usesCamera || cameraState === 'live';
  const hint = notice
    ? t(notice)
    : usesCamera
      ? !live ? t('wallStarting')
        : isSet === 'held' ? t('wallIsSet')
        : isSet === 'frozen' ? t('wallIsFrozen')
        : t('wallHint', { n: distance })
      : scene.kind === 'photo' ? t('wallHintPhoto') : t('wallHintRoom');
  const shownSize = `${painting.width_cm} × ${painting.height_cm} cm`;
  const scaleNote = scene.kind === 'room' ? ` · ${percent === 100 ? t('wallLifeSize') : t('wallShownAt', { n: percent })}` : '';

  const round = 'w-11 h-11 shrink-0 flex items-center justify-center rounded-full bg-ink/55 text-cream [@media(hover:hover)]:hover:bg-accent transition-colors duration-200';
  const tool = 'flex flex-col items-center justify-center gap-1.5 min-h-[56px] px-1 text-[11px] leading-tight font-body text-cream hover:text-white transition-colors disabled:opacity-40';
  const pill = 'inline-flex items-center justify-center gap-2 px-6 py-3.5 text-xs tracking-[0.15em] uppercase font-body transition-colors duration-200';
  const thumb = (active: boolean) =>
    `relative flex-1 min-w-0 max-w-24 aspect-[8/5] overflow-hidden transition-opacity duration-200 ${active ? 'ring-2 ring-cream' : 'opacity-65 hover:opacity-100'}`;

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={`${t('wallOpen')}: ${painting.title}`}
      className="fixed inset-0 z-[100] h-[100dvh] bg-ink text-cream flex flex-col outline-none select-none"
      style={{ animation: 'fadeIn 0.2s ease-out', WebkitTouchCallout: 'none' }}
    >
      {/* Top bar */}
      <div className={`${shot ? 'invisible' : ''} relative z-10 shrink-0 flex items-center gap-2 px-4 md:px-6 py-2.5 ${usesCamera ? 'bg-gradient-to-b from-ink/85 via-ink/50 to-ink/0 pb-10' : ''}`}>
        <div className="min-w-0 flex-1">
          <p className="font-serif-display text-xl leading-tight truncate">{painting.title}</p>
          <p className="text-xs text-cream/80 font-body truncate">{shownSize}{scaleNote}</p>
        </div>
        {usesCamera ? (
          <button className={`${round} !w-auto px-4 gap-2 text-xs font-body`} onClick={() => show({ kind: 'room', room: firstRoom(size) })}>
            <Sofa size={18} /> {t('wallRooms')}
          </button>
        ) : isHandheld() ? (
          <button className={`${round} !w-auto px-4 gap-2 text-xs font-body`} onClick={openCamera}>
            <Camera size={18} /> {t('wallCamera')}
          </button>
        ) : null}
        <button className={round} onClick={onClose} aria-label={t('close')}>
          <X size={22} />
        </button>
      </div>

      {/* Camera or room picture, with the painting */}
      <div ref={areaRef} className={usesCamera ? 'absolute inset-0' : 'relative flex-1 min-h-0'}>
        <div
          ref={stageRef}
          data-testid="wall-stage"
          className={`absolute overflow-hidden touch-none ${locked ? '' : 'cursor-grab active:cursor-grabbing'}`}
          style={{ width: stage.w, height: stage.h, left: (area.w - stage.w) / 2, top: (area.h - stage.h) / 2 }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onLostPointerCapture={onPointerUp}
        >
          {usesCamera ? (
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className="absolute inset-0 w-full h-full object-cover pointer-events-none"
              onLoadedMetadata={(e) => setVideo({ w: e.currentTarget.videoWidth, h: e.currentTarget.videoHeight })}
              onResize={(e) => setVideo({ w: e.currentTarget.videoWidth, h: e.currentTarget.videoHeight })}
            />
          ) : (
            <img
              ref={backRef}
              key={roomView ? sceneKey : photoUrl}
              src={scene.kind === 'room' ? `/rooms/${scene.room.id}-${upright ? 'port' : 'land'}.webp` : photoUrl}
              alt=""
              draggable={false}
              className="absolute inset-0 w-full h-full pointer-events-none"
            />
          )}
          <img
            ref={paintingRef}
            src={painting.image_url}
            alt={painting.title}
            draggable={false}
            onLoad={(e) => setRatio(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)}
            className={`absolute left-0 top-0 max-w-none pointer-events-none transition-opacity duration-300 ${ready && live ? 'opacity-100' : 'opacity-0'}`}
            style={{
              width,
              height,
              transformOrigin: '0 0',
              boxShadow: SHADOWS.map(([down, blur, dark]) => `0 ${down * cm}px ${blur * cm}px rgba(0,0,0,${dark})`).join(', '),
            }}
          />
        </div>
      </div>

      {/* Controls */}
      <div className={`${shot ? 'invisible' : ''} relative z-10 shrink-0 px-4 pb-4 ${usesCamera ? 'mt-auto pt-20 bg-gradient-to-t from-ink/90 via-ink/65 to-ink/0 pointer-events-none [&>*]:pointer-events-auto' : 'pt-3'}`}>
        <p role="status" className={`mx-auto max-w-md md:max-w-2xl text-center text-[13px] leading-snug font-body mb-3 ${notice ? 'bg-cream text-ink px-4 py-2.5' : 'text-cream/90'}`}>{hint}</p>

        {usesCamera ? (
          <div className="mx-auto max-w-sm grid grid-cols-3 items-center">
            <button className={tool} onClick={reset} disabled={!live}>
              <RotateCcw size={22} /> {t('wallReset')}
            </button>
            <button className={tool} onClick={capture} disabled={!live || !ready}>
              <span aria-hidden="true" className="w-14 h-14 rounded-full border-[3px] border-cream p-[3px]"><span className="block w-full h-full rounded-full bg-cream" /></span>
              {t('wallCapture')}
            </button>
            <button className={tool} onClick={toggleSet} disabled={!live || !ready} aria-pressed={locked}>
              {locked ? <LockOpen size={22} /> : <Lock size={22} />} {t(locked ? 'wallMove' : 'wallSet')}
            </button>
          </div>
        ) : (
          <div className="flex flex-col md:flex-row items-center justify-center gap-3 md:gap-8">
            <div className="flex justify-center gap-2 md:gap-3 w-full max-w-[33rem]">
              {ROOMS.map((room) => (
                <button
                  key={room.id}
                  className={`${thumb(scene.kind === 'room' && scene.room.id === room.id)}`}
                  onClick={() => show({ kind: 'room', room })}
                  aria-label={t(ROOM_LABEL[room.id])}
                  title={t(ROOM_LABEL[room.id])}
                  aria-pressed={scene.kind === 'room' && scene.room.id === room.id}
                >
                  <img src={`/rooms/${room.id}-thumb.webp`} alt="" draggable={false} className="w-full h-full object-cover" />
                </button>
              ))}
              <button className={`${thumb(scene.kind === 'photo')} !opacity-100 bg-cream/15 hover:bg-cream/25 flex flex-col items-center justify-center gap-0.5 text-[10px] leading-tight font-body`} onClick={() => fileRef.current?.click()}>
                <ImagePlus size={18} /> {t('wallOwnPhoto')}
              </button>
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onPhoto} />
            </div>
            <div className="grid grid-cols-4 items-start gap-2 w-full max-w-sm">
              <button className={tool} onClick={reset}><RotateCcw size={20} /> {t('wallReset')}</button>
              <button className={tool} onClick={() => moveBy(0, 0, 1 / 1.1)}><Minus size={20} /> {t('wallSmaller')}</button>
              <button className={tool} onClick={() => moveBy(0, 0, 1.1)}><Plus size={20} /> {t('wallLarger')}</button>
              <button className={tool} onClick={capture} disabled={!ready}><Camera size={20} /> {t('wallCapture')}</button>
            </div>
          </div>
        )}
      </div>

      {/* The captured picture */}
      {shot && (
        <div className="absolute inset-0 z-20 bg-ink flex flex-col" role="group" aria-label={t('wallYourPicture')}>
          <div className="flex-1 min-h-0 p-4 md:p-8 flex items-center justify-center">
            <img src={shot.url} alt={t('wallYourPicture')} className="max-w-full max-h-full object-contain" style={{ WebkitTouchCallout: 'default' }} />
          </div>
          <div className="shrink-0 flex flex-wrap justify-center gap-3 px-4 pb-6">
            <button className={`${pill} border border-cream/60 hover:bg-cream/15`} onClick={closeShot} autoFocus>{t('wallBack')}</button>
            <a className={`${pill} ${canShare ? 'border border-cream/60 hover:bg-cream/15' : 'bg-cream text-ink hover:bg-white'}`} href={shot.url} download={shot.file.name}>
              <Download size={16} /> {t('wallSave')}
            </a>
            {canShare && (
              <button className={`${pill} bg-cream text-ink hover:bg-white`} onClick={share}><Share2 size={16} /> {t('wallShare')}</button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
