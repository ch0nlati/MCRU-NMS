-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Severity" AS ENUM ('critical', 'high', 'medium', 'low');

-- CreateEnum
CREATE TYPE "DeviceType" AS ENUM ('router', 'firewall', 'core_switch', 'distribution_switch', 'access_switch', 'wireless_controller', 'access_point', 'server', 'appliance', 'load_balancer', 'internet_gateway', 'virtual_machine', 'storage', 'printer', 'other');

-- CreateEnum
CREATE TYPE "DeviceLayer" AS ENUM ('core', 'distribution', 'access', 'server', 'appliance');

-- CreateEnum
CREATE TYPE "DeviceStatus" AS ENUM ('discovered', 'manual', 'verified', 'retired');

-- CreateEnum
CREATE TYPE "DataOrigin" AS ENUM ('real', 'simulated', 'test');

-- CreateEnum
CREATE TYPE "AlertState" AS ENUM ('open', 'ack', 'suppressed', 'closed');

-- CreateEnum
CREATE TYPE "RuleStatus" AS ENUM ('draft', 'pending_approval', 'approved', 'rejected');

-- CreateEnum
CREATE TYPE "IncidentKind" AS ENUM ('fault', 'security');

-- CreateEnum
CREATE TYPE "IncidentStatus" AS ENUM ('new', 'assessed', 'investigating', 'vendor_escalated', 'resolving', 'verifying', 'closed', 'cancelled');

-- CreateEnum
CREATE TYPE "IncidentChannel" AS ENUM ('nms', 'siem', 'service_desk', 'phone', 'other');

-- CreateEnum
CREATE TYPE "DiscoveryScopeStatus" AS ENUM ('pending', 'approved', 'disabled');

-- CreateEnum
CREATE TYPE "ChecklistResult" AS ENUM ('normal', 'abnormal', 'unknown');

-- CreateEnum
CREATE TYPE "TopologyMode" AS ENUM ('hierarchy', 'physical', 'logical', 'datacenter');

-- CreateEnum
CREATE TYPE "TopologyMedia" AS ENUM ('ethernet', 'fiber', 'wireless', 'wan', 'vlan', 'logical');

-- CreateEnum
CREATE TYPE "TopologyLayer" AS ENUM ('l1', 'l2', 'l3');

-- CreateEnum
CREATE TYPE "TopologyLinkKind" AS ENUM ('access', 'trunk', 'lacp', 'lag', 'logical', 'wan');

-- CreateEnum
CREATE TYPE "TopologyOrigin" AS ENUM ('manual', 'discovered', 'imported', 'demo');

-- CreateEnum
CREATE TYPE "DiscoveryEvidenceSource" AS ENUM ('icmp', 'snmp', 'lldp', 'cdp', 'arp', 'mac', 'routing');

-- CreateEnum
CREATE TYPE "LinkOperStatus" AS ENUM ('up', 'down', 'degraded', 'unknown');

-- CreateEnum
CREATE TYPE "DiagramStatus" AS ENUM ('draft', 'published', 'archived');

-- CreateEnum
CREATE TYPE "DiagramLinkKind" AS ENUM ('ethernet', 'fiber', 'wireless', 'logical', 'tunnel');

-- CreateEnum
CREATE TYPE "DiagramLinkDirection" AS ENUM ('one_way', 'two_way');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "username" TEXT NOT NULL,
    "email" TEXT,
    "fullName" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "mfaEnabled" BOOLEAN NOT NULL DEFAULT false,
    "mfaSecret" TEXT,
    "lastLoginAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roles" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "nameTh" TEXT NOT NULL,
    "isSystem" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "permissions" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "description" TEXT,

    CONSTRAINT "permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_roles" (
    "userId" UUID NOT NULL,
    "roleId" UUID NOT NULL,

    CONSTRAINT "user_roles_pkey" PRIMARY KEY ("userId","roleId")
);

-- CreateTable
CREATE TABLE "role_permissions" (
    "roleId" UUID NOT NULL,
    "permissionId" UUID NOT NULL,

    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("roleId","permissionId")
);

