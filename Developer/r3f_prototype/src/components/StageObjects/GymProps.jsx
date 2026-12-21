import { getStagePropDepthWritingToonMaterial, STAGE_PROP_SURFACE_RENDERING } from './propRendering.js'
import StudioTunedGroup from '../StudioTunedGroup.jsx'
import { FIBA } from '../../lib/basketballCourt.js'

// 체육관 소품은 전부 깊이를 기록한다: 겹친 파츠(콘·공·매트)의 밑면이 윗면 위로 비쳐 갈색으로 보이던 문제.

function PropBox({ position = [0, 0, 0], rotation = [0, 0, 0], size = [1, 1, 1], material }) {
  return (
    <group position={position} rotation={rotation}>
      <mesh {...STAGE_PROP_SURFACE_RENDERING} material={material} scale={size}>
        <boxGeometry args={[1, 1, 1]} />
      </mesh>
    </group>
  )
}

function PropCylinder({ position = [0, 0, 0], rotation = [0, 0, 0], args, material }) {
  return (
    <group position={position} rotation={rotation}>
      <mesh {...STAGE_PROP_SURFACE_RENDERING} material={material}>
        <cylinderGeometry args={args} />
      </mesh>
    </group>
  )
}

function LowPolyBall({ position = [0, 0, 0], radius = 0.18, material, seamMaterial }) {
  return (
    <group position={position}>
      <mesh {...STAGE_PROP_SURFACE_RENDERING} material={material}>
        <icosahedronGeometry args={[radius, 1]} />
      </mesh>
      {/* 솔기: 공 둘레를 도는 얇은 띠 셋(가로 하나, 세로 둘) */}
      {[[0, 0, 0], [Math.PI / 2, 0, 0.4], [Math.PI / 2, 0, 0.4 + Math.PI / 2]].map((rotation, i) => (
        <PropCylinder key={i} rotation={rotation} args={[radius * 1.015, radius * 1.015, radius * 0.09, 12, 1, true]} material={seamMaterial} />
      ))}
    </group>
  )
}

const SEGMENT_PATTERNS = {
  0: 'abcedf',
  1: 'bc',
  2: 'abged',
  3: 'abgcd',
  4: 'fgbc',
  5: 'afgcd',
  6: 'afgecd',
  7: 'abc',
  8: 'abcdefg',
  9: 'abfgcd',
}

const SEGMENT_LAYOUT = {
  a: [0, 0.105, false],
  b: [0.06, 0.052, true],
  c: [0.06, -0.052, true],
  d: [0, -0.105, false],
  e: [-0.06, -0.052, true],
  f: [-0.06, 0.052, true],
  g: [0, 0, false],
}

function SevenSegmentDigit({ digit, position = [0, 0, 0], material, scale = 1 }) {
  const activeSegments = SEGMENT_PATTERNS[digit] ?? ''

  return (
    <group position={position} scale={scale} name={`gym-scoreboard-digit-${digit}`}>
      {activeSegments.split('').map((segment) => {
        const [x, y, vertical] = SEGMENT_LAYOUT[segment]
        return <PropBox key={segment} position={[x, y, 0]} size={vertical ? [0.028, 0.095, 0.035] : [0.14, 0.028, 0.035]} material={material} />
      })}
    </group>
  )
}

function SevenSegmentDisplay({ value, position = [0, 0, 0], material, scale = 1 }) {
  const characters = String(value).split('')
  const step = 0.18
  const start = ((characters.length - 1) * step) / -2

  return (
    <group position={position} scale={scale}>
      {characters.map((character, index) => {
        const x = start + index * step
        if (character === ':') {
          return (
            <group key={`colon-${index}`} position={[x, 0, 0]} name="gym-scoreboard-separator">
              <PropBox position={[0, 0.045, 0]} size={[0.028, 0.028, 0.035]} material={material} />
              <PropBox position={[0, -0.045, 0]} size={[0.028, 0.028, 0.035]} material={material} />
            </group>
          )
        }
        return <SevenSegmentDigit key={`${character}-${index}`} digit={character} position={[x, 0, 0]} material={material} />
      })}
    </group>
  )
}

