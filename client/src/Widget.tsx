// The widget: a glanceable, read-only summary of the garden that fits
// the small / medium home-screen frame with no scrolling and no
// controls — tapping it opens the full space (the host handles that).
//
// On top sits a wide picture band of the garden as it looks right now:
// the same stage painting the main space shows (an adopted generated
// painting when there is one, else the built-in stage painting), the
// same phase light and weather over it, and the five residents as
// pixel sprites standing where they are — out on the lawn, by the
// tent, or up by the house. Below the band it shows four things: the
// garden calendar + season, whether today brought a new event (and
// its one-line summary), where the five residents are (counts only),
// and one short line about the weather / garden.

import { useQuery } from "@tanstack/react-query";
import { api, type ApiResponse } from "./api";
import { expeditionAway } from "./away";
import { widgetId, widgetSize } from "./spaceTarget";
import { PIXEL_ATLASES } from "./pixel-data";
import mekabuPixel from "./assets/mekabu-pixel.webp";
import mozukuPixel from "./assets/mozuku-pixel.webp";
import rakashaPixel from "./assets/rakasha-pixel.webp";
import mitoraPixel from "./assets/mitora-pixel.webp";
import noxPixel from "./assets/nox-pixel.webp";
import gardenBare from "./assets/garden-bare.webp";
import gardenStage1 from "./assets/garden-stage1.webp";
import gardenStage2 from "./assets/garden-stage2.webp";
import gardenStage3 from "./assets/garden-stage3.webp";
import gardenStage4 from "./assets/garden-stage4.webp";
import gardenStage5 from "./assets/garden-stage5.webp";
import gardenStage6 from "./assets/garden-stage6.webp";
import gardenStage7 from "./assets/garden-stage7.webp";
import gardenStage8 from "./assets/garden-stage8.webp";
import gardenStage9 from "./assets/garden-stage9.webp";
import gardenStage10 from "./assets/garden-stage10.webp";

