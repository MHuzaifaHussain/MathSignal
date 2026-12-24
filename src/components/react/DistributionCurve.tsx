import CurveBoard from "./distributionCurve/CurveBoard.tsx";

/**
 * The island pages write for the running-total, exponential and beta boards (decision 0035): one board, chosen by
 * `setup`. It imports no registry and no GuessCheck, so the published DistributionBoard island and its scans stay as
 * they are; a DistributionBoard id fails here with the known ids.
 */
export default function DistributionCurve({ setup }: { setup: string }) {
  return <CurveBoard setup={setup} />;
}
