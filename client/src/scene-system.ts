// ------------------------------------------------- shared scene system
// One character system for every scene （せんせい「洞窟のなかの
// キャラ表示システムは庭と同じでいいよ」「とりあえず洞窟だけ
// 別システムで動いてるよね？重い」「洞窟のなかでもつまめる
// ようにしたい」, 2026-12-14): the garden and the expedition map
// (cave / explore / hunt / onsen) measure their stage the same way
// (useSceneMeasure), move residents with the same stepped glide
// driver (useSteppedGlide — rAF, whole-device-pixel positions,
// re-render only when a snapped position actually changes), and
// answer the hand with the same touch gestures (useResidentTouch —
// poke / pet / tickle / hug / pinch-lift / swing / drop). A scene
// owns only its content policy through callbacks: where a dropped
// resident lands, what special landings exist (the garden's pond
// and towers), what grabbing interrupts. The cave is not a second
// engine with its own timer any more; it is the garden's system
// pointed at a different map.

import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";

export type TouchKind =
  | "poke" | "angry" | "lift" | "landGentle" | "landHard" | "pet"
  | "dizzyPet" | "tickle" | "hug" | "jump" | "dizzy" | "sleepyTouch" | "found"
  | "splash" | "splashWake";

// One-shot whole-device-pixel offsets driven by the touch FX loop (poke
// hop, jump arc, hug bob, tickle wiggle, dizzy sway). Always integers of
// device pixels — the anti-shimmer rule applies to effects too.
export interface FxState {
  dx: number;
  dy: number;
  pose?: string; // pixel-atlas state override while the effect runs
  hearts?: boolean;
  dizzyStars?: boolean;
  splash?: boolean; // 💦 burst while a pond / river dunking plays out
  dust?: boolean; // 💨 dust burst at the feet on a crash landing
  stars?: boolean; // ⭐ impact stars flying on a hard landing
  crashText?: string; // onomatopoeia pop (ストンッ / ガシャーン！) over the head
  squash?: boolean; // sprite squashes flat and rebounds on impact
}

export interface Px {
  x: number;
  y: number;
}
export interface Pct {
  x: number;
  y: number;
}

// One-shot scene events (touch bubble, gift poses, tantrum) are App
// state keyed by Date.now() and outlive the scene that played them.
// A scene mounting later (garden ⇄ tent ⇄ house ⇄ cave) starts its
// "already played" ref at the current key when that event is stale,
// so the last bubble / pose / rampage is not replayed on every view
// switch; an event from the last moment (a reply landing as the view
// flips) still plays.
const STALE_SCENE_EVENT_MS = 3000;
export function staleEventKey(ev: { key: number } | null | undefined): number {
  return ev && Date.now() - ev.key > STALE_SCENE_EVENT_MS ? ev.key : 0;
}

// Stage measurement + sprite cell sizing, identical in every scene:
// the standing target width (~9.5% of the stage) rounded so each
// logical pixel is a whole number of device pixels. Sleeping
// residents use the same cell — the lying pose lives inside the same
// 48x64 cell. There is no depth scaling: a resident is the same size
// at the back of the cave as at the front, exactly as in the garden.
export function useSceneMeasure<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0, dpr: 1 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      setSize({ w: rect.width, h: rect.height, dpr: window.devicePixelRatio || 1 });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const measured = size.w > 0;
  const dpr = size.dpr;
  const snapPx = (v: number) => Math.round(v * dpr) / dpr;
  const cellScale = Math.max(1, Math.round(((size.w * 0.095) * dpr) / 48));
  const cellW = (cellScale * 48) / dpr;
  const cellH = (cellScale * 64) / dpr;
  // Feet anchor: a resident's % position is where their feet land,
  // 17px (≈ the name tag's height) past the sprite cell.
  const anchorH = cellH + 17;
  return { ref, size, measured, dpr, snapPx, cellScale, cellW, cellH, anchorH };
}

// Free-fall timing: a short drop lands almost at once; a fall from
// tower height takes a beat longer, and the driver's t² easing
// makes it arrive much faster than it started — ストン, not a
// stroll through the air.
export const fallDurMs = (dropPx: number) =>
  Math.round(Math.max(170, Math.min(600, 105 + Math.sqrt(Math.max(0, dropPx)) * 30)));

// One glide = a chain of straight segments (waypoints from the
// garden's pond detour routing; a single point everywhere else).
// Each segment gets its own duration from its length at the scene's
// stroll speed, so short hops and long crossings alike move at the
// same unhurried pace.
export interface GlideAnim {
  pts: Px[];
  seg: number;
  fromX: number;
  fromY: number;
  start: number;
  dur: number;
  // A free-fall (dropped from the hand, tumbled off a tower):
  // gravity easing instead of the stroll ease, and the landing
  // effects fire from onLand the moment the fall completes.
  fall?: { onLand: () => void };
  // A plain arrival callback (the expedition planner's next phase).
  onArrive?: () => void;
}

