import { useCornerTool, type CornerToolDeps } from "./useCornerTool";

export function useFilletTool(deps: CornerToolDeps) {
  return useCornerTool("fillet", deps);
}

export type FilletToolApi = ReturnType<typeof useFilletTool>;