-- CreateTable
CREATE TABLE "sessions" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "ip" TEXT,
    "userAgent" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "pendingMfa" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "seq" BIGSERIAL NOT NULL,
    "actorId" UUID,
    "actorName" TEXT,
    "actorIp" TEXT,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "before" JSONB,
    "after" JSONB,
    "reason" TEXT,
    "prevHash" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "devices" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "type" "DeviceType" NOT NULL,
    "vendor" TEXT,
    "model" TEXT,
    "serial" TEXT,
    "mgmtIp" TEXT NOT NULL,
    "locationText" TEXT,
    "groupText" TEXT,
    "layer" "DeviceLayer" NOT NULL,
    "parentId" UUID,
    "status" "DeviceStatus" NOT NULL DEFAULT 'discovered',
    "origin" "DataOrigin" NOT NULL DEFAULT 'real',
    "verifiedAt" TIMESTAMP(3),
    "warrantyEnd" DATE,
    "supportEnd" DATE,
    "firmwareVersion" TEXT,
    "snmpVersion" TEXT,
    "snmpDefaultCommunity" BOOLEAN NOT NULL DEFAULT false,
    "snmpCommunityEnc" TEXT,
    "snmpUser" TEXT,
    "snmpAuthEnc" TEXT,
    "snmpPrivEnc" TEXT,
    "snmpSecurityLevel" TEXT,
    "snmpPort" INTEGER,
    "mgmtExposed" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "devices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "interfaces" (
    "id" UUID NOT NULL,
    "deviceId" UUID NOT NULL,
    "ifIndex" INTEGER NOT NULL,
    "ifName" TEXT NOT NULL,
    "ifAlias" TEXT,
    "ifHighSpeedMbps" INTEGER,
    "ifSpeedBps" BIGINT,
    "adminStatus" TEXT,
    "operStatus" TEXT,

    CONSTRAINT "interfaces_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "alert_rules" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "metric" TEXT NOT NULL,
    "operator" TEXT NOT NULL,
    "threshold" DOUBLE PRECISION NOT NULL,
    "durationSec" INTEGER NOT NULL DEFAULT 0,
    "severity" "Severity" NOT NULL,
    "status" "RuleStatus" NOT NULL DEFAULT 'draft',
    "proposedById" UUID,
    "approvedById" UUID,
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "alert_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "alerts" (
    "id" UUID NOT NULL,
    "ruleId" UUID,
    "deviceId" UUID,
    "severity" "Severity" NOT NULL,
    "state" "AlertState" NOT NULL DEFAULT 'open',
    "fingerprint" TEXT NOT NULL,
    "value" DOUBLE PRECISION,
    "message" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ackedAt" TIMESTAMP(3),
    "ackedById" UUID,
    "closedAt" TIMESTAMP(3),
    "suppressedReason" TEXT,

    CONSTRAINT "alerts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "incidents" (
    "id" UUID NOT NULL,
    "no" TEXT NOT NULL,
    "kind" "IncidentKind" NOT NULL DEFAULT 'fault',
    "severity" "Severity" NOT NULL,
    "status" "IncidentStatus" NOT NULL DEFAULT 'new',
    "channel" "IncidentChannel" NOT NULL DEFAULT 'nms',
    "detectedByNms" BOOLEAN NOT NULL DEFAULT false,
    "deviceId" UUID,
    "reporter" TEXT,
    "department" TEXT,
    "locationText" TEXT,
    "symptom" TEXT,
    "impactScope" TEXT,
    "cause" TEXT,
    "resolution" TEXT,
    "vendorRef" TEXT,
    "downtimeMinutes" INTEGER,
    "operatorId" UUID,
    "reviewerId" UUID,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "incidents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rca_reports" (
    "id" UUID NOT NULL,
    "incidentId" UUID NOT NULL,
    "method" TEXT NOT NULL DEFAULT '5whys',
    "rootCause" TEXT NOT NULL,
    "actions" JSONB,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approvedById" UUID,
    "approvedAt" TIMESTAMP(3),

    CONSTRAINT "rca_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "incident_steps" (
    "id" UUID NOT NULL,
    "incidentId" UUID NOT NULL,
    "stepNo" INTEGER NOT NULL,
    "startedAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),
    "actorId" UUID,
    "note" TEXT,

    CONSTRAINT "incident_steps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "incident_alerts" (
    "incidentId" UUID NOT NULL,
    "alertId" UUID NOT NULL,

    CONSTRAINT "incident_alerts_pkey" PRIMARY KEY ("incidentId","alertId")
);

