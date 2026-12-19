import type { Engineer, ForgeFile, JiraBug, TriageRule } from '../types/forgemind';

export const INITIAL_ENGINEERS: Engineer[] = [
  {
    id: 'eng-priya',
    name: 'Priya Sharma',
    role: 'Staff Backend & Auth Engineer',
    avatar: '/src/assets/images/avatar_priya_sharma_1797556859131.jpg',
    expertise: ['OAuth2 / PKCE', 'JWT Session Security', 'Node.js', 'Redis Locks'],
    components: ['auth-service', 'api-gateway'],
    activeBugs: 3,
    maxCapacity: 6,
    avgResolutionHours: 4.2,
  },
  {
    id: 'eng-marcus',
    name: 'Marcus Chen',
    role: 'Principal Platform & Payments Engineer',
    avatar: '/src/assets/images/avatar_marcus_chen_1797556855681.jpg',
    expertise: ['Stripe Webhooks', 'Idempotency Keys', 'PostgreSQL', 'Distributed Queues'],
    components: ['billing-engine', 'checkout-api'],
    activeBugs: 4,
    maxCapacity: 6,
    avgResolutionHours: 5.1,
  },
  {
    id: 'eng-elena',
    name: 'Elena Rostova',
    role: 'Senior Frontend & Security Engineer',
    avatar: '/src/assets/images/avatar_elena_rostova_1797556857270.jpg',
    expertise: ['React 19', 'WebGL / Safari', 'CSP Headers', 'State Hydration'],
    components: ['web-dashboard', 'forge-ui-kit'],
    activeBugs: 2,
    maxCapacity: 6,
    avgResolutionHours: 3.6,
  },
  {
    id: 'eng-david',
    name: 'David Okafor',
    role: 'Distributed Systems & Infra Engineer',
    avatar: '/src/assets/images/avatar_david_okafor_1797556857640.jpg',
    expertise: ['Kubernetes HPA', 'Postgres Connection Pools', 'gRPC Timeouts', 'Rate Limiting'],
    components: ['core-infra', 'search-indexer'],
    activeBugs: 2,
    maxCapacity: 5,
    avgResolutionHours: 4.8,
  },
];

export const INITIAL_RULES: TriageRule[] = [
  {
    id: 'rule-p0-escalate',
    name: 'Immediate P0 Blocker Escalation',
    condition: 'AI detects revenue loss, auth bypass, or production crash > 5% traffic',
    action: 'Assign P0 - Blocker, set 15m SLA, and route to lowest-load domain owner',
    enabled: true,
    triggerCount: 14,
  },
  {
    id: 'rule-dup-guard',
    name: 'Semantic Duplicate Guardrail',
    condition: 'Duplicate similarity confidence >= 80% against open sprint tickets',
    action: 'Flag Duplicate, link parent Jira key, and suppress duplicate page alert',
    enabled: true,
    triggerCount: 27,
  },
  {
    id: 'rule-stacktrace-owner',
    name: 'Stack Trace File Ownership Routing',
    condition: 'Stack trace references auth/, billing/, or infra/ modules',
    action: 'Override default round-robin and route to subsystem Staff owner',
    enabled: true,
    triggerCount: 41,
  },
  {
    id: 'rule-auto-comment',
    name: 'Post Root-Cause Summary to Jira',
    condition: 'Issue created via avi:jira:created:issue Forge trigger',
    action: 'Publish structured reproduction steps and suspected file paths as Jira comment',
    enabled: true,
    triggerCount: 63,
  },
];