function fmtDate(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function nowArgs() {
  const d = new Date();
  return { localHour: d.getHours(), localMinute: d.getMinutes(), localDate: fmtDate(d) };
}

const SEASON_EMOJI: Record<string, string> = {
  spring: "🌸",
  summer: "🌻",
  autumn: "🍂",
  winter: "❄️",
};

const WEATHER: Record<string, { emoji: string; label: string }> = {
  sunny: { emoji: "☀", label: "晴れ" },
  rain: { emoji: "☔", label: "雨" },
  snow: { emoji: "❄", label: "雪" },
};

const PHASE_LABEL: Record<string, string> = {
  morning: "朝",
  day: "昼",
  evening: "夕方",
  night: "夜",
};

// The built-in stage paintings, in build order — the same table the
// main space picks its backdrop from.
const STAGE_BACKDROPS = [
  gardenBare, gardenStage1, gardenStage2, gardenStage3, gardenStage4,
  gardenStage5, gardenStage6, gardenStage7, gardenStage8, gardenStage9,
  gardenStage10,
];

const PIXEL_IMG: Record<string, string> = {
  mekabu: mekabuPixel,
  mozuku: mozukuPixel,
  rakasha: rakashaPixel,
  mitora: mitoraPixel,
  nox: noxPixel,
};

// One still frame of a resident's pixel atlas (the same 48x64-cell
// sheets the main space animates), drawn as a background slice: the
// state's resting frame — frame 0 normally, or the loopFrom frame
// for a state whose opening frames are a one-time intro (the faint
// row starts with the fall itself, so its still is the first
// lying-down frame, not the standing one). A widget is a snapshot,
// so nobody walks — but everybody is recognisably themselves.
function MiniSprite({ id, state, height }: { id: string; state: string; height: number }) {
  const def = PIXEL_ATLASES[id];
  const st = def?.states[state] ?? def?.states.idle;
  const img = PIXEL_IMG[id];
  if (!def || !st || !img) return null;
  const w = Math.round((height * 48) / 64);
  const still = Math.min(st.loopFrom ?? 0, st.frames - 1);
  return (
    <span
      aria-hidden
      className="block [image-rendering:pixelated]"
      style={{
        width: w,
        height,
        backgroundImage: `url(${img})`,
        backgroundSize: `${w * def.cols}px ${height * def.rows}px`,
        backgroundPosition: `${-still * w}px ${-st.row * height}px`,
        backgroundRepeat: "no-repeat",
      }}
    />
  );
}

type WorldData = ApiResponse<typeof api, "getWorld">;

// Where each resident stands in the band, as feet positions in % of
// the painting (x across, y down) — the same convention as the main
// space's spots. Out on the lawn they spread over the foreground;
// tent sleepers gather by the tent on the left; housemates up by the
// house. When the displayed painting has measured anchors, its own
// spots win, like in the main space.
const LAWN_SPOTS = [
  { x: 47, y: 78 }, { x: 36, y: 85 }, { x: 59, y: 81 }, { x: 70, y: 87 },
  { x: 26, y: 89 }, { x: 53, y: 91 }, { x: 79, y: 79 }, { x: 18, y: 81 },
];
const TENT_SPOTS = [
  { x: 9, y: 71 }, { x: 20, y: 68 }, { x: 30, y: 72 }, { x: 14, y: 77 }, { x: 25, y: 76 },
];
const HOUSE_SPOTS = [
  { x: 24, y: 62 }, { x: 17, y: 67 }, { x: 31, y: 67 }, { x: 21, y: 71 }, { x: 28, y: 71 },
];

function GardenBand({
  data,
  height,
  spriteHeight,
  overlayCalendar,
  overlayWeather,
  narrow,
}: {
  data: WorldData;
  height: number;
  spriteHeight: number;
  overlayCalendar?: string;
  overlayWeather?: string;
  narrow?: boolean;
}) {
  const stage = data.build.stage;
  const frontier = data.kaitaku.active;
  // The painting on screen in the main space: the newest adopted
  // generated painting at or below the current stage, else the
  // built-in painting for the stage. A frontier land has no built-in
  // painting — until its own is adopted, a simple drawn stand-in
  // (tent + the land's nature) bridges the gap.
  let displayedBgStage: number | null = null;
  for (let s = stage; s >= 0; s--) {
    if (data.build.bgUrls[String(s)]) {
      displayedBgStage = s;
      break;
    }
  }
  const backdrop =
    (displayedBgStage != null ? data.build.bgUrls[String(displayedBgStage)] : undefined) ??
    (frontier ? undefined : STAGE_BACKDROPS[stage] ?? gardenBare);
  const anchors = displayedBgStage != null ? data.build.bgAnchors[String(displayedBgStage)] : undefined;

  const lawnSpots = (() => {
    if (anchors) {
      const named = ["plaza", "flowers", "pondside", "meadow", "tree", "bench", "gate", "bonfire"]
        .map((k) => anchors.spots[k])
        .filter((p): p is { x: number; y: number } => !!p);
      if (named.length >= 3) return named;
    }
    return LAWN_SPOTS;
  })();
  const tentSpots = anchors && anchors.tentSpots.length > 0 ? anchors.tentSpots : TENT_SPOTS;
  const houseBase = anchors?.spots.house ?? HOUSE_SPOTS[0]!;
  const houseSpots = HOUSE_SPOTS.map((p, i) =>
    i === 0 ? houseBase : { x: houseBase.x + (p.x - 24), y: houseBase.y + (p.y - 62) },
  );

  const collapsedIds = new Set(data.collapsed.map((c) => c.id));
  const cryingIds = new Set(data.crying.map((c) => c.id));
  const nappingIds = new Set(data.napping);
  const spriteState = (r: WorldData["residents"][number]): string => {
    if (collapsedIds.has(r.id)) return "faint";
    if (cryingIds.has(r.id)) return "cry";
    if (r.state === "asleep" || nappingIds.has(r.id)) return r.location === "outdoor" ? "sleepGround" : "sleep";
    if (r.state === "startled") return "surprised";
    return "idle";
  };

  // 探検に出ている子は庭にいない (the main space's rule): the away
  // party is not drawn on the garden band.
  const awayIds = expeditionAway(data).ids;
  const byLocation = (loc: string) =>
    data.residents.filter((r) => r.location === loc && !awayIds.includes(r.id));
  const placed: { id: string; state: string; x: number; bottom: number; z: number }[] = [];
  const place = (group: WorldData["residents"], spots: { x: number; y: number }[]) => {
    group.forEach((r, i) => {
      const spot = spots[i % spots.length] ?? { x: 50, y: 80 };
      // The band is a low slice of the painting anchored on its
      // foreground, so a feet y of ~62-91% maps to a bottom offset
      // inside the band: deeper in the painting = higher in the band.
      const bottom = Math.max(3, Math.min(30, (91 - spot.y) * 1.05));
      placed.push({ id: r.id, state: spriteState(r), x: spot.x, bottom, z: Math.round(spot.y) });
    });
  };
  place(byLocation("outdoor"), lawnSpots);
  place(byLocation("tent"), tentSpots);
  place(byLocation("indoor"), houseSpots);
  placed.sort((a, b) => a.z - b.z);

  const phase = data.phase;
  const theme = data.kaitaku.theme;
  // 🌨️ the blizzard is its own roll, separate from the sky's weather
  // (snow land + flood flag) — it blows even under a sunny sky.
  const blizzard = data.kaitaku.active && theme === "snow" && data.kaitaku.flood;

  return (
    <div
      role="img"
      aria-label={`今の庭の様子（${PHASE_LABEL[phase] ?? ""}・${blizzard ? "吹雪" : WEATHER[data.weather]?.label ?? ""}）`}
      className={`relative isolate shrink-0 overflow-hidden rounded-[var(--radius)] bg-[#79a95c] ${narrow ? "w-[78%] self-center" : "w-full"}`}
      style={{ height }}
    >
      {backdrop ? (
        <img
          src={backdrop}
          alt=""
          draggable={false}
          className="absolute inset-0 h-full w-full object-cover"
          style={{ objectPosition: "50% 82%" }}
        />
      ) : (
        // Frontier land whose painting is still being drawn: a soft
        // stand-in landscape — sky, ground, the camp tent and the
        // land's own nature.
        <div aria-hidden className="absolute inset-0">
          <div
            className="absolute inset-0"
            style={{
              background:
                phase === "night"
                  ? "linear-gradient(to bottom, #1c2440 0%, #2c3a5e 55%, #3d4a3a 56%, #2e4423 100%)"
                  : theme === "desert"
                    ? "linear-gradient(to bottom, #aee3f5 0%, #f7e3ac 55%, #ecd28f 56%, #d9b96a 100%)"
                    : theme === "snow"
                      ? "linear-gradient(to bottom, #b8d4ea 0%, #e8f1f8 55%, #f4f8fb 56%, #d7e5ef 100%)"
                    : theme === "seaside"
                      ? "linear-gradient(to bottom, #aee3f5 0%, #cdeffd 45%, #7fc4de 56%, #e8d9a0 72%, #9db873 100%)"
                      : "linear-gradient(to bottom, #aee3f5 0%, #dff3d8 55%, #a8cc8a 56%, #79a95c 100%)",
            }}
          />
          <span className="absolute text-[15px]" style={{ left: "6%", bottom: "16%" }}>⛺</span>
          {data.build.unlocked.includes("bonfire") && (
            <span className="absolute text-[11px]" style={{ left: "22%", bottom: "12%" }}>🔥</span>
          )}
          <span className="absolute text-[13px]" style={{ left: "58%", bottom: "30%" }}>
            {theme === "desert" ? "🌵" : theme === "seaside" ? "🌴" : theme === "snow" ? "🌲" : "🌲"}
          </span>
          <span className="absolute text-[11px]" style={{ left: "76%", bottom: "24%" }}>
            {theme === "desert" ? "🏜️" : theme === "seaside" ? "🌊" : theme === "snow" ? "♨️" : "🌳"}
          </span>
          <span className="absolute text-[10px]" style={{ left: "88%", bottom: "34%" }}>
            {theme === "desert" ? "🌵" : theme === "seaside" ? "🐚" : theme === "snow" ? "🏔️" : "🌲"}
          </span>
        </div>
      )}

      {/* phase light over the painting, as in the main space */}
      {phase === "morning" && <div className="pointer-events-none absolute inset-0 bg-amber-200/20" aria-hidden />}
      {phase === "evening" && <div className="pointer-events-none absolute inset-0 bg-orange-400/15" aria-hidden />}
      {phase === "night" && (
        <div className="pointer-events-none absolute inset-0" aria-hidden>
          <div className="absolute inset-0 bg-indigo-950/45" />
          <span className="star-twinkle absolute text-[11px] text-white" style={{ left: "12%", top: "10%" }}>✦</span>
          <span className="star-twinkle absolute text-[11px] text-white" style={{ left: "46%", top: "6%", animationDelay: "0.8s" }}>✦</span>
          <span className="star-twinkle absolute text-[11px] text-white" style={{ left: "72%", top: "14%", animationDelay: "1.5s" }}>✦</span>
        </div>
      )}

      {/* weather over the painting */}
      {data.weather === "rain" && !blizzard && (
        <div className="pointer-events-none absolute inset-0" aria-hidden>
          {Array.from({ length: 10 }, (_, i) => (
            <span
              key={i}
              className="rain-drop"
              style={{ left: `${(i * 37 + 5) % 100}%`, animationDelay: `${(i % 5) * 0.14}s`, animationDuration: `${0.6 + (i % 3) * 0.12}s` }}
            />
          ))}
        </div>
      )}
      {data.weather === "snow" && !blizzard && (
        <div className="pointer-events-none absolute inset-0" aria-hidden>
          {Array.from({ length: 8 }, (_, i) => (
            <span
              key={i}
              className="snow-flake text-[8px]"
              style={{ left: `${(i * 29 + 8) % 100}%`, animationDelay: `${(i % 4) * 1.1}s`, animationDuration: `${4.5 + (i % 3)}s` }}
            >
              ❄
            </span>
          ))}
        </div>
      )}
      {data.rainbow && !blizzard && (
        <span aria-hidden className="absolute text-[13px]" style={{ right: "4%", top: "6%" }}>🌈</span>
      )}
      {/* 🌨️ wind-driven streaks in front of everyone, as in the garden */}
      {blizzard && (
        <div className="pointer-events-none absolute inset-0 z-[110] overflow-hidden" aria-hidden>
          <div className="absolute inset-0 bg-white/15" />
          {Array.from({ length: 22 }, (_, i) => (
            <span
              key={i}
              className="blizzard-streak"
              style={{
                left: `${((i * 41) % 115) - 18}%`,
                top: `${(i * 29) % 94}%`,
                width: 22 + (i % 4) * 12,
                animationDelay: `${-((i * 0.31) % 1.4)}s`,
                animationDuration: `${0.8 + (i % 3) * 0.16}s`,
              }}
            />
          ))}
        </div>
      )}
      {data.snowman && (
        <span aria-hidden className="absolute text-[12px]" style={{ right: "5%", bottom: "6%" }}>⛄</span>
      )}

      {/* the five, standing where they are */}
      {placed.map((p) => (
        <span
          key={p.id}
          className="absolute"
          style={{ left: `${p.x}%`, bottom: `${p.bottom}%`, transform: "translateX(-50%)", zIndex: p.z }}
        >
          <MiniSprite id={p.id} state={p.state} height={spriteHeight} />
        </span>
      ))}

      {/* overlaid chips (medium: the calendar + weather ride on the
          painting so the text below keeps its room) */}
      {overlayCalendar && (
        <span className="font-display absolute bottom-1 left-1 z-[120] whitespace-nowrap rounded-full bg-black/40 px-2 py-0.5 text-[12px] font-black leading-tight text-white">
          {overlayCalendar}
        </span>
      )}
      {overlayWeather && (
        <span className="absolute right-1 top-1 z-[120] whitespace-nowrap rounded-full bg-black/40 px-2 py-0.5 text-[11px] font-bold leading-tight text-white">
          {overlayWeather}
        </span>
      )}
    </div>
  );
}

export function Widget() {
  const args = nowArgs();
  const world = useQuery({
    queryKey: ["world", args.localHour, args.localDate],
    queryFn: () => api.getWorld(args),
    refetchInterval: (q) => (q.state.data?.pending ? 4_000 : 60_000),
  });

  const data = world.data;
  const isSmall = widgetSize === "small" || widgetSize === "watch" || widgetSize === "watch_round";
  const isLarge = widgetSize === "large";
  const isRound = widgetSize === "watch_round";

  // Where everyone is right now (counts only). The expedition party
  // is out of the garden, so it counts apart from 庭.
  const residents = data?.residents ?? [];
  const awayInfo = data ? expeditionAway(data) : null;
  const awaySet = new Set(awayInfo ? awayInfo.ids : []);
  const awayCount = awaySet.size;
  // Away in the cave only to shelter from the cold: say so, not 探検.
  const awayWord = awayInfo?.kind === "shelter" ? "洞窟に避難" : "探検";
  const awayMark = awayInfo?.kind === "shelter" ? "⛄" : "🧭";
  const inGarden = residents.filter((r) => r.location === "outdoor" && !awaySet.has(r.id)).length;
  const inTent = residents.filter((r) => r.location === "tent").length;
  const inHouse = residents.filter((r) => r.location === "indoor").length;

  // Today's newest event, if any: log entries are newest-first and
  // carry an ISO timestamp — "today" is the viewer's local date.
  const todayStr = fmtDate(new Date());
  const todaysEvents = (data?.log ?? []).filter((e) => {
    const t = new Date(e.created_at);
    return !Number.isNaN(t.getTime()) && fmtDate(t) === todayStr;
  });
  const latestToday = todaysEvents[0];

  // One short line about the weather / the garden's air.
  const blizzardNow = !!data && data.kaitaku.active && data.kaitaku.theme === "snow" && data.kaitaku.flood;
  const weather = data
    ? blizzardNow
      ? { emoji: "🌨️", label: "吹雪" }
      : (WEATHER[data.weather] ?? { emoji: "☀", label: "晴れ" })
    : null;
  const weatherLine = data && weather
    ? isSmall
      ? `${weather.emoji} ${weather.label}・${PHASE_LABEL[data.phase] ?? ""}${
          !blizzardNow && data.rainbow ? "・虹" : data.snowman ? "・雪だるま" : !blizzardNow && data.puddle ? "・水たまり" : ""
        }`
      : `${weather.emoji} ${weather.label}・${PHASE_LABEL[data.phase] ?? ""}の庭${
          !blizzardNow && data.rainbow ? "・虹が出ているよ" : data.snowman ? "・雪だるまがいるよ" : !blizzardNow && data.puddle ? "・水たまりが残ってる" : ""
        }`
    : "";

  const calendarText = data
    ? `${SEASON_EMOJI[data.garden.season] ?? ""} 庭の暦 ${data.garden.month}月${data.garden.day}日・${data.garden.seasonLabel}`
    : "";

  // Band geometry per size: small keeps the picture a thin strip so
  // the text keeps its room; medium rides the calendar + weather on
  // the painting as chips; large lets the picture breathe.
  const bandHeight = isLarge ? 148 : isSmall ? (isRound ? 30 : 32) : 58;
  const spriteHeight = isLarge ? 92 : isSmall ? 25 : 42;

  return (
    <div
      className={`flex h-screen w-screen flex-col overflow-hidden bg-[var(--surface)] text-[var(--text)] ${
        isRound ? "items-center px-6 py-5 text-center" : isSmall ? "p-3" : isLarge ? "p-5" : "p-3"
      }`}
      data-widget={widgetId ?? "default"}
      data-widget-size={widgetSize ?? "small"}
    >
      {world.isPending && !data && (
        <p className="m-auto text-center text-[13px] text-[var(--dim)]">庭をのぞいています…</p>
      )}
      {world.isError && !data && (
        <p className="m-auto text-center text-[13px] text-[var(--dim)]">庭につながりませんでした</p>
      )}

      {data && (
        <>
          {/* 今の庭の絵（帯） */}
          <GardenBand
            data={data}
            height={bandHeight}
            spriteHeight={spriteHeight}
            narrow={isRound}
            overlayCalendar={!isSmall && !isLarge ? calendarText : undefined}
            overlayWeather={!isSmall && !isLarge ? weatherLine : undefined}
          />

          {/* 庭の暦と季節（中サイズでは絵の上に載る） */}
          {(isSmall || isLarge) && (
            <p
              className={`font-display font-black leading-tight ${
                isSmall ? "mt-1.5 whitespace-nowrap text-[14px]" : "mt-2.5 text-[26px]"
              } ${isRound ? "text-center" : ""}`}
            >
              {calendarText}
            </p>
          )}

          {/* 今日の新しい出来事 */}
          <div className={`${isLarge ? "mt-3" : isSmall ? "mt-1" : "mt-1.5"} min-w-0 ${isRound ? "w-full" : ""}`}>
            {latestToday ? (
              <>
                <p className={`font-bold leading-snug text-[var(--accent)] ${isSmall ? "text-[11px]" : "text-[12px]"}`}>
                  ✦ 今日の新しい出来事{todaysEvents.length > 1 ? `（${todaysEvents.length}件）` : ""}
                </p>
                <p
                  className={`mt-0.5 font-bold leading-snug ${isSmall ? "line-clamp-1 text-[12px]" : isLarge ? "line-clamp-2 text-[16px]" : "line-clamp-2 text-[13px]"}`}
                  title={latestToday.title}
                >
                  {latestToday.title}
                </p>
              </>
            ) : (
              <>
                <p className={`font-bold leading-snug text-[var(--dim)] ${isSmall ? "text-[11px]" : "text-[12px]"}`}>
                  今日の新しい出来事
                </p>
                <p className={`mt-0.5 leading-snug text-[var(--dim)] ${isSmall ? "line-clamp-1 text-[12px]" : isLarge ? "line-clamp-2 text-[16px]" : "line-clamp-2 text-[13px]"}`}>
                  今日はまだ新しい出来事はないよ
                </p>
              </>
            )}
          </div>

          {/* 5人が今どこにいるか（人数だけ） */}
          {isSmall ? (
            <p
              className={`mt-auto whitespace-nowrap font-bold ${isRound ? "text-center" : ""} text-[13px]`}
              aria-label={`庭に${inGarden}人、テントの中に${inTent}人、おうちに${inHouse}人${awayCount > 0 ? `、${awayWord}${awayWord === "探検" ? "に" : ""}${awayCount}人` : ""}`}
            >
              <span aria-hidden>🌳</span>{inGarden}人{" "}
              <span aria-hidden>⛺</span>{inTent}人{" "}
              <span aria-hidden>🏠</span>{inHouse}人
              {awayCount > 0 && <>{" "}<span aria-hidden>{awayMark}</span>{awayCount}人</>}
            </p>
          ) : (
            <div className="mt-auto flex flex-wrap gap-1.5">
              <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-1 text-[13px] font-bold leading-none">
                🌳 庭 {inGarden}人
              </span>
              <span className="rounded-full bg-[var(--surface2)] px-2.5 py-1 text-[13px] font-bold leading-none">
                ⛺ テントの中 {inTent}人
              </span>
              <span className="rounded-full bg-[var(--surface2)] px-2.5 py-1 text-[13px] font-bold leading-none">
                🏠 おうち {inHouse}人
              </span>
              {awayCount > 0 && (
                <span className="rounded-full bg-[var(--surface2)] px-2.5 py-1 text-[13px] font-bold leading-none">
                  {awayMark} {awayWord} {awayCount}人
                </span>
              )}
            </div>
          )}

          {/* 天気・庭の様子の一言（中サイズでは絵の上に載る） */}
          {(isSmall || isLarge) && (
            <p
              className={`leading-snug text-[var(--dim)] ${isSmall ? "mt-1 whitespace-nowrap text-[12px]" : "mt-2 truncate text-[13px]"} ${isRound ? "text-center" : ""}`}
              title={weatherLine}
            >
              {weatherLine}
            </p>
          )}
        </>
      )}
    </div>
  );
}
