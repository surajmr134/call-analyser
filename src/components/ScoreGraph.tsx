const WIDTH = 680;
const HEIGHT = 190;
const LEFT = 44;
const PAD = 14;

function label(date: string): string {
  return new Date(date).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

/** Score for each call, oldest first, on a fixed 0 to 100 scale. */
export function ScoreGraph({ points }: { points: Array<{ date: string; score: number }> }) {
  if (points.length < 2) return <p className="faint">The score line appears after two calls.</p>;
  const x = (index: number) => LEFT + PAD + (index / (points.length - 1)) * (WIDTH - LEFT - PAD * 2);
  const y = (score: number) => PAD + (1 - score / 100) * (HEIGHT - PAD * 2);
  const last = points[points.length - 1];
  return (
    <figure style={{ margin: 0 }}>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} width="100%" role="img" aria-label={`Score per call, from ${points[0].score} to ${last.score}`}>
        {[0, 50, 100].map((tick) => (
          <g key={tick}>
            <line x1={LEFT} x2={WIDTH} y1={y(tick)} y2={y(tick)} stroke="var(--line)" />
            <text x={LEFT - 8} y={y(tick) + 4} textAnchor="end" className="tick">{tick}</text>
          </g>
        ))}
        <polyline fill="none" stroke="var(--gold)" strokeWidth="2.5" strokeLinejoin="round" points={points.map((point, index) => `${x(index)},${y(point.score)}`).join(" ")} />
        {points.map((point, index) => (
          <circle key={index} cx={x(index)} cy={y(point.score)} r={index === points.length - 1 ? 5 : 3.5} fill="var(--gold)">
            <title>{`${label(point.date)}: ${point.score}`}</title>
          </circle>
        ))}
      </svg>
      <figcaption className="between faint" style={{ paddingLeft: "5%" }}>
        <span>{label(points[0].date)}</span>
        <span>{label(last.date)}</span>
      </figcaption>
    </figure>
  );
}