// The stepped glide driver. Rendered anchor positions are px,
// always snapped to whole device pixels; movement is driven from JS
// (requestAnimationFrame), never a CSS transition: a transition
// interpolates fractional px for the whole glide, which makes
// pixelated dots crawl/shimmer while walking and as the sprite
// slows to a stop. Frames whose snapped positions did not change
// skip the re-render entirely, so a still scene costs nothing —
// the property the cave's old 110 ms whole-scene timer lacked.
export function useSteppedGlide(opts: {
  snapPx: (v: number) => number;
  dpr: number;
  // Segment duration for a stroll of distPx (the scene's pace policy:
  // the garden's rampage dash / tag speed / home trot, the cave's
  // plain map pace).
  segMs: (distPx: number, id?: string) => number;
  // Per-frame pin pass over the freshly computed positions (the
  // garden's shoulder-carry lock). Runs inside the driver so the
  // pinned resident moves as one body with their carrier.
  pin?: (next: Record<string, Px>) => void;
}) {
  const optsRef = useRef(opts);
  optsRef.current = opts;
  const [rendered, setRendered] = useState<Record<string, Px>>({});
  const renderedRef = useRef(rendered);
  renderedRef.current = rendered;
  const [moving, setMoving] = useState<Record<string, boolean>>({});
  const [facing, setFacing] = useState<Record<string, number>>({});
  const animRef = useRef<Record<string, GlideAnim>>({});
  // Landing callbacks waiting for the scene's target-change effect
  // to build the next animation as a fall (keyed by resident id).
  // Set by the drop handler / tower collapse just before the
  // position changes, so the fall runs to the real target.
  const fallNextRef = useRef<Record<string, () => void>>({});
  const rafRef = useRef(0);

  const startGlides = () => {
    if (rafRef.current) return;
    const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    const step = () => {
      rafRef.current = 0;
      const o = optsRef.current;
      const anims = animRef.current;
      let anyActive = false;
      const next = { ...renderedRef.current };
      for (const id of Object.keys(anims)) {
        const a = anims[id];
        if (!a) continue;
        const dest = a.pts[a.seg];
        if (!dest) {
          delete anims[id];
          continue;
        }
        // Progress from performance.now() only, clamped to [0, 1]: the
        // rAF callback timestamp and performance.now() can diverge in
        // virtual-time environments, and an unclamped negative t makes
        // the easing explode and flings the sprite off-screen.
        const t = Math.max(0, Math.min(1, (performance.now() - a.start) / a.dur));
        // Falls accelerate (t² — slow at the hand, fast at the
        // ground); strolls keep the gentle ease-in-out.
        const e = a.fall ? t * t : easeInOut(t);
        next[id] = {
          x: o.snapPx(a.fromX + (dest.x - a.fromX) * e),
          y: o.snapPx(a.fromY + (dest.y - a.fromY) * e),
        };
        if (t < 1) {
          anyActive = true;
        } else if (a.seg + 1 < a.pts.length) {
          // Arrived at a waypoint: chain straight into the next segment.
          const nd = a.pts[a.seg + 1] as Px;
          a.fromX = dest.x;
          a.fromY = dest.y;
          a.seg += 1;
          a.start = performance.now();
          a.dur = o.segMs(Math.hypot(nd.x - dest.x, nd.y - dest.y), id);
          if (Math.abs(nd.x - dest.x) > o.dpr) {
            setFacing((f) => ({ ...f, [id]: nd.x < dest.x ? -1 : 1 }));
          }
          anyActive = true;
        } else {
          next[id] = { x: dest.x, y: dest.y };
          const onLand = a.fall?.onLand;
          const onArrive = a.onArrive;
          delete anims[id];
          setMoving((m) => (m[id] ? { ...m, [id]: false } : m));
          // The fall has landed: crash effects (dust, squash, the
          // ガシャーン pop, the impact stagger) fire now, on the
          // ground, not back when the hand let go.
          if (onLand) onLand();
          if (onArrive) onArrive();
        }
      }
      if (o.pin) o.pin(next);
      // Positions are snapped to whole device pixels, so most frames of a
      // slow glide land on the same values: skip the re-render then.
      const prevRendered = renderedRef.current;
      const nextIds = Object.keys(next);
      const changed =
        nextIds.length !== Object.keys(prevRendered).length ||
        nextIds.some((id) => {
          const p = prevRendered[id];
          const n = next[id];
          return !p || !n || p.x !== n.x || p.y !== n.y;
        });
      if (changed) {
        renderedRef.current = next;
        setRendered(next);
      }
      if (anyActive) rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
  };

  // Arm the next animation built for a resident as a free-fall with
  // this landing callback. If nothing consumes the arm within a
  // moment (the target never actually changed — dropped back onto
  // the very spot they were lifted from), it expires unused instead
  // of ambushing a later stroll.
  const armFall = (id: string, onLand: () => void) => {
    fallNextRef.current[id] = onLand;
    window.setTimeout(() => {
      if (fallNextRef.current[id] === onLand) delete fallNextRef.current[id];
    }, 600);
  };

  // Place a resident exactly, no glide (spawn, settle, gentle
  // set-down on the cave floor).
  const jumpTo = (id: string, pt: Px) => {
    delete animRef.current[id];
    const next = { ...renderedRef.current, [id]: pt };
    renderedRef.current = next;
    setRendered(next);
    setMoving((m) => (m[id] ? { ...m, [id]: false } : m));
  };

  const cancelGlide = (id: string) => {
    delete animRef.current[id];
    setMoving((m) => (m[id] ? { ...m, [id]: false } : m));
  };

  // Glide one resident to a px destination (the expedition map's
  // walks and falls; the garden builds its own multi-segment anims
  // from its target effect). A fall gets gravity timing and no walk
  // cycle; a stroll plays the walk cycle for its duration.
  const glideTo = (
    id: string,
    dest: Px,
    glideOpts?: { durMs?: number; onArrive?: () => void; fall?: { onLand: () => void } },
  ) => {
    const cur = renderedRef.current[id];
    if (!cur) {
      jumpTo(id, dest);
      if (glideOpts?.fall) glideOpts.fall.onLand();
      else if (glideOpts?.onArrive) glideOpts.onArrive();
      return;
    }
    const dist = Math.hypot(dest.x - cur.x, dest.y - cur.y);
    if (dist < 1) {
      jumpTo(id, dest);
      if (glideOpts?.fall) glideOpts.fall.onLand();
      else if (glideOpts?.onArrive) glideOpts.onArrive();
      return;
    }
    const o = optsRef.current;
    if (!glideOpts?.fall) {
      if (Math.abs(dest.x - cur.x) > o.dpr) {
        setFacing((f) => ({ ...f, [id]: dest.x < cur.x ? -1 : 1 }));
      }
      setMoving((m) => ({ ...m, [id]: true }));
    } else {
      setMoving((m) => (m[id] ? { ...m, [id]: false } : m));
    }
    animRef.current[id] = {
      pts: [dest],
      seg: 0,
      fromX: cur.x,
      fromY: cur.y,
      start: performance.now(),
      dur: glideOpts?.durMs ?? o.segMs(dist, id),
      ...(glideOpts?.fall ? { fall: glideOpts.fall } : {}),
      ...(glideOpts?.onArrive ? { onArrive: glideOpts.onArrive } : {}),
    };
    startGlides();
  };

  // Stop the glide loop on unmount.
  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    };
  }, []);

  return {
    rendered,
    setRendered,
    renderedRef,
    moving,
    setMoving,
    facing,
    setFacing,
    animRef,
    fallNextRef,
    startGlides,
    armFall,
    jumpTo,
    cancelGlide,
    glideTo,
  };
}

