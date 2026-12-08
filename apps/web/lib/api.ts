import { cookies } from "next/headers";

export const API_URL = process.env.API_INTERNAL_URL ?? "http://127.0.0.1:4000";

export type ApiResult<T> = { status: number; data: T | null };

export async function apiFetch<T>(path: string): Promise<ApiResult<T>> {
  const store = await cookies();
  const cookie = store
    .getAll()
    .map((c) => `${c.name}=${c.value}`)
    .join("; ");
  try {
    const res = await fetch(`${API_URL}${path}`, {
      headers: cookie ? { cookie } : {},
      cache: "no-store",
    });
    const data = res.ok ? ((await res.json()) as T) : null;
    return { status: res.status, data };
  } catch {
    return { status: 503, data: null };
  }
}

export type Me = {
  user: {
    id: string;
    username: string;
    fullName: string;
    mfaEnabled: boolean;
    roles: Array<{ code: string; nameTh: string }>;
    permissions: string[];
  };
};

export type Device = {
  id: string;
  name: string;
  type: string;
  layer: string;
  mgmtIp: string;
  vendor: string | null;
  status: string;
  origin: string;
  locationText: string | null;
  snmpConfigured?: boolean;
  snmpVersion?: string | null;
  snmpPort?: number | null;
};

export type DeviceList = { data: Device[]; meta: { total: number; page: number; pageSize: number } };

export type Incident = {
  id: string;
  no: string;
  severity: string;
  status: string;
  channel: string;
  detectedByNms: boolean;
  symptom: string | null;
  startedAt: string;
  device: { name: string } | null;
};

export type IncidentDetail = Incident & {
  locationText: string | null;
  impactScope: string | null;
  cause: string | null;
  resolution: string | null;
  downtimeMinutes: number | null;
  steps: Array<{ stepNo: number; startedAt: string | null; endedAt: string | null; note: string | null }>;
  rca: { rootCause: string; method: string; dueAt: string; actions: unknown } | null;
  sla: Array<{ stepNo: number; targetMinutes: number | null; actualMinutes: number | null; overdue: boolean; running: boolean }>;
  responseMinutes: number | null;
};

export type Alert = {
  id: string;
  severity: string;
  state: string;
  message: string;
  startedAt: string;
  device: { name: string } | null;
};

export type Summary = {
  generatedAt: string;
  dataOrigins: string;
  devices: {
    total: number;
    verified: number;
    simulated: number;
    online: number | null;
    offline: number | null;
    warning: number | null;
    note: string;
    byType: Array<{ type: string; count: number }>;
  };
  incidents: { open: number; latest: Incident[] };
  alerts: { open: number; critical: number; high: number; latest: Alert[] };
  availability: number | null;
  mttrMinutes: number | null;
  detectedByNmsPct: number | null;
  integrations: { prometheus: boolean; siem: boolean; auth: boolean; wlc: boolean };
};

export type IncidentList = { data: Incident[]; meta: { total: number; page: number; pageSize: number } };

export type TopologyNode = {
  id: string;
  name: string;
  type: string;
  layer: string;
  status: string;
  origin: string;
  parentId: string | null;
  mgmtIp: string;
  locationText: string | null;
  alertCount: number;
  interfaceCount: number;
  childCount: number;
  children: TopologyNode[];
};
export type TopologyData = { tree: TopologyNode[]; count: number };

export type TopologyView = {
  id: string;
  name: string;
  mode: string;
  description: string | null;
  isDefault: boolean;
  version: number;
};

export type TopologyGraphNode = {
  id: string;
  deviceId: string | null;
  kind: string;
  label: string;
  type: string;
  layer: string | null;
  mgmtIp: string | null;
  location: string | null;
  vendor: string | null;
  model: string | null;
  x: number;
  y: number;
  groupId: string | null;
  status: "online" | "warning" | "degraded" | "critical" | "unknown";
  dataOrigin: string;
  alertCount: number;
  interfaceCount: number;
  interfacesUp: number;
  interfacesDown: number;
  cpuPct: number | null;
  memPct: number | null;
  lastSeen: string | null;
  impacted: boolean;
  impactRoot: string | null;
};

