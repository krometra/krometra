import { useCornerTool, type CornerToolDeps } from "./useCornerTool";

export function useChamferTool(deps: CornerToolDeps) {
  return useCornerTool("chamfer", deps);
}

export type ChamferToolApi = ReturnType<typeof useChamferTool>;
