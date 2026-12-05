/**
 * A doll's portrait, self-hosted from `public/portraits/` (SPEC §6: no hotlinking).
 *
 * `width`/`height` are always emitted so the browser reserves the box and the 460-row doll table
 * does not reflow as images stream in. Lazy-loaded in the table; eager on a detail page.
 *
 * A doll with no image keeps the same box instead of collapsing the cell.
 */

const RATIO = 130 / 100;

export function Portrait({
  src,
  name,
  width = 34,
}: {
  src: string | null;
  name: string;
  width?: number;
}) {
  const height = Math.round(width * RATIO);

  if (!src) {
    return (
      <span className="portrait portrait--empty" style={{ width, height }} aria-hidden>
        {name.slice(0, 1)}
      </span>
    );
  }

  return (
    <img
      className="portrait"
      src={src}
      alt={`${name} portrait`}
      width={width}
      height={height}
      loading={width > 40 ? "eager" : "lazy"}
      decoding="async"
    />
  );
}