// 골대 치수는 미터다(FIBA, lib/basketballCourt.js). 원점 = 바스켓 중심 바로 밑 바닥, +Z = 코트 가운데 쪽.
// 배치 scale에 코트 배율(unit)을 넣으면 바스켓·백보드·받침이 코트 선과 같은 비율로 선다.
const HOOP_BOARD_Z = -(FIBA.basketFromBaseline - FIBA.boardFromBaseline)
const HOOP_BOARD_Y = FIBA.boardLowerEdge + FIBA.boardHeight / 2
const HOOP_INNER_Y = FIBA.rimHeight + FIBA.boardInnerHeight / 2
const RIM_RADIUS = 0.3 // 규격 0.225보다 살짝 크게: 폰에서 링이 고리로 보인다
const HOOP_BASE_Z = -3.25

// 두 점(y, z)을 잇는 각재. x는 고정.
function HoopBeam({ x = 0, from: [y0, z0], to: [y1, z1], width = 0.14, material }) {
  const dy = y1 - y0
  const dz = z1 - z0
  return <PropBox position={[x, (y0 + y1) / 2, (z0 + z1) / 2]} rotation={[-Math.atan2(dy, dz), 0, 0]} size={[width, width, Math.hypot(dy, dz)]} material={material} />
}

function HoopRim({ position = [0, 0, 0], damaged = false, orange, net }) {
  const strands = 8
  return (
    <group position={position} rotation={damaged ? [0.12, 0, -0.22] : [0, 0, 0]}>
      <mesh {...STAGE_PROP_SURFACE_RENDERING} material={orange} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[RIM_RADIUS, 0.04, 6, 20]} />
      </mesh>
      <PropBox position={[0, 0, -RIM_RADIUS - 0.03]} size={[0.22, 0.1, 0.12]} material={orange} />
      {/* 그물: 아래로 좁아지는 끈과 가로 고리 둘 */}
      {Array.from({ length: strands }, (_, i) => {
        const a = (i / strands) * Math.PI * 2
        return (
          <group key={i} rotation={[0, a, 0]}>
            <PropBox position={[0, -0.24, RIM_RADIUS * 0.8]} rotation={[0.24, 0, 0]} size={[0.035, 0.48, 0.035]} material={net} />
            <PropBox position={[0, -0.2, RIM_RADIUS * 0.82]} size={[RIM_RADIUS * 0.7, 0.03, 0.03]} material={net} />
            <PropBox position={[0, -0.42, RIM_RADIUS * 0.63]} size={[RIM_RADIUS * 0.54, 0.03, 0.03]} material={net} />
          </group>
        )
      })}
    </group>
  )
}

