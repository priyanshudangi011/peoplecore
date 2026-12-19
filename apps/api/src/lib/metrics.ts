export const metricsState = {
  httpRequestsTotal: 0,
  httpErrorsTotal: 0,
  payrollRunsExecuted: 0,
  payrollRunsFailed: 0,
  aiRequestsTotal: 0,
  aiFallbacksTotal: 0,
  aiRefusalsTotal: 0,
  toolExecutionsTotal: 0,
};

export function renderPrometheusMetrics(): string {
  return [
    '# HELP peoplecore_http_requests_total Total HTTP requests handled',
    '# TYPE peoplecore_http_requests_total counter',
    `peoplecore_http_requests_total ${metricsState.httpRequestsTotal}`,
    '# HELP peoplecore_http_errors_total Total HTTP 5xx errors',
    '# TYPE peoplecore_http_errors_total counter',
    `peoplecore_http_errors_total ${metricsState.httpErrorsTotal}`,
    '# HELP peoplecore_payroll_runs_executed Total payroll runs executed',
    '# TYPE peoplecore_payroll_runs_executed counter',
    `peoplecore_payroll_runs_executed ${metricsState.payrollRunsExecuted}`,
    '# HELP peoplecore_payroll_runs_failed Total payroll runs failed',
    '# TYPE peoplecore_payroll_runs_failed counter',
    `peoplecore_payroll_runs_failed ${metricsState.payrollRunsFailed}`,
    '# HELP peoplecore_ai_requests_total Total AI assistant requests',
    '# TYPE peoplecore_ai_requests_total counter',
    `peoplecore_ai_requests_total ${metricsState.aiRequestsTotal}`,
    '# HELP peoplecore_ai_fallbacks_total Total AI fallback responses',
    '# TYPE peoplecore_ai_fallbacks_total counter',
    `peoplecore_ai_fallbacks_total ${metricsState.aiFallbacksTotal}`,
    '# HELP peoplecore_ai_refusals_total Total AI security refusals',
    '# TYPE peoplecore_ai_refusals_total counter',
    `peoplecore_ai_refusals_total ${metricsState.aiRefusalsTotal}`,
    '# HELP peoplecore_tool_executions_total Total MCP tool executions',
    '# TYPE peoplecore_tool_executions_total counter',
    `peoplecore_tool_executions_total ${metricsState.toolExecutionsTotal}`,
  ].join('\n') + '\n';
}
