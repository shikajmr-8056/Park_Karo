/**
 * Crisp isometric SVG illustration matching ParkKaro's palette & brand style.
 * Plays once smoothly on load: barrier lifts, orange car drives in, and the
 * free spot turns from green (available) to amber (booked).
 * Respects prefers-reduced-motion via CSS rules in src/styles.css.
 */

const ISO_ORIGIN_X = 290;
const ISO_ORIGIN_Y = 398;
const COS30 = 0.866;
const SIN30 = 0.5;

/**
 * Projects 3D lot coordinates (x: along road NW→SE, y: SW→NE, z: height)
 * into clean 2D isometric SVG coordinates matching our reference illustration.
 */
function iso(x: number, y: number, z = 0): [number, number] {
  const sx = ISO_ORIGIN_X + (x + y) * COS30;
  const sy = ISO_ORIGIN_Y + (x - y) * SIN30 - z;
  return [Number(sx.toFixed(1)), Number(sy.toFixed(1))];
}

function pts(coords: Array<[number, number, number?]>): string {
  return coords.map(([x, y, z = 0]) => iso(x, y, z).join(",")).join(" ");
}

function IsoBox({
  x,
  y,
  w,
  l,
  h,
  z = 0,
  topFill,
  leftFill,
  rightFill,
  stroke = "#163f37",
  strokeWidth = 1.4,
}: {
  x: number;
  y: number;
  w: number; // along x axis (NW -> SE)
  l: number; // along y axis (SW -> NE)
  h: number;
  z?: number;
  topFill: string;
  leftFill: string;
  rightFill: string;
  stroke?: string;
  strokeWidth?: number;
}) {
  return (
    <g stroke={stroke} strokeWidth={strokeWidth} strokeLinejoin="round">
      {/* Front-left face (y = y) */}
      <polygon
        points={pts([
          [x, y, z],
          [x + w, y, z],
          [x + w, y, z + h],
          [x, y, z + h],
        ])}
        fill={leftFill}
      />
      {/* Front-right face (x = x + w) */}
      <polygon
        points={pts([
          [x + w, y, z],
          [x + w, y + l, z],
          [x + w, y + l, z + h],
          [x + w, y, z + h],
        ])}
        fill={rightFill}
      />
      {/* Top face */}
      <polygon
        points={pts([
          [x, y, z + h],
          [x + w, y, z + h],
          [x + w, y + l, z + h],
          [x, y + l, z + h],
        ])}
        fill={topFill}
      />
    </g>
  );
}

/**
 * Clean isometric car facing along +X (into the lot).
 */
function IsoCar({
  x,
  y,
  bodyTop,
  bodyLeft,
  bodyRight,
  glassFill = "#1f4f45",
  className,
}: {
  x: number;
  y: number;
  bodyTop: string;
  bodyLeft: string;
  bodyRight: string;
  glassFill?: string;
  className?: string;
}) {
  const len = 76;
  const wid = 36;
  const wheelY = [iso(x + 17, y, 3), iso(x + len - 17, y, 3)];
  return (
    <g className={className}>
      {/* Contact ground shadow */}
      <polygon
        points={pts([
          [x - 4, y - 4, 0.2],
          [x + len + 4, y - 4, 0.2],
          [x + len + 4, y + wid + 4, 0.2],
          [x - 4, y + wid + 4, 0.2],
        ])}
        fill="#153f37"
        opacity={0.18}
      />

      {/* Lower chassis */}
      <IsoBox
        x={x}
        y={y}
        w={len}
        l={wid}
        h={16}
        z={4}
        topFill={bodyTop}
        leftFill={bodyLeft}
        rightFill={bodyRight}
      />

      {/* Cabin / greenhouse */}
      <g stroke="#163f37" strokeWidth={1.35} strokeLinejoin="round">
        {/* Side window face */}
        <polygon
          points={pts([
            [x + 14, y + 3, 20],
            [x + len - 14, y + 3, 20],
            [x + len - 23, y + 5, 34],
            [x + 21, y + 5, 34],
          ])}
          fill={bodyLeft}
        />
        <polygon
          points={pts([
            [x + 18, y + 2.8, 22],
            [x + len - 18, y + 2.8, 22],
            [x + len - 24, y + 4.8, 32],
            [x + 23, y + 4.8, 32],
          ])}
          fill={glassFill}
        />
        {/* Windshield (front +X) */}
        <polygon
          points={pts([
            [x + len - 14, y + 3, 20],
            [x + len - 14, y + wid - 3, 20],
            [x + len - 23, y + wid - 5, 34],
            [x + len - 23, y + 5, 34],
          ])}
          fill={glassFill}
        />
        {/* Roof */}
        <polygon
          points={pts([
            [x + 21, y + 5, 34],
            [x + len - 23, y + 5, 34],
            [x + len - 23, y + wid - 5, 34],
            [x + 21, y + wid - 5, 34],
          ])}
          fill={bodyTop}
        />
      </g>

      {/* Headlights */}
      <polygon
        points={pts([
          [x + len, y + 4, 9],
          [x + len, y + 12, 9],
          [x + len, y + 12, 14],
          [x + len, y + 4, 14],
        ])}
        fill="#fef3c7"
        stroke="#163f37"
        strokeWidth={1}
      />
      <polygon
        points={pts([
          [x + len, y + wid - 12, 9],
          [x + len, y + wid - 4, 9],
          [x + len, y + wid - 4, 14],
          [x + len, y + wid - 12, 14],
        ])}
        fill="#fef3c7"
        stroke="#163f37"
        strokeWidth={1}
      />

      {/* Wheels on visible front-left side */}
      {wheelY.map(([wx, wy], i) => (
        <g key={i}>
          <ellipse cx={wx} cy={wy} rx={7} ry={8.2} fill="#183831" stroke="#0f2621" strokeWidth={1} />
          <ellipse cx={wx} cy={wy} rx={3} ry={3.8} fill="#d7e6e0" />
        </g>
      ))}
    </g>
  );
}