// ------------------------------------------------------ touch gestures
// One pointer state machine for every scene. While a pointer is
// down on a resident, the mode resolves with this priority:
//   travel >= 46% of sprite height ......... LIFT (pinch up & carry)
//   head zone + small horizontal reversals . PET （頭をなでなで)
//   body zone + rapid small reversals ...... TICKLE
//   held still for 600 ms .................. HUG (then drag = lift)
// On release:
//   fast upward flick (vertical-dominant) .. JUMP
//   quick small tap ........................ POKE (spam -> ANGRY)
//   after LIFT ............................. land: the scene's
//     landingSpot decides the ground, gentle vs hard by drop
//     height, pair talk when placed next to an awake resident.
// Sleeping residents can be picked up and carried still asleep, and
// even swung — but the wake only lands with the landing: a sleeper
// swung dizzy wakes startled into the dizziness when set down.
// Gentle touches never wake anyone, and a collapsed resident is
// never lifted at all (unconscious, not asleep).
export interface TouchLandingCtx {
  feetPct: Pct;
  heldPos: Px | null;
  sleeping: boolean;
  cancelled: boolean;
  frozen: boolean;
}

export interface ResidentTouchOpts {
  stageRef: { current: HTMLElement | null };
  size: { w: number; h: number };
  cellW: number;
  cellH: number;
  anchorH: number;
  dpr: number;
  snapPx: (v: number) => number;
  // A server-generated touch line; shown as that speaker's bubble.
  touchLine: { speaker: string; text: string; key: number } | null;
  // Scenes holding only some residents (the cave party) gate the
  // bubble to their own cast; the garden accepts everyone.
  acceptTouchSpeaker?: (id: string) => boolean;
  isSleeping: (id: string) => boolean;
  isCollapsed: (id: string) => boolean;
  isFrozen: (id: string) => boolean;
  onSelect: (id: string) => void;
  onTouch: (id: string, kind: TouchKind, nearId?: string) => void;
  // Grab-time interruptions the scene owns (the garden dissolves a
  // rescue carry / prop gag / tower; the cave pauses the actor).
  onGrab?: (id: string) => void;
  // The hand let go of a lifted resident (the garden closes a
  // held-over-the-fire span and re-plans a frozen rescue).
  onLiftRelease?: (id: string, ctx: { frozen: boolean; cancelled: boolean }) => void;
  // A held resident is being carried sideways (the scene turns
  // their face toward the travel).
  onHeldDrag?: (id: string, dx: number) => void;
  // Any gesture ended (tap / pet / lift alike): the cave resumes
  // the actor it paused at grab time.
  onGestureEnd?: (id: string) => void;
  // Scene-specific landings that pre-empt the ordinary one (the
  // garden's pond dunking and tower formation). Return true when
  // the landing is fully handled.
  trySpecialLanding?: (id: string, ctx: TouchLandingCtx) => boolean;
  // The ground a dropped resident lands on, in stage %.
  landingSpot: (id: string, feetPct: Pct) => Pct & { key?: string };
  // Feet position if the held position is somehow missing (the
  // garden's current spot for that resident).
  fallbackFeet?: (id: string) => Pct;
  // Commit the landing spot to the scene's own position state.
  placeAt: (
    id: string,
    spot: Pct & { key?: string },
    ctx: { dropPx: number; spotPx: Px },
  ) => void;
  // Start the free-fall to the landing spot: the garden arms its
  // target effect (armFall), the cave glides straight there.
  beginFall: (id: string, spotPx: Px, dropPx: number, onLand: () => void) => void;
  // The fall starts where the hand let go, not where the glide
  // last left the sprite.
  setRenderedPos: (id: string, pt: Px) => void;
  // An awake resident close enough to the landing spot for the
  // placed-next-to pair conversation.
  nearResident?: (id: string, spot: Pct) => string | undefined;
  // Tap pre-emption (the garden's hide-and-seek find).
  onTapSpecial?: (id: string) => boolean;
  // A hard landing rattles the whole stage for a beat.
  shakeStage?: () => void;
}