// 이동식 농구 골대: 패드 감은 받침, 비스듬한 지지대, 유리 백보드, 링과 그물.
// playful = 카메라 쪽(남쪽) 골대. 유리를 비워 두어 백보드가 코트의 로사리·좀비를 가리지 않는다.
export function BasketballHoop({ damaged = false, playful = false, ...props }) {
  const pad = getStagePropDepthWritingToonMaterial(0xb32f35, 0.1)
  const padBand = getStagePropDepthWritingToonMaterial(0xf4efe2, 0.08)
  const metal = getStagePropDepthWritingToonMaterial(0x3c4048, 0.05)
  const frame = getStagePropDepthWritingToonMaterial(0x2b2e35, 0.04)
  const glass = getStagePropDepthWritingToonMaterial(0xdcebf0, 0.16)
  const shine = getStagePropDepthWritingToonMaterial(0xffffff, 0.24)
  const mark = getStagePropDepthWritingToonMaterial(0xc4352f, 0.12)
  const orange = getStagePropDepthWritingToonMaterial(0xf06a1c, 0.18)
  const net = getStagePropDepthWritingToonMaterial(0xffffff, 0.2)
  const crack = getStagePropDepthWritingToonMaterial(0x1e2428, 0)
  const W = FIBA.boardWidth
  const H = FIBA.boardHeight
  const innerW = FIBA.boardInnerWidth
  const innerH = FIBA.boardInnerHeight
  const innerY = HOOP_INNER_Y - HOOP_BOARD_Y
  const f = 0.08

  return (
    <group {...props} name={playful ? 'gym-basketball-hoop-playful' : damaged ? 'gym-basketball-hoop-damaged' : 'gym-basketball-hoop'}>
      <StudioTunedGroup itemId="stage-object-gym-basketball-hoop">
        {/* 받침 */}
        <PropBox position={[0, 0.1, HOOP_BASE_Z]} size={[1.26, 0.2, 1.5]} material={frame} />
        <PropBox position={[0, 0.56, HOOP_BASE_Z]} size={[1.14, 0.78, 1.36]} material={pad} />
        <PropBox position={[0, 0.62, HOOP_BASE_Z]} size={[1.16, 0.16, 1.38]} material={padBand} />
        {/* 지지대: 평행한 긴 팔 둘, 버팀대 둘 */}
        {[-0.24, 0.24].map((x) => (
          <group key={x}>
            <HoopBeam x={x} from={[0.9, HOOP_BASE_Z + 0.42]} to={[HOOP_BOARD_Y + 0.3, HOOP_BOARD_Z - 0.16]} width={0.13} material={metal} />
            <HoopBeam x={x} from={[0.9, HOOP_BASE_Z - 0.3]} to={[2.5, HOOP_BASE_Z + 1.55]} width={0.1} material={metal} />
          </group>
        ))}
        <HoopBeam from={[1.0, HOOP_BASE_Z + 0.5]} to={[2.1, HOOP_BASE_Z + 1.55]} width={0.44} material={pad} />
        <group position={[0, HOOP_BOARD_Y, HOOP_BOARD_Z]} rotation={damaged ? [0.04, 0, 0.08] : [0, 0, 0]}>
          {/* 테두리 */}
          {[-1, 1].map((k) => <PropBox key={`v${k}`} position={[k * (W - f) / 2, 0, -0.03]} size={[f, H, 0.09]} material={frame} />)}
          <PropBox position={[0, (H - f) / 2, -0.03]} size={[W, f, 0.09]} material={frame} />
          <PropBox position={[0, -H / 2, -0.03]} size={[W + 0.06, 0.15, 0.14]} material={pad} />
          <PropBox position={[0, 0.1, -0.13]} size={[1.1, 0.12, 0.1]} material={metal} />
          {!playful && (
            <>
              <PropBox position={[0, 0, -0.05]} size={[W - f, H - f, 0.04]} material={glass} />
              <PropBox position={[-0.62, 0.14, -0.022]} rotation={[0, 0, -0.5]} size={[0.1, 0.56, 0.02]} material={shine} />
              <PropBox position={[-0.46, 0.2, -0.022]} rotation={[0, 0, -0.5]} size={[0.045, 0.46, 0.02]} material={shine} />
            </>
          )}
          {/* 안쪽 조준 사각형 */}
          {[-1, 1].map((k) => <PropBox key={`i${k}`} position={[k * (innerW / 2), innerY, 0.005]} size={[0.06, innerH + 0.06, 0.05]} material={mark} />)}
          {[-1, 1].map((k) => <PropBox key={`j${k}`} position={[0, innerY + k * (innerH / 2), 0.005]} size={[innerW, 0.06, 0.05]} material={mark} />)}
          {damaged && (
            <>
              <PropBox position={[-0.33, 0.24, 0.04]} rotation={[0, 0, 0.55]} size={[0.52, 0.035, 0.035]} material={crack} />
              <PropBox position={[0.24, 0.18, 0.04]} rotation={[0, 0, -0.75]} size={[0.46, 0.035, 0.035]} material={crack} />
            </>
          )}
        </group>
        <HoopRim position={[0, FIBA.rimHeight, 0]} damaged={damaged} orange={orange} net={net} />
      </StudioTunedGroup>
    </group>
  )
}

