import { Link } from "react-router-dom";
import { mapMeta, dollMeta, skillStats } from "../lib/data.ts";

export function Home() {
  return (
    <div className="wrap">
      <section className="hero">
        <p className="eyebrow">Girls&apos; Frontline · archival reference</p>
        <h1>Numbers that are hard to find anywhere else</h1>
        <p className="lede">
          Autobattle farming efficiency for every map, with the assumptions left movable. And a
          T-Doll database that shows which tiles each doll actually covers. No news, no patch
          chases — the data is frozen and dated, so it stays correct.
        </p>

        <div className="hero__actions">
          <Link to="/farming" className="btn btn--primary">
            Open Farming Explorer
          </Link>
          <Link to="/dolls" className="btn">
            Browse the doll database
          </Link>
        </div>
      </section>

      <dl className="stat-strip">
        <div className="stat">
          <dt>Maps in dataset</dt>
          <dd>{mapMeta.mapCount}</dd>
        </div>
        <div className="stat">
          <dt>Maps live on EN</dt>
          <dd>{mapMeta.releasedCount}</dd>
        </div>
        <div className="stat">
          <dt>Dolls on EN</dt>
          <dd>{dollMeta.releasedOnEN}</dd>
        </div>
        <div className="stat">
          <dt>Dolls with skills</dt>
          <dd>{skillStats.dollsWithSkillData}</dd>
        </div>
      </dl>

      <div className="tool-grid">
        <Link to="/farming" className="tool-card">
          <span className="tool-card__icon" aria-hidden="true">
            <svg
              viewBox="0 0 20 20"
              width="18"
              height="18"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            >
              <path d="M3 17V9M8 17V5M13 17v-4M18 17V7" />
            </svg>
          </span>
          <h2>Farming Explorer</h2>
          <p>
            {mapMeta.mapCount} autobattle maps ranked by exp per resource and exp per hour. Change
            the card, EXP Up, level and link count, and every number recomputes.{" "}
            {mapMeta.releasedCount} maps are live on EN.
          </p>
          <span className="tool-card__cta">
            Open explorer
            <svg
              viewBox="0 0 16 16"
              width="14"
              height="14"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M3 8h9M8.5 3.5 13 8l-4.5 4.5" />
            </svg>
          </span>
        </Link>

        <Link to="/dolls" className="tool-card">
          <span className="tool-card__icon" aria-hidden="true">
            <svg
              viewBox="0 0 20 20"
              width="18"
              height="18"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
            >
              <rect x="2.5" y="2.5" width="5.5" height="5.5" rx="1" />
              <rect x="12" y="2.5" width="5.5" height="5.5" rx="1" />
              <rect x="2.5" y="12" width="5.5" height="5.5" rx="1" />
              <rect x="12" y="12" width="5.5" height="5.5" rx="1" />
            </svg>
          </span>
          <h2>Doll Database</h2>
          <p>
            {dollMeta.releasedOnEN} dolls on EN with max stats, aura text and 3×3 tile layouts.
            Every doll page shows which positions it buffs and which positions buff it.
          </p>
          <span className="tool-card__cta">
            Open database
            <svg
              viewBox="0 0 16 16"
              width="14"
              height="14"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M3 8h9M8.5 3.5 13 8l-4.5 4.5" />
            </svg>
          </span>
        </Link>
      </div>

      <section className="start-band">
        <div>
          <h2>New to the game?</h2>
          <p>
            Start with the one page that matters: what to do in your first week, what an echelon
            actually is, and which of these two tools you need first.
          </p>
        </div>
        <Link to="/start" className="btn">
          Read Start Here →
        </Link>
      </section>

      <div className="notice">
        <strong>About the data.</strong> Map efficiency comes from a community autobattle
        spreadsheet, recomputed from its raw inputs rather than copied as finished numbers. Doll
        data is derived from IOP Wiki. Every dataset carries the date it was verified. See{" "}
        <Link to="/credits">Credits</Link> for sources and licences.
      </div>
    </div>
  );
}
