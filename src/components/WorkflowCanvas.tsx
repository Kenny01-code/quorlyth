import { CSSProperties, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent, WheelEvent as ReactWheelEvent, useEffect, useMemo, useRef, useState } from 'react'
import {
  ACTION_INFO,
  CONDITION_FIELD_INFO,
  CONDITION_OPERATOR_INFO,
  TRIGGER_INFO,
  WorkflowAction,
  WorkflowActionType,
  WorkflowConditionField,
  WorkflowConditionOperator,
  WorkflowDefinition,
  WorkflowEdge,
  WorkflowNode,
  WorkflowRun,
  WorkflowTrigger,
  MAX_WORKFLOW_ACTIONS,
  MAX_WORKFLOW_WEBHOOKS,
  MAX_WORKFLOW_PUBLISH_ACTIONS,
  MAX_WORKFLOW_HTTP_REQUESTS,
  MAX_WORKFLOW_TEAM_MESSAGES,
  newWorkflowId,
  workflowGraphFor,
  workflowWithGraph,
} from '../lib/automation'
import { QuorlythGlyph } from './QuorlythGlyph'
import { AutomationProviderIcon } from './AutomationProviderIcon'
import type { SocialConnection } from '../lib/socialAccounts'
import type { AutomationApiConnection } from '../lib/automationConnections'
import { PositionedWorkflowNode, positionWorkflowNodes, workflowCanvasSize, workflowEdgePath, workflowNodeSize } from '../lib/workflowLayout'
import '../styles/workflow-canvas.css'

type ProjectOption = { id: string; title: string }
type RunStatus = 'running' | 'success' | 'failed' | 'skipped'
type DragState = { id: string; pointerId: number; startX: number; startY: number; originX: number; originY: number }
type PanState = { pointerId: number; startX: number; startY: number; scrollLeft: number; scrollTop: number }

function newAction(type: WorkflowActionType): WorkflowAction {
  const id = newWorkflowId()
  if (type === 'notify') return { id, type, title: ACTION_INFO.notify.title, message: 'Workflow update: {{event.title}}' }
  if (type === 'create_task') return {
    id, type, title: ACTION_INFO.create_task.title, projectId: '',
    taskTitle: 'Follow up: {{event.title}}',
    taskDescription: 'Created by {{workflow.name}}.\n\nContext: {{event.body}}',
    acceptanceCriteria: '',
  }
  if (type === 'webhook') return { id, type, title: ACTION_INFO.webhook.title, url: '' }
  if (type === 'http_request') return { id, type, title: ACTION_INFO.http_request.title, connectionId: '', httpMethod: 'GET', httpPath: '/' }
  if (type === 'send_team_message') return { id, type, title: ACTION_INFO.send_team_message.title, projectId: '', message: 'Update: {{event.title}}', recipientIds: [] }
  return { id, type, title: ACTION_INFO.publish_social.title, connectionId: '', text: '', link: '', mediaUrl: '', boardId: '' }
}

function branchActions(nodes: WorkflowNode[], edges: WorkflowEdge[], branch: 'true' | 'false' | 'next') {
  const condition = nodes.find(node => node.type === 'condition')
  const trigger = nodes.find(node => node.type === 'trigger')
  const start = edges.find(edge => edge.source === (condition?.id || trigger?.id) && edge.sourceHandle === branch)?.target || ''
  const output: Extract<WorkflowNode, { type: 'action' }>[] = []
  const seen = new Set<string>()
  let current = start
  while (current && !seen.has(current)) {
    seen.add(current)
    const node = nodes.find(item => item.id === current)
    if (!node || node.type !== 'action') break
    output.push(node)
    current = edges.find(edge => edge.source === current && edge.sourceHandle === 'next')?.target || ''
  }
  return output
}

function statusClass(status?: RunStatus) {
  return status ? ' is-' + status : ''
}

function NodeSymbol({ node }: { node: WorkflowNode }) {
  if (node.type === 'trigger') return <QuorlythGlyph name="start" size={18} />
  if (node.type === 'condition') return <QuorlythGlyph name="sliders" size={18} />
  return <QuorlythGlyph name={node.action.type === 'create_task' ? 'workspace' : node.action.type === 'http_request' ? 'link' : node.action.type === 'send_team_message' ? 'message' : node.action.type === 'webhook' || node.action.type === 'publish_social' ? 'send' : 'bell'} size={18} />
}

