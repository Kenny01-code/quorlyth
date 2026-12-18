import {
  ACTION_INFO,
  MAX_WORKFLOW_ACTIONS,
  MAX_WORKFLOW_HTTP_REQUESTS,
  MAX_WORKFLOW_PUBLISH_ACTIONS,
  MAX_WORKFLOW_TEAM_MESSAGES,
  MAX_WORKFLOW_WEBHOOKS,
  TRIGGER_INFO,
  WorkflowAction,
  WorkflowConditionField,
  WorkflowConditionOperator,
  WorkflowDefinition,
  WorkflowEdge,
  WorkflowNode,
  WorkflowTrigger,
  isSafeWorkflowWebhookUrl,
  newWorkflowId,
  normalizeWorkflowTrigger,
  inferWorkflowTriggerFromRequest,
  workflowWithGraph,
  validateWorkflowGraph,
} from './automation'
import type { AutomationApiConnection } from './automationConnections'
import type { SocialConnection } from './socialAccounts'

export const MAX_AUTOMATION_BATCH_WORKFLOWS = 12
export const MAX_AUTOMATION_BATCH_ACTIONS = 100

export interface AIWorkflowSpec {
  name?: string
  description?: string
  trigger?: string
  condition?: { field?: string; operator?: string; value?: string } | null
  actions?: Array<{
    type?: string
    title?: string
    message?: string
    projectId?: string
    taskTitle?: string
    taskDescription?: string
    acceptanceCriteria?: string
    url?: string
    connectionId?: string
    provider?: string
    text?: string
    link?: string
    mediaUrl?: string
    boardId?: string
    httpMethod?: string
    httpPath?: string
    httpBody?: string
    nativeAction?: string
    nativeChannel?: string
    emailTo?: string
    emailSubject?: string
    emailBody?: string
    linearTeamName?: string
    linearIssueId?: string
    linearIssueTitle?: string
    linearIssueDescription?: string
  }>
}

export interface AutomationBatchContext {
  ownerId: string
  request: string
  projectChoice?: string
  projects: Array<{ id: string; title: string }>
  socialConnections: SocialConnection[]
  apiConnections: AutomationApiConnection[]
}

const conditionFields: WorkflowConditionField[] = ['text', 'title', 'body', 'summary', 'event.type', 'event.entityType']
const conditionOperators: WorkflowConditionOperator[] = ['contains', 'equals', 'not_contains', 'starts_with']
const actionTypes = ['notify', 'create_task', 'webhook', 'publish_social', 'http_request', 'send_team_message']

function short(value: unknown, fallback: string, max: number) {
  return String(value ?? '').trim().slice(0, max) || fallback
}

