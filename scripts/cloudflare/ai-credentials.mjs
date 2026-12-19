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
  return { credentials, excluded }
}
