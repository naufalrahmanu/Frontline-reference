import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { enDolls } from "../lib/data.ts";
import { CLASSIFICATIONS, type Classification } from "../lib/dolls.ts";
import { DataStamp } from "../components/DataStamp.tsx";
import { Portrait } from "../components/Portrait.tsx";

/**
 * The doll database as a portrait gallery.
 *
 * It used to be a 452-row table of numbers. A table is the wrong shape for this data: the thing
 * that identifies a T-Doll is her face, not a column of stats, and every doll already has her own
 * page for the numbers. So the grid shows the portrait, name, class and rarity only — enough to
 * recognise and pick a doll — and links to the detail page for everything else.
 *
 * Only dolls with a portrait are listed (`/dolls` used to include the handful without one). The
 * count line says so explicitly rather than silently dropping rows.
 */
export function Dolls() {
  const [query, setQuery] = useState("");
  const [cls, setCls] = useState<Classification | "all">("all");
  const [rarity, setRarity] = useState<number | "all">("all");

  const gallery = useMemo(() => {
    const q = query.trim().toLowerCase();
    return enDolls.filter((doll) => {
      if (!doll.portrait) return false;
      if (cls !== "all" && doll.classification !== cls) return false;
      if (rarity !== "all" && doll.rarity !== rarity) return false;
      if (!q) return true;
      return doll.name.toLowerCase().includes(q);
    });
  }, [query, cls, rarity]);

  const total = enDolls.filter((doll) => doll.portrait).length;

  return (
    <div className="wrap">
      <p className="eyebrow">Doll database</p>
      <h1>T-Dolls</h1>
      <p style={{ marginBottom: 12 }}>
        <DataStamp kind="dolls" />
      </p>
      <p className="lede">
        {total} dolls with artwork. Open any portrait for her stats, aura text, the exact 3×3 tiles
        she covers, and which dolls can buff her.
      </p>

      <div className="controls toolbar">
        <div className="field">
          <label htmlFor="doll-search">Search</label>
          <input
            id="doll-search"
            type="search"
            placeholder="Doll name"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        <div className="field">
          <label htmlFor="doll-class">Class</label>
          <select
            id="doll-class"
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
          <label htmlFor="doll-rarity">Rarity</label>
          <select
            id="doll-rarity"
            value={rarity}
            onChange={(e) => setRarity(e.target.value === "all" ? "all" : Number(e.target.value))}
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

      <p className="small faint" style={{ marginBottom: 12 }}>
        {gallery.length === total
          ? `${total} dolls`
          : `${gallery.length} of ${total} dolls`}
      </p>

      {gallery.length === 0 ? (
        <div className="empty">No dolls match those filters.</div>
      ) : (
        <ul className="doll-gallery">
          {gallery.map((doll) => (
            <li key={doll.slug}>
              <Link to={`/dolls/${doll.slug}`} className="doll-card" title={doll.name}>
                <Portrait src={doll.portrait} name={doll.name} width={100} />
                <span className="doll-card__name">{doll.name}</span>
                <span className="doll-card__meta">
                  {doll.classification ?? "—"}
                  {doll.rarity ? ` · ${doll.rarity}★` : ""}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <div className="notice" style={{ marginTop: 24 }}>
        <strong>Scope.</strong> Only dolls released on the EN server with a portrait are shown;
        stats, MOD3 values and tile layouts live on each doll&apos;s page. Data derived from IOP
        Wiki.
      </div>
    </div>
  );
}
