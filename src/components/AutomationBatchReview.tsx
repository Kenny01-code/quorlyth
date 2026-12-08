import { ACTION_INFO, TRIGGER_INFO } from '../lib/automation'
import type { WorkflowDefinition, WorkflowTrigger } from '../lib/automation'
import { QuorlythGlyph } from './QuorlythGlyph'
import '../styles/automation-batch.css'

function triggerGlyph(trigger: WorkflowTrigger) {
  if (trigger === 'idea.created') return 'idea'
  if (trigger === 'task.completed' || trigger === 'evidence.reviewed') return 'complete'
  if (trigger === 'task.started' || trigger === 'milestone.started') return 'start'
  if (trigger === 'workspace.created') return 'workspace'
  if (trigger === 'evidence.submitted') return 'upload'
  if (trigger === 'deadline.reached') return 'due'
  return 'start'
}

function actionGlyph(type: WorkflowDefinition['actions'][number]['type']) {
  if (type === 'create_task' || type === 'send_team_message') return type === 'create_task' ? 'workspace' : 'message'
  if (type === 'http_request' || type === 'webhook') return 'link'
  if (type === 'publish_social') return 'send'
  return 'bell'
}

export function AutomationBatchReview({
  workflows,
  saving,
  onEdit,
  onSave,
  onDiscard,
}: {
  workflows: WorkflowDefinition[]
  saving: boolean
  onEdit: (workflow: WorkflowDefinition) => void
  onSave: () => void
  onDiscard: () => void
}) {
  if (!workflows.length) return null
  const actionCount = workflows.reduce((sum, workflow) => sum + workflow.actions.length, 0)
  const triggerCount = new Set(workflows.map(workflow => workflow.trigger)).size

  return (
    <section className="wa-batch-review glass pad" aria-labelledby="wa-batch-title">
      <div className="wa-batch-head">
        <div className="wa-batch-intro">
          <span className="wa-batch-overline"><i /> AUTOMATION SET · READY FOR REVIEW</span>
          <h3 id="wa-batch-title">One request. {workflows.length} workflows.</h3>
          <p>Quorlyth has separated the different events into individual workflows. Review any flow, or save the full set as drafts.</p>
        </div>
        <div className="wa-batch-metrics" aria-label="Automation set summary">
          <span><strong>{workflows.length}</strong><small>flows</small></span>
          <span><strong>{actionCount}</strong><small>actions</small></span>
          <span><strong>{triggerCount}</strong><small>triggers</small></span>
        </div>
      </div>

      <div className="wa-batch-list">
        {workflows.map((workflow, index) => (
          <article className="wa-batch-flow" key={workflow.id}>
            <span className="wa-batch-index">{String(index + 1).padStart(2, '0')}</span>
            <span className="wa-batch-flow-symbol"><QuorlythGlyph name={triggerGlyph(workflow.trigger)} size={18} /></span>
            <div className="wa-batch-flow-copy">
              <div className="wa-batch-flow-title"><h4>{workflow.name}</h4><span className="wa-batch-draft">DRAFT</span></div>
              <p>{workflow.description || TRIGGER_INFO[workflow.trigger].description}</p>
              <div className="wa-batch-flow-meta">
                <span><QuorlythGlyph name="start" size={12} />{TRIGGER_INFO[workflow.trigger].title}</span>
                <span><QuorlythGlyph name="timeline" size={12} />{workflow.actions.length} action{workflow.actions.length === 1 ? '' : 's'}</span>
              </div>
              <div className="wa-batch-action-chips">
                {workflow.actions.slice(0, 4).map(action => (
                  <span key={action.id}><QuorlythGlyph name={actionGlyph(action.type)} size={12} />{action.title || ACTION_INFO[action.type].title}</span>
                ))}
                {workflow.actions.length > 4 && <span className="wa-batch-more">+{workflow.actions.length - 4} more</span>}
              </div>
            </div>
            <button type="button" className="wa-batch-edit" onClick={() => onEdit(workflow)}><QuorlythGlyph name="edit" size={14} />Review flow</button>
          </article>
        ))}
      </div>

      <div className="wa-batch-footer">
        <div><span className="wa-batch-safe-mark"><QuorlythGlyph name="lock" size={15} /></span><p><strong>Nothing has been activated.</strong> Saving creates drafts only. Each workflow can be edited, tested and activated separately.</p></div>
        <div className="wa-batch-buttons">
          <button type="button" className="wa-batch-discard" onClick={onDiscard} disabled={saving}>Discard set</button>
          <button type="button" className="wa-batch-save" onClick={onSave} disabled={saving}><QuorlythGlyph name="save" size={15} />{saving ? 'Saving drafts…' : 'Save all as drafts'}<QuorlythGlyph name="arrow" size={14} /></button>
        </div>
      </div>
    </section>
  )
}