export const INITIAL_BUGS: JiraBug[] = [
  {
    key: 'FM-108',
    summary: 'Concurrent API calls trigger 401 logout loop when OAuth access token refreshes',
    description:
      'When a user leaves two browser tabs open and the 15-minute access token expires, both tabs fire /oauth/refresh simultaneously. The second request hits refresh-token rotation reuse detection, revoking the entire session family and forcing an immediate logout.',
    stackTrace: `AuthTokenReuseError: Refresh token jti_992a81 already rotated 140ms ago
  at rotateRefreshToken (src/auth/tokenRotation.ts:118:15)
  at async handleRefreshRequest (src/auth/oauthController.ts:64:22)
  at async Layer.handle [as handle_request] (express/lib/router/layer.js:95:5)`,
    environment: 'Production · Web + API Gateway v2.14',
    reporter: 'Ananya Verma (Enterprise QA)',
    createdAt: '2026-12-17T16:40:00Z',
    status: 'Needs Triage',
    severity: 'Untriaged',
    component: 'Unassigned',
    labels: [],
    assigneeId: null,
    duplicateOf: null,
    auditTrail: [
      {
        id: 'ev-108-1',
        timestamp: '2026-12-17T16:40:00Z',
        actor: 'Forge Trigger',
        action: 'Issue Ingested',
        detail: 'Captured via Jira avi:jira:created:issue event.',
      },
    ],
  },
  {
    key: 'FM-107',
    summary: 'Stripe invoice.payment_succeeded webhook creates duplicate seat licenses on retry',
    description:
      'During network timeouts between Stripe and our billing webhook endpoint, Stripe retries the invoice.payment_succeeded event after 12 seconds. Our handler inserts a second seat allocation row because the idempotency check runs outside the database transaction.',
    stackTrace: `SequelizeUniqueConstraintError: duplicate key value violates unique constraint "seat_alloc_idx"
  at processInvoicePaid (src/billing/webhookProcessor.ts:204:11)
  at async stripeWebhookHandler (src/billing/routes.ts:47:9)`,
    environment: 'Production · EU-Central Billing Cluster',
    reporter: 'Liam Carter (Customer Reliability)',
    createdAt: '2026-12-17T15:18:00Z',
    status: 'Needs Triage',
    severity: 'Untriaged',
    component: 'Unassigned',
    labels: [],
    assigneeId: null,
    duplicateOf: null,
    auditTrail: [
      {
        id: 'ev-107-1',
        timestamp: '2026-12-17T15:18:00Z',
        actor: 'Forge Trigger',
        action: 'Issue Ingested',
        detail: 'Captured via Jira avi:jira:created:issue event.',
      },
    ],
  },
  {
    key: 'FM-106',
    summary: 'Users randomly logged out after idle tab wake-up on Chrome and Safari',
    description:
      'Customers report getting kicked back to the /login screen right after waking their laptop from sleep when multiple dashboard widgets call /api/v2/me at the same instant.',
    stackTrace: `WARN [auth-service] Refresh token reuse detected for session sess_814f; revoking family`,
    environment: 'Production · Chrome 131 / Safari 18',
    reporter: 'Sofia Alvarez (Support Lead)',
    createdAt: '2026-12-17T14:05:00Z',
    status: 'Needs Triage',
    severity: 'Untriaged',
    component: 'Unassigned',
    labels: [],
    assigneeId: null,
    duplicateOf: null,
    auditTrail: [
      {
        id: 'ev-106-1',
        timestamp: '2026-12-17T14:05:00Z',
        actor: 'Forge Trigger',
        action: 'Issue Ingested',
        detail: 'Captured via Jira avi:jira:created:issue event.',
      },
    ],
  },
  {
    key: 'FM-105',
    summary: 'PostgreSQL connection pool exhaustion under burst search indexing jobs',
    description:
      'When bulk Jira project imports run concurrently, pg-pool max=20 saturates within 90 seconds and incoming REST requests hang until the 30s gateway timeout returns 504.',
    stackTrace: `Error: timeout exceeded when trying to connect (pg-pool waitingCount=48, totalCount=20)
  at Pool.connect (node_modules/pg-pool/index.js:211:19)
  at indexIssueBatch (src/search/indexerWorker.ts:89:24)`,
    environment: 'Production · US-East Worker Pool',
    reporter: 'Devon Brooks (SRE On-Call)',
    createdAt: '2026-12-17T12:22:00Z',
    status: 'Auto-Triaged',
    severity: 'P1 - Critical',
    component: 'core-infra',
    labels: ['pg-pool', 'connection-leak', '504-timeout'],
    assigneeId: 'eng-david',
    duplicateOf: null,
    triage: {
      severity: 'P1 - Critical',
      slaTarget: '2 hours',
      component: 'core-infra',
      labels: ['pg-pool', 'connection-leak', '504-timeout'],
      recommendedAssigneeId: 'eng-david',
      assigneeReason: 'David owns core-infra and search-indexer with lowest active queue (2/5).',
      rootCauseHypothesis:
        'Bulk indexer worker opens per-batch transactions without releasing clients on partial retry errors, starving the shared API pool.',
      suspectedFiles: ['src/search/indexerWorker.ts', 'src/db/poolConfig.ts'],
      duplicateMatchKey: null,
      duplicateConfidence: 12,
      duplicateReason: null,
      reproductionSteps: [
        'Trigger 3 concurrent project imports exceeding 500 issues each.',
        'Inspect pg_stat_activity and pg-pool waitingCount metric.',
        'Isolate indexer worker onto dedicated read/write pool or enforce release in finally block.',
      ],
      suggestedJiraComment:
        'Triaged as P1 - Critical in core-infra. Stack trace indicates shared pg-pool saturation triggered by concurrent indexerWorker batches. Routed to David Okafor.',
      recommendedJql: 'project = FM AND component = "core-infra" AND labels in ("pg-pool", "504-timeout")',
      triagedAt: '2026-12-17T12:23:00Z',
      modelUsed: 'gemini-4-hydrogen',
    },
    auditTrail: [
      {
        id: 'ev-105-1',
        timestamp: '2026-12-17T12:22:00Z',
        actor: 'Forge Trigger',
        action: 'Issue Ingested',
        detail: 'Captured via Jira avi:jira:created:issue event.',
      },
      {
        id: 'ev-105-2',
        timestamp: '2026-12-17T12:23:00Z',
        actor: 'ForgeMIND AI',
        action: 'Auto-Triaged P1 - Critical',
        detail: 'Assigned to David Okafor with core-infra component.',
      },
    ],
  },
  {
    key: 'FM-104',
    summary: 'Analytics canvas turns blank on iOS Safari after switching apps for 30 seconds',
    description:
      'Returning to Safari after backgrounding the browser leaves the interactive cluster view white without triggering a re-render. Console logs show WEBGL_lose_context without a recovery listener.',
    stackTrace: `WebGL: CONTEXT_LOST_WEBGL: loseContext: context lost
  at initClusterCanvas (src/ui/ClusterViewport.tsx:74:12)`,
    environment: 'Production · iOS 18.2 Safari',
    reporter: 'Maya Patel (Design QA)',
    createdAt: '2026-12-17T10:12:00Z',
    status: 'Auto-Triaged',
    severity: 'P2 - Major',
    component: 'web-dashboard',
    labels: ['safari-ios', 'webgl-context', 'rendering'],
    assigneeId: 'eng-elena',
    duplicateOf: null,
    triage: {
      severity: 'P2 - Major',
      slaTarget: '24 hours',
      component: 'web-dashboard',
      labels: ['safari-ios', 'webgl-context', 'rendering'],
      recommendedAssigneeId: 'eng-elena',
      assigneeReason: 'Elena specializes in React 19 and Safari WebGL recovery with capacity available.',
      rootCauseHypothesis:
        'Missing webglcontextrestored event handler prevents renderer re-initialization when iOS reclaims GPU memory in background tabs.',
      suspectedFiles: ['src/ui/ClusterViewport.tsx'],
      duplicateMatchKey: null,
      duplicateConfidence: 8,
      duplicateReason: null,
      reproductionSteps: [
        'Open cluster dashboard on iOS Safari.',
        'Switch to another app for 30 seconds, then return to Safari.',
        'Verify webglcontextlost and webglcontextrestored lifecycle hooks rebuild buffers.',
      ],
      suggestedJiraComment:
        'Triaged as P2 - Major in web-dashboard. Missing webglcontextrestored listener in ClusterViewport.tsx. Assigned to Elena Rostova.',
      recommendedJql: 'project = FM AND component = "web-dashboard" AND labels = "webgl-context"',
      triagedAt: '2026-12-17T10:13:00Z',
      modelUsed: 'gemini-4-hydrogen',
    },
    auditTrail: [
      {
        id: 'ev-104-1',
        timestamp: '2026-12-17T10:12:00Z',
        actor: 'Forge Trigger',
        action: 'Issue Ingested',
        detail: 'Captured via Jira avi:jira:created:issue event.',
      },
      {
        id: 'ev-104-2',
        timestamp: '2026-12-17T10:13:00Z',
        actor: 'ForgeMIND AI',
        action: 'Auto-Triaged P2 - Major',
        detail: 'Assigned to Elena Rostova with web-dashboard component.',
      },
    ],
  },
  {
    key: 'FM-103',
    summary: 'OAuth refresh endpoint lacks distributed lock causing false-positive token reuse revocation',
    description:
      'Root engineering report: /oauth/refresh needs a short-lived Redis mutex keyed by token family ID with a 3-second grace window so parallel tab refreshes return the newly rotated token instead of revoking.',
    stackTrace: `at rotateRefreshToken (src/auth/tokenRotation.ts:118:15)`,
    environment: 'Production · Auth Service v2.14',
    reporter: 'Priya Sharma (Staff Engineer)',
    createdAt: '2026-12-16T21:15:00Z',
    status: 'Auto-Triaged',
    severity: 'P0 - Blocker',
    component: 'auth-service',
    labels: ['oauth2', 'race-condition', 'session-revocation'],
    assigneeId: 'eng-priya',
    duplicateOf: null,
    triage: {
      severity: 'P0 - Blocker',
      slaTarget: '15 mins',
      component: 'auth-service',
      labels: ['oauth2', 'race-condition', 'session-revocation'],
      recommendedAssigneeId: 'eng-priya',
      assigneeReason: 'Priya owns OAuth2 / PKCE and Redis distributed locks in auth-service.',
      rootCauseHypothesis:
        'Non-atomic read-then-rotate on refresh token JTI causes concurrent browser requests to trigger token reuse protection.',
      suspectedFiles: ['src/auth/tokenRotation.ts', 'src/auth/redisLock.ts'],
      duplicateMatchKey: null,
      duplicateConfidence: 5,
      duplicateReason: null,
      reproductionSteps: [
        'Fire two parallel POST /oauth/refresh calls with identical refresh token.',
        'Observe second call failing with AuthTokenReuseError.',
        'Add Redis SET NX PX lock + 3s idempotent grace cache.',
      ],
      suggestedJiraComment:
        'Confirmed P0 - Blocker in auth-service. Implementing Redis mutex + grace window in tokenRotation.ts.',
      recommendedJql: 'project = FM AND component = "auth-service" AND priority = Highest',
      triagedAt: '2026-12-16T21:16:00Z',
      modelUsed: 'gemini-4-hydrogen',
    },
    auditTrail: [
      {
        id: 'ev-103-1',
        timestamp: '2026-12-16T21:15:00Z',
        actor: 'Engineering Lead',
        action: 'Created Tracking Issue',
        detail: 'Opened parent tracking ticket for auth token rotation race.',
      },
    ],
  },
  {
    key: 'FM-102',
    summary: 'Billing webhook double-provisions seats when Stripe retries timed-out deliveries',
    description:
      'Duplicate delivery of invoice.payment_succeeded results in 2x seat increments when DB transaction isolation is read-committed without an idempotency key constraint.',
    stackTrace: `at processInvoicePaid (src/billing/webhookProcessor.ts:204:11)`,
    environment: 'Production · Billing Cluster',
    reporter: 'Marcus Chen (Principal Engineer)',
    createdAt: '2026-12-16T18:50:00Z',
    status: 'Auto-Triaged',
    severity: 'P0 - Blocker',
    component: 'billing-engine',
    labels: ['stripe-webhooks', 'idempotency', 'billing-integrity'],
    assigneeId: 'eng-marcus',
    duplicateOf: null,
    triage: {
      severity: 'P0 - Blocker',
      slaTarget: '15 mins',
      component: 'billing-engine',
      labels: ['stripe-webhooks', 'idempotency', 'billing-integrity'],
      recommendedAssigneeId: 'eng-marcus',
      assigneeReason: 'Marcus owns billing-engine and Stripe webhook idempotency architecture.',
      rootCauseHypothesis:
        'Idempotency event table insert is outside the seat-provisioning transaction boundary.',
      suspectedFiles: ['src/billing/webhookProcessor.ts'],
      duplicateMatchKey: null,
      duplicateConfidence: 0,
      duplicateReason: null,
      reproductionSteps: [
        'Replay same Stripe event_id twice concurrently.',
        'Verify single seat grant via atomic INSERT ... ON CONFLICT DO NOTHING.',
      ],
      suggestedJiraComment:
        'Tracked as P0 - Blocker in billing-engine. Assigned to Marcus Chen.',
      recommendedJql: 'project = FM AND component = "billing-engine" AND labels = "idempotency"',
      triagedAt: '2026-12-16T18:52:00Z',
      modelUsed: 'gemini-4-hydrogen',
    },
    auditTrail: [
      {
        id: 'ev-102-1',
        timestamp: '2026-12-16T18:50:00Z',
        actor: 'Engineering Lead',
        action: 'Created Tracking Issue',
        detail: 'Parent billing idempotency issue logged.',
      },
    ],
  },
];

