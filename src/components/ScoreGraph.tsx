"use client";

export function ScoreGraph({ points }: { points: Array<{ date: string; score: number }> }) {
  if (points.length === 0) return <p className="muted">No scored reps yet.</p>;
  const width = 640;
  const height = 180;
  const max = 100;
  const series = points.length === 1 ? [points[0], points[0]] : points;
  const coords = series.map((point, index) => {
    const x = (index / (series.length - 1)) * (width - 24) + 12;
    const y = height - 16 - (point.score / max) * (height - 32);
    return `${x},${y}`;
  });
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width="100%" height="180" role="img" aria-label="Score improvement graph">
      <polyline fill="none" stroke="#d4af37" strokeWidth="3" points={coords.join(" ")} />
      {points.map((point, index) => {
        const [x, y] = coords[index].split(",");
        return <circle key={`${point.date}-${index}`} cx={x} cy={y} r="4" fill="#e6c25a" />;
      })}
    </svg>
  );
}
