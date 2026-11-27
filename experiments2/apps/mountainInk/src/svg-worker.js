import { buildPlotSvg } from "./plot-svg.js";

self.onmessage = ({ data: { id, payload } }) => {
  try {
    self.postMessage({ id, result: buildPlotSvg(payload) });
  } catch (error) {
    self.postMessage({ id, error: error.message ?? String(error) });
  }
};
