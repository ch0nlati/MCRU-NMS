export type TopologyNodeStatus = "online" | "warning" | "degraded" | "critical" | "unknown";

export type TopologyStatusInput = {
  criticalAlerts: number;
  highAlerts: number;
  downInterfaces: number;
  interfaceCount: number;
  healthOnline?: boolean | null;
  healthWarning?: boolean | null;
};

/** ลำดับ: critical > degraded > warning > online > unknown (ไม่ fallback เขียวเมื่อไม่มีข้อมูล) */
export function resolveTopologyStatus(input: TopologyStatusInput): TopologyNodeStatus {
  if (input.criticalAlerts > 0 || input.healthOnline === false) return "critical";
  if (input.downInterfaces > 0) return "degraded";
  if (input.highAlerts > 0 || input.healthWarning === true) return "warning";
  if (input.interfaceCount > 0 || input.healthOnline === true) return "online";
  return "unknown";
}
