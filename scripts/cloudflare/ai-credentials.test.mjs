import assert from 'node:assert/strict'
import test from 'node:test'
import { aiCredentials } from './ai-credentials.mjs'

test('no configuration keeps existing secrets', () => {
  assert.deepEqual(aiCredentials({}), { credentials: [], excluded: new Set() })
})

test('a provider can migrate independently', () => {
  const { credentials, excluded } = aiCredentials({
    OPENAI_OIDC_IDENTITY_PROVIDER_ID: 'provider', OPENAI_OIDC_SERVICE_ACCOUNT_ID: 'account',
  })
  assert.deepEqual(credentials, [{
    binding: 'OPENAI', provider: 'openai', identity_provider_id: 'provider', service_account_id: 'account',
  }])
  assert.deepEqual([...excluded], ['OPENAI_API_KEY', 'OPENAI_ORG_ID'])
})

test('Claude optionally selects a workspace', () => {
  const { credentials, excluded } = aiCredentials({
    CLAUDE_OIDC_ORGANIZATION_ID: 'org', CLAUDE_OIDC_FEDERATION_RULE_ID: 'rule', CLAUDE_OIDC_WORKSPACE_ID: 'workspace',
  })
  assert.deepEqual(credentials, [{
    binding: 'CLAUDE', provider: 'anthropic', organization_id: 'org', federation_rule_id: 'rule', workspace_id: 'workspace',
  }])
  assert.deepEqual([...excluded], ['ANTHROPIC_API_KEY'])
})

test('incomplete configurations stop deployment', () => {
  assert.throws(() => aiCredentials({ CLAUDE_OIDC_WORKSPACE_ID: 'workspace' }), /Incomplete Claude/)
  assert.throws(() => aiCredentials({ OPENAI_OIDC_SERVICE_ACCOUNT_ID: 'account' }), /Incomplete OpenAI/)
})