/**
 * Clean isometric car parked perpendicular (facing along -Y towards the driving lane).
 */
function IsoParkedCar({
  x,
  y,
  bodyTop,
  bodyLeft,
  bodyRight,
  glassFill = "#1a423a",
}: {
  x: number;
  y: number;
  bodyTop: string;
  bodyLeft: string;
  bodyRight: string;
  glassFill?: string;
}) {
  const wid = 36;
  const len = 74;
  return (
    <g>
      <polygon
        points={pts([
          [x - 4, y - 4, 0.2],
          [x + wid + 4, y - 4, 0.2],
          [x + wid + 4, y + len + 4, 0.2],
          [x - 4, y + len + 4, 0.2],
        ])}
        fill="#153f37"
        opacity={0.18}
      />
      <IsoBox
        x={x}
        y={y}
        w={wid}
        l={len}
        h={16}
        z={4}
        topFill={bodyTop}
        leftFill={bodyLeft}
        rightFill={bodyRight}
      />
      <g stroke="#163f37" strokeWidth={1.3} strokeLinejoin="round">
        {/* Front windshield facing -Y */}
        <polygon
          points={pts([
            [x + 3, y + 14, 20],
            [x + wid - 3, y + 14, 20],
            [x + wid - 5, y + 23, 34],
            [x + 5, y + 23, 34],
          ])}
          fill={glassFill}
        />
        {/* Side window facing +X */}
        <polygon
          points={pts([
            [x + wid - 2.5, y + 14, 20],
            [x + wid - 2.5, y + len - 14, 20],
            [x + wid - 4.5, y + len - 22, 34],
            [x + wid - 4.5, y + 23, 34],
          ])}
          fill={bodyRight}
        />
        <polygon
          points={pts([
            [x + wid - 2.3, y + 18, 22],
            [x + wid - 2.3, y + len - 18, 22],
            [x + wid - 4.3, y + len - 23, 32],
            [x + wid - 4.3, y + 24, 32],
          ])}
          fill={glassFill}
        />
        {/* Roof */}
        <polygon
          points={pts([
            [x + 5, y + 23, 34],
            [x + wid - 5, y + 23, 34],
            [x + wid - 5, y + len - 22, 34],
            [x + 5, y + len - 22, 34],
          ])}
          fill={bodyTop}
        />
      </g>
      {/* Headlights facing lane */}
      <polygon
        points={pts([
          [x + 4, y, 9],
          [x + 12, y, 9],
          [x + 12, y, 14],
          [x + 4, y, 14],
        ])}
        fill="#fef3c7"
        stroke="#163f37"
        strokeWidth={1}
      />
      <polygon
        points={pts([
          [x + wid - 12, y, 9],
          [x + wid - 4, y, 9],
          [x + wid - 4, y, 14],
          [x + wid - 12, y, 14],
        ])}
        fill="#fef3c7"
        stroke="#163f37"
        strokeWidth={1}
      />
      {/* Visible wheels on +X side */}
      {[iso(x + wid, y + 17, 3), iso(x + wid, y + len - 17, 3)].map(([wx, wy], i) => (
        <g key={i}>
          <ellipse cx={wx} cy={wy} rx={7} ry={8.2} fill="#183831" stroke="#0f2621" strokeWidth={1} />
          <ellipse cx={wx} cy={wy} rx={3} ry={3.8} fill="#d7e6e0" />
        </g>
      ))}
    </g>
  );
}

