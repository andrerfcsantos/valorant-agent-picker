import { PORTRAIT_SIZE, portraitSrc } from "@/lib/portraits";

interface AgentPortraitProps {
  agentKey: string;
  alt: string;
  className?: string;
  /** For the roll result, the largest thing on the page. */
  priority?: boolean;
}

/** One agent's portrait, from its own file. See `lib/portraits.ts`. */
export default function AgentPortrait({
  agentKey,
  alt,
  className,
  priority = false,
}: AgentPortraitProps) {
  return (
    // oxlint-disable-next-line @next/next/no-img-element -- a static export: next/image would add nothing to a fixed-size file
    <img
      src={portraitSrc(agentKey)}
      alt={alt}
      width={PORTRAIT_SIZE}
      height={PORTRAIT_SIZE}
      decoding="async"
      fetchPriority={priority ? "high" : undefined}
      draggable={false}
      className={className}
    />
  );
}