interface FxProg {
  kind: "hop" | "jump" | "bob" | "wiggle" | "sway" | "flail" | "petstill" | "landbounce" | "stomp";
  start: number;
  dur: number; // ms; Infinity while held / petted
  pose?: string;
  hearts?: boolean;
  dizzyStars?: boolean;
  splash?: boolean;
  dust?: boolean;
  stars?: boolean;
  crashText?: string;
  squash?: boolean;
  amp: number; // device px
}

interface Gesture {
  id: string;
  pointerId: number;
  startX: number;
  startY: number;
  startT: number;
  zone: "head" | "body";
  mode: "undecided" | "pet" | "tickle" | "lift" | "hug";
  lastX: number;
  lastY: number;
  lastMoveT: number;
  dirX: number;
  segTravel: number;
  reversals: { t: number; amp: number }[];
  moved: boolean;
  petMs: number;
  petCalledAt: number;
  tickleMs: number;
  tickleCalled: boolean;
  tickleCounted: boolean;
  swing: number;
  liftSleeping: boolean; // picked up while normally asleep (not collapsed)
  swingWoke: boolean; // swing meter filled while liftSleeping: wake + dizzy on landing
  samples: { t: number; x: number; y: number }[];
  grabDX: number;
  grabDY: number;
  liftCalled: boolean;
}