export function BallCart({ ...props }) {
  const frame = getStagePropDepthWritingToonMaterial(0xb32f35, 0.25)
  const dark = getStagePropDepthWritingToonMaterial(0x1f2528, 0.02)
  const orange = getStagePropDepthWritingToonMaterial(0xe8742a, 0.42)
  const seam = getStagePropDepthWritingToonMaterial(0x2b2119, 0)

  return (
    <group {...props} name="gym-ball-cart">
      <StudioTunedGroup itemId="stage-object-gym-ball-cart">
        {[0.24, 0.92].map((y) => <PropBox key={`shelf-${y}`} position={[0, y, 0]} size={[1.5, 0.06, 0.8]} material={dark} />)}
        {[-0.48, 0, 0.48].map((x) => <LowPolyBall key={`low:${x}`} position={[x, 0.48, 0.2]} radius={0.2} material={orange} seamMaterial={seam} />)}
        {[-0.72, 0.72].flatMap((x) => [-0.4, 0.4].map((z) => <PropBox key={`post-${x}-${z}`} position={[x, 0.68, z]} size={[0.08, 1.16, 0.08]} material={frame} />))}
        {[-0.4, 0.4].map((z) => <PropBox key={`rail-${z}`} position={[0, 1.22, z]} size={[1.52, 0.07, 0.07]} material={frame} />)}
        {[-0.48, 0, 0.48].flatMap((x) => [-0.24, 0.24].map((z) => (
          <LowPolyBall key={`${x}:${z}`} position={[x, 1.16, z]} radius={0.2} material={orange} seamMaterial={seam} />
        )))}
        {[-0.58, 0.58].flatMap((x) => [-0.34, 0.34].map((z) => (
          <PropCylinder key={`${x}:${z}`} position={[x, 0.08, z]} rotation={[Math.PI / 2, 0, 0]} args={[0.1, 0.1, 0.08, 6]} material={dark} />
        )))}
      </StudioTunedGroup>
    </group>
  )
}

export function BasketballCluster({ count = 5, ...props }) {
  const orange = getStagePropDepthWritingToonMaterial(0xe8742a, 0.42)
  const seam = getStagePropDepthWritingToonMaterial(0x2b2119, 0)
  const positions = [
    [-0.62, 0.19, -0.22],
    [-0.18, 0.19, 0.24],
    [0.26, 0.19, -0.18],
    [0.68, 0.19, 0.18],
    [0.05, 0.19, 0.66],
    [-0.74, 0.19, 0.52],
  ]

  return (
    <group {...props} name="gym-basketball-cluster">
      <StudioTunedGroup itemId="stage-object-gym-basketballs">
        {positions.slice(0, count).map((position, index) => (
          <LowPolyBall key={index} position={position} radius={0.19} material={orange} seamMaterial={seam} />
        ))}
      </StudioTunedGroup>
    </group>
  )
}

