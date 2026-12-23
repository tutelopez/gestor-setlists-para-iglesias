const TURN = Math.PI * 2;
const STEPS = 16;

/** Height of a staff line at x, where 1 is one full wave: it repeats, so the drawing can loop. */
const height = (line: number, x: number) =>
  34 +
  line * (8 + 2.5 * Math.sin(TURN * x + 0.6)) +
  17 * Math.sin(TURN * x + 2.4) +
  5 * Math.sin(2 * TURN * x + 0.5);

/** Two waves in a row, as smooth curves in a 200 by 100 box. */
function staffLine(line: number) {
  const step = 1 / STEPS;
  const slope = (x: number) => (height(line, x + 1e-4) - height(line, x - 1e-4)) / 2e-4;
  const at = (x: number, y: number) => `${(x * 100).toFixed(2)} ${y.toFixed(2)}`;
  let d = `M${at(0, height(line, 0))}`;
  for (let i = 0; i < STEPS * 2; i++) {
    const a = i * step;
    const b = a + step;
    d +=
      `C${at(a + step / 3, height(line, a) + (slope(a) * step) / 3)}` +
      ` ${at(b - step / 3, height(line, b) - (slope(b) * step) / 3)}` +
      ` ${at(b, height(line, b))}`;
  }
  return d;
}

const LINES = [0, 1, 2, 3, 4].map(staffLine);

/** Staff lines flowing slowly behind Inicio: decorative, in the church color, and faded behind the greeting. */
export function HomeBackground() {
  return (
    <div className="home-bg no-print" aria-hidden="true">
      {['top', 'bottom'].map((side) => (
        <div key={side} className={side}>
          <div className="staff">
            <svg viewBox="0 0 200 100" preserveAspectRatio="none">
              {LINES.map((d) => (
                <path key={d} vectorEffect="non-scaling-stroke" d={d} />
              ))}
            </svg>
          </div>
        </div>
      ))}
    </div>
  );
}
