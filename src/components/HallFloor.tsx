/**
 * The sign-in artwork: an exhibit hall seen from above, with freight on its way
 * from the dock at the bottom to three booths. The open space in the middle is for the logo.
 */
const BOOTH = 48;

type Rect = { x: number; y: number; w: number; h: number };

const ROUTES = [
  { path: "M320 1300V1024H160V360H192", booth: { x: 192, y: 336 }, seconds: 17, delay: 0 },
  { path: "M640 1300V768H800V408H768", booth: { x: 720, y: 384 }, seconds: 15, delay: -7 },
  { path: "M480 1300V872H512", booth: { x: 512, y: 848 }, seconds: 11, delay: -4 },
];

const reserved = (x: number, y: number) =>
  ROUTES.some((route) => route.booth.x === x && route.booth.y === y);

function layOutBooths(): Rect[] {
  const booths: Rect[] = [];
  for (let column = -1; column <= 6; column += 1) {
    for (let block = -1; block <= 4; block += 1) {
      if (block === 2 && column >= 1 && column <= 4) continue;
      const left = column * 160 + 32;
      const top = block * 256 + 32;
      for (let row = 0; row < 4; row += 1) {
        const y = top + row * BOOTH;
        // A fixed mix of double and single booths, so the hall looks the same every time.
        const mix = (((column + 3) * 7 + (block + 2) * 11 + row * 5) * 13) % 10;
        const free = !reserved(left, y) && !reserved(left + BOOTH, y);
        if (free && mix < 4) booths.push({ x: left, y, w: BOOTH * 2, h: BOOTH });
        else
          booths.push(
            { x: left, y, w: BOOTH, h: BOOTH },
            { x: left + BOOTH, y, w: BOOTH, h: BOOTH },
          );
      }
    }
  }
  return booths;
}

const BOOTHS = layOutBooths();

export function HallFloor({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 40 960 1200"
      preserveAspectRatio="xMidYMid slice"
      className={className}
      aria-hidden="true"
    >
      <g fill="#10263d" stroke="#2b4865" strokeWidth="1.5">
        {BOOTHS.map((b) => (
          <rect key={`${b.x},${b.y}`} x={b.x} y={b.y} width={b.w} height={b.h} />
        ))}
      </g>
      <g fill="none" stroke="#ffdf6c" strokeWidth="3" strokeLinejoin="round">
        {ROUTES.map((route) => (
          <path key={route.path} d={route.path} strokeDasharray="2 9" strokeLinecap="round" />
        ))}
      </g>
      {ROUTES.map(({ booth }) => (
        <rect key={`${booth.x},${booth.y}`} x={booth.x} y={booth.y} width={BOOTH} height={BOOTH} fill="#ffdf6c" />
      ))}
      <g className="motion-reduce:hidden">
        {ROUTES.map((route) => (
          <rect key={route.path} x="-9" y="-9" width="18" height="18" rx="2" fill="#ffffff">
            <animateMotion
              path={route.path}
              dur={`${route.seconds}s`}
              begin={`${route.delay}s`}
              repeatCount="indefinite"
            />
          </rect>
        ))}
      </g>
    </svg>
  );
}