export function GymBench({ knockedOver = false, ...props }) {
  const wood = getStagePropDepthWritingToonMaterial(0xc48a4e, 0.25)
  const metal = getStagePropDepthWritingToonMaterial(0x3f4a50, 0.03)
  const modelRotation = knockedOver ? [0, 0, -Math.PI / 2] : [0, 0, 0]
  const modelPosition = knockedOver ? [0, 0.34, 0] : [0, 0, 0]

  return (
    <group {...props} name={knockedOver ? 'gym-bench-knocked-over' : 'gym-bench'}>
      <StudioTunedGroup itemId="stage-object-gym-bench">
        <group position={modelPosition} rotation={modelRotation}>
          <PropBox position={[0, 0.58, 0]} size={[2.35, 0.18, 0.42]} material={wood} />
          <PropBox position={[0, 0.69, 0]} size={[2.12, 0.04, 0.34]} material={wood} />
          {[-0.82, 0.82].flatMap((x) => [-0.14, 0.14].map((z) => (
            <PropBox key={`${x}:${z}`} position={[x, 0.28, z]} size={[0.1, 0.56, 0.1]} material={metal} />
          )))}
          {[-0.82, 0.82].map((x) => <PropBox key={x} position={[x, 0.1, 0]} size={[0.62, 0.08, 0.52]} material={metal} />)}
        </group>
      </StudioTunedGroup>
    </group>
  )
}

export function TrainingCones({ ...props }) {
  const orange = getStagePropDepthWritingToonMaterial(0xf26a1b, 0.45)
  const white = getStagePropDepthWritingToonMaterial(0xf6f3ea, 0.4)
  const conePositions = [
    [-0.78, 0, -0.44],
    [-0.34, 0, 0.16],
    [0.12, 0, -0.28],
    [0.56, 0, 0.32],
  ]

  return (
    <group {...props} name="gym-training-cones">
      <StudioTunedGroup itemId="stage-object-gym-training-cones">
        {conePositions.map(([x, y, z], index) => (
          <group key={index} position={[x, y, z]}>
            {/* 받침 밑면을 바닥(0)에서 0.004 띄운다: 깊이 미기록 재질이라 밑면이 바닥과 같은 높이면 번쩍였다 */}
            <PropBox position={[0, 0.044, 0]} size={[0.34, 0.08, 0.34]} material={orange} />
            <PropCylinder position={[0, 0.3, 0]} args={[0.035, 0.14, 0.46, 8]} material={orange} />
            <PropCylinder position={[0, 0.32, 0]} args={[0.078, 0.112, 0.13, 8]} material={white} />
          </group>
        ))}
      </StudioTunedGroup>
    </group>
  )
}

export function GymMats({ ...props }) {
  const blue = getStagePropDepthWritingToonMaterial(0x3169bf, 0.3)
  const cream = getStagePropDepthWritingToonMaterial(0xe8e2d2, 0.3)
  const red = getStagePropDepthWritingToonMaterial(0xb23a3a, 0.3)
  const strap = getStagePropDepthWritingToonMaterial(0x2f363b, 0.02)
  const mats = [blue, red, cream, blue]

  return (
    <group {...props} name="gym-mats-stacked">
      <StudioTunedGroup itemId="stage-object-gym-mats">
        {mats.map((material, index) => (
          <PropBox key={index} position={[0, 0.14 + index * 0.17, 0]} size={[1.65, 0.16, 1.05]} material={material} />
        ))}
        <PropBox position={[-0.55, 0.44, 0]} size={[0.08, 0.72, 1.08]} material={strap} />
        <PropBox position={[0.55, 0.44, 0]} size={[0.08, 0.72, 1.08]} material={strap} />
      </StudioTunedGroup>
    </group>
  )
}

