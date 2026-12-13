import { spritePositions, ICON_SPRITE } from "@/data/spriteMap";

interface SpriteIconProps {
  agentKey: string;
  className?: string;
  alt: string;
}

/**
 * An agent's icon, cut from the icon sprite sheet: rosters show every agent
 * at once, so one sheet is fewer requests than a file each. Portraits are
 * shown one at a time and come from their own files (see `AgentPortrait`).
 */
export default function SpriteIcon({
  agentKey,
  className,
  alt,
}: SpriteIconProps) {
  const pos = spritePositions[agentKey];
  if (!pos) return null;

  const bgPctX =
    ICON_SPRITE.columns <= 1 ? 0 : (pos.col / (ICON_SPRITE.columns - 1)) * 100;
  const bgPctY =
    ICON_SPRITE.rows <= 1 ? 0 : (pos.row / (ICON_SPRITE.rows - 1)) * 100;

  return (
    <div
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a slice of a sprite sheet, which <img> cannot show
      role={alt ? "img" : undefined}
      aria-label={alt || undefined}
      // An empty alt marks the image as decoration, next to text that already
      // names it.
      aria-hidden={alt ? undefined : true}
      className={className}
      style={{
        backgroundImage: `url(${ICON_SPRITE.src})`,
        backgroundPosition: `${bgPctX}% ${bgPctY}%`,
        backgroundSize: `${ICON_SPRITE.columns * 100}% auto`,
        backgroundRepeat: "no-repeat",
      }}
    />
  );
}