function buildAction(raw: NonNullable<AIWorkflowSpec['actions']>[number], context: AutomationBatchContext): WorkflowAction {
  const id = newWorkflowId()
  const type = String(raw.type || '')
  if (!actionTypes.includes(type)) throw new Error('Quorlyth proposed an unsupported action. Regenerate the plan using the available capabilities.')

  if (type === 'notify') {
    return { id, type, title: short(raw.title, ACTION_INFO.notify.title, 100), message: short(raw.message, '{{workflow.name}}: {{event.title}}', 900) }
  }

  if (type === 'create_task') {
    const requested = String(context.projectChoice || raw.projectId || (context.projects.length === 1 ? context.projects[0].id : '')).trim()
    const projectId = context.projects.find(project => project.id === requested)?.id
    if (!projectId) {
      return {
        id,
        type: 'notify',
        title: 'Workspace follow-up suggested',
        message: 'QuorlythBot recommends a workspace follow-up for {{event.title}}. Choose a workspace in Automation options to create the task automatically.',
      }
    }
    return {
      id, type, title: short(raw.title, ACTION_INFO.create_task.title, 100), projectId,
      taskTitle: short(raw.taskTitle, 'Follow up: {{event.title}}', 140),
      taskDescription: short(raw.taskDescription, 'Created by {{workflow.name}}. Context: {{event.body}}', 1600),
      acceptanceCriteria: String(raw.acceptanceCriteria || '').trim().slice(0, 900),
    }
  }

  if (type === 'webhook') {
    const url = String(raw.url || '').trim()
    if (!isSafeWorkflowWebhookUrl(url) || !context.request.includes(url)) {
      throw new Error('A webhook needs its exact public HTTPS URL in your prompt. Quorlyth will not invent an endpoint.')
    }
    return { id, type, title: short(raw.title, ACTION_INFO.webhook.title, 100), url }
  }

  if (type === 'publish_social') {
    const requested = String(raw.connectionId || (context.socialConnections.length === 1 ? context.socialConnections[0].connection_id : '')).trim()
    const connection = context.socialConnections.find(item => item.connection_id === requested)
    if (!connection) throw new Error('Choose an exact connected social account in Automation options before generating a publishing workflow.')
    const text = String(raw.text || '').trim().slice(0, 3000)
    if (!text) throw new Error('Quorlyth needs the actual post text or caption before it can create a publishing step.')
    const mediaUrl = String(raw.mediaUrl || '').trim()
    const link = String(raw.link || '').trim()
    const boardId = String(raw.boardId || connection.metadata?.defaultBoardId || '').trim()
    if (['instagram', 'pinterest'].includes(connection.provider) && !isSafeMediaUrl(mediaUrl)) {
      throw new Error('The selected ' + connection.provider + ' account requires a public HTTPS image URL.')
    }
    if (connection.provider === 'pinterest' && !(connection.metadata?.boards || []).some(board => board.id === boardId)) {
      throw new Error('Choose a Pinterest board that belongs to the selected connected account.')
    }
    return { id, type, title: short(raw.title, ACTION_INFO.publish_social.title, 100), connectionId: connection.connection_id, provider: connection.provider, text, link, mediaUrl, boardId }
  }

  if (type === 'http_request') {
    const nativeAction = String(raw.nativeAction || '').trim()
    const connectionId = String(raw.connectionId || '').trim()
    const connection = context.apiConnections.find(item => item.id === connectionId)
    if (nativeAction === 'slack_message') {
      if (!connection || connection.provider !== 'slack' || connection.source !== 'oauth') throw new Error('Choose a connected Slack workspace before adding a Slack action.')
      const nativeChannel = String(raw.nativeChannel || '').trim()
      const message = short(raw.message, '{{event.title}}', 4000)
      if (!nativeChannel) throw new Error('Quorlyth needs the exact Slack channel name.')
      if (!context.request.toLocaleLowerCase().includes(nativeChannel.toLocaleLowerCase())) throw new Error('Include the exact Slack channel name in your description so Quorlyth does not guess where to send the message.')
      return { id, type, title: short(raw.title, 'Send a Slack message', 100), connectionId, nativeAction: 'slack_message', nativeChannel, message }
    }
    if (nativeAction === 'gmail_email') {
      if (!connection || connection.provider !== 'google' || connection.source !== 'oauth') throw new Error('Choose a connected Google account before adding a Gmail action.')
      const emailTo = String(raw.emailTo || '').trim()
      const emailSubject = String(raw.emailSubject || '').trim()
      const emailBody = String(raw.emailBody || '').trim()
      const recipients = emailTo.split(/[;,\n]+/).map(value => value.trim()).filter(Boolean)
      if (!recipients.length || recipients.length > 20 || recipients.some(value => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))) throw new Error('Add between 1 and 20 real email recipients before generating the workflow.')
      if (recipients.some(recipient => !context.request.toLocaleLowerCase().includes(recipient.toLocaleLowerCase()))) throw new Error('Include every email recipient in your description so Quorlyth does not invent who receives the email.')
      if (!emailSubject || !emailBody) throw new Error('Quorlyth needs an email subject and message before creating a Gmail action.')
      return { id, type, title: short(raw.title, 'Send an email with Gmail', 100), connectionId, nativeAction: 'gmail_email', emailTo, emailSubject: emailSubject.slice(0, 250), emailBody: emailBody.slice(0, 20000) }
    }
    if (nativeAction === 'linear_create_issue' || nativeAction === 'linear_update_issue') {
      if (!connection || connection.source === 'oauth' || connection.base_url.replace(/\/+$/, '') !== 'https://api.linear.app') {
        throw new Error('Choose the exact saved Linear API connection before adding a Linear issue action.')
      }
      if (nativeAction === 'linear_create_issue') {
        return {
          id, type, title: short(raw.title, 'Create a Linear issue', 100), connectionId, nativeAction,
          linearTeamName: short(raw.linearTeamName, 'Quorlyth', 80),
          linearIssueTitle: short(raw.linearIssueTitle, '{{event.title}}', 250),
          linearIssueDescription: String(raw.linearIssueDescription || '{{event.body}}').trim().slice(0, 12000),
        }
      }
      const linearIssueId = String(raw.linearIssueId || '').trim().slice(0, 100)
      if (nativeAction === 'linear_update_issue' && (!linearIssueId || !context.request.toLocaleLowerCase().includes(linearIssueId.toLocaleLowerCase()))) throw new Error('Include the exact Linear issue identifier in your description before asking Quorlyth to update it.')
      const linearIssueTitle = String(raw.linearIssueTitle || '').trim().slice(0, 250)
      const linearIssueDescription = String(raw.linearIssueDescription || '').trim().slice(0, 12000)
      if (!linearIssueId || (!linearIssueTitle && !linearIssueDescription)) throw new Error('A Linear update needs a real issue identifier and a new title or description.')
      return { id, type, title: short(raw.title, 'Update a Linear issue', 100), connectionId, nativeAction, linearIssueId, linearIssueTitle, linearIssueDescription }
    }
    if (!connection || connection.source === 'oauth') throw new Error('Choose an exact saved API-key connection before adding a custom API action.')
    const method = String(raw.httpMethod || 'GET').toUpperCase()
    if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) throw new Error('Choose a supported API request method.')
    const path = String(raw.httpPath || '').trim()
    if (!path || !context.request.includes(path)) throw new Error('Include the exact API path in your description. Quorlyth will not guess an external API endpoint.')
    if (!path.startsWith('/') || path.startsWith('//') || /^[a-z][a-z0-9+.-]*:/i.test(path)) throw new Error('Use a path on the connected API service, not another website.')
    const httpBody = String(raw.httpBody || '').trim()
    if (httpBody && ['POST', 'PUT', 'PATCH'].includes(method)) {
      try { JSON.parse(httpBody) } catch { throw new Error('Quorlyth returned an invalid JSON API request body. Edit the request or try again.') }
    }
    return { id, type, title: short(raw.title, ACTION_INFO.http_request.title, 100), connectionId, httpMethod: method as WorkflowAction['httpMethod'], httpPath: path, httpBody }
  }

  if (type === 'send_team_message') {
    const projectId = String(context.projectChoice || raw.projectId || (context.projects.length === 1 ? context.projects[0].id : '')).trim()
    if (!context.projects.some(project => project.id === projectId)) throw new Error('Choose the exact project that should receive this team message.')
    return { id, type, title: short(raw.title, ACTION_INFO.send_team_message.title, 100), projectId, message: short(raw.message, '{{workflow.name}}: {{event.title}}', 320), recipientIds: [] }
  }

  return { id, type: 'notify', title: ACTION_INFO.notify.title, message: '{{workflow.name}}: {{event.title}}' }
}