-- CreateTable
CREATE TABLE "discovery_scopes" (
    "id" UUID NOT NULL,
    "cidr" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "status" "DiscoveryScopeStatus" NOT NULL DEFAULT 'pending',
    "createdById" UUID,
    "approvedById" UUID,
    "approvedAt" TIMESTAMP(3),
    "lastScanAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "discovery_scopes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "discovery_candidates" (
    "id" UUID NOT NULL,
    "scopeId" UUID NOT NULL,
    "ip" TEXT NOT NULL,
    "openPorts" INTEGER[],
    "deviceGuess" TEXT,
    "firstSeen" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeen" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "importedDeviceId" UUID,

    CONSTRAINT "discovery_candidates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "checklist_runs" (
    "id" UUID NOT NULL,
    "runDate" DATE NOT NULL,
    "inspectorId" UUID,
    "signedAt" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'open',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "checklist_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "checklist_items" (
    "id" UUID NOT NULL,
    "runId" UUID NOT NULL,
    "no" INTEGER NOT NULL,
    "label" TEXT NOT NULL,
    "result" "ChecklistResult" NOT NULL DEFAULT 'unknown',
    "autoValue" JSONB,
    "note" TEXT,
    "confirmedById" UUID,
    "confirmedAt" TIMESTAMP(3),

    CONSTRAINT "checklist_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "maintenance_windows" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "scopeType" TEXT NOT NULL DEFAULT 'global',
    "deviceId" UUID,
    "reason" TEXT,
    "approvedById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "maintenance_windows_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "config_backups" (
    "id" UUID NOT NULL,
    "deviceId" UUID NOT NULL,
    "capturedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "source" TEXT NOT NULL DEFAULT 'manual',
    "filename" TEXT NOT NULL,
    "sha256" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "gitCommit" TEXT,
    "gitRemote" TEXT,
    "gitPushed" BOOLEAN,
    "createdById" UUID,

    CONSTRAINT "config_backups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "changes" (
    "id" UUID NOT NULL,
    "no" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "deviceId" UUID NOT NULL,
    "requestorId" UUID,
    "description" TEXT,
    "reason" TEXT,
    "impact" TEXT,
    "risk" TEXT NOT NULL DEFAULT 'medium',
    "windowStart" TIMESTAMP(3),
    "windowEnd" TIMESTAMP(3),
    "rollbackPlan" TEXT,
    "backupId" UUID,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "approvedById" UUID,
    "approvedAt" TIMESTAMP(3),
    "executedStart" TIMESTAMP(3),
    "executedEnd" TIMESTAMP(3),
    "testResult" TEXT,
    "registryUpdated" BOOLEAN NOT NULL DEFAULT false,
    "note" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "requiredApprovals" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "changes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "change_approvals" (
    "id" UUID NOT NULL,
    "changeId" UUID NOT NULL,
    "level" INTEGER NOT NULL,
    "approverId" UUID,
    "approverName" TEXT NOT NULL,
    "decision" TEXT NOT NULL DEFAULT 'approved',
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "change_approvals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ip_subnets" (
    "id" UUID NOT NULL,
    "cidr" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "vlanId" INTEGER,
    "gateway" TEXT,
    "purpose" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ip_subnets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ip_addresses" (
    "id" UUID NOT NULL,
    "subnetId" UUID NOT NULL,
    "ip" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'free',
    "deviceId" UUID,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ip_addresses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT,
    "link" TEXT,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "email_outbox" (
    "id" UUID NOT NULL,
    "toEmail" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMP(3),

    CONSTRAINT "email_outbox_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "scheduler_leases" (
    "name" TEXT NOT NULL,
    "holder" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "scheduler_leases_pkey" PRIMARY KEY ("name")
);

-- CreateTable
CREATE TABLE "traffic_daily" (
    "id" UUID NOT NULL,
    "interfaceId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "inBytes" BIGINT NOT NULL,
    "outBytes" BIGINT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'simulated',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "traffic_daily_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "security_events" (
    "id" UUID NOT NULL,
    "externalId" TEXT,
    "source" TEXT NOT NULL DEFAULT 'siem',
    "severity" TEXT NOT NULL DEFAULT 'medium',
    "title" TEXT NOT NULL,
    "description" TEXT,
    "deviceId" UUID,
    "status" TEXT NOT NULL DEFAULT 'open',
    "stage" INTEGER NOT NULL DEFAULT 1,
    "flagsLegal" BOOLEAN NOT NULL DEFAULT false,
    "flagsPdpa" BOOLEAN NOT NULL DEFAULT false,
    "reportedAt" TIMESTAMP(3),
    "reportDueAt" TIMESTAMP(3),
    "lessonDueAt" TIMESTAMP(3),
    "stageUpdatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "security_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "monthly_reports" (
    "id" UUID NOT NULL,
    "month" TEXT NOT NULL,
    "content" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "createdById" UUID,
    "submittedById" UUID,
    "submittedAt" TIMESTAMP(3),
    "hash" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "monthly_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "legal_holds" (
    "id" UUID NOT NULL,
    "caseNo" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "agency" TEXT,
    "letterRef" TEXT,
    "scopeStart" TIMESTAMP(3) NOT NULL,
    "scopeEnd" TIMESTAMP(3) NOT NULL,
    "deviceId" UUID,
    "dataTypes" TEXT[],
    "status" TEXT NOT NULL DEFAULT 'active',
    "createdById" UUID,
    "approvedById" UUID,
    "approvedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "releaseReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "legal_holds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "disclosure_requests" (
    "id" UUID NOT NULL,
    "caseNo" TEXT NOT NULL,
    "agency" TEXT NOT NULL,
    "requesterName" TEXT NOT NULL,
    "letterRef" TEXT NOT NULL,
    "holdId" UUID,
    "scopeStart" TIMESTAMP(3) NOT NULL,
    "scopeEnd" TIMESTAMP(3) NOT NULL,
    "deviceId" UUID,
    "dataTypes" TEXT[],
    "status" TEXT NOT NULL DEFAULT 'pending',
    "createdById" UUID,
    "approvedById" UUID,
    "approvedAt" TIMESTAMP(3),
    "deliveredById" UUID,
    "deliveredAt" TIMESTAMP(3),
    "recipientName" TEXT,
    "fileHash" TEXT,
    "rowCount" INTEGER,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "disclosure_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "integrations" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "baseUrl" TEXT NOT NULL,
    "apiKey" TEXT,
    "authMode" TEXT NOT NULL DEFAULT 'bearer',
    "username" TEXT,
    "password" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "lastSyncAt" TIMESTAMP(3),
    "lastStatus" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "integrations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "period_reports" (
    "id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "content" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "hash" TEXT,
    "submittedById" UUID,
    "submittedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "period_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "discovery_evidence" (
    "id" UUID NOT NULL,
    "source" "DiscoveryEvidenceSource" NOT NULL,
    "deviceId" UUID,
    "ip" TEXT,
    "payload" JSONB NOT NULL,
    "confidence" DOUBLE PRECISION,
    "collectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "discovery_evidence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "topology_views" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "mode" "TopologyMode" NOT NULL,
    "description" TEXT,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "topology_views_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "topology_snapshots" (
    "id" UUID NOT NULL,
    "viewId" UUID NOT NULL,
    "reason" TEXT NOT NULL DEFAULT 'manual',
    "nodeCount" INTEGER NOT NULL DEFAULT 0,
    "linkCount" INTEGER NOT NULL DEFAULT 0,
    "graphJson" JSONB NOT NULL,
    "createdById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "topology_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "network_diagrams" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "status" "DiagramStatus" NOT NULL DEFAULT 'draft',
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" UUID,
    "updatedById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "network_diagrams_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "diagram_nodes" (
    "id" UUID NOT NULL,
    "diagramId" UUID NOT NULL,
    "label" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'other',
    "x" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "y" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "width" DOUBLE PRECISION NOT NULL DEFAULT 160,
    "height" DOUBLE PRECISION NOT NULL DEFAULT 64,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "diagram_nodes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "diagram_links" (
    "id" UUID NOT NULL,
    "diagramId" UUID NOT NULL,
    "sourceNodeId" UUID NOT NULL,
    "targetNodeId" UUID NOT NULL,
    "label" TEXT,
    "kind" "DiagramLinkKind" NOT NULL DEFAULT 'ethernet',
    "direction" "DiagramLinkDirection" NOT NULL DEFAULT 'one_way',
    "style" JSONB,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "diagram_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "topology_groups" (
    "id" UUID NOT NULL,
    "viewId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'site',
    "parentId" UUID,
    "collapsed" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "topology_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "topology_nodes" (
    "id" UUID NOT NULL,
    "viewId" UUID NOT NULL,
    "deviceId" UUID,
    "kind" TEXT NOT NULL DEFAULT 'device',
    "label" TEXT,
    "groupId" UUID,
    "x" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "y" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "width" DOUBLE PRECISION,
    "height" DOUBLE PRECISION,
    "collapsed" BOOLEAN NOT NULL DEFAULT false,
    "metadata" JSONB,

    CONSTRAINT "topology_nodes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "topology_links" (
    "id" UUID NOT NULL,
    "sourceDeviceId" UUID NOT NULL,
    "sourceInterfaceId" UUID,
    "targetDeviceId" UUID NOT NULL,
    "targetInterfaceId" UUID,
    "media" "TopologyMedia" NOT NULL,
    "layer" "TopologyLayer" NOT NULL DEFAULT 'l2',
    "kind" "TopologyLinkKind" NOT NULL DEFAULT 'access',
    "status" "LinkOperStatus" NOT NULL DEFAULT 'unknown',
    "origin" "TopologyOrigin" NOT NULL DEFAULT 'manual',
    "confidence" DOUBLE PRECISION,
    "verified" BOOLEAN NOT NULL DEFAULT false,
    "verifiedById" UUID,
    "verifiedAt" TIMESTAMP(3),
    "metadata" JSONB,
    "firstSeen" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeen" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "topology_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vulnerabilities" (
    "id" UUID NOT NULL,
    "deviceId" UUID,
    "cveId" TEXT,
    "title" TEXT NOT NULL,
    "severity" TEXT NOT NULL DEFAULT 'medium',
    "cvss" DOUBLE PRECISION,
    "affectedVersion" TEXT,
    "fixedVersion" TEXT,
    "status" TEXT NOT NULL DEFAULT 'open',
    "source" TEXT NOT NULL DEFAULT 'manual',
    "discoveredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dueAt" TIMESTAMP(3),
    "resolvedAt" TIMESTAMP(3),
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "vulnerabilities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "firewall_reviews" (
    "id" UUID NOT NULL,
    "period" TEXT NOT NULL,
    "deviceId" UUID,
    "reviewer" TEXT,
    "totalRules" INTEGER NOT NULL DEFAULT 0,
    "unusedRules" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "findings" JSONB,
    "ruleStats" JSONB,
    "hitCountUpdatedAt" TIMESTAMP(3),
    "submittedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "firewall_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_failure_buckets" (
    "id" UUID NOT NULL,
    "sourceIp" TEXT NOT NULL,
    "bucketStart" TIMESTAMP(3) NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "lastAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auth_failure_buckets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_username_key" ON "users"("username");

-- CreateIndex
CREATE UNIQUE INDEX "roles_code_key" ON "roles"("code");

-- CreateIndex
CREATE UNIQUE INDEX "permissions_code_key" ON "permissions"("code");

-- CreateIndex
CREATE UNIQUE INDEX "sessions_tokenHash_key" ON "sessions"("tokenHash");

-- CreateIndex
CREATE INDEX "sessions_userId_idx" ON "sessions"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "audit_logs_seq_key" ON "audit_logs"("seq");

-- CreateIndex
CREATE INDEX "audit_logs_entityType_entityId_idx" ON "audit_logs"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "audit_logs_createdAt_idx" ON "audit_logs"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "devices_name_key" ON "devices"("name");

-- CreateIndex
CREATE UNIQUE INDEX "devices_mgmtIp_key" ON "devices"("mgmtIp");

-- CreateIndex
CREATE INDEX "devices_type_idx" ON "devices"("type");

-- CreateIndex
CREATE INDEX "devices_status_idx" ON "devices"("status");

-- CreateIndex
CREATE INDEX "devices_origin_idx" ON "devices"("origin");

-- CreateIndex
CREATE UNIQUE INDEX "interfaces_deviceId_ifIndex_key" ON "interfaces"("deviceId", "ifIndex");

-- CreateIndex
CREATE UNIQUE INDEX "alert_rules_name_key" ON "alert_rules"("name");

-- CreateIndex
CREATE INDEX "alerts_state_severity_startedAt_idx" ON "alerts"("state", "severity", "startedAt");

-- CreateIndex
CREATE INDEX "alerts_deviceId_startedAt_idx" ON "alerts"("deviceId", "startedAt");

-- CreateIndex
CREATE INDEX "alerts_fingerprint_idx" ON "alerts"("fingerprint");

-- CreateIndex
CREATE UNIQUE INDEX "incidents_no_key" ON "incidents"("no");

-- CreateIndex
CREATE INDEX "incidents_status_severity_startedAt_idx" ON "incidents"("status", "severity", "startedAt");

-- CreateIndex
CREATE UNIQUE INDEX "rca_reports_incidentId_key" ON "rca_reports"("incidentId");

-- CreateIndex
CREATE UNIQUE INDEX "incident_steps_incidentId_stepNo_key" ON "incident_steps"("incidentId", "stepNo");

-- CreateIndex
CREATE UNIQUE INDEX "discovery_scopes_cidr_key" ON "discovery_scopes"("cidr");

-- CreateIndex
CREATE INDEX "discovery_candidates_ip_idx" ON "discovery_candidates"("ip");

-- CreateIndex
CREATE UNIQUE INDEX "discovery_candidates_scopeId_ip_key" ON "discovery_candidates"("scopeId", "ip");

-- CreateIndex
CREATE UNIQUE INDEX "checklist_runs_runDate_key" ON "checklist_runs"("runDate");

-- CreateIndex
CREATE UNIQUE INDEX "checklist_items_runId_no_key" ON "checklist_items"("runId", "no");

-- CreateIndex
CREATE INDEX "maintenance_windows_startsAt_endsAt_idx" ON "maintenance_windows"("startsAt", "endsAt");

-- CreateIndex
CREATE INDEX "config_backups_deviceId_capturedAt_idx" ON "config_backups"("deviceId", "capturedAt");

-- CreateIndex
CREATE UNIQUE INDEX "changes_no_key" ON "changes"("no");

-- CreateIndex
CREATE INDEX "changes_status_createdAt_idx" ON "changes"("status", "createdAt");

-- CreateIndex
CREATE INDEX "change_approvals_changeId_level_idx" ON "change_approvals"("changeId", "level");

-- CreateIndex
CREATE UNIQUE INDEX "change_approvals_changeId_approverId_key" ON "change_approvals"("changeId", "approverId");

-- CreateIndex
CREATE UNIQUE INDEX "ip_subnets_cidr_key" ON "ip_subnets"("cidr");

-- CreateIndex
CREATE INDEX "ip_addresses_ip_idx" ON "ip_addresses"("ip");

-- CreateIndex
CREATE UNIQUE INDEX "ip_addresses_subnetId_ip_key" ON "ip_addresses"("subnetId", "ip");

-- CreateIndex
CREATE INDEX "notifications_userId_readAt_idx" ON "notifications"("userId", "readAt");

-- CreateIndex
CREATE INDEX "email_outbox_status_createdAt_idx" ON "email_outbox"("status", "createdAt");

-- CreateIndex
CREATE INDEX "traffic_daily_date_idx" ON "traffic_daily"("date");

-- CreateIndex
CREATE UNIQUE INDEX "traffic_daily_interfaceId_date_key" ON "traffic_daily"("interfaceId", "date");

-- CreateIndex
CREATE INDEX "security_events_status_severity_idx" ON "security_events"("status", "severity");

-- CreateIndex
CREATE UNIQUE INDEX "monthly_reports_month_key" ON "monthly_reports"("month");

-- CreateIndex
CREATE INDEX "legal_holds_caseNo_status_idx" ON "legal_holds"("caseNo", "status");

-- CreateIndex
CREATE INDEX "disclosure_requests_caseNo_status_idx" ON "disclosure_requests"("caseNo", "status");

-- CreateIndex
CREATE UNIQUE INDEX "integrations_type_name_key" ON "integrations"("type", "name");

-- CreateIndex
CREATE UNIQUE INDEX "period_reports_kind_period_key" ON "period_reports"("kind", "period");

-- CreateIndex
CREATE INDEX "discovery_evidence_source_collectedAt_idx" ON "discovery_evidence"("source", "collectedAt");

-- CreateIndex
CREATE INDEX "discovery_evidence_deviceId_idx" ON "discovery_evidence"("deviceId");

-- CreateIndex
CREATE UNIQUE INDEX "topology_views_name_key" ON "topology_views"("name");

-- CreateIndex
CREATE INDEX "topology_snapshots_viewId_createdAt_idx" ON "topology_snapshots"("viewId", "createdAt");

-- CreateIndex
CREATE INDEX "network_diagrams_status_updatedAt_idx" ON "network_diagrams"("status", "updatedAt");

-- CreateIndex
CREATE INDEX "diagram_nodes_diagramId_idx" ON "diagram_nodes"("diagramId");

-- CreateIndex
CREATE INDEX "diagram_links_diagramId_idx" ON "diagram_links"("diagramId");

-- CreateIndex
CREATE UNIQUE INDEX "diagram_links_diagramId_sourceNodeId_targetNodeId_key" ON "diagram_links"("diagramId", "sourceNodeId", "targetNodeId");

-- CreateIndex
CREATE INDEX "topology_groups_viewId_idx" ON "topology_groups"("viewId");

-- CreateIndex
CREATE INDEX "topology_nodes_viewId_idx" ON "topology_nodes"("viewId");

-- CreateIndex
CREATE UNIQUE INDEX "topology_nodes_viewId_deviceId_key" ON "topology_nodes"("viewId", "deviceId");

-- CreateIndex
CREATE INDEX "topology_links_sourceDeviceId_idx" ON "topology_links"("sourceDeviceId");

-- CreateIndex
CREATE INDEX "topology_links_targetDeviceId_idx" ON "topology_links"("targetDeviceId");

-- CreateIndex
CREATE INDEX "vulnerabilities_status_severity_idx" ON "vulnerabilities"("status", "severity");

-- CreateIndex
CREATE INDEX "firewall_reviews_period_status_idx" ON "firewall_reviews"("period", "status");

-- CreateIndex
CREATE INDEX "auth_failure_buckets_bucketStart_idx" ON "auth_failure_buckets"("bucketStart");

-- CreateIndex
CREATE UNIQUE INDEX "auth_failure_buckets_sourceIp_bucketStart_key" ON "auth_failure_buckets"("sourceIp", "bucketStart");

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_permissionId_fkey" FOREIGN KEY ("permissionId") REFERENCES "permissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "devices" ADD CONSTRAINT "devices_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "devices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interfaces" ADD CONSTRAINT "interfaces_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "alert_rules"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "devices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incidents" ADD CONSTRAINT "incidents_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "devices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rca_reports" ADD CONSTRAINT "rca_reports_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "incidents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incident_steps" ADD CONSTRAINT "incident_steps_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "incidents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incident_alerts" ADD CONSTRAINT "incident_alerts_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "incidents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incident_alerts" ADD CONSTRAINT "incident_alerts_alertId_fkey" FOREIGN KEY ("alertId") REFERENCES "alerts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discovery_candidates" ADD CONSTRAINT "discovery_candidates_scopeId_fkey" FOREIGN KEY ("scopeId") REFERENCES "discovery_scopes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checklist_items" ADD CONSTRAINT "checklist_items_runId_fkey" FOREIGN KEY ("runId") REFERENCES "checklist_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_windows" ADD CONSTRAINT "maintenance_windows_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "devices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "config_backups" ADD CONSTRAINT "config_backups_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "changes" ADD CONSTRAINT "changes_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "devices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "changes" ADD CONSTRAINT "changes_backupId_fkey" FOREIGN KEY ("backupId") REFERENCES "config_backups"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "change_approvals" ADD CONSTRAINT "change_approvals_changeId_fkey" FOREIGN KEY ("changeId") REFERENCES "changes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ip_addresses" ADD CONSTRAINT "ip_addresses_subnetId_fkey" FOREIGN KEY ("subnetId") REFERENCES "ip_subnets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ip_addresses" ADD CONSTRAINT "ip_addresses_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "devices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "traffic_daily" ADD CONSTRAINT "traffic_daily_interfaceId_fkey" FOREIGN KEY ("interfaceId") REFERENCES "interfaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "security_events" ADD CONSTRAINT "security_events_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "devices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "disclosure_requests" ADD CONSTRAINT "disclosure_requests_holdId_fkey" FOREIGN KEY ("holdId") REFERENCES "legal_holds"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discovery_evidence" ADD CONSTRAINT "discovery_evidence_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "devices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "topology_snapshots" ADD CONSTRAINT "topology_snapshots_viewId_fkey" FOREIGN KEY ("viewId") REFERENCES "topology_views"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diagram_nodes" ADD CONSTRAINT "diagram_nodes_diagramId_fkey" FOREIGN KEY ("diagramId") REFERENCES "network_diagrams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diagram_links" ADD CONSTRAINT "diagram_links_diagramId_fkey" FOREIGN KEY ("diagramId") REFERENCES "network_diagrams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diagram_links" ADD CONSTRAINT "diagram_links_sourceNodeId_fkey" FOREIGN KEY ("sourceNodeId") REFERENCES "diagram_nodes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diagram_links" ADD CONSTRAINT "diagram_links_targetNodeId_fkey" FOREIGN KEY ("targetNodeId") REFERENCES "diagram_nodes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "topology_groups" ADD CONSTRAINT "topology_groups_viewId_fkey" FOREIGN KEY ("viewId") REFERENCES "topology_views"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "topology_nodes" ADD CONSTRAINT "topology_nodes_viewId_fkey" FOREIGN KEY ("viewId") REFERENCES "topology_views"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "topology_nodes" ADD CONSTRAINT "topology_nodes_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "devices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "topology_nodes" ADD CONSTRAINT "topology_nodes_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "topology_groups"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "topology_links" ADD CONSTRAINT "topology_links_sourceDeviceId_fkey" FOREIGN KEY ("sourceDeviceId") REFERENCES "devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "topology_links" ADD CONSTRAINT "topology_links_targetDeviceId_fkey" FOREIGN KEY ("targetDeviceId") REFERENCES "devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "topology_links" ADD CONSTRAINT "topology_links_sourceInterfaceId_fkey" FOREIGN KEY ("sourceInterfaceId") REFERENCES "interfaces"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "topology_links" ADD CONSTRAINT "topology_links_targetInterfaceId_fkey" FOREIGN KEY ("targetInterfaceId") REFERENCES "interfaces"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vulnerabilities" ADD CONSTRAINT "vulnerabilities_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "devices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "firewall_reviews" ADD CONSTRAINT "firewall_reviews_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "devices"("id") ON DELETE SET NULL ON UPDATE CASCADE;
