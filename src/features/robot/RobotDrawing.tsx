import { SCREEN_COLUMNS } from "./screen";

interface RobotDrawingProps {
  /** Colours of the screen while the robot paints. */
  readonly picture: readonly string[] | null;
}

const SCREEN = { x: 142, y: 274, cell: 7.25 } as const;
const HEART = "M0 5.5C-7.5 -1 -5 -7.5 0 -3.6C5 -7.5 7.5 -1 0 5.5Z";

/** Milli as a drawing, for browsers that cannot show the solid figure. */
export function RobotDrawing({ picture }: RobotDrawingProps) {
  return (
    <svg aria-hidden className="robot-drawing" viewBox="0 0 400 480">
      <defs>
        <linearGradient id="robot-shell" x1="0" x2="0.4" y1="0" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.6" stopColor="#dbe8f2" />
          <stop offset="1" stopColor="#a9bfd1" />
        </linearGradient>
        <linearGradient id="robot-face" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#132645" />
          <stop offset="1" stopColor="#081226" />
        </linearGradient>
        <radialGradient id="robot-glow">
          <stop offset="0" stopColor="#7fe3ff" stopOpacity="0.9" />
          <stop offset="1" stopColor="#7fe3ff" stopOpacity="0" />
        </radialGradient>
      </defs>

      <ellipse className="robot-shadow" cx="200" cy="458" rx="92" ry="11" />

      <g className="robot-whole">
        <g className="robot-legs">
          <rect fill="#8ea6ba" height="42" rx="12" width="30" x="152" y="386" />
          <rect fill="#8ea6ba" height="42" rx="12" width="30" x="218" y="386" />
          <rect fill="url(#robot-shell)" height="28" rx="14" width="58" x="134" y="424" />
          <rect fill="url(#robot-shell)" height="28" rx="14" width="58" x="208" y="424" />
        </g>

        <g className="robot-arm robot-arm-left">
          <path
            d="M122 268C92 276 74 304 66 336"
            fill="none"
            stroke="#8ea6ba"
            strokeLinecap="round"
            strokeWidth="19"
          />
          <circle cx="62" cy="350" fill="url(#robot-shell)" r="22" />
          <path
            d="M50 364l-7 11M62 369v13M74 364l7 11"
            stroke="#a9bfd1"
            strokeLinecap="round"
            strokeWidth="9"
          />
        </g>
        <g className="robot-body">
          <rect fill="url(#robot-shell)" height="164" rx="46" width="172" x="114" y="232" />
          <rect fill="#081226" height="84" rx="16" width="128" x="136" y="268" />
          {picture ? (
            <g>
              {picture.map((color, index) => (
                <rect
                  fill={color}
                  height={SCREEN.cell + 0.3}
                  key={index}
                  width={SCREEN.cell + 0.3}
                  x={SCREEN.x + (index % SCREEN_COLUMNS) * SCREEN.cell}
                  y={SCREEN.y + Math.floor(index / SCREEN_COLUMNS) * SCREEN.cell}
                />
              ))}
            </g>
          ) : (
            <g className="robot-screen">
              {Array.from({ length: 9 }, (_, index) => (
                <rect
                  className="robot-bar"
                  height="44"
                  key={index}
                  rx="3"
                  style={{ animationDelay: `${(index * 137) % 900}ms` }}
                  width="7"
                  x={151 + index * 12}
                  y="288"
                />
              ))}
            </g>
          )}
          <g transform="translate(150 252)">
            <path className="robot-heart" d={HEART} />
          </g>
        </g>

        <g className="robot-arm robot-arm-right">
          <path
            d="M278 268C308 276 326 304 334 336"
            fill="none"
            stroke="#8ea6ba"
            strokeLinecap="round"
            strokeWidth="19"
          />
          <circle cx="338" cy="350" fill="url(#robot-shell)" r="22" />
          <path
            d="M326 364l-7 11M338 369v13M350 364l7 11"
            stroke="#a9bfd1"
            strokeLinecap="round"
            strokeWidth="9"
          />
          <g className="robot-brush">
            <path d="M338 392v34" stroke="#c98a4b" strokeLinecap="round" strokeWidth="6" />
            <path d="M332 424h12l-6 20z" fill="#60d0f0" />
          </g>
        </g>

        <g className="robot-head">
          <g className="robot-antenna">
            <path d="M200 76V44" stroke="#8ea6ba" strokeLinecap="round" strokeWidth="7" />
            <circle className="robot-signal" cx="200" cy="34" fill="url(#robot-glow)" r="30" />
            <circle cx="200" cy="34" fill="#60d0f0" r="11" />
          </g>
          {[76, 304].map((x) => (
            <g className="robot-ear" key={x}>
              <rect fill="#8ea6ba" height="52" rx="10" width="22" x={x - 11} y="118" />
              <circle className="robot-ear-wave" cx={x} cy="144" r="18" />
            </g>
          ))}
          <rect fill="url(#robot-shell)" height="150" rx="58" width="220" x="90" y="70" />
          <rect fill="url(#robot-face)" height="102" rx="42" width="172" x="114" y="96" />
          <g className="robot-cheeks">
            <ellipse cx="140" cy="168" rx="11" ry="6" />
            <ellipse cx="260" cy="168" rx="11" ry="6" />
          </g>
          <g className="robot-eyes">
            {[164, 236].map((x) => (
              <g key={x}>
                <circle className="robot-eye" cx={x} cy="138" r="17" />
                <circle className="robot-pupil" cx={x} cy="138" r="7" />
                <path className="robot-eye-happy" d={`M${x - 15} 143Q${x} 122 ${x + 15} 143`} />
                <path className="robot-eye-closed" d={`M${x - 15} 138Q${x} 149 ${x + 15} 138`} />
              </g>
            ))}
          </g>
          <path className="robot-mouth" d="M180 174Q200 188 220 174" />
          <path
            className="robot-mouth-open"
            d="M178 172Q200 176 222 172Q218 194 200 194Q182 194 178 172Z"
          />
        </g>
      </g>
    </svg>
  );
}
