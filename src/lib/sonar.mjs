/**
 * SonarQube Cloud API client.
 * Uses global fetch (Node 22+), basic auth with empty user and token as password.
 */

const DEFAULT_HOST = "https://sonarcloud.io";

function buildUrl(hostUrl, path, params = {}) {
  const url = new URL(path, hostUrl);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null) {
      url.searchParams.set(key, String(value));
    }
  }
  return url;
}

function authHeader(token) {
  // SonarQube Cloud accepts the user token as a bearer token (Basic with an
  // empty user is rejected with 401 since the API moved to Bearer).
  return "Bearer " + token;
}

async function fetchJson(fetchImpl, url, token, organization) {
  const headers = { Authorization: authHeader(token), Accept: "application/json" };
  if (organization) {
    // Some endpoints want organization as query param
    if (!url.searchParams.has("organization")) {
      url.searchParams.set("organization", organization);
    }
  }
  const res = await fetchImpl(url, { headers });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`SonarQube API error ${res.status}: ${text}`);
  }
  return res.json();
}

/**
 * Create a SonarQube client.
 * @param {Object} opts
 * @param {string} opts.hostUrl - Base URL (default: https://sonarcloud.io)
 * @param {string} opts.token - Authentication token
 * @param {string} opts.projectKey - Project key
 * @param {string} [opts.organization] - Organization key
 * @param {Function} [opts.fetchImpl] - fetch implementation (default: global fetch)
 */
export function sonarClient({ hostUrl = DEFAULT_HOST, token, projectKey, organization, fetchImpl = globalThis.fetch }) {
  if (!token) throw new Error("SonarQube token is required");
  if (!projectKey) throw new Error("SonarQube projectKey is required");

  return {
    /**
     * List open issues with pagination.
     * Returns normalized issues: { key, rule, type, severity, component, line, message }
     */
    async listIssues({ pageSize = 100 } = {}) {
      const issues = [];
      let page = 1;
      let hasMore = true;

      while (hasMore) {
        const url = buildUrl(hostUrl, "/api/issues/search", {
          componentKeys: projectKey,
          statuses: "OPEN",
          ps: pageSize,
          p: page,
        });

        const data = await fetchJson(fetchImpl, url, token, organization);
        const pageIssues = (data.issues || []).map((issue) => ({
          key: issue.key,
          rule: issue.rule,
          type: issue.type,
          severity: issue.severity,
          component: issue.component,
          line: issue.line ?? null,
          message: issue.message,
        }));

        issues.push(...pageIssues);
        const paging = data.paging || {};
        hasMore = paging.pageIndex * paging.pageSize < paging.total;
        page++;
      }

      return issues;
    },

    /**
     * Get the quality gate status for the project.
     */
    async qualityGate() {
      const url = buildUrl(hostUrl, "/api/qualitygates/project_status", {
        projectKey,
      });
      const data = await fetchJson(fetchImpl, url, token, organization);
      const gate = data.projectStatus || {};
      return {
        status: gate.status,
        conditions: (gate.conditions || []).map((c) => ({
          metric: c.metricKey,
          status: c.status,
          actualValue: c.actualValue,
          errorThreshold: c.errorThreshold,
        })),
      };
    },

    /**
     * Get the last analysis for the project.
     * Returns { revision, date }.
     */
    async lastAnalysis() {
      const url = buildUrl(hostUrl, "/api/project_analyses/search", {
        project: projectKey,
        ps: 1,
      });
      const data = await fetchJson(fetchImpl, url, token, organization);
      const analyses = data.analyses || [];
      if (analyses.length === 0) return { revision: null, date: null };
      const latest = analyses[0];
      return {
        revision: latest.revision || latest.key,
        date: latest.date,
      };
    },

    /**
     * Poll until an analysis for the given revision appears.
     * Throws on timeout with the last seen revision.
     */
    async waitForAnalysis({ revision, timeoutMs = 300000, pollMs = 10000 }) {
      const deadline = Date.now() + timeoutMs;
      let lastSeen = null;

      while (Date.now() < deadline) {
        const analysis = await this.lastAnalysis();
        lastSeen = analysis.revision;
        if (analysis.revision === revision) {
          return analysis;
        }
        await new Promise((r) => setTimeout(r, pollMs));
      }

      throw new Error(
        `Timeout waiting for analysis of revision ${revision}. Last seen: ${lastSeen}`
      );
    },

    /**
     * Get full issue details including rule, message, component path, line, and source file.
     */
    async issueDetails(issueKey) {
      // Get issue details
      const issueUrl = buildUrl(hostUrl, "/api/issues/search", {
        issueKeys: issueKey,
        ps: 1,
      });
      const issueData = await fetchJson(fetchImpl, issueUrl, token, organization);
      const issue = (issueData.issues || [])[0];
      if (!issue) throw new Error(`Issue not found: ${issueKey}`);

      // Get rule details
      const ruleUrl = buildUrl(hostUrl, "/api/rules/show", {
        key: issue.rule,
      });
      const ruleData = await fetchJson(fetchImpl, ruleUrl, token, organization);
      const rule = ruleData.rule || {};

      // Get source file content if component and line available
      let source = null;
      if (issue.component && issue.line) {
        try {
          const srcUrl = buildUrl(hostUrl, "/api/sources/lines", {
            key: issue.component,
            from: issue.line,
            to: issue.line,
          });
          const srcData = await fetchJson(fetchImpl, srcUrl, token, organization);
          const lines = (srcData.sources || []).flatMap((s) => s.lines || []);
          source = lines.map((l) => l.code).join("\n");
        } catch {
          // Source fetch failed, leave as null
        }
      }

      return {
        key: issue.key,
        rule: issue.rule,
        ruleName: rule.name,
        ruleDescription: rule.description,
        type: issue.type,
        severity: issue.severity,
        component: issue.component,
        line: issue.line ?? null,
        message: issue.message,
        source,
      };
    },
  };
}