export type TopologyGraphLink = {
  id: string;
  sourceNodeId: string;
  targetNodeId: string;
  sourceInterface: string | null;
  targetInterface: string | null;
  media: string;
  layer: string;
  kind: string;
  status: string;
  origin: string;
  confidence: number | null;
  verified: boolean;
  utilizationPct: number | null;
  lossPct: number | null;
  latencyMs: number | null;
  lastUpdated: string;
  impacted: boolean;
  impactRoot: string | null;
};

export type TopologyGraph = {  view: TopologyView;
  nodes: TopologyGraphNode[];
  links: TopologyGraphLink[];
  groups: Array<{ id: string; name: string; kind: string }>;
  summary: {
    devices: number;
    online: number;
    warning: number;
    offline: number;
    degraded: number;
    unknown: number;
    impacted: number;
    impactedLinks: number;
    links: number;
    activeLinks: number;
    failedLinks: number;
    criticalAlerts: number;
  };
  monitoring?: string;
};

export type TopologySnapshot = {
  id: string;
  viewId: string;
  reason: string;
  nodeCount: number;
  linkCount: number;
  createdAt: string;
};

export type DiagramSummary = {
  id: string;
  name: string;
  description: string | null;
  status: string;
  version: number;
  nodeCount: number;
  linkCount: number;
  updatedAt: string;
};

export type DiagramNode = {
  id: string;
  label: string;
  kind: string;
  x: number;
  y: number;
  width: number;
  height: number;
  parentId: string | null;
  metadata?: unknown;
};

export type DiagramLink = {
  id: string;
  sourceNodeId: string;
  targetNodeId: string;
  label: string | null;
  kind: string;
  direction: string;
};

export type DiagramGraph = {
  id: string;
  name: string;
  description: string | null;
  status: string;
  version: number;
  nodes: DiagramNode[];
  links: DiagramLink[];
  summary: { nodeCount: number; linkCount: number; isolatedNodeCount: number };
};

export type ChecklistItem = {
  id: string;
  no: number;
  label: string;
  result: "normal" | "abnormal" | "unknown";
  autoValue: { reason?: string; severeAlerts?: number; apCount?: number } | null;
  note: string | null;
  confirmedAt: string | null;
};
export type ChecklistRun = {
  id: string;
  runDate: string;
  signedAt: string | null;
  status: string;
  items: ChecklistItem[];
};

export type DiscoveryCandidate = {
  id: string;
  ip: string;
  openPorts: number[];
  deviceGuess: string | null;
  lastSeen: string;
  importedDeviceId: string | null;
};

export type DiscoveryEvidence = {
  id: string;
  source: string;
  deviceId: string | null;
  ip: string | null;
  payload: unknown;
  confidence: number | null;
  collectedAt: string;
  device: { name: string } | null;
};

export type ProposedLink = {
  id: string;
  media: string;
  kind: string;
  confidence: number | null;
  createdAt: string;
  sourceDevice: { name: string };
  targetDevice: { name: string };
  sourceInterface: { ifName: string } | null;
  targetInterface: { ifName: string } | null;
};
export type DiscoveryScope = {
  id: string;
  cidr: string;
  purpose: string;
  status: "pending" | "approved" | "disabled";
  createdById: string | null;
  approvedAt: string | null;
  lastScanAt: string | null;
  candidates: DiscoveryCandidate[];
};

export type SeriesPoint = { t: number; v: number };

export type LiveData = {
  provider: "prometheus" | "simulated" | "none";
  healthy: boolean;
  note: string;
  devices: { total: number; online: number | null; offline: number | null; warning: number | null };
  interfaces: { count: number };
  traffic: {
    label: string;
    deviceId: string;
    speedMbps: number;
    currentUtilPct: number;
    currentBps: number;
    series: SeriesPoint[];
  } | null;
  ap: { total: number; online: number; clients: number } | null;
  availability: { availabilityPct: number; downMinutes: number; totalMinutes: number; targetPct: number; source?: string } | null;
  month: string;
};

