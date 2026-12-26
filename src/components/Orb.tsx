/** Each prospect has their own colour, so you know who you're talking to at a glance. */
const HUES: Record<string, [string, string]> = {
  priya: ["#f0a58f", "#a8415a"],
  madhurima: ["#b9a2f2", "#5a3f9e"],
  arjun: ["#f6bd63", "#b8551f"],
  raghav: ["#86cfae", "#23695a"],
  vikrant: ["#8fb4ee", "#2c4a92"],
  kavita: ["#e79fcb", "#813268"],
};

export function orbColours(id: string): React.CSSProperties {
  const [light, deep] = HUES[id] ?? HUES.priya;
  return { ["--hue-1" as string]: light, ["--hue-2" as string]: deep };
}

export function Orb({ id, name, size, state }: { id: string; name: string; size?: number; state?: string }) {
  const initials = name.replace(/^Dr\.\s*/, "").split(" ").map((part) => part[0]).join("");
  return (
    <span
      className="orb"
      data-state={state}
      aria-hidden="true"
      style={{ ...orbColours(id), ...(size ? { ["--size" as string]: `${size}px` } : {}) }}
    >
      <i className="pulse" />
      <i className="pulse" />
      {initials}
    </span>
  );
}
