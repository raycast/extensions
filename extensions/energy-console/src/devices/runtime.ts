import { createEcoFlowClient } from "../api/runtime";
import { EcoFlowService } from "./service";

export function createEcoFlowService(signal?: AbortSignal): EcoFlowService {
  return new EcoFlowService(createEcoFlowClient(signal));
}
