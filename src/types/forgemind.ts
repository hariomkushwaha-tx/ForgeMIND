export type SeverityTier =
  | 'P0 - Blocker'
  | 'P1 - Critical'
  | 'P2 - Major'
  | 'P3 - Minor';

export type TriageStatus =
  | 'Needs Triage'
  | 'AI Analyzed'
  | 'Auto-Triaged'
  | 'Duplicate Flagged'
  | 'Resolved';

export type ReasoningDepth = 'low' | 'high';

export interface TriageResult {
  severity: SeverityTier;
  slaTarget: string;
  blastRadius?: 'Localized' | 'Service-Wide' | 'Cross-Platform';
  securityRisk?: 'None' | 'Low' | 'Elevated' | 'Critical';
  estimatedFixHours?: number;
  component: string;
  labels: string[];
  recommendedAssigneeId: string;
  assigneeReason: string;
  rootCauseHypothesis: string;
  suspectedFiles: string[];
  duplicateMatchKey: string | null;
  duplicateConfidence: number;
  duplicateReason: string | null;
  reproductionSteps: string[];
  suggestedJiraComment: string;
  slackAlertDraft?: string;
  recommendedJql: string;
  reasoningNotes?: string;
  triagedAt: string;
  modelUsed: string;
}

export interface AutoFixPlan {
  targetFile: string;
  patchExplanation: string;
  codePatch: string;
  unitTestCode: string;
  rollbackPlan: string;
  generatedAt: string;
}

export interface CopilotMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

export interface AuditEvent {
  id: string;
  timestamp: string;
  actor: 'ForgeMIND AI' | 'Engineering Lead' | 'Forge Trigger';
  action: string;
  detail: string;
}

export interface JiraBug {
  key: string;
  summary: string;
  description: string;
  stackTrace?: string;
  screenshotDataUrl?: string;
  environment: string;
  reporter: string;
  createdAt: string;
  status: TriageStatus;
  severity: SeverityTier | 'Untriaged';
  component: string;
  labels: string[];
  assigneeId: string | null;
  duplicateOf: string | null;
  triage?: TriageResult;
  autofix?: AutoFixPlan;
  auditTrail: AuditEvent[];
}

export interface Engineer {
  id: string;
  name: string;
  role: string;
  avatar: string;
  expertise: string[];
  components: string[];
  activeBugs: number;
  maxCapacity: number;
  avgResolutionHours: number;
}

export interface TriageRule {
  id: string;
  name: string;
  condition: string;
  action: string;
  enabled: boolean;
  triggerCount: number;
}

export interface DigestCluster {
  title: string;
  impact: string;
  relatedKeys: string[];
  recommendedOwner: string;
}

export interface DigestReport {
  releaseReadiness: 'Blocked' | 'At Risk' | 'Nominal';
  executiveSummary: string;
  topClusters: DigestCluster[];
  immediateActions: string[];
}

export interface ForgeFile {
  path: string;
  language: 'yaml' | 'typescript' | 'json' | 'markdown';
  description: string;
  content: string;
}

export type WorkspaceTab =
  | 'queue'
  | 'simulator'
  | 'rovo'
  | 'clusters'
  | 'routing'
  | 'codebase';