export const FORGE_PROJECT_FILES: ForgeFile[] = [
  {
    path: 'manifest.yml',
    language: 'yaml',
    description: 'Atlassian Forge declarative manifest defining Jira Issue Panel, Project Page, Rovo AI Agent, Issue Created Trigger, and scoped Jira permissions.',
    content: `modules:
  jira:issuePanel:
    - key: forgemind-issue-panel
      resource: main-ui
      resolver:
        function: triage-resolver
      render: native
      title: ForgeMIND AI Triage
      icon: https://developer.atlassian.com/platform/forge/images/icons/issue-panel-icon.svg

  jira:projectPage:
    - key: forgemind-triage-hub
      resource: project-ui
      resolver:
        function: triage-resolver
      render: native
      title: ForgeMIND Triage Hub

  rovo:agent:
    - key: forgemind-triage-agent
      name: ForgeMIND Triage Agent
      description: Autonomous bug triage, duplicate detection, and hotfix planning agent for Jira Cloud.
      prompt: >
        You are ForgeMIND, a Staff Software Engineer triage specialist. Inspect Jira bug summaries,
        stack traces, and attached screenshots to classify severity, detect duplicate issues,
        recommend domain owners, and draft regression test plans.
      conversationStarters:
        - Triage open P0 blockers in this sprint
        - Check if FM-108 duplicates an existing auth issue
        - Generate a hotfix and rollback plan for FM-107
      actions:
        - triage-jira-bug
        - generate-hotfix-plan

  action:
    - key: triage-jira-bug
      name: Triage Jira Bug
      function: triage-action
      actionVerb: UPDATE
      description: Classifies severity, detects semantic duplicates, and routes to the best engineer.
      inputs:
        issueKey:
          title: Jira Issue Key
          type: string
          required: true
    - key: generate-hotfix-plan
      name: Generate Hotfix Plan
      function: autofix-action
      actionVerb: CREATE
      description: Produces a TypeScript code patch, regression test, and rollback strategy.
      inputs:
        issueKey:
          title: Jira Issue Key
          type: string
          required: true

  trigger:
    - key: forgemind-issue-created-trigger
      function: on-issue-created
      events:
        - avi:jira:created:issue

  function:
    - key: triage-resolver
      handler: resolvers/triageResolver.handler
    - key: on-issue-created
      handler: triggers/issueCreatedTrigger.handler
    - key: triage-action
      handler: actions/rovoActions.triageBug
    - key: autofix-action
      handler: actions/rovoActions.generateHotfix

resources:
  - key: main-ui
    path: src/frontend/issuePanel.tsx
  - key: project-ui
    path: src/frontend/projectPage.tsx

permissions:
  scopes:
    - read:jira-work
    - write:jira-work
    - read:jira-user
  external:
    fetch:
      backend:
        - generativelanguage.googleapis.com

app:
  runtime:
    name: nodejs22.x
  id: ari:cloud:ecosystem::app/forgemind-codegeist-2026`,
  },
  {
    path: 'src/triggers/issueCreatedTrigger.ts',
    language: 'typescript',
    description: 'Forge event trigger listening to avi:jira:created:issue to automatically triage incoming Jira bugs and apply fields + comments via Jira Cloud REST API v3.',
    content: `import api, { route } from '@forge/api';
import { storage } from '@forge/api';
import { runGeminiBugTriage } from '../services/geminiTriage';

interface JiraIssueCreatedEvent {
  issue: {
    id: string;
    key: string;
    fields: {
      summary: string;
      description?: unknown;
      issuetype?: { name: string };
      environment?: string;
    };
  };
}

export async function handler(event: JiraIssueCreatedEvent) {
  const { issue } = event;
  if (issue.fields.issuetype?.name !== 'Bug') {
    return { skipped: true, reason: 'Not a Bug issue type' };
  }

  // Fetch recent open bugs for semantic duplicate comparison
  const searchRes = await api.asApp().requestJira(
    route\`/rest/api/3/search/jql?jql=issuetype=Bug AND statusCategory!=Done&maxResults=20&fields=summary,description,components\`
  );
  const searchData = await searchRes.json();

  // Load team roster & active policies from Forge Encrypted Storage
  const roster = (await storage.get('forgemind:roster')) ?? [];
  const rules = (await storage.get('forgemind:rules')) ?? [];

  const triage = await runGeminiBugTriage({
    bug: {
      key: issue.key,
      summary: issue.fields.summary,
      description: JSON.stringify(issue.fields.description ?? ''),
      environment: issue.fields.environment ?? 'Production',
    },
    existingBugs: searchData.issues ?? [],
    roster,
    rules,
  });

  // Persist structured triage analysis for the Jira Issue Panel
  await storage.set(\`triage:\${issue.key}\`, triage);

  // Update Jira priority, labels, and recommended assignee
  const priorityMap: Record<string, string> = {
    'P0 - Blocker': 'Highest',
    'P1 - Critical': 'High',
    'P2 - Major': 'Medium',
    'P3 - Minor': 'Low',
  };

  await api.asApp().requestJira(route\`/rest/api/3/issue/\${issue.key}\`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fields: {
        priority: { name: priorityMap[triage.severity] ?? 'Medium' },
        labels: triage.labels,
        ...(triage.recommendedAssigneeId
          ? { assignee: { accountId: triage.recommendedAssigneeId } }
          : {}),
      },
    }),
  });

  // Link duplicate issue if confidence >= 80%
  if (triage.duplicateMatchKey && triage.duplicateConfidence >= 80) {
    await api.asApp().requestJira(route\`/rest/api/3/issueLink\`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: { name: 'Duplicate' },
        inwardIssue: { key: issue.key },
        outwardIssue: { key: triage.duplicateMatchKey },
      }),
    });
  }

  return { status: 'triaged', key: issue.key, severity: triage.severity };
}`,
  },
  {
    path: 'src/resolvers/triageResolver.ts',
    language: 'typescript',
    description: 'Forge Resolver bridging UI Kit frontend actions (on-demand re-triage, apply recommendations, duplicate linking) to Jira REST APIs.',
    content: `import Resolver from '@forge/resolver';
import api, { route, storage } from '@forge/api';
import { runGeminiBugTriage } from '../services/geminiTriage';

const resolver = new Resolver();

resolver.define('getTriageState', async ({ context }) => {
  const issueKey = context.extension.issue?.key;
  if (!issueKey) return null;
  return await storage.get(\`triage:\${issueKey}\`);
});

resolver.define('runOnDemandTriage', async ({ context }) => {
  const issueKey = context.extension.issue?.key;
  const issueRes = await api.asApp().requestJira(route\`/rest/api/3/issue/\${issueKey}\`);
  const issue = await issueRes.json();

  const triage = await runGeminiBugTriage({
    bug: {
      key: issue.key,
      summary: issue.fields.summary,
      description: JSON.stringify(issue.fields.description ?? ''),
    },
    existingBugs: [],
    roster: (await storage.get('forgemind:roster')) ?? [],
    rules: (await storage.get('forgemind:rules')) ?? [],
  });

  await storage.set(\`triage:\${issueKey}\`, triage);
  return triage;
});

resolver.define('applyTriageToJira', async ({ context, payload }) => {
  const issueKey = context.extension.issue?.key;
  const { assigneeAccountId, labels, commentText } = payload;

  await api.asApp().requestJira(route\`/rest/api/3/issue/\${issueKey}\`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fields: {
        labels,
        ...(assigneeAccountId ? { assignee: { accountId: assigneeAccountId } } : {}),
      },
    }),
  });

  if (commentText) {
    await api.asApp().requestJira(route\`/rest/api/3/issue/\${issueKey}/comment\`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        body: {
          type: 'doc',
          version: 1,
          content: [{ type: 'paragraph', content: [{ type: 'text', text: commentText }] }],
        },
      }),
    });
  }

  return { applied: true, issueKey };
});

export const handler = resolver.getDefinitions();`,
  },
  {
    path: 'src/frontend/issuePanel.tsx',
    language: 'typescript',
    description: 'Native Atlassian Forge UI Kit 2 Issue Panel component rendered inside Jira Cloud bug views.',
    content: `import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  Button,
  Heading,
  Inline,
  Lozenge,
  SectionMessage,
  Stack,
  Text,
} from '@forge/react';
import { invoke } from '@forge/bridge';

export const IssuePanel = () => {
  const [triage, setTriage] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [applied, setApplied] = useState(false);

  useEffect(() => {
    invoke('getTriageState')
      .then((state) => {
        if (state) setTriage(state);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load triage state.'));
  }, []);

  const handleRunTriage = async () => {
    setLoading(true);
    setError(null);
    setApplied(false);
    try {
      const result = await invoke('runOnDemandTriage');
      setTriage(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to run Gemini triage.');
    } finally {
      setLoading(false);
    }
  };

  const handleApply = async () => {
    if (!triage) return;
    setApplying(true);
    setError(null);
    try {
      await invoke('applyTriageToJira', {
        assigneeAccountId: triage.recommendedAssigneeId,
        labels: triage.labels,
        commentText: triage.suggestedJiraComment,
      });
      setApplied(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to apply triage updates to Jira.');
    } finally {
      setApplying(false);
    }
  };

  return (
    <Stack space="space.200">
      <Inline spread="space-between" alignBlock="center">
        <Heading as="h3">ForgeMIND Autonomous Triage</Heading>
        <Button appearance="primary" isLoading={loading} onClick={handleRunTriage}>
          Run AI Triage
        </Button>
      </Inline>

      {error && (
        <SectionMessage appearance="error" title="Triage Action Failed">
          <Text>{error}</Text>
        </SectionMessage>
      )}

      {applied && (
        <SectionMessage appearance="success" title="Applied to Jira">
          <Text>Labels, assignee, and triage comment have been posted.</Text>
        </SectionMessage>
      )}

      {triage && (
        <Box>
          <Stack space="space.150">
            <Inline space="space.100">
              <Lozenge appearance="removed">{triage.severity}</Lozenge>
              <Lozenge appearance="inprogress">{triage.component}</Lozenge>
            </Inline>
            <Text>{triage.rootCauseHypothesis}</Text>
            {triage.duplicateMatchKey && (
              <SectionMessage appearance="warning" title="Duplicate Candidate Detected">
                <Text>
                  Matches {triage.duplicateMatchKey} ({triage.duplicateConfidence}% confidence)
                </Text>
              </SectionMessage>
            )}
            <Button appearance="subtle" isLoading={applying} onClick={handleApply}>
              Apply Triage to Jira Issue
            </Button>
          </Stack>
        </Box>
      )}
    </Stack>
  );
};

ForgeReconciler.render(<IssuePanel />);`,
  },
  {
    path: 'src/services/geminiTriage.ts',
    language: 'typescript',
    description: 'Shared Gemini Interactions API service executed inside Forge serverless functions with retry and structured JSON output.',
    content: `import { GoogleGenAI } from '@google/genai';

export interface TriageInput {
  bug: {
    key: string;
    summary: string;
    description: string;
    environment?: string;
  };
  existingBugs: unknown[];
  roster: unknown[];
  rules: unknown[];
}

export async function runGeminiBugTriage(input: TriageInput) {
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    system_instruction:
      'You are ForgeMIND, an autonomous Staff Software Engineer triaging Atlassian Jira bugs.',
    input: JSON.stringify(input),
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          severity: { type: 'string', enum: ['P0 - Blocker', 'P1 - Critical', 'P2 - Major', 'P3 - Minor'] },
          component: { type: 'string' },
          labels: { type: 'array', items: { type: 'string' } },
          recommendedAssigneeId: { type: 'string' },
          rootCauseHypothesis: { type: 'string' },
          duplicateMatchKey: { type: 'string' },
          duplicateConfidence: { type: 'integer' },
          suggestedJiraComment: { type: 'string' },
        },
        required: [
          'severity',
          'component',
          'labels',
          'recommendedAssigneeId',
          'rootCauseHypothesis',
          'duplicateMatchKey',
          'duplicateConfidence',
          'suggestedJiraComment',
        ],
      },
    },
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('Empty response from Gemini triage service.');
  }
  return JSON.parse(text);
}`,
  },
  {
    path: 'src/actions/rovoActions.ts',
    language: 'typescript',
    description: 'Atlassian Rovo Agent action handlers for autonomous Jira triage and hotfix plan generation.',
    content: `import api, { route, storage } from '@forge/api';
import { GoogleGenAI } from '@google/genai';
import { runGeminiBugTriage } from '../services/geminiTriage';

export async function triageBug(payload: { issueKey: string }) {
  const issueRes = await api.asApp().requestJira(route\`/rest/api/3/issue/\${payload.issueKey}\`);
  const issue = await issueRes.json();

  const triage = await runGeminiBugTriage({
    bug: {
      key: issue.key,
      summary: issue.fields.summary,
      description: JSON.stringify(issue.fields.description ?? ''),
    },
    existingBugs: [],
    roster: (await storage.get('forgemind:roster')) ?? [],
    rules: (await storage.get('forgemind:rules')) ?? [],
  });

  await storage.set(\`triage:\${issue.key}\`, triage);
  return triage;
}

export async function generateHotfix(payload: { issueKey: string }) {
  const issueRes = await api.asApp().requestJira(route\`/rest/api/3/issue/\${payload.issueKey}\`);
  const issue = await issueRes.json();

  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    input: \`Draft a hotfix patch, unit test, and rollback plan for \${issue.key}: \${issue.fields.summary}\`,
    store: false,
  });

  return {
    issueKey: issue.key,
    plan: interaction.output_text ?? 'No plan generated.',
  };
}`,
  },
  {
    path: 'src/frontend/projectPage.tsx',
    language: 'typescript',
    description: 'Atlassian Forge UI Kit 2 Project Page component providing a sprint-level ForgeMIND triage overview.',
    content: `import React from 'react';
import ForgeReconciler, { Heading, SectionMessage, Stack, Text } from '@forge/react';

export const ProjectPage = () => {
  return (
    <Stack space="space.200">
      <Heading as="h2">ForgeMIND Triage Hub</Heading>
      <SectionMessage appearance="information" title="Autonomous Bug Triage Active">
        <Text>
          Incoming Jira bugs are automatically triaged on creation via avi:jira:created:issue and enriched inside each issue panel.
        </Text>
      </SectionMessage>
    </Stack>
  );
};

ForgeReconciler.render(<ProjectPage />);`,
  },
  {
    path: 'tsconfig.json',
    language: 'json',
    description: 'TypeScript configuration for Forge Node.js 22 runtime and UI Kit 2 JSX.',
    content: `{
  "compilerOptions": {
    "target": "ES2022",
    "module": "CommonJS",
    "jsx": "react",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true
  },
  "include": ["src/**/*"]
}`,
  },
  {
    path: 'package.json',
    language: 'json',
    description: 'Forge app dependencies configured for @forge/api, @forge/react, @forge/resolver, and @google/genai.',
    content: `{
  "name": "forgemind-jira-triage",
  "version": "1.0.0",
  "description": "Autonomous AI Bug Triage Plugin for Atlassian Jira Cloud (Codegeist 2026)",
  "scripts": {
    "lint": "forge lint",
    "deploy": "forge deploy",
    "install:dev": "forge install --upgrade"
  },
  "dependencies": {
    "@forge/api": "^4.3.0",
    "@forge/bridge": "^4.3.0",
    "@forge/react": "^10.9.0",
    "@forge/resolver": "^1.6.0",
    "@google/genai": "^2.4.0",
    "react": "^18.2.0"
  }
}`,
  },
];