/**
 * Compact scooter parked in the bike bay.
 */
function IsoScooter({ x, y }: { x: number; y: number }) {
  const [hx, hy] = iso(x, y + 8, 22);
  return (
    <g>
      <polygon
        points={pts([
          [x - 8, y - 4, 0.2],
          [x + 8, y - 4, 0.2],
          [x + 8, y + 36, 0.2],
          [x - 8, y + 36, 0.2],
        ])}
        fill="#153f37"
        opacity={0.14}
      />
      {/* Wheels */}
      {[iso(x, y + 4, 5), iso(x, y + 30, 5)].map(([wx, wy], i) => (
        <ellipse
          key={i}
          cx={wx}
          cy={wy}
          rx={5.5}
          ry={6.5}
          fill="#183831"
          stroke="#0f2621"
          strokeWidth={1}
        />
      ))}
      {/* Body */}
      <IsoBox
        x={x - 6}
        y={y + 8}
        w={12}
        l={22}
        h={12}
        z={7}
        topFill="#eef7f3"
        leftFill="#d5e9e1"
        rightFill="#c1dbd1"
        strokeWidth={1.2}
      />
      {/* Seat */}
      <IsoBox
        x={x - 5}
        y={y + 15}
        w={10}
        l={14}
        h={4}
        z={19}
        topFill="#224c43"
        leftFill="#193b34"
        rightFill="#14302a"
        strokeWidth={1}
      />
      {/* Handlebar stem */}
      <line x1={hx - 6} y1={hy} x2={hx + 6} y2={hy - 4} stroke="#163f37" strokeWidth={2.5} strokeLinecap="round" />
      <circle cx={hx} cy={hy + 3} r={3} fill="#fef3c7" stroke="#163f37" strokeWidth={1} />
    </g>
  );
}

/**
 * Isometric parking scene viewBox covers x in [0..660], y in [0..465].
 */