export function WorkflowCanvas({
  workflow,
  projects,
  socialConnections = [],
  apiConnections = [],
  latestRun,
  onChange,
}: {
  workflow: WorkflowDefinition
  projects: ProjectOption[]
  socialConnections?: SocialConnection[]
  apiConnections?: AutomationApiConnection[]
  latestRun?: WorkflowRun | null
  onChange: (workflow: WorkflowDefinition) => void
}) {
  const graph = useMemo(() => workflowGraphFor(workflow), [workflow])
  const [selectedId, setSelectedId] = useState<string>(graph.nodes[0]?.id || '')
  const [zoom, setZoom] = useState(1)
  const [drag, setDrag] = useState<DragState | null>(null)
  const nodes = useMemo(() => positionWorkflowNodes(graph.nodes, graph.edges), [graph.nodes, graph.edges])
  const selected = nodes.find(node => node.id === selectedId) || nodes[0]
  const condition = nodes.find((node): node is Extract<PositionedWorkflowNode, { type: 'condition' }> => node.type === 'condition')
  const trigger = nodes.find((node): node is Extract<PositionedWorkflowNode, { type: 'trigger' }> => node.type === 'trigger')
  const trueActions = branchActions(nodes, graph.edges, condition ? 'true' : 'next')
  const falseActions = condition ? branchActions(nodes, graph.edges, 'false') : []
  const latestSteps = new Map((latestRun?.steps || []).map(step => [step.nodeId || step.id, step]))
  const actionCount = nodes.filter(node => node.type === 'action').length
  const webhookCount = nodes.filter(node => node.type === 'action' && node.action.type === 'webhook').length
  const publishCount = nodes.filter(node => node.type === 'action' && node.action.type === 'publish_social').length
  const httpCount = nodes.filter(node => node.type === 'action' && node.action.type === 'http_request').length
  const teamMessageCount = nodes.filter(node => node.type === 'action' && node.action.type === 'send_team_message').length
  const selectedApiConnection = selected?.type === 'action' && selected.action.type === 'http_request' ? apiConnections.find(connection => connection.id === selected.action.connectionId) : undefined
  const selectedSocialConnection = selected?.type === 'action' && selected.action.type === 'publish_social' ? socialConnections.find(connection => connection.connection_id === selected.action.connectionId) : undefined
  const hasCondition = Boolean(condition)
  const { width: canvasWidth, height: canvasHeight } = workflowCanvasSize(nodes)
  const viewportRef = useRef<HTMLDivElement>(null)
  const panRef = useRef<PanState | null>(null)
  const [isExpanded, setIsExpanded] = useState(false)
  const [showMinimap, setShowMinimap] = useState(true)
  const [isPanning, setIsPanning] = useState(false)
  const [view, setView] = useState({ left: 0, top: 0, width: 1, height: 1 })

  function syncViewport() {
    const viewport = viewportRef.current
    if (!viewport) return
    setView({ left: viewport.scrollLeft, top: viewport.scrollTop, width: viewport.clientWidth, height: viewport.clientHeight })
  }

  useEffect(() => {
    const viewport = viewportRef.current
    if (!viewport) return
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(syncViewport)
    observer?.observe(viewport)
    window.addEventListener('resize', syncViewport)
    syncViewport()
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', syncViewport)
    }
  }, [isExpanded])

  useEffect(() => {
    if (!isExpanded) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsExpanded(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isExpanded])

  function commit(nextNodes: WorkflowNode[], nextEdges: WorkflowEdge[]) {
    onChange(workflowWithGraph(workflow, nextNodes, nextEdges))
  }

  function updateNode(id: string, patch: Partial<WorkflowNode>) {
    commit(nodes.map(node => node.id === id ? { ...node, ...patch } as WorkflowNode : node), graph.edges)
  }

  function updateAction(id: string, patch: Partial<WorkflowAction>) {
    const target = nodes.find(node => node.id === id)
    if (!target || target.type !== 'action') return
    updateNode(id, { action: { ...target.action, ...patch } } as Partial<WorkflowNode>)
  }

  function addDecision() {
    if (condition || !trigger) return
    const existingEdge = graph.edges.find(edge => edge.source === trigger.id && edge.sourceHandle === 'next')
    const decisionId = newWorkflowId()
    const nextNodes: WorkflowNode[] = [...nodes, {
      id: decisionId, type: 'condition', field: 'text', operator: 'contains',
      value: 'idea', position: { x: 390, y: 230 },
    }]
    const nextEdges = graph.edges.filter(edge => edge.id !== existingEdge?.id)
    nextEdges.push({ id: newWorkflowId(), source: trigger.id, target: decisionId, sourceHandle: 'next' })
    if (existingEdge) {
      nextEdges.push({ ...existingEdge, id: newWorkflowId(), source: decisionId, sourceHandle: 'true', label: 'true' })
    }
    const truePath = branchActions(nextNodes, nextEdges, 'true')
    const arrangedNodes = nextNodes.map(node => {
      if (node.type !== 'action') return node
      const index = truePath.findIndex(actionNode => actionNode.id === node.id)
      return index < 0 ? node : { ...node, position: { x: 790, y: 65 + index * 175 } }
    })
    commit(arrangedNodes, nextEdges)
    setSelectedId(decisionId)
  }

  function addAction(branch: 'true' | 'false' | 'next', type: WorkflowActionType) {
    const startNode = condition || trigger
    if (!startNode || actionCount >= MAX_WORKFLOW_ACTIONS || (type === 'webhook' && webhookCount >= MAX_WORKFLOW_WEBHOOKS) || (type === 'http_request' && httpCount >= MAX_WORKFLOW_HTTP_REQUESTS) || (type === 'send_team_message' && teamMessageCount >= MAX_WORKFLOW_TEAM_MESSAGES)) return
    const chain = branchActions(nodes, graph.edges, branch)
    const action = newAction(type)
    const node: WorkflowNode = { id: action.id, type: 'action', action, position: { x: hasCondition ? 790 : 570, y: hasCondition ? (branch === 'false' ? 430 : 65) + (chain.length * 175) : 220 + (chain.length * 175) } }
    const nextEdges = [...graph.edges]
    const tail = chain[chain.length - 1]
    nextEdges.push({
      id: newWorkflowId(),
      source: tail?.id || startNode.id,
      target: action.id,
      sourceHandle: tail ? 'next' : branch,
      ...(condition && !tail ? { label: branch } : {}),
    })
    commit([...nodes, node], nextEdges)
    setSelectedId(action.id)
  }

  function removeAction(id: string) {
    const incoming = graph.edges.find(edge => edge.target === id)
    const outgoing = graph.edges.find(edge => edge.source === id)
    const remainingEdges = graph.edges.filter(edge => edge.target !== id && edge.source !== id)
    if (incoming && outgoing) {
      remainingEdges.push({
        id: newWorkflowId(),
        source: incoming.source,
        target: outgoing.target,
        sourceHandle: incoming.sourceHandle,
        ...(incoming.label ? { label: incoming.label } : {}),
      })
    }
    const remainingNodes = nodes.filter(node => node.id !== id)
    commit(remainingNodes, remainingEdges)
    setSelectedId(remainingNodes[0]?.id || '')
  }

  function updateTrigger(value: WorkflowTrigger) {
    if (!trigger) return
    updateNode(trigger.id, { trigger: value } as Partial<WorkflowNode>)
  }

  function handleDragStart(event: ReactPointerEvent<HTMLDivElement>, node: PositionedWorkflowNode) {
    if ((event.target as HTMLElement).closest('button, input, select, textarea')) return
    event.preventDefault()
    event.stopPropagation()
    setSelectedId(node.id)
    setDrag({
      id: node.id,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: node.position.x,
      originY: node.position.y,
    })
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function handleDragMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!drag || drag.pointerId !== event.pointerId) return
    const moved = nodes.map(node => node.id === drag.id
      ? { ...node, position: { x: Math.max(24, Math.round(drag.originX + (event.clientX - drag.startX) / zoom)), y: Math.max(24, Math.round(drag.originY + (event.clientY - drag.startY) / zoom)) } }
      : node)
    onChange(workflowWithGraph(workflow, moved, graph.edges))
  }

  function handleDragEnd(event: ReactPointerEvent<HTMLDivElement>) {
    if (drag?.pointerId === event.pointerId) setDrag(null)
  }

  function nodeStyle(node: PositionedWorkflowNode): CSSProperties {
    return { left: node.position.x, top: node.position.y, width: workflowNodeSize(node).width }
  }

  function runStatus(id: string) {
    return latestSteps.get(id)?.status as RunStatus | undefined
  }

  function changeZoom(next: number, point?: { x: number; y: number }) {
    const viewport = viewportRef.current
    const bounded = Math.max(.35, Math.min(1.75, Number(next.toFixed(2))))
    if (viewport && point) {
      const worldX = (viewport.scrollLeft + point.x) / zoom
      const worldY = (viewport.scrollTop + point.y) / zoom
      setZoom(bounded)
      requestAnimationFrame(() => requestAnimationFrame(() => {
        viewport.scrollLeft = worldX * bounded - point.x
        viewport.scrollTop = worldY * bounded - point.y
        syncViewport()
      }))
      return
    }
    setZoom(bounded)
  }

  function fitWorkflow() {
    const viewport = viewportRef.current
    if (!viewport || !nodes.length) return
    const left = Math.min(...nodes.map(node => node.position.x))
    const top = Math.min(...nodes.map(node => node.position.y))
    const right = Math.max(...nodes.map(node => node.position.x + workflowNodeSize(node).width))
    const bottom = Math.max(...nodes.map(node => node.position.y + workflowNodeSize(node).height))
    const contentWidth = Math.max(1, right - left)
    const contentHeight = Math.max(1, bottom - top)
    const next = Math.max(.35, Math.min(1.5, (viewport.clientWidth - 80) / contentWidth, (viewport.clientHeight - 80) / contentHeight))
    setZoom(next)
    requestAnimationFrame(() => requestAnimationFrame(() => {
      viewport.scrollLeft = Math.max(0, left * next - Math.max(0, (viewport.clientWidth - contentWidth * next) / 2))
      viewport.scrollTop = Math.max(0, top * next - Math.max(0, (viewport.clientHeight - contentHeight * next) / 2))
      syncViewport()
    }))
  }

  function handleCanvasWheel(event: ReactWheelEvent<HTMLDivElement>) {
    if (!event.ctrlKey && !event.metaKey) return
    event.preventDefault()
    const rect = event.currentTarget.getBoundingClientRect()
    changeZoom(zoom * (event.deltaY < 0 ? 1.1 : .9), { x: event.clientX - rect.left, y: event.clientY - rect.top })
  }

  function startCanvasPan(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || (event.target as HTMLElement).closest('.wfc-node, .wfc-minimap, button, input, select, textarea')) return
    const viewport = viewportRef.current
    if (!viewport) return
    event.preventDefault()
    panRef.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, scrollLeft: viewport.scrollLeft, scrollTop: viewport.scrollTop }
    event.currentTarget.setPointerCapture(event.pointerId)
    setIsPanning(true)
  }

  function moveCanvasPan(event: ReactPointerEvent<HTMLDivElement>) {
    const pan = panRef.current
    const viewport = viewportRef.current
    if (!pan || pan.pointerId !== event.pointerId || !viewport) return
    viewport.scrollLeft = pan.scrollLeft - (event.clientX - pan.startX)
    viewport.scrollTop = pan.scrollTop - (event.clientY - pan.startY)
    syncViewport()
  }

  function endCanvasPan(event: ReactPointerEvent<HTMLDivElement>) {
    if (panRef.current?.pointerId !== event.pointerId) return
    panRef.current = null
    setIsPanning(false)
  }

  function navigateMinimap(event: ReactMouseEvent<HTMLButtonElement>) {
    const viewport = viewportRef.current
    if (!viewport) return
    const svg = event.currentTarget.querySelector('svg')
    const rect = svg?.getBoundingClientRect() || event.currentTarget.getBoundingClientRect()
    const worldX = ((event.clientX - rect.left) / Math.max(1, rect.width)) * canvasWidth
    const worldY = ((event.clientY - rect.top) / Math.max(1, rect.height)) * canvasHeight
    viewport.scrollLeft = Math.max(0, worldX * zoom - viewport.clientWidth / 2)
    viewport.scrollTop = Math.max(0, worldY * zoom - viewport.clientHeight / 2)
    syncViewport()
  }

  return (
    <div className="wfc-root">
      <div className="wfc-meta-row">
        <label className="wfc-workflow-name"><span>Workflow name</span><input value={workflow.name} onChange={event => onChange({ ...workflow, name: event.target.value, updatedAt: Date.now() })} maxLength={100} required placeholder="e.g. Review every new idea" /></label>
        <label className="wfc-workflow-description"><span>Purpose</span><input value={workflow.description} onChange={event => onChange({ ...workflow, description: event.target.value })} maxLength={500} placeholder="What should this automation do?" /></label>
        <div className="wfc-active-switch"><span>{workflow.status === 'active' ? 'Active' : 'Draft'}</span><input type="checkbox" checked={workflow.status === 'active'} onChange={event => onChange({ ...workflow, status: event.target.checked ? 'active' : 'draft' })} /><i /></div>
      </div>

      <p className="wfc-step-capacity-note">Up to 128 action steps are supported. Connect services once, then choose them here. Quorlyth keeps credentials private.</p>

      <div className="wfc-workspace">
        <section className={'wfc-canvas-column' + (isExpanded ? ' is-expanded' : '')}>
          <header className="wfc-canvas-toolbar">
            <div className="wfc-canvas-title"><span className={'wfc-live-indicator' + (latestRun?.status === 'running' ? ' is-running' : '')} /><strong>VISUAL WORKFLOW CANVAS</strong><small>{nodes.length} nodes &middot; {graph.edges.length} connections</small>{latestRun?.status === 'running' && <span className="wfc-run-live">LIVE RUN</span>}</div>
            <div className="wfc-zoom-tools">
              <button type="button" onClick={() => changeZoom(zoom - .1)} aria-label="Zoom out">-</button>
              <span>{Math.round(zoom * 100)}%</span>
              <button type="button" onClick={() => changeZoom(zoom + .1)} aria-label="Zoom in">+</button>
              <button type="button" onClick={fitWorkflow} aria-label="Fit workflow to canvas">Fit</button>
              <button type="button" aria-pressed={showMinimap} onClick={() => setShowMinimap(value => !value)} aria-label={showMinimap ? 'Hide minimap' : 'Show minimap'} title={showMinimap ? 'Hide minimap' : 'Show minimap'}><QuorlythGlyph name="stage" size={14} /></button>
              <button type="button" onClick={() => setIsExpanded(value => !value)} aria-label={isExpanded ? 'Close expanded canvas' : 'Expand canvas'} title={isExpanded ? 'Close expanded canvas (Esc)' : 'Expand canvas'}><QuorlythGlyph name={isExpanded ? 'shrink' : 'expand'} size={14} /></button>
            </div>
          </header>

          <div
            ref={viewportRef}
            className={'wfc-canvas-viewport' + (isPanning ? ' is-panning' : '')}
            onPointerDown={startCanvasPan}
            onPointerMove={event => { moveCanvasPan(event); handleDragMove(event) }}
            onPointerUp={event => { endCanvasPan(event); handleDragEnd(event) }}
            onPointerCancel={event => { endCanvasPan(event); handleDragEnd(event) }}
            onWheel={handleCanvasWheel}
            onScroll={syncViewport}
          >
            <div className="wfc-canvas-world" style={{ width: canvasWidth * zoom, height: canvasHeight * zoom }}>
              <div className="wfc-canvas-inner" style={{ width: canvasWidth, height: canvasHeight, transform: `scale(${zoom})`, transformOrigin: 'top left' }}>
                <svg className="wfc-edges" width={canvasWidth} height={canvasHeight} aria-hidden="true">
                  {graph.edges.map(edge => {
                    const source = nodes.find(node => node.id === edge.source)
                    const target = nodes.find(node => node.id === edge.target)
                    if (!source || !target) return null
                    const path = workflowEdgePath(source, target, edge.sourceHandle)
                    const step = latestSteps.get(target.id)
                    const edgeClass = step?.status ? 'is-' + step.status : ''
                    const middleX = (path.sourceX + path.targetX) / 2
                    return <g key={edge.id} className={'wfc-edge ' + edgeClass}>
                      <path d={path.d} />
                      <circle cx={path.targetX} cy={path.targetY} r="4" />
                      {edge.label && <text x={middleX} y={path.sourceY - 10}>{edge.label}</text>}
                    </g>
                  })}
                </svg>
                {nodes.map(node => {
                  const status = runStatus(node.id)
                  const title = node.type === 'trigger' ? TRIGGER_INFO[node.trigger].title
                    : node.type === 'condition' ? 'Decision: ' + (node.value || 'Set a condition')
                      : node.action.title || ACTION_INFO[node.action.type].title
                  const subtitle = node.type === 'trigger' ? 'Quorlyth event'
                    : node.type === 'condition' ? CONDITION_OPERATOR_INFO[node.operator] + ' ' + (node.value || 'any value')
                      : node.action.type === 'webhook' ? 'HTTPS request'
                        : node.action.type === 'publish_social' ? 'Connected social account'
                          : node.action.type === 'create_task' ? 'Workspace action' : 'In-app notification'
                  const label = node.type === 'trigger' ? 'TRIGGER'
                    : node.type === 'condition' ? 'IF / ELSE ROUTER'
                      : node.action.type === 'webhook' ? 'WEBHOOK'
                        : node.action.type === 'publish_social' ? 'SOCIAL PUBLISH'
                          : node.action.type === 'create_task' ? 'WORKSPACE ACTION' : 'NOTIFICATION ACTION'
                  return <div
                    key={node.id}
                    className={'wfc-node wfc-node-' + node.type + statusClass(status) + (selected?.id === node.id ? ' is-selected' : '')}
                    style={nodeStyle(node)}
                    onPointerDown={event => handleDragStart(event, node)}
                    onClick={() => setSelectedId(node.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') setSelectedId(node.id) }}
                  >
                    <div className="wfc-node-top"><span className="wfc-node-kind">{label}</span><span className="wfc-node-status">{status || (node.type === 'trigger' ? 'LISTENING' : node.type === 'condition' ? 'ROUTER' : 'READY')}</span></div>
                    <div className="wfc-node-main"><span className="wfc-node-icon"><NodeSymbol node={node} /></span><div><strong>{title}</strong><small>{subtitle}</small></div></div>
                    {node.type === 'trigger' && <div className="wfc-node-foot"><span>Event source</span><span className="wfc-port wfc-port-output" /></div>}
                    {node.type === 'condition' && <div className="wfc-condition-ports"><span className="wfc-port-label true">true <i /></span><span className="wfc-port-label false">false <i /></span></div>}
                    {node.type === 'action' && <div className="wfc-node-foot"><span>{node.action.type === 'webhook' ? 'POST request' : node.action.type === 'publish_social' ? 'Publish post' : node.action.type === 'create_task' ? 'Create record' : 'Save notification'}</span><span className="wfc-port wfc-port-output" /></div>}
                    <span className="wfc-port wfc-port-input" />
                  </div>
                })}
              </div>
            </div>
            {showMinimap && <button className="wfc-minimap" type="button" aria-label="Workflow minimap. Click to navigate the canvas." title="Click the map to navigate the workflow" onClick={navigateMinimap}>
              <span>OVERVIEW</span>
              <svg viewBox={`0 0 ${canvasWidth} ${canvasHeight}`} preserveAspectRatio="none" aria-hidden="true">
                {graph.edges.map(edge => {
                  const source = nodes.find(node => node.id === edge.source)
                  const target = nodes.find(node => node.id === edge.target)
                  if (!source || !target) return null
                  const path = workflowEdgePath(source, target, edge.sourceHandle)
                  const step = latestSteps.get(target.id)
                  return <path key={edge.id} className={step?.status ? 'is-' + step.status : ''} d={path.d} />
                })}
                {nodes.map(node => <rect key={node.id} className={'is-' + node.type + (runStatus(node.id) ? ' is-' + runStatus(node.id) : '')} x={node.position.x} y={node.position.y} width={workflowNodeSize(node).width} height={workflowNodeSize(node).height} rx="13" />)}
                <rect className="wfc-minimap-view" x={view.left / zoom} y={view.top / zoom} width={Math.min(canvasWidth, view.width / zoom)} height={Math.min(canvasHeight, view.height / zoom)} rx="4" />
              </svg>
              <small>Click to navigate</small>
            </button>}
          </div>

          <div className="wfc-node-palette">
            <div><p>ADD TO CANVAS</p><small>{actionCount}/{MAX_WORKFLOW_ACTIONS} steps | {webhookCount}/{MAX_WORKFLOW_WEBHOOKS} webhook connections</small></div>
            {!condition && <button type="button" disabled={actionCount >= MAX_WORKFLOW_ACTIONS} onClick={addDecision}><QuorlythGlyph name="sliders" size={15} />Decision</button>}
            <button type="button" disabled={actionCount >= MAX_WORKFLOW_ACTIONS} onClick={() => addAction(condition ? 'true' : 'next', 'notify')}><QuorlythGlyph name="bell" size={15} />Notify</button>
            <button type="button" disabled={actionCount >= MAX_WORKFLOW_ACTIONS} onClick={() => addAction(condition ? 'true' : 'next', 'create_task')}><QuorlythGlyph name="workspace" size={15} />Create task</button>
            <button type="button" disabled={actionCount >= MAX_WORKFLOW_ACTIONS || webhookCount >= MAX_WORKFLOW_WEBHOOKS} onClick={() => addAction(condition ? 'true' : 'next', 'webhook')}><QuorlythGlyph name="send" size={15} />Webhook</button>
            <button type="button" disabled={actionCount >= MAX_WORKFLOW_ACTIONS || publishCount >= MAX_WORKFLOW_PUBLISH_ACTIONS || !socialConnections.length} onClick={() => addAction(condition ? 'true' : 'next', 'publish_social')}><QuorlythGlyph name="send" size={15} />Publish</button>
            <button type="button" disabled={actionCount >= MAX_WORKFLOW_ACTIONS || httpCount >= MAX_WORKFLOW_HTTP_REQUESTS} onClick={() => addAction(condition ? 'true' : 'next', 'http_request')}><QuorlythGlyph name="link" size={15} />Send with an app</button>
            <button type="button" disabled={actionCount >= MAX_WORKFLOW_ACTIONS || teamMessageCount >= MAX_WORKFLOW_TEAM_MESSAGES} onClick={() => addAction(condition ? 'true' : 'next', 'send_team_message')}><QuorlythGlyph name="message" size={15} />Project announcement</button>
            {condition && <><span className="wfc-palette-divider" /><button type="button" disabled={actionCount >= MAX_WORKFLOW_ACTIONS} className="wfc-false-add" onClick={() => addAction('false', 'notify')}>+ False route</button></>}
          </div>
          <p className="wfc-canvas-hint"><QuorlythGlyph name="arrow-up-right" size={13} /> Drag nodes to arrange | drag empty canvas to pan | Ctrl or Cmd + scroll to zoom | Fit shows the full workflow. Up to 128 actions, 3 webhooks and 3 social posts.</p>
        </section>

        <aside className="wfc-inspector">
          <div className="wfc-inspector-heading"><div><p>NODE CONFIGURATION</p><h3>{selected?.type === 'trigger' ? 'Trigger settings' : selected?.type === 'condition' ? 'Decision settings' : 'Action settings'}</h3></div><span className="wfc-inspector-live">{runStatus(selected?.id || '') || 'EDITING'}</span></div>
          {!selected ? <p className="wfc-muted">Choose a node to inspect its settings.</p> : selected.type === 'trigger' ? <>
            <label className="wfc-field"><span>Start when</span><select value={selected.trigger} onChange={event => updateTrigger(event.target.value as WorkflowTrigger)}>{(Object.keys(TRIGGER_INFO) as WorkflowTrigger[]).map(type => <option value={type} key={type}>{TRIGGER_INFO[type].title}</option>)}</select></label>
            <p className="wfc-description">{TRIGGER_INFO[selected.trigger].description}</p>
            <div className="wfc-info-block"><QuorlythGlyph name="live" size={16} /><div><strong>Quorlyth event trigger</strong><p>For signed-in accounts, active workflows run through Quorlyth’s server automation worker, so they keep running after you close this page. In the demo, events run within the open session.</p></div></div>
          </> : selected.type === 'condition' ? <>
            <label className="wfc-field"><span>Check this value</span><select value={selected.field} onChange={event => updateNode(selected.id, { field: event.target.value as WorkflowConditionField } as Partial<WorkflowNode>)}>{(Object.keys(CONDITION_FIELD_INFO) as WorkflowConditionField[]).map(field => <option value={field} key={field}>{CONDITION_FIELD_INFO[field]}</option>)}</select></label>
            <label className="wfc-field"><span>Operator</span><select value={selected.operator} onChange={event => updateNode(selected.id, { operator: event.target.value as WorkflowConditionOperator } as Partial<WorkflowNode>)}>{(Object.keys(CONDITION_OPERATOR_INFO) as WorkflowConditionOperator[]).map(operator => <option value={operator} key={operator}>{CONDITION_OPERATOR_INFO[operator]}</option>)}</select></label>
            <label className="wfc-field"><span>Compare against</span><input value={selected.value} onChange={event => updateNode(selected.id, { value: event.target.value } as Partial<WorkflowNode>)} maxLength={120} placeholder="e.g. urgent, bug, approved" /></label>
            <div className="wfc-route-legend"><span className="true"><i />True route <small>{trueActions.length} action{trueActions.length === 1 ? '' : 's'}</small></span><span className="false"><i />False route <small>{falseActions.length} action{falseActions.length === 1 ? '' : 's'}</small></span></div>
            <p className="wfc-description">Only the matching route executes. The other route is left untouched and shown in the run details.</p>
          </> : <>
            <label className="wfc-field"><span>Action type</span><select value={selected.action.type} onChange={event => {
              const type = event.target.value as WorkflowActionType
              const replacement = newAction(type)
              updateAction(selected.id, { ...replacement, id: selected.id })
            }}>{(Object.keys(ACTION_INFO) as WorkflowActionType[]).map(type => <option value={type} key={type}>{ACTION_INFO[type].title}</option>)}</select></label>
            <label className="wfc-field"><span>Node label</span><input value={selected.action.title} onChange={event => updateAction(selected.id, { title: event.target.value })} maxLength={100} /></label>
            {selected.action.type === 'notify' && <label className="wfc-field"><span>Notification message</span><textarea value={selected.action.message || ''} onChange={event => updateAction(selected.id, { message: event.target.value })} rows={4} maxLength={1000} placeholder="New event: {{event.title}}" /></label>}
            {selected.action.type === 'create_task' && <>
              <label className="wfc-field"><span>Target workspace</span><select required value={selected.action.projectId || ''} onChange={event => updateAction(selected.id, { projectId: event.target.value })}><option value="">Select a workspace…</option>{projects.map(project => <option value={project.id} key={project.id}>{project.title}</option>)}</select></label>
              {!projects.length && <p className="wfc-description">Create or manage a workspace before adding this action.</p>}
              <label className="wfc-field"><span>Task title</span><input value={selected.action.taskTitle || ''} onChange={event => updateAction(selected.id, { taskTitle: event.target.value })} maxLength={140} placeholder="Follow up: {{event.title}}" /></label>
              <label className="wfc-field"><span>Task description</span><textarea value={selected.action.taskDescription || ''} onChange={event => updateAction(selected.id, { taskDescription: event.target.value })} rows={3} maxLength={2000} /></label>
              <label className="wfc-field"><span>Definition of done</span><textarea value={selected.action.acceptanceCriteria || ''} onChange={event => updateAction(selected.id, { acceptanceCriteria: event.target.value })} rows={2} maxLength={1000} /></label>
            </>}
            {selected.action.type === 'webhook' && <label className="wfc-field"><span>HTTPS endpoint</span><input type="url" value={selected.action.url || ''} onChange={event => updateAction(selected.id, { url: event.target.value })} placeholder="https://your-service.com/webhooks/quorlyth" /><small>Only an HTTPS POST is sent. No account secrets or API keys are included.</small></label>}
            {selected.action.type === 'http_request' && <>
              <label className="wfc-field"><span>What do you want to do?</span><select value={selected.action.nativeAction || 'custom'} onChange={event => updateAction(selected.id, {
                nativeAction: event.target.value === 'custom' ? undefined : event.target.value as WorkflowAction['nativeAction'],
                connectionId: '',
                httpMethod: event.target.value.startsWith('linear_') ? 'POST' : selected.action.httpMethod,
                httpPath: event.target.value.startsWith('linear_') ? '/graphql' : selected.action.httpPath,
                linearTeamName: selected.action.linearTeamName || 'Quorlyth',
                linearIssueTitle: event.target.value === 'linear_create_issue' ? (selected.action.linearIssueTitle || '{{event.title}}') : event.target.value === 'linear_update_issue' ? '' : selected.action.linearIssueTitle,
                linearIssueDescription: event.target.value === 'linear_create_issue' ? (selected.action.linearIssueDescription || '{{event.body}}') : event.target.value === 'linear_update_issue' ? '' : selected.action.linearIssueDescription,
              })}><option value="custom">Connect to an API (advanced)</option><option value="slack_message" disabled={!apiConnections.some(connection => connection.provider === 'slack' && connection.source === 'oauth')}>Send a Slack message</option><option value="gmail_email" disabled={!apiConnections.some(connection => connection.provider === 'google' && connection.source === 'oauth')}>Send an email with Gmail</option><option value="linear_create_issue" disabled={!apiConnections.some(connection => connection.source !== 'oauth' && connection.base_url.replace(/\/+$/, '') === 'https://api.linear.app')}>Create a Linear issue</option><option value="linear_update_issue" disabled={!apiConnections.some(connection => connection.source !== 'oauth' && connection.base_url.replace(/\/+$/, '') === 'https://api.linear.app')}>Update a Linear issue</option></select></label>
              {selected.action.nativeAction === 'linear_create_issue' ? <>
                <label className="wfc-field"><span className="wfc-field-provider"><AutomationProviderIcon provider="linear" baseUrl={selectedApiConnection?.base_url} name="Linear" />Linear connection</span><select required value={selected.action.connectionId || ''} onChange={event => updateAction(selected.id, { connectionId: event.target.value })}><option value="">Choose your Linear connection…</option>{apiConnections.filter(connection => connection.source !== 'oauth' && connection.base_url.replace(/\/+$/, '') === 'https://api.linear.app').map(connection => <option value={connection.id} key={connection.id}>{connection.name}</option>)}</select></label>
                <label className="wfc-field"><span>Team name or key</span><input value={selected.action.linearTeamName || 'Quorlyth'} onChange={event => updateAction(selected.id, { linearTeamName: event.target.value })} maxLength={80} placeholder="Quorlyth" /><small>Your API key is restricted to the selected Linear team. Quorlyth checks that team before creating an issue.</small></label>
                <label className="wfc-field"><span>Issue title</span><input value={selected.action.linearIssueTitle || ''} onChange={event => updateAction(selected.id, { linearIssueTitle: event.target.value })} maxLength={250} placeholder="{{event.title}}" /></label>
                <label className="wfc-field"><span>Description</span><textarea value={selected.action.linearIssueDescription || ''} onChange={event => updateAction(selected.id, { linearIssueDescription: event.target.value })} rows={5} maxLength={12000} placeholder="{{event.body}}" /></label>
                <p className="wfc-description">Creates a real Linear issue. Event details such as {'{{event.title}}'} and {'{{event.body}}'} are filled in when this workflow runs.</p>
              </> : selected.action.nativeAction === 'linear_update_issue' ? <>
                <label className="wfc-field"><span className="wfc-field-provider"><AutomationProviderIcon provider="linear" baseUrl={selectedApiConnection?.base_url} name="Linear" />Linear connection</span><select required value={selected.action.connectionId || ''} onChange={event => updateAction(selected.id, { connectionId: event.target.value })}><option value="">Choose your Linear connection…</option>{apiConnections.filter(connection => connection.source !== 'oauth' && connection.base_url.replace(/\/+$/, '') === 'https://api.linear.app').map(connection => <option value={connection.id} key={connection.id}>{connection.name}</option>)}</select></label>
                <label className="wfc-field"><span>Issue ID or identifier</span><input value={selected.action.linearIssueId || ''} onChange={event => updateAction(selected.id, { linearIssueId: event.target.value })} maxLength={100} placeholder="QUO-12" required /></label>
                <label className="wfc-field"><span>New title</span><input value={selected.action.linearIssueTitle || ''} onChange={event => updateAction(selected.id, { linearIssueTitle: event.target.value })} maxLength={250} placeholder="Leave blank to keep the current title" /></label>
                <label className="wfc-field"><span>New description</span><textarea value={selected.action.linearIssueDescription || ''} onChange={event => updateAction(selected.id, { linearIssueDescription: event.target.value })} rows={5} maxLength={12000} placeholder="Leave blank to keep the current description" /></label>
                <p className="wfc-description">Updates the selected Linear issue. Add a new title or description. The issue identifier can be a key such as QUO-12.</p>
              </> : selected.action.nativeAction === 'slack_message' ? <>
                <label className="wfc-field"><span className="wfc-field-provider"><AutomationProviderIcon provider="slack" />Slack workspace</span><select required value={selected.action.connectionId || ''} onChange={event => updateAction(selected.id, { connectionId: event.target.value })}><option value="">Choose a connected Slack workspace…</option>{apiConnections.filter(connection => connection.provider === 'slack' && connection.source === 'oauth').map(connection => <option value={connection.id} key={connection.id}>{connection.name}</option>)}</select></label>
                <label className="wfc-field"><span>Channel name</span><input value={selected.action.nativeChannel || ''} onChange={event => updateAction(selected.id, { nativeChannel: event.target.value })} placeholder="#announcements" maxLength={100}/><small>Use the channel name. The Slack app must have permission to view and post there.</small></label>
                <label className="wfc-field"><span>Message</span><textarea value={selected.action.message || ''} onChange={event => updateAction(selected.id, { message: event.target.value })} rows={4} maxLength={4000} placeholder="Hi team, {{event.title}} needs your attention."/><small>Event details can be inserted automatically.</small></label>
              </> : selected.action.nativeAction === 'gmail_email' ? <>
                <label className="wfc-field"><span className="wfc-field-provider"><AutomationProviderIcon provider="google" />Send from</span><select required value={selected.action.connectionId || ''} onChange={event => updateAction(selected.id, { connectionId: event.target.value })}><option value="">Choose a connected Google account…</option>{apiConnections.filter(connection => connection.provider === 'google' && connection.source === 'oauth').map(connection => <option value={connection.id} key={connection.id}>{connection.name}</option>)}</select></label>
                <label className="wfc-field"><span>To</span><input value={selected.action.emailTo || ''} onChange={event => updateAction(selected.id, { emailTo: event.target.value })} placeholder="person@example.com, another@example.com" maxLength={1000}/><small>Enter up to 20 recipients, separated by commas.</small></label>
                <label className="wfc-field"><span>Email subject</span><input value={selected.action.emailSubject || ''} onChange={event => updateAction(selected.id, { emailSubject: event.target.value })} placeholder="{{event.title}}" maxLength={250}/></label>
                <label className="wfc-field"><span>Email message</span><textarea value={selected.action.emailBody || ''} onChange={event => updateAction(selected.id, { emailBody: event.target.value })} rows={6} maxLength={20000} placeholder="Hi, here is the latest update: {{event.body}}"/></label>
              </> : <>
                <label className="wfc-field"><span className="wfc-field-provider"><AutomationProviderIcon provider={selectedApiConnection?.provider} baseUrl={selectedApiConnection?.base_url} name={selectedApiConnection?.name} />Connected account</span><select required value={selected.action.connectionId || ''} onChange={event => updateAction(selected.id, { connectionId: event.target.value })}><option value="">Choose a saved connection…</option>{apiConnections.filter(connection => connection.source !== 'oauth').map(connection => <option value={connection.id} key={connection.id}>{connection.name}</option>)}</select></label>
                {!apiConnections.some(connection => connection.source !== 'oauth') && <p className="wfc-description">Connect a service with an API key first, or choose a native messaging action above.</p>}
                <label className="wfc-field"><span>What should Quorlyth do?</span><select value={selected.action.httpMethod || 'GET'} onChange={event => updateAction(selected.id, { httpMethod: event.target.value as WorkflowAction['httpMethod'] })}><option value="GET">Get information (GET)</option><option value="POST">Send new information (POST)</option><option value="PUT">Replace information (PUT)</option><option value="PATCH">Update information (PATCH)</option><option value="DELETE">Delete information (DELETE)</option></select></label>
                <label className="wfc-field"><span>API path</span><input value={selected.action.httpPath || '/'} onChange={event => updateAction(selected.id, { httpPath: event.target.value })} maxLength={1500} placeholder="/v1/contacts" /><small>Use a path from the connected service's API guide.</small></label>
                {['POST','PUT','PATCH'].includes(selected.action.httpMethod || '') && <label className="wfc-field"><span>Information to send (JSON)</span><textarea value={selected.action.httpBody || ''} onChange={event => updateAction(selected.id, { httpBody: event.target.value })} rows={5} maxLength={64000} placeholder={'{\n  "message": "{{event.title}}"\n}'} /><small>Use event placeholders to personalise the information.</small></label>}
              </>}
              <div className="wfc-info-block"><QuorlythGlyph name="lock" size={16}/><div><strong>Connected account security</strong><p>Quorlyth retrieves the encrypted account access only on the server. It is never shown in this workflow.</p></div></div>
            </>}
            {selected.action.type === 'send_team_message' && <>
              <label className="wfc-field"><span>Project</span><select required value={selected.action.projectId || ''} onChange={event => updateAction(selected.id, { projectId: event.target.value })}><option value="">Choose a project…</option>{projects.map(project => <option value={project.id} key={project.id}>{project.title}</option>)}</select></label>
              <label className="wfc-field"><span>Announcement to send</span><textarea value={selected.action.message || ''} onChange={event => updateAction(selected.id, { message: event.target.value })} maxLength={320} rows={4} placeholder="Hi team, {{event.title}} needs your attention." /></label>
              <p className="wfc-description">Sends an in-app notification to active members of this project. It appears in their Quorlyth notifications, not as a post in the live group-chat transcript.</p>
            </>}

            {selected.action.type === 'publish_social' && <>
              <label className="wfc-field"><span>Connected publishing account</span><select required value={selected.action.connectionId || ''} onChange={event => {
                const connection = socialConnections.find(item => item.connection_id === event.target.value)
                updateAction(selected.id, { connectionId: connection?.connection_id || '', provider: connection?.provider || '', boardId: connection?.metadata?.defaultBoardId || '' })
              }}><option value="">Choose a connected account…</option>{socialConnections.map(connection => <option key={connection.connection_id} value={connection.connection_id}>{connection.provider === 'x' ? 'X' : connection.provider === 'linkedin' ? 'LinkedIn' : connection.provider === 'facebook' ? 'Facebook Page' : connection.provider === 'instagram' ? 'Instagram' : 'Pinterest'} · {connection.account_name || connection.username || 'Connected account'}</option>)}</select></label>
              <label className="wfc-field"><span>Post text / caption</span><textarea required value={selected.action.text || ''} onChange={event => updateAction(selected.id, { text: event.target.value })} rows={4} maxLength={3000} placeholder="Write the post. Use {{event.title}} to personalise it." /></label>
              <label className="wfc-field"><span>Destination link (optional)</span><input type="url" value={selected.action.link || ''} onChange={event => updateAction(selected.id, { link: event.target.value })} maxLength={1500} placeholder="https://your-site.com" /></label>
              {selectedSocialConnection && ['instagram','pinterest'].includes(selectedSocialConnection.provider) && <label className="wfc-field"><span>Public HTTPS image URL</span><input type="url" value={selected.action.mediaUrl || ''} onChange={event => updateAction(selected.id, { mediaUrl: event.target.value })} placeholder="https://your-cdn.com/image.jpg" /><small>Instagram and Pinterest require a public image URL.</small></label>}
              {selectedSocialConnection?.provider === 'pinterest' && <label className="wfc-field"><span>Pinterest board</span><select required value={selected.action.boardId || ''} onChange={event => updateAction(selected.id, { boardId: event.target.value })}><option value="">Choose a board…</option>{(selectedSocialConnection.metadata?.boards || []).map(board => <option key={board.id} value={board.id}>{board.name}</option>)}</select></label>}
              <div className="wfc-info-block"><QuorlythGlyph name="lock" size={16} /><div><strong>External publishing</strong><p>This post only goes live after you review and explicitly activate the workflow. Quorlyth uses the selected account’s stored authorisation.</p></div></div>
            </>}
            <div className="wfc-info-block"><QuorlythGlyph name="lock" size={16} /><div><strong>Runs with your permissions</strong><p>Task creation is still checked by your workspace access and Supabase row-level security.</p></div></div>
            <button className="wfc-remove-node" type="button" onClick={() => removeAction(selected.id)}><QuorlythGlyph name="trash" size={14} />Remove this action</button>
          </>}
          <div className="wfc-inspector-footer"><span>Live status</span><strong className={runStatus(selected?.id || '') ? 'is-' + runStatus(selected?.id || '') : ''}>{runStatus(selected?.id || '') || 'Waiting for next run'}</strong></div>
        </aside>
      </div>
    </div>
  )
}
