import { Suspense, lazy, useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Coordinates, Line, Mafs, MovablePoint, Plot, Text } from "mafs";
import type { vec } from "mafs";
import Board from "./Board";
import ChalkNote from "./ChalkNote";
import TraySlider from "./TraySlider";
import useAnnouncer from "./guided/useAnnouncer.ts";
import useCommittedSlider from "./guided/useCommittedSlider.ts";
import {
  BOARD_HEIGHT,
  CURVE_WEIGHT,
  GLYPH_SIZE,
  INITIAL_MU,
  INITIAL_SIGMA,
  LABEL_OFFSET,
  MU_GUIDE_WEIGHT,
  MU_RANGE,
  MU_STEP,
  SIGMA_RANGE,
  SIGMA_SPAN_WEIGHT,
  SIGMA_STEP,
  VIEW_X,
  VIEW_Y,
  describeState,
  gaussian,
} from "./normalDistribution/bell.ts";
import { axisNumberText, bellNumbers } from "./normalDistribution/bellAxis.ts";
import { resolveNormalProps, type ZSetupId } from "./normalDistribution/props.ts";
import { letFingersDragHandles, useUnitsPerPixel } from "./planeLines";
import { formatNumber, plotColors } from "./plotColors";
import useBoardScale from "./useBoardScale.ts";

/** Its own chunk, so the published bell pages don't load the z mode (decision 0019). */
const ZBoard = lazy(() => import("./normalDistribution/ZBoard.tsx"));

const clamp = (value: number, [min, max]: vec.Vector2) => Math.min(max, Math.max(min, value));
/** The σ handle sits on whichever side of μ has more room, so it never leaves the board. */
const sigmaSide = (mu: number) => (mu > 0 ? -1 : 1);
/**
 * σ from the handle's x, measured on the handle's own side of μ. Moving past μ pins σ at its
 * minimum instead of mirroring it (which made the spread grow while dragging or pressing inward).
 */
const sigmaFromHandleX = (x: number, mu: number) => clamp(sigmaSide(mu) * (x - mu), SIGMA_RANGE);

type BellSlider = "mu" | "sigma";

/** The grid and its numbers, inside `<Mafs>` because which numbers have room depends on the plot's width. */
function BellAxis({ scale }: { scale: number }) {
  const numbers = bellNumbers(useUnitsPerPixel(scale));
  return <Coordinates.Cartesian xAxis={{ lines: 1, labels: (x) => (numbers.includes(x) ? axisNumberText(x) : "") }} yAxis={false} />;
}

