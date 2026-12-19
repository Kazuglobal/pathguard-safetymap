export function aiCredentials(env) {
  const credentials = []
  const excluded = new Set()
  const org = env.CLAUDE_OIDC_ORGANIZATION_ID?.trim()
  const rule = env.CLAUDE_OIDC_FEDERATION_RULE_ID?.trim()
  const workspace = env.CLAUDE_OIDC_WORKSPACE_ID?.trim()
  if (org || rule || workspace) {
    if (!org || !rule) throw new Error('Incomplete Claude OIDC configuration')
    credentials.push({
      binding: 'CLAUDE', provider: 'anthropic', organization_id: org, federation_rule_id: rule,
      ...(workspace && { workspace_id: workspace }),
    })
    excluded.add('ANTHROPIC_API_KEY')
  }
  const provider = env.OPENAI_OIDC_IDENTITY_PROVIDER_ID?.trim()
  const account = env.OPENAI_OIDC_SERVICE_ACCOUNT_ID?.trim()
  if (provider || account) {
    if (!provider || !account) throw new Error('Incomplete OpenAI OIDC configuration')
    credentials.push({
      binding: 'OPENAI', provider: 'openai', identity_provider_id: provider, service_account_id: account,
    })
    excluded.add('OPENAI_API_KEY')
    excluded.add('OPENAI_ORG_ID')
  }
  const project = env.VERTEX_AI_PROJECT_ID?.trim()
  const identity = env.VERTEX_AI_WORKLOAD_IDENTITY_PROVIDER?.trim()
  if (project || identity) {
    if (!project || !identity) throw new Error('Incomplete Vertex AI configuration')
    if (!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(project) ||
        !/^projects\/\d+\/locations\/global\/workloadIdentityPools\/(?!gcp-)[a-z0-9-]{4,32}\/providers\/(?!gcp-)[a-z0-9-]{4,32}$/.test(identity)) {
      throw new Error('Invalid Vertex AI project or workload identity provider')
    }
    credentials.push({ binding: 'VERTEX_AI', provider: 'gcp', workload_identity_provider: identity })
    excluded.add('GOOGLE_API_KEY')
    excluded.add('GEMINI_API_KEY')
    return { credentials, excluded, vertexProject: project }
  }
  return { credentials, excluded }
}
