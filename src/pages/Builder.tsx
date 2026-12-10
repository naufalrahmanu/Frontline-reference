import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { enDolls, dollBySlug } from "../lib/data.ts";
import {
  ALL_POSITIONS,
  GRID_DISPLAY_ORDER,
  buffedPositions,
  coverageOf,
  incomingBuffs,
  parseAura,
  acceptsAura,
  STAT_LABEL,
  type Placement,
  type Position,
} from "../lib/echelon.ts";
import { recommendAllies } from "../lib/recommend.ts";
import { fmtInt } from "../lib/format.ts";
import { CLASSIFICATIONS, type Classification } from "../lib/dolls.ts";
import { Portrait } from "../components/Portrait.tsx";

/**
 * Formation builder.
 *
 * Every doll projects her aura; the pattern translates with her placement. So the useful output
 * is not "who is in the centre" but, per doll, what she receives and from whom — and, per cell,
 * who is covering it and whether the occupant's class even accepts that aura.
 *
 * The formation lives entirely in the URL, so sharing is copying the address bar. No backend.
 */

const EMPTY: Record<Position, string | null> = {
  1: null,
  2: null,
  3: null,
  4: null,
  5: null,
  6: null,
  7: null,
  8: null,
  9: null,
};

export function Builder() {
  const [params, setParams] = useSearchParams();
  const [selected, setSelected] = useState<string | null>(null);
  /** Picker filters. Same three as the doll gallery, so the two pages behave identically. */
  const [query, setQuery] = useState("");
  const [cls, setCls] = useState<Classification | "all">("all");
  const [rarity, setRarity] = useState<number | "all">("all");
  /** Cell under the cursor while a doll is picked, and the cell a drag started from. */
  const [hoverPos, setHoverPos] = useState<Position | null>(null);
  const [dragFrom, setDragFrom] = useState<Position | null>(null);

  // URL format: ?f=slug@pos,slug@pos — stable and human-readable.
  const formation = useMemo<Placement[]>(() => {
    const raw = params.get("f") ?? "";
    const out: Placement[] = [];
    for (const chunk of raw.split(",")) {
      const [slug, pos] = chunk.split("@");
      const p = Number(pos);
      if (slug && p >= 1 && p <= 9 && dollBySlug(slug)) {
        out.push({ dollSlug: slug, position: p as Position });
      }
    }
    // One doll per cell: last write wins, as in the game.
    const seen = new Map<Position, Placement>();
    for (const p of out) seen.set(p.position, p);
    return [...seen.values()];
  }, [params]);

  const placed = useMemo(() => {
    const map = { ...EMPTY };
    for (const p of formation) map[p.position] = p.dollSlug;
    return map;
  }, [formation]);

  function writeFormation(next: Record<Position, string | null>) {
    const encoded = ALL_POSITIONS.filter((p) => next[p])
      .map((p) => `${next[p]}@${p}`)
      .join(",");
    const copy = new URLSearchParams(params);
    if (encoded) copy.set("f", encoded);
    else copy.delete("f");
    setParams(copy, { replace: true });
  }

  function place(position: Position, slug: string | null) {
    writeFormation({ ...placed, [position]: slug });
  }

  /** Move the doll on `from` onto `to`, swapping whoever is already there. */
  function moveOrSwap(from: Position, to: Position) {
    const next = { ...placed };
    const moving = next[from];
    next[from] = next[to];
    next[to] = moving;
    writeFormation(next);
  }

  const selectedDoll = selected ? dollBySlug(selected) : undefined;

  /**
   * Where the picked doll's aura would land if dropped on the hovered cell.
   *
   * The pattern translates with the doll, so "does she cover this cell" cannot be answered
   * without knowing where she stands — which is exactly why the preview follows the cursor.
   */
  const preview = useMemo<Set<Position>>(() => {
    if (!selectedDoll || hoverPos === null) return new Set();
    return new Set(buffedPositions(selectedDoll, hoverPos));
  }, [selectedDoll, hoverPos]);

  /**
   * Per cell: who covers it, and whether the occupant can accept that aura.
   *
   * This is the information a player cannot read off the in-game screen — a covered tile with a
   * class that cannot use the buff looks identical to a useful one.
   */
  const coverage = useMemo(() => {
    const map = new Map<Position, Array<{ name: string; position: Position; ok: boolean | null }>>();
    for (const pos of ALL_POSITIONS) {
      const occupant = placed[pos] ? dollBySlug(placed[pos]!) : undefined;
      map.set(
        pos,
        coverageOf(pos, formation, dollBySlug).map((source) => ({
          name: source.doll.name,
          position: source.position,
          // null on an empty cell: coverage matters only once someone stands there.
          ok: occupant ? acceptsAura(parseAura(source.doll.aura), occupant) : null,
        })),
      );
    }
    return map;
  }, [formation, placed]);

  const suggestions = useMemo(
    () => recommendAllies(formation, dollBySlug, enDolls),
    [formation],
  );

  /**
   * The picker.
   *
   * It used to show the first 60 dolls and stop, which silently hid three quarters of the roster
   * behind a name search that also matched a class only on an exact string. Filters do that job
   * now, so nothing is truncated.
   */
  const candidates = useMemo(() => {
    const q = query.trim().toLowerCase();
    return enDolls.filter((d) => {
      if (cls !== "all" && d.classification !== cls) return false;
      if (rarity !== "all" && d.rarity !== rarity) return false;
      return !q || d.name.toLowerCase().includes(q);
    });
  }, [query, cls, rarity]);

  const filled = formation.length;

  return (
    <div className="wrap">
      <p className="eyebrow">Formation builder</p>
      <h1>Echelon builder</h1>
      <p className="lede">
        Place dolls on the grid and see what each one actually receives, and from whom. Every doll
        projects her own aura and the pattern moves with her, so position decides everything.
      </p>

      <div className="notice">
        <strong>What this calculates.</strong> Tile coverage with each doll&apos;s pattern shifted to
        her cell, plus the aggregated aura each doll receives after class filtering — an AR only
        gets a buff whose &quot;Affects&quot; line includes ARs. It does not simulate damage, validate
        composition, or check CE requirements; those are v1.1.
      </div>

      <div className="detail-columns" style={{ marginTop: 20 }}>
        <section className="card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
            <h2 style={{ marginTop: 0, fontSize: "1rem" }}>Grid</h2>
            <span className="small faint">{filled}/5 dolls</span>
          </div>

          <div className="builder-grid">
            {GRID_DISPLAY_ORDER.map((pos) => {
              const slug = placed[pos];
              const doll = slug ? dollBySlug(slug) : undefined;
              const covered = coverage.get(pos) ?? [];
              const isPreview = preview.has(pos);
              const isOrigin = Boolean(selectedDoll) && hoverPos === pos;

              const classes = ["builder-cell"];
              if (doll) classes.push("builder-cell--filled");
              if (isPreview) classes.push("builder-cell--preview");
              if (isOrigin) classes.push("builder-cell--preview-origin");

              const coveredText = covered.length
                ? ` Covered by ${covered.map((c) => `${c.name} (${c.position})`).join(", ")}.`
                : "";

              return (
                <button
                  key={pos}
                  type="button"
                  className={classes.join(" ")}
                  draggable={Boolean(doll)}
                  onDragStart={(e) => {
                    if (!doll) return;
                    e.dataTransfer.setData("text/plain", doll.slug);
                    e.dataTransfer.effectAllowed = "move";
                    setDragFrom(pos);
                  }}
                  onDragEnd={() => setDragFrom(null)}
                  onDragOver={(e) => e.preventDefault()}
                  onMouseEnter={() => setHoverPos(pos)}
                  onMouseLeave={() => setHoverPos(null)}
                  onClick={() => {
                    if (selected) place(pos, selected);
                    else if (doll) place(pos, null);
                    setSelected(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const dropped = selected ?? e.dataTransfer.getData("text/plain");
                    const from = dragFrom;
                    setSelected(null);
                    setDragFrom(null);
                    if (!dropped) return;
                    // A drag that started on another cell moves or swaps instead of placing.
                    if (from !== null && from !== pos) moveOrSwap(from, pos);
                    else place(pos, dropped);
                  }}
                  title={
                    doll
                      ? `${doll.name} on cell ${pos}.${coveredText}`
                      : `Empty cell ${pos}.${coveredText}`
                  }
                  aria-label={`Cell ${pos}${doll ? `, ${doll.name}` : ", empty"}.${coveredText}`}
                >
                  <span className="builder-cell__pos">{pos}</span>
                  {doll && <Portrait src={doll.portrait} name={doll.name} width={42} />}
                  <span className="builder-cell__name">{doll ? doll.name : "+"}</span>
                  {covered.length > 0 && (
                    <span className="builder-cell__cov" aria-hidden>
                      {covered.map((c) => (
                        <span
                          key={c.position}
                          className={`cov-dot ${
                            c.ok === null ? "" : c.ok ? "cov-dot--ok" : "cov-dot--wasted"
                          }`}
                        >
                          {c.position}
                        </span>
                      ))}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <p className="small faint" style={{ margin: "12px 0 0" }}>
            Cells are drawn in the same layout as the doll pages (7 8 9 across the top). Pick a doll
            on the right, then click a cell, or drag one in. Drag a doll from one cell to another to
            move or swap it. Click a filled cell to clear it. Numbers in the corner of a cell are the
            dolls buffing it — green means the occupant accepts that aura, red means she cannot use
            it.
          </p>

          {filled > 0 && (
            <button
              type="button"
              className="btn"
              style={{ marginTop: 12 }}
              onClick={() => writeFormation(EMPTY)}
            >
              Clear formation
            </button>
          )}
        </section>

        <section className="card">
          <h2 style={{ marginTop: 0, fontSize: "1rem" }}>Available dolls</h2>

          {suggestions.length > 0 && (
            <div style={{ marginBottom: 14 }}>
              <p className="small faint" style={{ margin: "0 0 5px" }}>
                Suggested next — ranked by aura synergy with what you have placed.{" "}
                <span className="faint">↑ she buffs your dolls · ↓ they buff her.</span>
              </p>
              <ul className="doll-gallery doll-gallery--suggest">
                {suggestions.map((s) => (
                  <li key={s.doll.slug}>
                    <button
                      type="button"
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData("text/plain", s.doll.slug);
                        setDragFrom(null);
                        setSelected(s.doll.slug);
                      }}
                      onClick={() => setSelected(selected === s.doll.slug ? null : s.doll.slug)}
                      className={`doll-card doll-card--pick doll-card--suggest ${
                        selected === s.doll.slug ? "doll-card--selected" : ""
                      }`}
                      aria-pressed={selected === s.doll.slug}
                      title={`${s.doll.name}, best on cell ${s.position}: buffs ${s.buffs}, is buffed by ${s.receives} — drag onto a cell, or click to select`}
                    >
                      <Portrait src={s.doll.portrait} name={s.doll.name} />
                      <span className="doll-card__name">{s.doll.name}</span>
                      <span className="doll-card__synergy">
                        cell {s.position} · ↑{s.buffs} ↓{s.receives}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="controls" style={{ marginBottom: 10 }}>
            <div className="field">
              <label htmlFor="pick-search">Search</label>
              <input
                id="pick-search"
                type="search"
                placeholder="Doll name"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="pick-class">Class</label>
              <select
                id="pick-class"
                value={cls}
                onChange={(e) => setCls(e.target.value as Classification | "all")}
              >
                <option value="all">All classes</option>
                {CLASSIFICATIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="pick-rarity">Rarity</label>
              <select
                id="pick-rarity"
                value={rarity}
                onChange={(e) =>
                  setRarity(e.target.value === "all" ? "all" : Number(e.target.value))
                }
              >
                <option value="all">All rarities</option>
                {[2, 3, 4, 5].map((r) => (
                  <option key={r} value={r}>
                    {r}★
                  </option>
                ))}
              </select>
            </div>
          </div>

          <p className="small faint" style={{ margin: "0 0 8px" }}>
            {candidates.length === enDolls.length
              ? `${enDolls.length} dolls`
              : `${candidates.length} of ${enDolls.length} dolls`}
          </p>

          {candidates.length === 0 ? (
            <p className="small faint">No match.</p>
          ) : (
            <ul className="doll-gallery doll-gallery--scroll">
              {candidates.map((d) => (
                <li key={d.slug}>
                  <button
                    type="button"
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData("text/plain", d.slug);
                      setDragFrom(null);
                      setSelected(d.slug);
                    }}
                    onClick={() => setSelected(selected === d.slug ? null : d.slug)}
                    className={`doll-card doll-card--pick ${
                      selected === d.slug ? "doll-card--selected" : ""
                    }`}
                    aria-label={`${d.name}, ${d.classification ?? "unknown class"}`}
                    aria-pressed={selected === d.slug}
                    title={`${d.classification ?? "?"} ${d.rarity ?? d.rarityLabel ?? "?"}★ — drag onto a cell, or click to select`}
                  >
                    <Portrait src={d.portrait} name={d.name} />
                    <span className="doll-card__name">{d.name}</span>
                    <span className="doll-card__meta">
                      {d.classification ?? "—"}
                      {d.rarity ? ` · ${d.rarity}★` : ""}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {selected && (
            <p className="small" style={{ color: "var(--primary-text)", margin: "10px 0 0" }}>
              Selected: {dollBySlug(selected)?.name} — now click a cell.
            </p>
          )}
        </section>
      </div>

      {filled > 0 && (
        <>
          <section className="card" style={{ marginTop: 24 }}>
            <h2 style={{ marginTop: 0, fontSize: "1rem" }}>What each doll receives</h2>
            <div className="buff-rows">
              {ALL_POSITIONS.filter((p) => placed[p]).map((pos) => {
                const doll = dollBySlug(placed[pos]!);
                if (!doll) return null;
                const buffs = incomingBuffs(
                  { dollSlug: doll.slug, position: pos },
                  formation,
                  dollBySlug,
                );
                const covers = buffedPositions(doll, pos);

                return (
                  <div key={pos} className="buff-row">
                    <div>
                      <span className="badge">{pos}</span>{" "}
                      <Link to={`/dolls/${doll.slug}`}>{doll.name}</Link>{" "}
                      <span className="faint small">{doll.classification}</span>
                      {covers.length > 0 && (
                        <span className="badge" style={{ marginLeft: 6 }}>
                          covers {covers.join(", ")}
                        </span>
                      )}
                    </div>

                    <div className="small" style={{ marginTop: 3 }}>
                      {buffs.length === 0 ? (
                        <span className="faint">receives nothing</span>
                      ) : (
                        buffs.map((b) => (
                          <div key={b.stat} style={{ marginTop: 2 }}>
                            <span className="mono" style={{ color: "var(--success-text)" }}>
                              +{fmtInt(b.total)}
                              {b.percent ? "%" : ""}
                            </span>{" "}
                            <span className="faint">{STAT_LABEL[b.stat]}</span>{" "}
                            <span className="faint small">
                              from {b.sources.map((s) => `${s.fromName} (${s.fromPosition})`).join(", ")}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="card" style={{ marginTop: 16 }}>
            <h2 style={{ marginTop: 0, fontSize: "1rem" }}>Wasted auras</h2>
            <WastedAuras formation={formation} placed={placed} />
          </section>
        </>
      )}
    </div>
  );
}

/**
 * Auras that land on nobody, or on a doll whose class cannot accept them.
 *
 * This is the part a player cannot easily see in game: the tile is technically covered but the
 * buff does nothing, or the aura points at an empty cell. Naming it explicitly is more useful
 * than a coverage count.
 */
function WastedAuras({
  formation,
  placed,
}: {
  formation: readonly Placement[];
  placed: Record<Position, string | null>;
}) {
  const notes: string[] = [];

  for (const source of formation) {
    const doll = dollBySlug(source.dollSlug);
    if (!doll) continue;
    const parsed = parseAura(doll.aura);
    if (parsed.effects.length === 0) continue;

    const covers = buffedPositions(doll, source.position);
    const offBoard = doll.tiles.filter((t) => t === 1).length - covers.length;

    if (offBoard > 0) {
      notes.push(
        `${doll.name} (${source.position}) loses ${offBoard} aura cell${offBoard === 1 ? "" : "s"} off the board.`,
      );
    }

    const useful = covers.filter((cell) => {
      const occupant = placed[cell];
      if (!occupant) return false;
      const receiver = dollBySlug(occupant);
      return receiver ? acceptsAura(parsed, receiver) : false;
    });

    if (covers.length > 0 && useful.length === 0) {
      const anyOccupant = covers.some((c) => placed[c]);
      notes.push(
        anyOccupant
          ? `${doll.name} (${source.position}) covers ${covers.join(", ")}, but nobody there accepts her aura${parsed.affectsAll || parsed.affects.length === 0 ? "" : ` (${parsed.affects.join(", ")} only)`}.`
          : `${doll.name} (${source.position}) covers ${covers.join(", ")}, but those cells are empty.`,
      );
    }
  }

  if (notes.length === 0) {
    return <p className="small muted" style={{ marginBottom: 0 }}>No wasted auras — every covered cell has a doll that accepts it.</p>;
  }

  return (
    <ul className="small muted" style={{ margin: 0, paddingLeft: 18 }}>
      {notes.map((n, i) => (
        <li key={i}>{n}</li>
      ))}
    </ul>
  );
}
