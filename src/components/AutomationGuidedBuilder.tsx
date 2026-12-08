import { useEffect, useMemo, useState } from 'react'
import type { WorkflowTrigger } from '../lib/automation'
import '../styles/automation-guided-builder.css'

type ProjectOption = { id: string; title: string }
type ActionChoice = 'send_team_message' | 'create_task' | 'notify'
type TriggerOption = { value: WorkflowTrigger; label: string; description: string }

type Props = {
  open: boolean
  projects: ProjectOption[]
  triggers: TriggerOption[]
  onClose: () => void
  onBuild: (prompt: string, projectId: string) => void
}

const ACTION_CHOICES: Array<{ value: ActionChoice; title: string; detail: string; icon: string }> = [
  { value: 'send_team_message', title: 'Workspace announcement', detail: 'Notify active members of one workspace', icon: '↗' },
  { value: 'create_task', title: 'Create a workspace task', detail: 'Add a task to a workspace you manage', icon: '＋' },
  { value: 'notify', title: 'Send me a notification', detail: 'Keep the update inside your Quorlyth inbox', icon: '◉' },
]

export function AutomationGuidedBuilder({ open, projects, triggers, onClose, onBuild }: Props) {
  const [name, setName] = useState('Workspace announcement')
  const [trigger, setTrigger] = useState<WorkflowTrigger>('manual')
  const [action, setAction] = useState<ActionChoice>('send_team_message')
  const [projectId, setProjectId] = useState('')
  const [message, setMessage] = useState('A quick update from the workspace. This announcement was prepared with Quorlyth Automations.')
  const [taskTitle, setTaskTitle] = useState('Follow up on the latest workspace update')
  const [taskDescription, setTaskDescription] = useState('Review the latest workspace activity and agree on the next action.')
  const [error, setError] = useState('')
  const defaultProjectId = projects.length === 1 ? projects[0].id : ''

  useEffect(() => {
    if (!open) return
    setError('')
    setTrigger('manual')
    setAction('send_team_message')
    setName('Workspace announcement')
    setMessage('A quick update from the workspace. This announcement was prepared with Quorlyth Automations.')
    setTaskTitle('Follow up on the latest workspace update')
    setTaskDescription('Review the latest workspace activity and agree on the next action.')
    setProjectId(defaultProjectId)
  }, [open, defaultProjectId])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  const selectedProject = useMemo(() => projects.find(project => project.id === projectId), [projects, projectId])
  const selectedTrigger = triggers.find(item => item.value === trigger)
  const selectedAction = ACTION_CHOICES.find(item => item.value === action) || ACTION_CHOICES[0]
  const needsProject = action === 'send_team_message' || action === 'create_task'
  const previewTitle = action === 'send_team_message'
    ? 'Send a workspace announcement'
    : action === 'create_task'
      ? 'Create a workspace task'
      : 'Send a Quorlyth notification'

  if (!open) return null

  function submit() {
    const workflowName = name.trim()
    if (workflowName.length < 2) return setError('Give this automation a name.')
    if (needsProject && !selectedProject) return setError('Choose a workspace you own or manage.')
    if (action === 'create_task' && !taskTitle.trim()) return setError('Add a title for the workspace task.')
    if (action !== 'create_task' && !message.trim()) return setError('Write the message Quorlyth should send.')

    const triggerName = selectedTrigger?.label || 'When I run it manually'
    const workspaceLine = selectedProject
      ? `Exact workspace: "${selectedProject.title}" (workspace id: ${selectedProject.id}).`
      : 'No workspace destination is needed for this notification.'
    const actionInstructions = action === 'send_team_message'
      ? [
          'Create exactly one action of type send_team_message.',
          workspaceLine,
          `Announcement message, preserve this wording exactly: "${message.trim()}".`,
          'This action sends an in-app announcement notification to active members of the selected project. Do not claim it creates a live discussion post.',
        ].join(' ')
      : action === 'create_task'
        ? [
            'Create exactly one action of type create_task.',
            workspaceLine,
            `Task title: "${taskTitle.trim()}".`,
            `Task description: "${taskDescription.trim()}".`,
          ].join(' ')
        : [
            'Create exactly one action of type notify.',
            `Notification message, preserve this wording exactly: "${message.trim()}".`,
          ].join(' ')

    const prompt = [
      `Create a new Quorlyth workflow named "${workflowName}".`,
      `Use the exact trigger id "${trigger}" (${triggerName}).`,
      actionInstructions,
      'Do not add any other action, filter, social publishing step, webhook, email or external API call.',
      'Keep the workflow as a draft for review. Do not activate it and do not run it.',
      'Use only the supplied workspace and trigger details. Never invent IDs or destinations.',
    ].join('\n\n')

    onBuild(prompt, selectedProject?.id || '')
  }

  return (
    <div className="wa-guided-overlay" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}>
      <section className="wa-guided-dialog" role="dialog" aria-modal="true" aria-labelledby="wa-guided-title">
        <header className="wa-guided-header">
          <div className="wa-guided-brand"><span className="wa-guided-brand-mark">Q</span><div><small>QUORLYTHBOT · WORKFLOW ARCHITECT</small><h2 id="wa-guided-title">Let's build your automation.</h2><p>Set the essentials. QuorlythBot will assemble the workflow for you.</p></div></div>
          <button className="wa-guided-close" type="button" onClick={onClose} aria-label="Close guided builder">×</button>
        </header>

        <div className="wa-guided-progress" aria-label="Configuration and preview">
          <span className="is-current"><i>01</i> Configure</span><b /><span><i>02</i> Review</span>
        </div>

        <div className="wa-guided-body">
          <div className="wa-guided-fields">
            <label className="wa-guided-field">
              <span>Automation name</span>
              <input value={name} onChange={event => setName(event.target.value)} maxLength={100} placeholder="e.g. Workspace announcement" />
            </label>

            <label className="wa-guided-field">
              <span>When should it run?</span>
              <select value={trigger} onChange={event => setTrigger(event.target.value as WorkflowTrigger)}>
                {triggers.map(item => <option value={item.value} key={item.value}>{item.label}</option>)}
              </select>
              <small>{selectedTrigger?.description || 'Start this workflow manually whenever you need it.'}</small>
            </label>

            <div className="wa-guided-field">
              <span>What should Quorlyth do?</span>
              <div className="wa-guided-action-grid">
                {ACTION_CHOICES.map(choice => (
                  <button type="button" key={choice.value} className={'wa-guided-action-choice' + (action === choice.value ? ' is-selected' : '')} onClick={() => setAction(choice.value)} aria-pressed={action === choice.value}>
                    <i>{choice.icon}</i><span><strong>{choice.title}</strong><small>{choice.detail}</small></span><b>{action === choice.value ? '✓' : ''}</b>
                  </button>
                ))}
              </div>
            </div>

            {needsProject && <label className="wa-guided-field">
              <span>Destination workspace <em>Required</em></span>
              <select value={projectId} onChange={event => { setProjectId(event.target.value); setError('') }}>
                <option value="">Choose a workspace you manage…</option>
                {projects.map(project => <option key={project.id} value={project.id}>{project.title}</option>)}
              </select>
              {!projects.length && <small>You need to own or manage a workspace before using this action.</small>}
            </label>}

            {action === 'create_task' ? (
              <>
                <label className="wa-guided-field"><span>Task title</span><input value={taskTitle} onChange={event => setTaskTitle(event.target.value)} maxLength={140} placeholder="What needs to be done?" /></label>
                <label className="wa-guided-field"><span>Task description</span><textarea value={taskDescription} onChange={event => setTaskDescription(event.target.value)} rows={3} maxLength={1600} placeholder="Add useful context for the assignee…" /></label>
              </>
            ) : (
              <label className="wa-guided-field">
                <span>{action === 'send_team_message' ? 'Announcement message' : 'Notification message'}</span>
                <textarea value={message} onChange={event => setMessage(event.target.value)} rows={3} maxLength={320} placeholder="Write the update you want Quorlyth to send…" />
                <small>{message.length}/320 characters</small>
              </label>
            )}
            {error && <p className="wa-guided-error" role="alert">{error}</p>}
          </div>

          <aside className="wa-guided-preview">
            <div className="wa-guided-preview-top"><span>LIVE WORKFLOW PREVIEW</span><b>DRAFT · NOT RUNNING</b></div>
            <div className="wa-guided-workflow">
              <article className="wa-guided-node is-trigger">
                <small>WHEN THIS HAPPENS</small><i>◷</i><strong>{selectedTrigger?.label || 'When I run it manually'}</strong><p>{selectedTrigger?.description || 'You decide when to start this workflow.'}</p>
              </article>
              <div className="wa-guided-connector"><i /></div>
              <article className="wa-guided-node is-action">
                <small>THEN DO THIS</small><i>{selectedAction.icon}</i><strong>{previewTitle}</strong><p>{selectedProject ? selectedProject.title : needsProject ? 'Choose a workspace' : 'Your Quorlyth inbox'}</p>
              </article>
            </div>
            <div className="wa-guided-summary">
              <span>DESTINATION</span><strong>{selectedProject?.title || (needsProject ? 'Not selected' : 'Quorlyth notifications')}</strong>
              <span>MESSAGE PREVIEW</span><p>{action === 'create_task' ? taskTitle : message || 'Your message will appear here.'}</p>
            </div>
            <div className="wa-guided-safety"><i>✓</i><p><strong>Nothing is sent yet.</strong> QuorlythBot creates a draft first. You inspect the exact action and destination before saving, testing or activating it.</p></div>
            {action === 'send_team_message' && <p className="wa-guided-capability-note">Workspace announcements are in-app notifications to active members. They do not create a post in the live discussion feed.</p>}
          </aside>
        </div>

        <footer className="wa-guided-footer">
          <p>QuorlythBot will build the workflow. You stay in control of every run.</p>
          <div><button type="button" className="wa-guided-cancel" onClick={onClose}>Cancel</button><button type="button" className="wa-guided-build" onClick={submit}><span>✦</span> Build with QuorlythBot <b>→</b></button></div>
        </footer>
      </section>
    </div>
  )
}