export function GymScoreboard({ ...props }) {
  const body = getStagePropDepthWritingToonMaterial(0x202326, 0.02)
  const trim = getStagePropDepthWritingToonMaterial(0x3a4147, 0.04)
  const green = getStagePropDepthWritingToonMaterial(0x72e05d, 0.4)
  const red = getStagePropDepthWritingToonMaterial(0xff503e, 0.35)
  const yellow = getStagePropDepthWritingToonMaterial(0xffc846, 0.4)

  return (
    <group {...props} name="gym-scoreboard">
      <StudioTunedGroup itemId="stage-object-gym-scoreboard">
        <PropBox position={[0, 1.15, 0]} size={[2.55, 1.2, 0.16]} material={body} />
        <PropBox position={[0, 1.15, 0.09]} size={[2.72, 1.34, 0.06]} material={trim} />
        <PropBox position={[-0.82, 0.93, 0.14]} size={[0.7, 0.5, 0.04]} material={body} />
        <PropBox position={[0.82, 0.93, 0.14]} size={[0.7, 0.5, 0.04]} material={body} />
        <PropBox position={[0, 1.2, 0.14]} size={[0.52, 0.3, 0.04]} material={body} />
        <PropBox position={[-0.82, 1.5, 0.14]} size={[0.56, 0.09, 0.04]} material={green} />
        <PropBox position={[0.82, 1.5, 0.14]} size={[0.56, 0.09, 0.04]} material={red} />
        <PropBox position={[0, 0.62, 0.14]} size={[0.82, 0.20, 0.04]} material={red} />
        <group name="gym-scoreboard-home-12">
          <SevenSegmentDisplay value="12" position={[-0.82, 0.93, 0.18]} material={green} scale={0.76} />
        </group>
        <group name="gym-scoreboard-away-09">
          <SevenSegmentDisplay value="09" position={[0.82, 0.93, 0.18]} material={red} scale={0.76} />
        </group>
        <group name="gym-scoreboard-clock" position={[0, 1.2, 0.18]}>
          <PropBox position={[0, 0.01, 0]} size={[0.035, 0.15, 0.035]} material={yellow} />
          <PropBox position={[0.045, 0.04, 0]} size={[0.12, 0.035, 0.035]} material={yellow} />
          <PropBox position={[0, 0, 0.02]} size={[0.045, 0.045, 0.04]} material={yellow} />
        </group>
      </StudioTunedGroup>
    </group>
  )
}

export function GymBanner({ ...props }) {
  const cloth = getStagePropDepthWritingToonMaterial(0xf1dfbd, 0.06)
  const red = getStagePropDepthWritingToonMaterial(0xc84035, 0.12)
  const blue = getStagePropDepthWritingToonMaterial(0x2f6eb9, 0.1)
  const gold = getStagePropDepthWritingToonMaterial(0xf0b52b, 0.22)
  const rope = getStagePropDepthWritingToonMaterial(0x7b5b39, 0.04)

  return (
    <group {...props} name="gym-sports-day-banner">
      <StudioTunedGroup itemId="stage-object-gym-banner">
        <PropBox position={[0, 1.12, 0]} size={[2.45, 0.64, 0.06]} material={cloth} />
        <group name="gym-sports-day-trophy" position={[0, 1.16, 0.08]}>
          <PropCylinder position={[0, 0.16, 0]} args={[0.24, 0.30, 0.34, 6]} material={gold} />
          <PropBox position={[0, 0.34, 0]} size={[0.56, 0.06, 0.16]} material={gold} />
          <PropBox position={[-0.31, 0.22, 0]} rotation={[0, 0, 0.5]} size={[0.20, 0.06, 0.06]} material={gold} />
          <PropBox position={[0.31, 0.22, 0]} rotation={[0, 0, -0.5]} size={[0.20, 0.06, 0.06]} material={gold} />
          <PropBox position={[0, -0.08, 0]} size={[0.12, 0.28, 0.12]} material={gold} />
          <PropBox position={[0, -0.24, 0]} size={[0.54, 0.10, 0.22]} material={gold} />
        </group>
        <group name="gym-sports-day-pennant-red" position={[-0.88, 1.22, 0.08]}>
          <PropBox position={[0, 0.10, 0]} size={[0.06, 0.34, 0.04]} material={rope} />
          <PropBox position={[0.17, 0.03, 0]} rotation={[0, 0, -0.18]} size={[0.34, 0.24, 0.04]} material={red} />
        </group>
        <group name="gym-sports-day-pennant-blue" position={[0.88, 1.22, 0.08]}>
          <PropBox position={[0, 0.10, 0]} size={[0.06, 0.34, 0.04]} material={rope} />
          <PropBox position={[-0.17, 0.03, 0]} rotation={[0, 0, 0.18]} size={[0.34, 0.24, 0.04]} material={blue} />
        </group>
        <PropBox position={[0, 1.52, 0]} size={[2.64, 0.05, 0.05]} material={rope} />
        {[-1.18, 1.18].map((x) => <PropCylinder key={x} position={[x, 1.52, 0]} args={[0.08, 0.08, 0.05, 6]} material={rope} />)}
      </StudioTunedGroup>
    </group>
  )
}

