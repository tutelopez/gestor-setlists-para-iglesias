const LINES = [0, 1, 2, 3, 4];

/** Flowing staff lines behind Inicio: decorative, in the church color, and faded behind the greeting. */
export function HomeBackground() {
  return (
    <div className="home-bg no-print" aria-hidden="true">
      {['top', 'bottom'].map((side) => (
        <svg key={side} className={side} viewBox="0 0 100 100" preserveAspectRatio="none">
          {LINES.map((i) => (
            <path
              key={i}
              vectorEffect="non-scaling-stroke"
              d={`M-2 ${64 + i * 8} C 18 ${20 + i * 11}, 34 ${30 + i * 7}, 52 ${52 + i * 9} S 84 ${66 + i * 5}, 102 ${2 + i * 11}`}
            />
          ))}
        </svg>
      ))}
    </div>
  );
}