export function useResidentTouch(opts: ResidentTouchOpts) {
  const optsRef = useRef(opts);
  optsRef.current = opts;

  // A touch bubble overrides the event bubble on that resident while
  // it lasts; fx holds the per-resident effect offsets/poses.
  const [touchBubble, setTouchBubble] = useState<{ id: string; text: string; key: number } | null>(null);
  const touchBubbleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showTouchBubble = (id: string, text: string) => {
    if (optsRef.current.isFrozen(id) && text !== "…。") return; // 氷漬けの反応は「…。」だけ
    if (touchBubbleTimer.current) clearTimeout(touchBubbleTimer.current);
    setTouchBubble({ id, text, key: Date.now() });
    touchBubbleTimer.current = setTimeout(() => setTouchBubble(null), 4200);
  };
  const [fx, setFx] = useState<Record<string, FxState>>({});
  const fxRef = useRef<Record<string, FxState>>({});
  fxRef.current = fx;
  // Who is currently pinched up in the air (rendered at the pointer).
  const [held, setHeld] = useState<{ id: string; x: number; y: number } | null>(null);
  const heldRef = useRef<{ id: string; x: number; y: number } | null>(null);
  heldRef.current = held;
  // Post-swing dizziness per resident (until-timestamp).
  const dizzyUntilRef = useRef<Record<string, number>>({});
  const dizzyNow = (id: string) => (dizzyUntilRef.current[id] ?? 0) > Date.now();

  const touchLineKeyRef = useRef(staleEventKey(opts.touchLine));
  useEffect(() => {
    const touchLine = optsRef.current.touchLine;
    if (touchLine && touchLine.key !== touchLineKeyRef.current) {
      touchLineKeyRef.current = touchLine.key;
      const accept = optsRef.current.acceptTouchSpeaker;
      if (accept && !accept(touchLine.speaker)) return;
      showTouchBubble(touchLine.speaker, touchLine.text);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opts.touchLine]);

  const fxProgRef = useRef<Record<string, FxProg>>({});
  const fxRafRef = useRef(0);

  const runFxLoop = () => {
    if (fxRafRef.current) return;
    const step = () => {
      fxRafRef.current = 0;
      const now = performance.now();
      const next: Record<string, FxState> = {};
      let active = false;
      for (const [id, p] of Object.entries(fxProgRef.current)) {
        const t = Number.isFinite(p.dur) ? (now - p.start) / p.dur : 0;
        if (Number.isFinite(p.dur) && t >= 1) {
          delete fxProgRef.current[id];
          continue;
        }
        active = true;
        const A = p.amp;
        let dx = 0;
        let dy = 0;
        switch (p.kind) {
          case "hop":
          case "jump":
            dy = -Math.round(Math.sin(Math.min(1, t) * Math.PI) * A);
            break;
          case "landbounce":
            dy = -Math.round(Math.abs(Math.sin(Math.min(1, t) * Math.PI * 2)) * A * (1 - t));
            break;
          case "bob":
            dy = Math.round(Math.sin(now / 260) * A);
            break;
          case "wiggle":
            dx = Math.round(Math.sin(now / 55) * A);
            dy = -Math.round(Math.abs(Math.sin(now / 80)) * optsRef.current.dpr);
            break;
          case "sway":
            dx = Math.round(Math.sin(now / 300) * A);
            break;
          case "flail":
            dy = Math.round(Math.sin(now / 90) * A);
            break;
          case "stomp":
            // 地団駄: fast little hops with a side-to-side shake —
            // the sulk-tantrum flail, played on the spot.
            dx = Math.round(Math.sin(now / 55) * A * 0.7);
            dy = -Math.round(Math.abs(Math.sin(now / 80)) * A);
            break;
          case "petstill":
            break;
        }
        next[id] = { dx, dy, pose: p.pose, hearts: p.hearts, dizzyStars: p.dizzyStars, splash: p.splash, dust: p.dust, stars: p.stars, crashText: p.crashText, squash: p.squash };
      }
      // Rounded offsets repeat across frames (and held poses never move):
      // skip the re-render when nothing changed for anyone.
      const prevFx = fxRef.current;
      const nextIds = Object.keys(next);
      const changed =
        nextIds.length !== Object.keys(prevFx).length ||
        nextIds.some((id) => {
          const p = prevFx[id];
          const n = next[id];
          return (
            !p || !n || p.dx !== n.dx || p.dy !== n.dy || p.pose !== n.pose ||
            p.hearts !== n.hearts || p.dizzyStars !== n.dizzyStars || p.splash !== n.splash ||
            p.dust !== n.dust || p.stars !== n.stars || p.crashText !== n.crashText || p.squash !== n.squash
          );
        });
      if (changed) {
        fxRef.current = next;
        setFx(next);
      }
      if (active) fxRafRef.current = requestAnimationFrame(step);
    };
    fxRafRef.current = requestAnimationFrame(step);
  };
  const startFx = (id: string, prog: Omit<FxProg, "start">) => {
    // 氷漬け: no hops, wiggles, sways, hearts or crash squash — the
    // frozen resident does not react to anything until they thaw.
    if (optsRef.current.isFrozen(id)) return;
    fxProgRef.current[id] = { ...prog, start: performance.now() };
    runFxLoop();
  };
  const stopFx = (id: string) => {
    delete fxProgRef.current[id];
  };
  const startDizzy = (id: string, ms: number) => {
    dizzyUntilRef.current[id] = Date.now() + ms;
    startFx(id, { kind: "sway", dur: ms, pose: "dizzy", amp: Math.round(3 * optsRef.current.dpr), dizzyStars: true });
  };
  const restartSway = (id: string) => {
    startFx(id, {
      kind: "sway",
      dur: Math.max(300, (dizzyUntilRef.current[id] ?? 0) - Date.now()),
      pose: "dizzy",
      amp: Math.round(3 * optsRef.current.dpr),
      dizzyStars: true,
    });
  };

  // The crash a fall ends in, scaled by how far they fell:
  // tier 2 (a real drop) — dust, a squash and a ストンッ;
  // tier 3 (a long fall) — the full ガシャーン！: bigger bounce,
  // flying stars, the stage shakes. The impact stagger (dizzy) is
  // the caller's job, started once this crash has played out.
  const landImpact = (id: string, tier: 2 | 3, pose: string) => {
    const o = optsRef.current;
    if (o.isFrozen(id)) return;
    if (tier === 2) {
      startFx(id, {
        kind: "landbounce",
        dur: 700,
        pose,
        amp: Math.round(4 * o.dpr),
        dust: true,
        squash: true,
        crashText: "ストンッ",
      });
      return;
    }
    startFx(id, {
      kind: "landbounce",
      dur: 850,
      pose,
      amp: Math.round(5 * o.dpr),
      dust: true,
      stars: true,
      squash: true,
      crashText: "ガシャーン！",
    });
    if (o.shakeStage) o.shakeStage();
  };

  // Poke-spam tracking: the 4th poke inside 12 s turns the reaction
  // angry (tickling past the first laugh counts once toward it too).
  const pokeLogRef = useRef<Record<string, number[]>>({});
  const notePoke = (id: string): boolean => {
    const now = Date.now();
    const arr = (pokeLogRef.current[id] ?? []).filter((t) => now - t < 12000);
    arr.push(now);
    pokeLogRef.current[id] = arr;
    return arr.length >= 4;
  };

  const gestureRef = useRef<Gesture | null>(null);
  const hugTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stagePoint = (e: ReactPointerEvent) => {
    const rect = optsRef.current.stageRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const onSpriteDown = (id: string) => (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (gestureRef.current) return;
    const o = optsRef.current;
    e.preventDefault();
    o.onSelect(id);
    if (o.onGrab) o.onGrab(id);
    const el = e.currentTarget;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* capture is best-effort */
    }
    const p = stagePoint(e);
    const rect = el.getBoundingClientRect();
    const grect = o.stageRef.current?.getBoundingClientRect();
    const now = performance.now();
    gestureRef.current = {
      id,
      pointerId: e.pointerId,
      startX: p.x,
      startY: p.y,
      startT: now,
      zone: e.clientY - rect.top < rect.height * 0.42 ? "head" : "body",
      mode: "undecided",
      lastX: p.x,
      lastY: p.y,
      lastMoveT: now,
      dirX: 0,
      segTravel: 0,
      reversals: [],
      moved: false,
      petMs: 0,
      petCalledAt: 0,
      tickleMs: 0,
      tickleCalled: false,
      tickleCounted: false,
      swing: 0,
      liftSleeping: false,
      swingWoke: false,
      samples: [{ t: now, x: p.x, y: p.y }],
      grabDX: p.x - (rect.left - (grect?.left ?? 0)),
      grabDY: p.y - (rect.top - (grect?.top ?? 0)),
      liftCalled: false,
    };
    if (hugTimerRef.current) clearTimeout(hugTimerRef.current);
    hugTimerRef.current = setTimeout(() => {
      const g = gestureRef.current;
      if (!g || g.id !== id || g.mode !== "undecided" || g.moved) return;
      const oo = optsRef.current;
      if (oo.isFrozen(id)) return; // 氷漬け: no reaction
      g.mode = "hug";
      oo.onTouch(id, "hug");
      if (!oo.isSleeping(id)) {
        startFx(id, {
          kind: "bob",
          dur: Infinity,
          pose: "happy",
          amp: Math.max(1, Math.round(1.5 * oo.dpr)),
          hearts: true,
        });
      }
    }, 600);
  };

  const onSpriteMove = (id: string) => (e: ReactPointerEvent) => {
    const g = gestureRef.current;
    if (!g || g.id !== id || e.pointerId !== g.pointerId) return;
    const o = optsRef.current;
    const p = stagePoint(e);
    const now = performance.now();
    const dx = p.x - g.lastX;
    const dy = p.y - g.lastY;
    const stepDist = Math.hypot(dx, dy);
    const dtMs = Math.max(1, now - g.lastMoveT);
    const sleeping = o.isSleeping(id);
    g.samples.push({ t: now, x: p.x, y: p.y });
    if (g.samples.length > 24) g.samples.shift();
    const distFromStart = Math.hypot(p.x - g.startX, p.y - g.startY);
    if (distFromStart > 8) g.moved = true;

    if (g.mode === "lift") {
      // Swing meter: only fast pointer travel charges it, so a slow
      // careful carry never makes anyone dizzy.
      const speed = stepDist / dtMs; // stage px per ms
      if (speed > 0.55) g.swing += (speed - 0.55) * dtMs * 0.06;
      else g.swing = Math.max(0, g.swing - dtMs * 0.01);
      const x = o.snapPx(p.x - g.grabDX);
      const y = o.snapPx(p.y - g.grabDY);
      setHeld((prev) => prev?.id === id && prev.x === x && prev.y === y ? prev : { id, x, y });
      if (Math.abs(dx) > 1 && o.onHeldDrag) o.onHeldDrag(id, dx);
      if (g.swing > 100 && !dizzyNow(id) && !o.isFrozen(id)) {
        if (g.liftSleeping) {
          // Swung around while fast asleep: no mid-air wake — they
          // stay asleep in the hand, and the startled wake + dizzy
          // lands with the landing (see endGesture).
          g.swingWoke = true;
        } else {
          startDizzy(id, 7000);
          o.onTouch(id, "dizzy");
        }
      }
      g.lastX = p.x;
      g.lastY = p.y;
      g.lastMoveT = now;
      return;
    }

    // Reversal tracking (the raw material for pet / tickle detection).
    if (Math.abs(dx) >= 2) {
      const s = Math.sign(dx);
      if (g.dirX !== 0 && s !== g.dirX) {
        g.reversals.push({ t: now, amp: g.segTravel });
        g.segTravel = 0;
        if (g.reversals.length > 8) g.reversals.shift();
      }
      g.dirX = s;
    }
    g.segTravel += stepDist;

    if (g.mode === "undecided" || g.mode === "hug") {
      // A normally sleeping resident can be picked up too (they stay
      // asleep in the air — the sleep pose outranks the touch pose);
      // only a collapsed resident is never lifted.
      if (!o.isCollapsed(id) && distFromStart >= o.cellH * 0.46) {
        if (hugTimerRef.current) clearTimeout(hugTimerRef.current);
        g.mode = "lift";
        g.liftSleeping = sleeping && !o.isFrozen(id);
        stopFx(id);
        setHeld({ id, x: o.snapPx(p.x - g.grabDX), y: o.snapPx(p.y - g.grabDY) });
        startFx(id, {
          kind: "flail",
          dur: Infinity,
          // Pinched up and carried: the dedicated held row — legs
          // kicking （足をバタバタ) — instead of the plain surprised
          // pose. A sleeping resident never shows it (the sleep
          // rows outrank the touch pose in pixelStateFor).
          pose: dizzyNow(id) ? "dizzy" : "held",
          amp: Math.max(1, Math.round(1.2 * o.dpr)),
          dizzyStars: dizzyNow(id),
        });
        if (!g.liftCalled) {
          g.liftCalled = true;
          if (!o.isFrozen(id)) o.onTouch(id, "lift");
        }
      } else if (g.mode === "undecided" && g.zone === "head" && !o.isFrozen(id)) {
        const recent = g.reversals.filter((r) => now - r.t < 1600 && r.amp >= 4 && r.amp <= o.cellW * 0.8);
        if (recent.length >= 2) g.mode = "pet";
      } else if (g.mode === "undecided" && g.zone === "body" && !o.isFrozen(id)) {
        const rapid = g.reversals.filter((r) => now - r.t < 1200 && r.amp <= o.cellW * 0.55);
        if (rapid.length >= 3) g.mode = "tickle";
      }
    }

    if (g.mode === "pet" && !o.isFrozen(id)) {
      if (dtMs < 300) g.petMs += dtMs;
      if (g.petMs > 300 && !fxProgRef.current[id]) {
        startFx(id, { kind: "petstill", dur: Infinity, pose: "happy", hearts: true, amp: 0 });
      }
      if (g.petMs - g.petCalledAt >= 1500) {
        g.petCalledAt = g.petMs;
        if (dizzyNow(id)) {
          // Petting a dizzy resident shortens the dizziness a lot.
          dizzyUntilRef.current[id] = Math.max(Date.now() + 400, (dizzyUntilRef.current[id] ?? 0) - 2600);
          restartSway(id);
          const prog = fxProgRef.current[id];
          if (prog) prog.hearts = true;
          o.onTouch(id, "dizzyPet");
        } else {
          o.onTouch(id, "pet");
        }
      }
    }

    if (g.mode === "tickle" && !sleeping && !o.isFrozen(id)) {
      if (dtMs < 300) g.tickleMs += dtMs;
      if (g.tickleMs > 250 && !fxProgRef.current[id]) {
        startFx(id, { kind: "wiggle", dur: Infinity, pose: "happy", amp: Math.max(1, Math.round(1.6 * o.dpr)) });
      }
      if (!g.tickleCalled && g.tickleMs >= 700) {
        g.tickleCalled = true;
        o.onTouch(id, "tickle");
        if (!g.tickleCounted) {
          g.tickleCounted = true;
          notePoke(id);
        }
      }
    }

    g.lastX = p.x;
    g.lastY = p.y;
    g.lastMoveT = now;
  };

  const endGesture = (id: string) => (e: ReactPointerEvent, cancelled = false) => {
    const g = gestureRef.current;
    if (!g || g.id !== id || e.pointerId !== g.pointerId) return;
    gestureRef.current = null;
    if (hugTimerRef.current) {
      clearTimeout(hugTimerRef.current);
      hugTimerRef.current = null;
    }
    const o = optsRef.current;
    if (o.onGestureEnd) o.onGestureEnd(id);
    const now = performance.now();
    const sleeping = o.isSleeping(id);
    const frozen = o.isFrozen(id);

    if (g.mode === "lift") {
      const heldPos = heldRef.current;
      setHeld(null);
      if (o.onLiftRelease) o.onLiftRelease(id, { frozen, cancelled });
      const feetPct = heldPos
        ? {
            x: ((heldPos.x + o.cellW / 2) / Math.max(o.size.w, 1)) * 100,
            y: ((heldPos.y + o.anchorH * 0.92) / Math.max(o.size.h, 1)) * 100,
          }
        : o.fallbackFeet
          ? o.fallbackFeet(id)
          : { x: 50, y: 52 };
      // Scene-specific landings first (the garden's water dunking
      // and tower formation); the ordinary landing below is shared.
      if (o.trySpecialLanding && o.trySpecialLanding(id, { feetPct, heldPos, sleeping, cancelled, frozen })) {
        return;
      }
      const spot = o.landingSpot(id, feetPct);
      // Drop height: how far the feet hang above the landing ground.
      const dropPx = ((spot.y - feetPct.y) / 100) * o.size.h;
      const spotPx = {
        x: o.snapPx((spot.x / 100) * o.size.w - o.cellW / 2),
        y: o.snapPx((spot.y / 100) * o.size.h - o.anchorH * 0.92),
      };
      const wasDizzy = dizzyNow(id);
      if (heldPos) {
        // The fall starts where the hand let go, not where the glide
        // last left the sprite.
        o.setRenderedPos(id, { x: heldPos.x, y: heldPos.y });
      }
      o.placeAt(id, spot, { dropPx, spotPx });
      if (g.swingWoke) {
        // Set down after being swung around in their sleep: the
        // landing startles them awake straight into the dizziness.
        // The server touch wakes them for real (startled span / nap
        // cleared / morning wake pulled forward) and files the
        // record; here the dizzy sway starts at the landing, not
        // mid-air.
        stopFx(id);
        startDizzy(id, 7000);
        o.onTouch(id, "dizzy");
        return;
      }
      // ---- the fall: released well above the ground, they don't
      // stroll down through the air — they drop, faster and faster,
      // and everything the landing used to do (the bounce, the
      // records, the impact stagger) happens in the landing
      // callback, on the ground, with a crash scaled by the height:
      // a ストンッ for a real drop, a full ガシャーン！ from high up.
      if (frozen) {
        stopFx(id);
        if (!cancelled && dropPx > o.cellH * 0.45) o.beginFall(id, spotPx, dropPx, () => {});
        return;
      }
      if (!cancelled && dropPx > o.cellH * 0.45) {
        if (!sleeping && !wasDizzy) {
          startFx(id, { kind: "petstill", dur: fallDurMs(dropPx), pose: "surprised", amp: 0 });
        } else {
          stopFx(id);
        }
        o.beginFall(id, spotPx, dropPx, () => {
          if (sleeping) {
            // A sleeper dropped from a height thumps into the dust
            // and sleeps on — no record, no waking (the swung-awake
            // case was handled above).
            startFx(id, { kind: "petstill", dur: 520, amp: 0, dust: true });
            return;
          }
          if (wasDizzy) {
            startFx(id, {
              kind: "landbounce",
              dur: 430,
              pose: "dizzy",
              amp: Math.round(3 * o.dpr),
              dizzyStars: true,
              dust: true,
              squash: dropPx > o.cellH * 0.9,
            });
            window.setTimeout(() => {
              if (dizzyNow(id)) restartSway(id);
            }, 430);
            return;
          }
          if (dropPx > o.cellH * 0.9) {
            landImpact(id, 3, "surprised");
            o.onTouch(id, "landHard");
            // The impact stagger starts once the crash has played
            // out; the dizzy clock itself starts at the landing.
            dizzyUntilRef.current[id] = Date.now() + 2600;
            window.setTimeout(() => {
              if (dizzyNow(id)) restartSway(id);
            }, 800);
          } else {
            landImpact(id, 2, "happy");
            o.onTouch(id, "landGentle", o.nearResident ? o.nearResident(id, spot) : undefined);
          }
        });
        return;
      }
      if (wasDizzy) restartSway(id);
      else stopFx(id);
      if (!sleeping && !cancelled) {
        if (!wasDizzy) {
          startFx(id, {
            kind: "landbounce",
            dur: 480,
            pose: dropPx > o.cellH * 0.9 ? "surprised" : "happy",
            amp: Math.round(3 * o.dpr),
          });
        }
        if (dropPx > o.cellH * 0.9) {
          o.onTouch(id, "landHard");
          if (!wasDizzy) startDizzy(id, 2600); // short impact stagger
        } else {
          o.onTouch(id, "landGentle", o.nearResident ? o.nearResident(id, spot) : undefined);
        }
      }
      return;
    }

    if (g.mode === "pet") {
      stopFx(id);
      if (dizzyNow(id)) restartSway(id);
    }
    if (g.mode === "tickle" || g.mode === "hug") stopFx(id);
    if (cancelled || frozen) return;

    // Upward flick -> JUMP. Vertical-dominant only: a sideways flick
    // never throws anyone anywhere.
    const s0 = g.samples.find((s) => now - s.t <= 130) ?? g.samples[0];
    const sN = g.samples[g.samples.length - 1];
    if (s0 && sN && sN.t > s0.t && !sleeping) {
      const vy = (sN.y - s0.y) / (sN.t - s0.t);
      const vx = (sN.x - s0.x) / (sN.t - s0.t);
      if (vy < -0.45 && Math.abs(vy) > 1.6 * Math.abs(vx)) {
        startFx(id, { kind: "jump", dur: 680, pose: "happy", amp: Math.round(o.cellH * 0.8 * o.dpr) });
        o.onTouch(id, "jump");
        return;
      }
    }

    // Quick small tap -> POKE (the 4th in 12 s turns angry). A scene
    // may pre-empt the tap (the garden's hide-and-seek find).
    if (g.mode === "undecided" && now - g.startT < 450 && !g.moved) {
      if (o.onTapSpecial && o.onTapSpecial(id)) return;
      if (sleeping) {
        o.onTouch(id, "sleepyTouch");
        return;
      }
      if (notePoke(id)) {
        startFx(id, { kind: "hop", dur: 380, pose: "angry", amp: Math.round(2.5 * o.dpr) });
        o.onTouch(id, "angry");
        pokeLogRef.current[id] = [];
      } else {
        startFx(id, { kind: "hop", dur: 380, pose: "surprised", amp: Math.round(4 * o.dpr) });
        o.onTouch(id, "poke");
      }
    }
  };

  // Release the touch FX loop + timers on unmount.
  useEffect(() => {
    return () => {
      if (fxRafRef.current) cancelAnimationFrame(fxRafRef.current);
      if (hugTimerRef.current) clearTimeout(hugTimerRef.current);
      if (touchBubbleTimer.current) clearTimeout(touchBubbleTimer.current);
    };
  }, []);

  return {
    touchBubble,
    showTouchBubble,
    fx,
    setFx,
    fxRef,
    held,
    heldRef,
    dizzyUntilRef,
    dizzyNow,
    startFx,
    stopFx,
    startDizzy,
    restartSway,
    landImpact,
    notePoke,
    pokeLogRef,
    onSpriteDown,
    onSpriteMove,
    endGesture,
  };
}