/** Normal distribution board: drag μ along the axis, drag σ along the curve's inflection point. */
function BellBoard() {
  const [mu, setMu] = useState(INITIAL_MU);
  const [sigma, setSigma] = useState(INITIAL_SIGMA);
  // The shared announcer re-announces a repeated sentence, so Reset at the start values is still heard.
  const [announcement, say] = useAnnouncer();
  const scale = useBoardScale();
  // A tray slider speaks after a pause; Reset or a handle drag since then must not be talked over (sliderGuard.ts).
  const sliderGuard = useCommittedSlider<BellSlider>();
  const valuesRef = useRef({ mu, sigma });
  useLayoutEffect(() => {
    valuesRef.current = { mu, sigma };
  });

  const curve = useCallback((x: number) => gaussian(x, mu, sigma), [mu, sigma]);
  const peakY = useMemo(() => gaussian(mu, mu, sigma), [mu, sigma]);
  // The σ handle sits on the curve at μ ± σ, an inflection point.
  const side = sigmaSide(mu);
  const sigmaHandle: vec.Vector2 = [mu + side * sigma, gaussian(mu + sigma, mu, sigma)];

  const announce = useCallback(
    (nextMu: number, nextSigma: number) => {
      say(describeState(nextMu, nextSigma));
    },
    [say],
  );

  const handleMuMove = useCallback(
    ([x]: vec.Vector2) => {
      sliderGuard.interrupt();
      setMu(clamp(x, MU_RANGE));
    },
    [sliderGuard],
  );

  const constrainMu = useCallback(
    ([x]: vec.Vector2): vec.Vector2 => [clamp(x, MU_RANGE), 0],
    [],
  );

  const handleSigmaMove = useCallback(
    ([x]: vec.Vector2) => {
      sliderGuard.interrupt();
      setSigma(sigmaFromHandleX(x, mu));
    },
    [mu, sliderGuard],
  );

  const constrainSigma = useCallback(
    ([x]: vec.Vector2): vec.Vector2 => {
      const nextSigma = sigmaFromHandleX(x, mu);
      return [mu + sigmaSide(mu) * nextSigma, gaussian(mu + nextSigma, mu, nextSigma)];
    },
    [mu],
  );

  const handleReset = useCallback(() => {
    sliderGuard.interrupt();
    setMu(INITIAL_MU);
    setSigma(INITIAL_SIGMA);
    announce(INITIAL_MU, INITIAL_SIGMA);
  }, [announce, sliderGuard]);

  const slide = useCallback(
    (key: BellSlider, value: number) => {
      sliderGuard.moved(key);
      if (key === "mu") setMu(value);
      else setSigma(value);
    },
    [sliderGuard],
  );

  const commitSlide = useCallback(
    (key: BellSlider, value: number) => {
      const current = valuesRef.current;
      if (!sliderGuard.take(key, current[key] === value)) return;
      announce(current.mu, current.sigma);
    },
    [announce, sliderGuard],
  );

  const tray = (
    <>
      <TraySlider
        label="Mean μ"
        meaning="mu"
        value={mu}
        min={MU_RANGE[0]}
        max={MU_RANGE[1]}
        step={MU_STEP}
        format={(value) => formatNumber(value)}
        describe={(value) => `mean ${formatNumber(value)}`}
        onValueChange={(value) => slide("mu", value)}
        onValueCommitted={(value) => commitSlide("mu", value)}
      />
      <TraySlider
        label="Spread σ"
        meaning="sigma"
        value={sigma}
        min={SIGMA_RANGE[0]}
        max={SIGMA_RANGE[1]}
        step={SIGMA_STEP}
        format={(value) => formatNumber(value)}
        describe={(value) => `standard deviation ${formatNumber(value)}`}
        onValueChange={(value) => slide("sigma", value)}
        onValueCommitted={(value) => commitSlide("sigma", value)}
      />
    </>
  );

  return (
    <Board
      label="Normal distribution. Drag the pink point to move the mean and the blue point to change the spread, or use the sliders below."
      tray={tray}
      onReset={handleReset}
      announcement={announcement}
      onInteractionEnd={() => announce(mu, sigma)}
    >
      {/* The tray sliders and the live readout are the plot's equivalent; its tick numbers and μ, σ glyphs would be
          read as loose text, so the whole canvas is hidden. Its handles are already out of the tab order. */}
      <div ref={letFingersDragHandles} aria-hidden="true">
        <Mafs
          height={BOARD_HEIGHT * scale}
          viewBox={{ x: VIEW_X, y: VIEW_Y, padding: 0 }}
          preserveAspectRatio={false}
          pan={false}
          zoom={false}
        >
          <BellAxis scale={scale} />

          <Plot.Inequality y={{ "<": curve, ">": () => 0 }} color={plotColors.mu} fillOpacity={0.12} strokeOpacity={0} />
          <Plot.OfX y={curve} color={plotColors.mu} weight={CURVE_WEIGHT * scale} />

          {/* μ guide from the axis to the peak */}
          <Line.Segment point1={[mu, 0]} point2={[mu, peakY]} color={plotColors.mu} style="dashed" weight={MU_GUIDE_WEIGHT * scale} />

          {/* σ span from the mean to the inflection point */}
          <Line.Segment point1={[mu, sigmaHandle[1]]} point2={sigmaHandle} color={plotColors.sigma} weight={SIGMA_SPAN_WEIGHT * scale} />

          <Text x={mu} y={-LABEL_OFFSET} size={GLYPH_SIZE * scale} color={plotColors.mu}>
            μ
          </Text>
          <Text x={mu + (side * sigma) / 2} y={sigmaHandle[1] + LABEL_OFFSET} size={GLYPH_SIZE * scale} color={plotColors.sigma}>
            σ
          </Text>

          <MovablePoint point={[mu, 0]} onMove={handleMuMove} constrain={constrainMu} color={plotColors.mu} />
          <MovablePoint point={sigmaHandle} onMove={handleSigmaMove} constrain={constrainSigma} color={plotColors.sigma} />
        </Mafs>
      </div>
      <ChalkNote long="widen the bell and watch the peak" short="widen it, watch the peak" />
    </Board>
  );
}

interface NormalDistributionProps {
  /** "bell" (the default): μ and σ to drag. "z": a fixed standard normal over two rulers, with a setup (decision 0019). */
  mode?: "bell" | "z";
  /** The z mode's setup; see src/components/react/normalDistribution/setups.ts. */
  setup?: ZSetupId;
}

/**
 * Picks the board. It holds no hooks, so returning one board or the other can't break the Rules of Hooks; with no
 * props it renders the bell exactly as before. An unknown prop, mode or setup fails the build.
 */
export default function NormalDistribution(props: NormalDistributionProps) {
  const choice = resolveNormalProps(props as Readonly<Record<string, unknown>>);
  // The bell sits outside any Suspense boundary, so its server render is byte-identical to the board before z mode.
  if (choice.mode === "bell") return <BellBoard />;
  return (
    <Suspense fallback={null}>
      <ZBoard setup={choice.setup} />
    </Suspense>
  );
}