export function HeroParkingScene() {
  // Barrier pivot sits at top-front of the barrier post
  const [pivotX, pivotY] = iso(72, 108, 30);
  // Arm points across the driving lane (towards y=18, z=30)
  const [armEndX, armEndY] = iso(72, 14, 30);
  const armDx = armEndX - pivotX;
  const armDy = armEndY - pivotY;
  const armLen = Math.hypot(armDx, armDy);
  const armBaseDeg = (Math.atan2(armDy, armDx) * 180) / Math.PI;

  return (
    <div className="relative mx-auto w-full select-none">
      <svg
        viewBox="230 212 562 368"
        className="relative h-auto w-full"
        role="img"
        aria-label="Animated isometric illustration of a ParkKaro parking gate where the barrier lifts, an orange car drives in, and a free parking spot turns booked."
      >
        <defs>
          <radialGradient id="pkSlabShadow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#143c35" stopOpacity="0.20" />
            <stop offset="58%" stopColor="#143c35" stopOpacity="0.08" />
            <stop offset="100%" stopColor="#143c35" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Soft ground shadow directly beneath the isometric slab */}
        <polygon
          points={pts([
            [-36, -6, -24],
            [298, -6, -24],
            [298, 262, -24],
            [-36, 262, -24],
          ])}
          fill="url(#pkSlabShadow)"
        />
        <ellipse
          cx={512}
          cy={430}
          rx={256}
          ry={128}
          fill="url(#pkSlabShadow)"
          opacity={0.75}
        />

        {/* Slab drop base (depth) */}
        <IsoBox
          x={-40}
          y={0}
          w={330}
          l={260}
          h={14}
          z={-14}
          topFill="#e4efea"
          leftFill="#c4d9d1"
          rightFill="#b4ccc3"
          strokeWidth={1.6}
        />

        {/* Subtle perimeter curb walls */}
        <IsoBox
          x={-40}
          y={248}
          w={330}
          l={12}
          h={12}
          topFill="#f1f7f4"
          leftFill="#cfe1da"
          rightFill="#c1d6ce"
          strokeWidth={1.3}
        />
        <IsoBox
          x={278}
          y={0}
          w={12}
          l={260}
          h={12}
          topFill="#f1f7f4"
          leftFill="#cfe1da"
          rightFill="#c1d6ce"
          strokeWidth={1.3}
        />

        {/* Driving lane dashed markings */}
        {[8, 60, 112, 164, 214].map((dx) => (
          <polygon
            key={dx}
            points={pts([
              [dx, 49, 0.3],
              [dx + 22, 49, 0.3],
              [dx + 22, 53, 0.3],
              [dx, 53, 0.3],
            ])}
            fill="#ffffff"
            opacity={0.85}
          />
        ))}

        {/* Three back-row parking bay outlines */}
        {/* Spot 1 (animated FREE green -> BOOKED amber) */}
        <g>
          <polygon
            points={pts([
              [122, 148, 0.3],
              [172, 148, 0.3],
              [172, 236, 0.3],
              [122, 236, 0.3],
            ])}
            fill="none"
            stroke="#ffffff"
            strokeWidth={3}
          />
          {/* Animated spot tint overlay */}
          <polygon
            className="pk-spot-free-layer"
            points={pts([
              [126, 152, 0.4],
              [168, 152, 0.4],
              [168, 232, 0.4],
              [126, 232, 0.4],
            ])}
            fill="#b6ebd0"
            stroke="#1d8c61"
            strokeWidth={2}
          />
          <polygon
            className="pk-spot-booked-layer"
            points={pts([
              [126, 152, 0.4],
              [168, 152, 0.4],
              [168, 232, 0.4],
              [126, 232, 0.4],
            ])}
            fill="#fde4b4"
            stroke="#c97a16"
            strokeWidth={2}
          />
          {/* Wheel stop */}
          <IsoBox
            x={132}
            y={224}
            w={30}
            l={7}
            h={5}
            topFill="#f2f7f5"
            leftFill="#c9dcd4"
            rightFill="#b8cec5"
            strokeWidth={1.1}
          />
        </g>

        {/* Spot 2 (Occupied by green sedan) */}
        <g>
          <polygon
            points={pts([
              [176, 148, 0.3],
              [226, 148, 0.3],
              [226, 236, 0.3],
              [176, 236, 0.3],
            ])}
            fill="none"
            stroke="#ffffff"
            strokeWidth={3}
          />
          <IsoBox
            x={186}
            y={224}
            w={30}
            l={7}
            h={5}
            topFill="#f2f7f5"
            leftFill="#c9dcd4"
            rightFill="#b8cec5"
            strokeWidth={1.1}
          />
        </g>

        {/* Spot 3 (Bike / scooter spot) */}
        <g>
          <polygon
            points={pts([
              [230, 148, 0.3],
              [268, 148, 0.3],
              [268, 236, 0.3],
              [230, 236, 0.3],
            ])}
            fill="none"
            stroke="#ffffff"
            strokeWidth={3}
          />
          <IsoBox
            x={236}
            y={224}
            w={24}
            l={7}
            h={5}
            topFill="#f2f7f5"
            leftFill="#c9dcd4"
            rightFill="#b8cec5"
            strokeWidth={1.1}
          />
        </g>

        {/* Center island: guard booth & planter */}
        <IsoBox
          x={52}
          y={104}
          w={56}
          l={104}
          h={6}
          topFill="#f2f7f5"
          leftFill="#cfe1da"
          rightFill="#bdd3ca"
          strokeWidth={1.3}
        />

        {/* Barrier post */}
        <IsoBox
          x={65}
          y={105}
          w={14}
          l={14}
          h={30}
          z={6}
          topFill="#f4f8f6"
          leftFill="#d4e5de"
          rightFill="#c1d6ce"
          strokeWidth={1.3}
        />

        {/* Guard booth */}
        <IsoBox
          x={60}
          y={152}
          w={38}
          l={42}
          h={56}
          z={6}
          topFill="#f5f9f7"
          leftFill="#d8e9e2"
          rightFill="#c4d9d1"
          strokeWidth={1.4}
        />
        {/* Booth windows */}
        <polygon
          points={pts([
            [64, 152, 32],
            [94, 152, 32],
            [94, 152, 54],
            [64, 152, 54],
          ])}
          fill="#245c4e"
          stroke="#163f37"
          strokeWidth={1.1}
        />
        <polygon
          points={pts([
            [98, 158, 32],
            [98, 188, 32],
            [98, 188, 54],
            [98, 158, 54],
          ])}
          fill="#1b493e"
          stroke="#163f37"
          strokeWidth={1.1}
        />
        {/* Booth overhang roof */}
        <IsoBox
          x={54}
          y={146}
          w={50}
          l={54}
          h={6}
          z={62}
          topFill="#ffffff"
          leftFill="#dbeae4"
          rightFill="#c8ddd5"
          strokeWidth={1.3}
        />

        {/* Planter box beside booth */}
        <IsoBox
          x={84}
          y={114}
          w={20}
          l={32}
          h={12}
          z={6}
          topFill="#c7dfd5"
          leftFill="#d8eae2"
          rightFill="#c2d7cf"
          strokeWidth={1.2}
        />
        {/* Leaves */}
        {[122, 136].map((ly) => {
          const [lx, lyy] = iso(94, ly, 18);
          return (
            <g key={ly} fill="#2f8564" stroke="#163f37" strokeWidth={1.1}>
              <path d={`M${lx},${lyy} Q${lx - 9},${lyy - 16} ${lx - 2},${lyy - 24} Q${lx + 3},${lyy - 14} ${lx},${lyy} Z`} />
              <path d={`M${lx},${lyy} Q${lx + 11},${lyy - 14} ${lx + 9},${lyy - 22} Q${lx + 1},${lyy - 12} ${lx},${lyy} Z`} fill="#49a87e" />
            </g>
          );
        })}

        {/* QR kiosk beside entry lane */}
        <IsoBox
          x={74}
          y={10}
          w={16}
          l={18}
          h={4}
          topFill="#edf5f2"
          leftFill="#cfe1da"
          rightFill="#bed3ca"
          strokeWidth={1.2}
        />
        <IsoBox
          x={77}
          y={13}
          w={10}
          l={12}
          h={38}
          z={4}
          topFill="#ffffff"
          leftFill="#e0eee8"
          rightFill="#cbdcd5"
          strokeWidth={1.3}
        />
        {/* QR screen */}
        <polygon
          points={pts([
            [77, 15, 22],
            [77, 23, 22],
            [77, 23, 36],
            [77, 15, 36],
          ])}
          fill="#15463b"
        />

        {/* Animated ORANGE car driving in along the isometric entry lane (+X) */}
        <g className="pk-hero-car">
          <IsoCar
            x={-28}
            y={30}
            bodyTop="#fbbf24"
            bodyLeft="#f59e0b"
            bodyRight="#d97706"
          />
        </g>

        {/* Animated barrier arm pivoted cleanly at (pivotX, pivotY) */}
        <g transform={`translate(${pivotX}, ${pivotY}) rotate(${armBaseDeg})`}>
          <g className="pk-hero-barrier">
            <rect
              x={0}
              y={-3}
              width={armLen}
              height={6}
              rx={2}
              fill="#ffffff"
              stroke="#163f37"
              strokeWidth={1.3}
            />
            {[12, 30, 48, 66].map((sx) => (
              <polygon
                key={sx}
                points={`${sx},-2.6 ${sx + 8},-2.6 ${sx + 5},2.6 ${sx - 3},2.6`}
                fill="#f59e0b"
              />
            ))}
            <circle cx={0} cy={0} r={4} fill="#163f37" />
          </g>
        </g>

        {/* Green parked sedan in Spot 2 */}
        <IsoParkedCar
          x={183}
          y={154}
          bodyTop="#4ea585"
          bodyLeft="#2f7d69"
          bodyRight="#1e594d"
        />

        {/* Parked scooter in Spot 3 */}
        <IsoScooter x={249} y={176} />
      </svg>
    </div>
  );
}
