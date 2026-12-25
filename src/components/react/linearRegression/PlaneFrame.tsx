import { useRef, type ComponentType } from "react";
import ChalkNote from "../ChalkNote";
import useSquarePlane from "../vectorBoard/useSquarePlane.ts";
import { MARK_COLORS, MARK_WEIGHTS } from "./ScatterMarks.tsx";
import { tickPercent, type KeySample, type Range, type ScatterPlaneProps, type Tick } from "./scene.ts";

/** The drawn samples' boxes, in units of a sixteenth of a rem: the px of the plane's own marks at the base size. */
const SAMPLE_HEIGHT = 20;
const SAMPLE_MIDDLE = SAMPLE_HEIGHT / 2;
const DOT_RADIUS = 6;
/** Smaller than the plane's 15, so two dashes show on either side of it. */
const HANDLE_RING_RADIUS = 8;
const HANDLE_DOT_RADIUS = 4;
/** Mafs' own ring is this faint. */
const HANDLE_RING_OPACITY = 0.25;
const LINE_SAMPLE_WIDTH = 48;
const MARK_SAMPLE_WIDTH = 14;
/** The plane's dash and dot patterns (components.css sets them there in rem). */
const DASHES = { solid: undefined, dashed: "4 3", dotted: "1 5" } as const;

/** One mark of the plane, drawn small beside its name. An SVG, since browsers leave CSS backgrounds out of print. */
function Sample({ sample }: { sample: KeySample }) {
  const color = MARK_COLORS[sample.color];
  const width = sample.kind === "line" ? LINE_SAMPLE_WIDTH : MARK_SAMPLE_WIDTH;
  const middle = width / 2;
  return (
    <svg className="ms-reg-sample" viewBox={`0 0 ${width} ${SAMPLE_HEIGHT}`} aria-hidden="true">
      {sample.kind === "dot" && <circle cx={middle} cy={SAMPLE_MIDDLE} r={DOT_RADIUS} fill={color} />}
      {sample.kind === "line" && (
        <>
          <line x1={0} y1={SAMPLE_MIDDLE} x2={width} y2={SAMPLE_MIDDLE} stroke={color} strokeWidth={MARK_WEIGHTS[sample.color]} strokeDasharray={DASHES[sample.style]} />
          {sample.handle && (
            <>
              <circle cx={middle} cy={SAMPLE_MIDDLE} r={HANDLE_RING_RADIUS} fill={color} fillOpacity={HANDLE_RING_OPACITY} />
              <circle cx={middle} cy={SAMPLE_MIDDLE} r={HANDLE_DOT_RADIUS} fill={color} />
            </>
          )}
        </>
      )}
      {sample.kind === "segment" && (
        <line x1={middle} y1={1} x2={middle} y2={SAMPLE_HEIGHT - 1} stroke={color} strokeWidth={MARK_WEIGHTS[sample.color]} strokeDasharray={DASHES.dotted} strokeLinecap="round" />
      )}
    </svg>
  );
}

interface TicksProps {
  axis: "x" | "y";
  ticks: readonly Tick[];
  range: Range;
}

/** The numbers beside one axis, each in line with its grid line. */
function Ticks({ axis, ticks, range }: TicksProps) {
  return (
    <div className={`ms-reg-ticks is-${axis}`}>
      {ticks.map(({ value, minor }) => {
        const at = `${tickPercent(value, range)}%`;
        return (
          <span key={value} className={minor ? "ms-reg-tick is-minor" : "ms-reg-tick"} style={axis === "x" ? { left: at } : { bottom: at }}>
            {value}
          </span>
        );
      })}
    </div>
  );
}

interface PlaneFrameProps extends Omit<ScatterPlaneProps, "size"> {
  Plane: ComponentType<ScatterPlaneProps>;
  /** The handwritten note above the key, in normal flow, so it never covers a dot. */
  note: { long: string; short: string };
}

/**
 * The plane with its HTML around it: the note, the key, the axis names and the axis numbers, since Mafs numbers only the
 * lines x = 0 and y = 0. The key's names are read aloud; the picture is hidden from screen readers, and the board's lines
 * and table say what it shows.
 */
export default function PlaneFrame({ Plane, note, scene, constrain, onMove }: PlaneFrameProps) {
  const planeRef = useRef<HTMLDivElement>(null);
  const size = useSquarePlane(planeRef);
  return (
    <div className="ms-reg-frame">
      <ChalkNote long={note.long} short={note.short} />
      <ul className="ms-reg-key">
        {scene.key.map(({ sample, name }) => (
          <li key={name} className="ms-reg-key-entry">
            <Sample sample={sample} />
            {name}
          </li>
        ))}
      </ul>
      <div className="ms-reg-figure" aria-hidden="true">
        <p className="ms-reg-axis-name is-y">{scene.axisNames.y}</p>
        <Ticks axis="y" ticks={scene.ticks.y} range={scene.view.y} />
        <div ref={planeRef} className="ms-reg-plane">
          <Plane scene={scene} size={size} constrain={constrain} onMove={onMove} />
        </div>
        <Ticks axis="x" ticks={scene.ticks.x} range={scene.view.x} />
        <p className="ms-reg-axis-name is-x">{scene.axisNames.x}</p>
      </div>
    </div>
  );
}