function isSafeMediaUrl(raw: string) {
  try {
    const target = new URL(String(raw || '').trim())
    const host = target.hostname.toLowerCase()
    return target.protocol === 'https:' && !target.username && !target.password && host.includes('.')
      && host !== 'localhost' && !host.endsWith('.localhost') && !host.endsWith('.local') && !host.endsWith('.internal')
      && !/^(?:\d{1,3}\.){3}\d{1,3}$/.test(host)
  } catch { return false }
}

export function buildAutomationBatch(specs: AIWorkflowSpec[], context: AutomationBatchContext): WorkflowDefinition[] {
  if (!Array.isArray(specs) || !specs.length) throw new Error('QuorlythBot did not return any workflows. Try a more specific request.')
  if (specs.length > MAX_AUTOMATION_BATCH_WORKFLOWS) throw new Error('This automation set contains more than ' + MAX_AUTOMATION_BATCH_WORKFLOWS + ' workflows. Split it into smaller sets.')
  const allowedTriggers = Object.keys(TRIGGER_INFO) as WorkflowTrigger[]
  let totalActions = 0

  const workflows = specs.map((spec, index) => {
    const trigger = normalizeWorkflowTrigger(spec.trigger)
    if (!trigger || !allowedTriggers.includes(trigger)) throw new Error('Workflow ' + (index + 1) + ' needs one supported Quorlyth event trigger. Check the prompt and generate the set again.')
    if (trigger === 'manual' && inferWorkflowTriggerFromRequest(context.request) !== 'manual') throw new Error('A manual workflow can only be created when you explicitly ask for a manual or on-demand run.')
    const rawActions = Array.isArray(spec.actions) ? spec.actions : []
    if (!rawActions.length) throw new Error('“' + short(spec.name, 'Workflow ' + (index + 1), 100) + '” has no action steps.')
    if (rawActions.length > MAX_WORKFLOW_ACTIONS) throw new Error('Each workflow can contain at most ' + MAX_WORKFLOW_ACTIONS + ' action steps.')
    totalActions += rawActions.length
    if (totalActions > MAX_AUTOMATION_BATCH_ACTIONS) throw new Error('This automation set contains more than ' + MAX_AUTOMATION_BATCH_ACTIONS + ' action steps. Split it into smaller sets.')

    const actions = rawActions.map(action => buildAction(action, context))
    const webhookCount = actions.filter(action => action.type === 'webhook').length
    const socialCount = actions.filter(action => action.type === 'publish_social').length
    const httpCount = actions.filter(action => action.type === 'http_request').length
    const teamCount = actions.filter(action => action.type === 'send_team_message').length
    if (webhookCount > MAX_WORKFLOW_WEBHOOKS || socialCount > MAX_WORKFLOW_PUBLISH_ACTIONS || httpCount > MAX_WORKFLOW_HTTP_REQUESTS || teamCount > MAX_WORKFLOW_TEAM_MESSAGES) {
      throw new Error('“' + short(spec.name, 'Workflow ' + (index + 1), 100) + '” exceeds one of Quorlyth’s per-workflow action limits.')
    }

    let condition: Extract<WorkflowNode, { type: 'condition' }> | null = null
    if (spec.condition) {
      const field = String(spec.condition.field || '') as WorkflowConditionField
      const operator = String(spec.condition.operator || '') as WorkflowConditionOperator
      const value = String(spec.condition.value || '').trim().slice(0, 240)
      if (!conditionFields.includes(field) || !conditionOperators.includes(operator) || !value) {
        throw new Error('The filter for “' + short(spec.name, 'Workflow ' + (index + 1), 100) + '” is incomplete. Regenerate or edit it manually.')
      }
      condition = { id: newWorkflowId(), type: 'condition', field, operator, value, position: { x: 390, y: 220 } }
    }

    const workflowId = newWorkflowId()
    const triggerNode: Extract<WorkflowNode, { type: 'trigger' }> = {
      id: newWorkflowId(), type: 'trigger', trigger, position: { x: 60, y: 220 },
    }
    const actionNodes: Array<Extract<WorkflowNode, { type: 'action' }>> = actions.map((action, actionIndex) => ({
      id: action.id,
      type: 'action',
      action: { ...action },
      position: { x: condition ? 760 : 430, y: 100 + actionIndex * 145 },
    }))
    const nodes: WorkflowNode[] = [triggerNode, ...(condition ? [condition] : []), ...actionNodes]
    const edges: WorkflowEdge[] = []
    if (condition) edges.push({ id: newWorkflowId(), source: triggerNode.id, target: condition.id, sourceHandle: 'next' })
    let previousId = condition?.id || triggerNode.id
    actionNodes.forEach((node, actionIndex) => {
      edges.push({
        id: newWorkflowId(),
        source: previousId,
        target: node.id,
        sourceHandle: condition && actionIndex === 0 ? 'true' : 'next',
        ...(condition && actionIndex === 0 ? { label: 'true' } : {}),
      })
      previousId = node.id
    })
    const now = Date.now() + index
    const draft = workflowWithGraph({
      id: workflowId,
      ownerId: context.ownerId,
      name: short(spec.name, 'Automation ' + (index + 1), 100),
      description: String(spec.description || '').trim().slice(0, 500),
      trigger,
      condition: condition?.value || '',
      actions,
      status: 'draft',
      runHistory: [],
      createdAt: now,
      updatedAt: now,
    }, nodes, edges)
    const error = validateWorkflowGraph(draft)
    if (error) throw new Error('“' + draft.name + '” needs attention: ' + error)
    return draft
  })

  return workflows
}