export type LinkMetric = {
  interfaceId: string;
  deviceId: string;
  device: string;
  layer: string;
  ifName: string;
  alias: string | null;
  speedMbps: number;
  operStatus: string | null;
  currentUtilPct: number | null;
  currentBps: number | null;
  p95_24h: number | null;
  p95_30d: number | null;
  series: SeriesPoint[];
  note?: string;
};

export type LinksData = { provider: string; note: string; links: LinkMetric[] };

export type MaintenanceWindow = {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string;
  scopeType: string;
  deviceId: string | null;
  reason: string | null;
  approvedById: string | null;
  createdAt: string;
  device: { id: string; name: string } | null;
};

export type ConfigBackupMeta = {
  id: string;
  deviceId: string;
  filename: string;
  sha256: string;
  source: string;
  capturedAt: string;
  gitCommit?: string | null;
  gitRemote?: string | null;
  gitPushed?: boolean | null;
  device?: { name: string };
};

export type Change = {  id: string;
  no: string;
  title: string;
  deviceId: string;
  requestorId: string | null;
  description: string | null;
  reason: string | null;
  impact: string | null;
  risk: string;
  windowStart: string | null;
  windowEnd: string | null;
  rollbackPlan: string | null;
  backupId: string | null;
  status: string;
  approvedById: string | null;
  approvedAt: string | null;
  executedStart: string | null;
  executedEnd: string | null;
  testResult: string | null;
  registryUpdated: boolean;
  note: string | null;
  createdAt: string;
  requiredApprovals: number;
  approvals?: Array<{ id: string; level: number; approverId: string | null; approverName: string; decision: string; createdAt: string }>;
  device: { id: string; name: string; mgmtIp: string; type: string };
  backup: ConfigBackupMeta | null;
};

export type IpSubnet = {
  id: string;
  cidr: string;
  name: string;
  vlanId: number | null;
  gateway: string | null;
  purpose: string | null;
  createdAt: string;
  totalAddresses: number;
  usedAddresses: number;
};

export type IpAddressRow = {
  id: string;
  ip: string;
  status: string;
  note: string | null;
  deviceId: string | null;
  device: { id: string; name: string } | null;
};

export type IpSubnetDetail = IpSubnet & { addresses: IpAddressRow[] };

export type Notification = {
  id: string;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  readAt: string | null;
  createdAt: string;
};

export type EmailOutboxRow = {
  id: string;
  toEmail: string;
  subject: string;
  status: string;
  attempts: number;
  error: string | null;
  createdAt: string;
  sentAt: string | null;
};

export type SchedulerStatus = {
  enabled: boolean;
  started: boolean;
  timers: number;
  lastEmailAt: string | null;
  lastRetentionAt: string | null;
  lastPushAt?: string | null;
  lastPushResult?: string | null;
  lastSiemAt?: string | null;
  lastSiemResult?: string | null;
  lastTopologyAt?: string | null;
  lastTopologyResult?: string | null;
  emailMode: string;
  gitRemote: string | null;
};

export type TrafficRow = {
  id: string;
  date: string;
  inBytes: string;
  outBytes: string;
  source: string;
  interfaceId: string;
  device: string;
  ifName: string;
  alias: string | null;
};

export type CompletenessDetail = {
  interfaceId: string;
  device: string;
  ifName: string;
  expectedDays: number;
  presentDays: number;
  missing: string[];
};

export type CompletenessData = {
  days: number;
  from: string;
  to: string;
  interfaces: number;
  expected: number;
  present: number;
  missingDays: number;
  completenessPct: number;
  details: CompletenessDetail[];
};

export type StorageStats = {
  retentionDays: number;
  rows: number;
  totalBytes: string;
  capacityGb: number;
  usedPct: number;
  avgDailyBytes: number;
  forecastDays: number | null;
};

