import {
  barreOf,
  pianoKeys,
  type ChordInfo,
  type GuitarShape,
} from '../lib/chordShapes';

const FRETS = 4;
const GAP = 26; // Between strings
const FRET = 30;
const LEFT = 26;
const TOP = 26;

export function GuitarDiagram({ shape, label }: { shape: GuitarShape; label: string }) {
  const fretted = shape.filter((f) => f > 0);
  // High positions are drawn from their first fret, with its number at the side
  const first = Math.max(0, ...fretted) > FRETS ? Math.min(...fretted) : 1;
  const barre = barreOf(shape);
  const x = (string: number) => LEFT + string * GAP;
  const y = (fret: number) => TOP + (fret - first + 0.5) * FRET;
  const right = x(shape.length - 1);
  const words = shape.map((f) => (f < 0 ? 'no suena' : f === 0 ? 'al aire' : `traste ${f}`));
  return (
    <svg
      className="guitar-diagram"
      viewBox={`0 0 ${right + 14} ${TOP + FRETS * FRET + 4}`}
      role="img"
      aria-label={`${label} en guitarra, de la cuerda más gruesa a la más fina: ${words.join(', ')}`}
    >
      {Array.from({ length: FRETS + 1 }, (_, i) => (
        <line
          key={i}
          className={i === 0 && first === 1 ? 'nut' : 'wire'}
          x1={LEFT}
          x2={right}
          y1={TOP + i * FRET}
          y2={TOP + i * FRET}
        />
      ))}
      {first > 1 && (
        <text className="fret-number" x={LEFT - 14} y={y(first)}>
          {first}
        </text>
      )}
      {shape.map((fret, i) => (
        <g key={i}>
          <line className="wire" x1={x(i)} x2={x(i)} y1={TOP} y2={TOP + FRETS * FRET} />
          {fret === 0 && <circle className="open-string" cx={x(i)} cy={TOP - 13} r={5.5} />}
          {fret < 0 && (
            <path
              className="silent-string"
              d={`M${x(i) - 5} ${TOP - 18}l10 10m0 -10l-10 10`}
            />
          )}
        </g>
      ))}
      {barre && (
        <line
          className="barre"
          x1={x(barre.from)}
          x2={x(barre.to)}
          y1={y(barre.fret)}
          y2={y(barre.fret)}
        />
      )}
      {shape.map((fret, i) =>
        fret > 0 ? <circle key={i} className="finger" cx={x(i)} cy={y(fret)} r={9.5} /> : null
      )}
    </svg>
  );
}

const BLACK = new Set([1, 3, 6, 8, 10]);
const isBlack = (key: number) => BLACK.has(key % 12);
const WHITE_WIDTH = 24;
const WHITE_HEIGHT = 104;
const BLACK_WIDTH = 16;
const BLACK_HEIGHT = 64;

export function PianoDiagram({ chord, label }: { chord: ChordInfo; label: string }) {
  const pressed = new Map(pianoKeys(chord).map((k) => [k.key, k]));
  const highest = Math.max(...pressed.keys());
  // Whole halves of an octave, which is how a hand finds its place: from C or F to E or B
  const from = Math.min(...pressed.keys()) >= 5 ? 5 : 0;
  let to = 16;
  while (to < highest) to += to % 12 === 4 ? 7 : 5;
  const keys = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const whites = keys.filter((k) => !isBlack(k));
  const draw = (key: number) => {
    const black = isBlack(key);
    const before = whites.filter((w) => w < key).length * WHITE_WIDTH;
    const width = black ? BLACK_WIDTH : WHITE_WIDTH;
    const height = black ? BLACK_HEIGHT : WHITE_HEIGHT;
    const left = black ? before - BLACK_WIDTH / 2 : before;
    const press = pressed.get(key);
    return (
      <g key={key}>
        <rect
          className={`key ${black ? 'black' : 'white'} ${press ? (press.isBass ? 'bass' : 'on') : ''}`}
          x={left + 1}
          y={1}
          width={width}
          height={height}
          rx={3}
        />
        {press && (
          <text
            className={`key-name ${press.isBass ? 'bass' : ''}`}
            x={left + 1 + width / 2}
            y={height - 10}
          >
            {press.name}
          </text>
        )}
      </g>
    );
  };
  const names = [...pressed.values()].map((k) => k.name);
  return (
    <svg
      className="piano-diagram"
      viewBox={`0 0 ${whites.length * WHITE_WIDTH + 2} ${WHITE_HEIGHT + 2}`}
      role="img"
      aria-label={`${label} en piano, de izquierda a derecha: ${names.join(', ')}`}
    >
      {whites.map(draw)}
      {keys.filter(isBlack).map(draw)}
    </svg>
  );
}