export function GymExitDoor({ ...props }) {
  const door = getStagePropDepthWritingToonMaterial(0x5c7f83, 0.04)
  const green = getStagePropDepthWritingToonMaterial(0x3da36a, 0.2)
  const white = getStagePropDepthWritingToonMaterial(0xeef4e6, 0.08)
  const metal = getStagePropDepthWritingToonMaterial(0x2d373c, 0.03)

  return (
    <group {...props} name="gym-exit-door">
      <StudioTunedGroup itemId="stage-object-gym-exit-door">
        <PropBox position={[0, 1.0, 0]} size={[1.42, 2.0, 0.18]} material={door} />
        <PropBox position={[0, 2.25, 0.06]} size={[1.62, 0.36, 0.12]} material={green} />
        <PropBox position={[-0.22, 2.25, 0.14]} size={[0.34, 0.16, 0.05]} material={white} />
        <PropBox position={[0.36, 2.25, 0.14]} size={[0.36, 0.08, 0.05]} material={white} />
        <PropBox position={[0, 0.88, 0.13]} size={[1.1, 0.08, 0.08]} material={metal} />
        <PropBox position={[0, 1.0, 0.13]} size={[0.08, 1.78, 0.08]} material={metal} />
      </StudioTunedGroup>
    </group>
  )
}

export function GymEquipmentSpill({ ...props }) {
  const crate = getStagePropDepthWritingToonMaterial(0x3f6fb0, 0.3)
  const crateRim = getStagePropDepthWritingToonMaterial(0x2d5088, 0.25)
  const orange = getStagePropDepthWritingToonMaterial(0xf26a1b, 0.45)
  const seam = getStagePropDepthWritingToonMaterial(0x2b2119, 0)
  const white = getStagePropDepthWritingToonMaterial(0xf6f3ea, 0.4)

  return (
    <group {...props} name="gym-equipment-spill">
      <StudioTunedGroup itemId="stage-object-gym-equipment-spill">
        <group name="gym-equipment-crate" position={[-0.58, 0.3, 0]}>
          <PropBox size={[0.92, 0.58, 0.74]} material={crate} />
          <PropBox position={[0, 0.32, 0]} size={[1.02, 0.08, 0.82]} material={crateRim} />
        </group>
        <group name="gym-equipment-basketball" position={[-0.58, 0.68, 0.10]}>
          <LowPolyBall radius={0.18} material={orange} seamMaterial={seam} />
        </group>
        <group name="gym-equipment-basketball" position={[0.20, 0.18, 0.30]}>
          <LowPolyBall radius={0.18} material={orange} seamMaterial={seam} />
        </group>
        {[
          [0.68, 0, -0.20],
          [0.94, 0, 0.08],
        ].map(([x, y, z], index) => (
          <group key={`${x}-${z}`} name="gym-equipment-cone" position={[x, y, z]}>
            {/* 받침 밑면 0.004 띄움(바닥과 같은 높이면 번쩍임) */}
            <PropBox position={[0, 0.044, 0]} size={[0.30, 0.08, 0.30]} material={orange} />
            <PropCylinder position={[0, 0.27, 0]} args={[0.03, 0.125, 0.4, 8]} material={orange} />
            <PropCylinder position={[0, 0.29, 0]} args={[0.07, 0.1, 0.12, 8]} material={white} />
          </group>
        ))}
      </StudioTunedGroup>
    </group>
  )
}