export type SecurityEvent = {
  id: string;
  source: string;
  severity: string;
  title: string;
  description: string | null;
  status: string;
  stage: number;
  flagsLegal: boolean;
  flagsPdpa: boolean;
  reportDueAt: string | null;
  lessonDueAt: string | null;
  createdAt: string;
  device: { name: string } | null;
};

export type SecurityPosture = {
  devicesChecked: number;
  findings: Array<{ device: string; severity: string; issue: string }>;
};

export type MonthlyReport = {  id: string;
  month: string;
  status: string;
  hash: string | null;
  submittedAt: string | null;
  content: {
    kpis?: Array<{ code: string; label: string; target: string; value: number | null; unit: string; pass: boolean | null; source: string }>;
    sections?: Record<string, unknown>;
    recommendations?: string;
    satisfactionScore?: number | null;
    notes?: string[];
    generatedAt?: string;
  };
};

export type LegalHold = {
  id: string;
  caseNo: string;
  title: string;
  agency: string | null;
  letterRef: string | null;
  scopeStart: string;
  scopeEnd: string;
  dataTypes: string[];
  status: string;
  approvedAt: string | null;
  createdAt: string;
};

export type DisclosureRequest = {
  id: string;
  caseNo: string;
  agency: string;
  requesterName: string;
  letterRef: string;
  holdId: string | null;
  scopeStart: string;
  scopeEnd: string;
  status: string;
  recipientName: string | null;
  fileHash: string | null;
  rowCount: number | null;
  deliveredAt: string | null;
  createdAt: string;
};

export type Integration = {
  id: string;
  name: string;
  type: string;
  baseUrl: string;
  apiKey: string | null;
  authMode: string;
  username: string | null;
  password: string | null;
  enabled: boolean;
  lastSyncAt: string | null;
  lastStatus: string | null;
};

export type AdminUser = {
  id: string;
  username: string;
  fullName: string;
  email: string | null;
  isActive: boolean;
  mfaEnabled: boolean;
  lastLoginAt: string | null;
  roles: Array<{ role: { code: string; nameTh: string } }>;
};

export type AuditRow = {
  id: string;
  seq: string;
  actorName: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  createdAt: string;
  hash: string;
};

export type Vulnerability = {
  id: string;
  title: string;
  severity: string;
  status: string;
  cveId: string | null;
  cvss: number | null;
  affectedVersion: string | null;
  fixedVersion: string | null;
  dueAt: string | null;
  resolvedAt: string | null;
  note: string | null;
  device: { name: string } | null;
};

export type FirewallReview = {
  id: string;
  period: string;
  reviewer: string | null;
  totalRules: number;
  unusedRules: number;
  status: string;
  submittedAt: string | null;
  device: { name: string } | null;
};

export type WeeklyReport = {
  week: string;
  start: string;
  end: string;
  kpis: Array<{ code: string; label: string; target: string; value: number | null; unit: string; pass: boolean | null; source: string }>;
  sections: {
    incidents?: { total: number; closed: number; mttrHours: number | null; detectedPct: number | null };
    changes?: { total: number; completed: number; rolledBack: number; pendingApproval: number };
    security?: { total: number; high: number; open: number; legal: number };
    accounting?: { rows: number; expectedRows: number; completenessPct: number | null };
  };
  notes: string[];
  status?: string;
  hash?: string | null;
  submittedAt?: string | null;
};

export type AnnualReport = {
  year: number;
  start: string;
  end: string;
  months: Array<{ month: string; incidents: number; changes: number; security: number }>;
  totals: { incidents: number; closed: number; changes: number; rolledBack: number; security: number; securityHigh: number };
  kpis: Array<{ code: string; label: string; target: string; value: number | null; unit: string; pass: boolean | null; source: string }>;
  notes: string[];
  status?: string;
  hash?: string | null;
  submittedAt?: string | null;
};
