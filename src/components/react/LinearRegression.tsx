import type { ReactElement } from "react";
import { Coordinates, Mafs } from "mafs";
import LineBoard from "./linearRegression/LineBoard.tsx";
import ScatterMarks from "./linearRegression/ScatterMarks.tsx";
import type { ScatterPlaneProps } from "./linearRegression/scene.ts";
import { familyOf, type RegressionSetupId, type SetupOf } from "./linearRegression/setupIds.ts";
import useBoardScale from "./useBoardScale.ts";

/**
 * The square plane every family draws on. The numbers and names of its axes are HTML around it (PlaneFrame.tsx), placed
 * by percent, so the view must stay exactly the scene's: no padding, no panning, no zooming and no aspect correction.
 */
function ScatterPlane({ scene, size, constrain, onMove }: ScatterPlaneProps) {
  const scale = useBoardScale();
  const { view, gridStep } = scene;
  return (
    <Mafs
      height={size}
      viewBox={{ x: [view.x.min, view.x.max], y: [view.y.min, view.y.max], padding: 0 }}
      preserveAspectRatio={false}
      pan={false}
      zoom={false}
    >
      <Coordinates.Cartesian
        xAxis={{ lines: gridStep.x, axis: false, labels: false }}
        yAxis={{ lines: gridStep.y, axis: false, labels: false }}
        subdivisions={false}
      />
      <ScatterMarks scene={scene} scale={scale} constrain={constrain} onMove={onMove} />
    </Mafs>
  );
}

interface LinearRegressionProps {
  /** Which configuration to show; see src/components/react/linearRegression/setupIds.ts. */
  setup: RegressionSetupId;
}

/**
 * Scatter plots with lines. Each setup belongs to a family with its own state, words and marks; this island picks the
 * family's board and hands it the plane. A switch on familyOf doesn't narrow `setup` itself, so each case names its
 * family's setups, which FAMILIES' type vouches for; the return type stops a family without a case. Design and
 * reasoning: decision 0032.
 */
export default function LinearRegression({ setup }: LinearRegressionProps): ReactElement {
  switch (familyOf(setup)) {
    case "line":
      return <LineBoard setup={setup as SetupOf<"line">} Plane={ScatterPlane} />;
  }
}
