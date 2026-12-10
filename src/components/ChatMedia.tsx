import '../styles/chat-media.css'
import { ChangeEvent, ClipboardEvent as ReactClipboardEvent, DragEvent as ReactDragEvent, ReactNode, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '../lib/Icon'
import type { ChatAttachment as ChatAttachmentData } from '../lib/types'
import { useApp } from '../data/AppProvider'
import { EvidencePreview } from './EvidencePreview'

export type ChatAttachment = ChatAttachmentData
export type VoiceNoteDraft = { file: File; durationMs: number }

const MAX_FILES = 8
const MAX_FILE_BYTES = 25 * 1024 * 1024
const ACCEPTED = 'image/*,video/*,audio/*,application/pdf,text/plain,text/markdown,text/csv,application/json,application/zip,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation'
const ACCEPTED_EXTENSIONS = new Set([
  'avif', 'gif', 'jpg', 'jpeg', 'png', 'webp', 'mp4', 'mov', 'webm', 'm4a', 'mp3', 'wav', 'aac', 'ogg', 'flac',
  'zip', 'pdf', 'doc', 'docx', 'odt', 'rtf', 'txt', 'md', 'csv', 'json', 'xls', 'xlsx', 'ods', 'ppt', 'pptx', 'odp',
])

function formatBytes(size: number) {
  if (size < 1024) return size + ' B'
  if (size < 1024 * 1024) return Math.round(size / 1024) + ' KB'
  return (size / (1024 * 1024)).toFixed(1) + ' MB'
}
function formatDuration(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
}

export function ChatMediaComposer({ files, onFilesChange, voiceNote, onVoiceNoteChange, captions, onCaptionsChange, disabled = false, inline = false, showCaptions = true, onVoiceTyping }: {
  files: File[]
  onFilesChange: (files: File[]) => void
  voiceNote: VoiceNoteDraft | null
  onVoiceNoteChange: (note: VoiceNoteDraft | null) => void
  captions?: string[]
  onCaptionsChange?: (captions: string[]) => void
  disabled?: boolean
  inline?: boolean
  showCaptions?: boolean
  onVoiceTyping?: () => void
}) {
  const [recording, setRecording] = useState(false)
  const [paused, setPaused] = useState(false)
  const [localCaptions, setLocalCaptions] = useState<string[]>([])
  const attachmentCaptions = captions ?? localCaptions
  const updateCaptions = onCaptionsChange ?? setLocalCaptions
  const [elapsedMs, setElapsedMs] = useState(0)
  const [issue, setIssue] = useState('')
  const recorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const startedAtRef = useRef(0)
  const pausedAtRef = useRef(0)
  const pausedDurationRef = useRef(0)
  const discardRecordingRef = useRef(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const menuRoot = useRef<HTMLDivElement>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [menuQuery, setMenuQuery] = useState('')

  useEffect(() => {
    if (!menuOpen) return
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !menuRoot.current?.contains(event.target)) setMenuOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [menuOpen])

  useEffect(() => {
    if (!recording || paused) return
    const timer = window.setInterval(() => {
      setElapsedMs(Math.max(0, Date.now() - startedAtRef.current - pausedDurationRef.current))
    }, 200)
    return () => window.clearInterval(timer)
  }, [recording, paused])

  useEffect(() => () => {
    try {
      if (recorderRef.current?.state === 'recording' || recorderRef.current?.state === 'paused') recorderRef.current.stop()
    } catch {}
    streamRef.current?.getTracks().forEach(track => track.stop())
  }, [])

  function selectFiles(event: ChangeEvent<HTMLInputElement>) {
    setIssue('')
    const selected = Array.from(event.currentTarget.files || [])
    event.currentTarget.value = ''
    if (!selected.length) return
    if (selected.some(file => file.size > MAX_FILE_BYTES)) {
      setIssue('Each file must be 25 MB or smaller.')
      return
    }
    if (files.length + selected.length + (voiceNote ? 1 : 0) > MAX_FILES) {
      setIssue('Send up to 8 files or voice notes in one message.')
      return
    }
    onFilesChange([...files, ...selected])
    updateCaptions([...attachmentCaptions, ...selected.map(() => '')])
  }

  async function startRecording() {
    setIssue('')
    setMenuOpen(false)
    if (files.length + 1 > MAX_FILES) {
      setIssue('Remove a file before adding a voice note. The limit is 8 items per message.')
      return
    }
    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setIssue('Voice recording is not supported in this browser. You can attach an audio file instead.')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const preferred = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find(type => {
        try { return MediaRecorder.isTypeSupported(type) } catch { return false }
      })
      const recorder = new MediaRecorder(stream, preferred ? { mimeType: preferred } : undefined)
      streamRef.current = stream
      recorderRef.current = recorder
      chunksRef.current = []
      startedAtRef.current = Date.now()
      pausedAtRef.current = 0
      pausedDurationRef.current = 0
      discardRecordingRef.current = false
      recorder.ondataavailable = event => { if (event.data.size > 0) chunksRef.current.push(event.data) }
      recorder.onerror = () => setIssue('The voice note could not be recorded. Check microphone access and try again.')
      recorder.onstop = () => {
        const endedAt = pausedAtRef.current || Date.now()
        const durationMs = Math.max(500, endedAt - startedAtRef.current - pausedDurationRef.current)
        const mimeType = recorder.mimeType || chunksRef.current[0]?.type || 'audio/webm'
        const blob = new Blob(chunksRef.current, { type: mimeType })
        const extension = mimeType.includes('mp4') ? 'm4a' : mimeType.includes('ogg') ? 'ogg' : 'webm'
        stream.getTracks().forEach(track => track.stop())
        streamRef.current = null
        recorderRef.current = null
        chunksRef.current = []
        setRecording(false)
        setPaused(false)
        pausedAtRef.current = 0
        if (discardRecordingRef.current) {
          discardRecordingRef.current = false
          setElapsedMs(0)
          return
        }
        setElapsedMs(durationMs)
        if (blob.size > MAX_FILE_BYTES) {
          setIssue('This voice note is larger than 25 MB. Record a shorter note and try again.')
          return
        }
        onVoiceNoteChange({ file: new File([blob], 'voice-note.' + extension, { type: mimeType }), durationMs })
      }
      recorder.start(250)
      setRecording(true)
      setPaused(false)
      setElapsedMs(0)
    } catch (error) {
      setIssue(error instanceof Error && /denied|permission/i.test(error.message)
        ? 'Microphone permission was denied. Allow microphone access in your browser settings.'
        : 'Could not access the microphone. Check your browser permissions and try again.')
      streamRef.current?.getTracks().forEach(track => track.stop())
      streamRef.current = null
    }
  }

  function stopRecording() {
    try {
      if (recorderRef.current?.state === 'recording' || recorderRef.current?.state === 'paused') recorderRef.current.stop()
    } catch {
      setIssue('The recording could not be stopped cleanly. Please try again.')
      streamRef.current?.getTracks().forEach(track => track.stop())
      streamRef.current = null
      setRecording(false)
      setPaused(false)
    }
  }

  function togglePause() {
    const recorder = recorderRef.current
    if (!recorder) return
    try {
      if (recorder.state === 'recording') {
        recorder.pause()
        pausedAtRef.current = Date.now()
        setPaused(true)
      } else if (recorder.state === 'paused') {
        pausedDurationRef.current += Date.now() - pausedAtRef.current
        pausedAtRef.current = 0
        recorder.resume()
        setPaused(false)
      }
    } catch {
      setIssue('The recording could not be paused. You can finish or discard it.')
    }
  }

  function cancelRecording() {
    discardRecordingRef.current = true
    stopRecording()
  }

  const pendingCount = files.length + (voiceNote ? 1 : 0)
  const mediaLimitReached = pendingCount >= MAX_FILES
  type ComposerTool = { id: string; label: string; description: string; icon: string; accept?: string; action?: 'record' | 'voice-typing' }
  const menuItems: ComposerTool[] = [
    { id: 'images', label: 'Photos & images', description: 'Add a picture or visual reference', icon: 'image', accept: 'image/*' },
    { id: 'videos', label: 'Videos', description: 'Attach a video clip', icon: 'video', accept: 'video/*' },
    { id: 'audio', label: 'Audio files', description: 'Add a sound or recording', icon: 'wave', accept: 'audio/*' },
    { id: 'documents', label: 'Files & documents', description: 'PDFs, slides, sheets and more', icon: 'file', accept: ACCEPTED },
    { id: 'voice-note', label: 'Record a voice note', description: 'Record, review and attach audio', icon: 'mic', action: 'record' },
  ]
  if (onVoiceTyping) menuItems.push({ id: 'voice-typing', label: 'Voice typing', description: 'Dictate directly into the message', icon: 'audio-lines', action: 'voice-typing' })
  const visibleMenuItems = menuItems.filter(item => (item.label + ' ' + item.description).toLowerCase().includes(menuQuery.trim().toLowerCase()))

  function openFilePicker(accept = ACCEPTED) {
    setMenuOpen(false)
    setMenuQuery('')
    if (!fileInput.current) return
    fileInput.current.accept = accept
    fileInput.current.click()
  }

  function selectComposerTool(item: ComposerTool) {
    if (item.action === 'record') {
      setMenuOpen(false)
      setMenuQuery('')
      void startRecording()
      return
    }
    if (item.action === 'voice-typing') {
      setMenuOpen(false)
      setMenuQuery('')
      onVoiceTyping?.()
      return
    }
    openFilePicker(item.accept || ACCEPTED)
  }

  return <div className={'chat-media-composer' + (inline ? ' is-inline' : '')} data-chat-media-toolkit>
    <div className="chat-media-actions">
      <div className="chat-media-menu-root" ref={menuRoot}>
        <button
          type="button"
          className="chat-media-symbol chat-media-add"
          disabled={disabled || mediaLimitReached || recording}
          onClick={() => { setMenuQuery(''); setMenuOpen(open => !open) }}
          aria-label="Add an attachment"
          title="Add an attachment"
          aria-haspopup="dialog"
          aria-expanded={menuOpen}
        ><Icon name="plus" size={18} />{pendingCount > 0 && <span className="chat-media-symbol-count">{pendingCount}</span>}</button>
        {menuOpen && <div className="chat-media-menu" role="dialog" aria-label="Add to your message">
          <div className="chat-media-menu__head">
            <span><b>Add to your message</b><small>Bring more context into the conversation.</small></span>
            <span className="chat-media-menu__count">{pendingCount}/{MAX_FILES}</span>
          </div>
          <label className="chat-media-menu__search">
            <Icon name="search" size={15} />
            <input type="search" autoFocus value={menuQuery} onChange={event => setMenuQuery(event.target.value)} placeholder="Search attachments and tools…" aria-label="Search message tools" />
            <kbd>Esc</kbd>
          </label>
          <div className="chat-media-menu__grid" role="group" aria-label="Available message tools">
            {visibleMenuItems.map(item => <button key={item.id} type="button" disabled={disabled || (mediaLimitReached && item.action !== 'voice-typing')} onClick={() => selectComposerTool(item)}>
              <span className={'chat-media-menu__tool-icon is-' + item.id}><Icon name={item.icon} size={17} /></span>
              <span className="chat-media-menu__tool-copy"><b>{item.label}</b><small>{item.description}</small></span>
              <Icon name="arrow-up-right" size={13} />
            </button>)}
            {!visibleMenuItems.length && <p className="chat-media-menu__empty">No tools match “{menuQuery}”. Try image, video, audio or file.</p>}
          </div>
          <div className="chat-media-menu__foot"><span>Up to {MAX_FILES} items</span><span>25 MB per file</span><span>Files stay attached to your draft until sent.</span></div>
        </div>}
      </div>
      <input ref={fileInput} className="chat-media-file-input" type="file" multiple accept={ACCEPTED} onChange={selectFiles} aria-label="Attach files" />
      {!recording && <button type="button" className="chat-media-mic" disabled={disabled || mediaLimitReached} onClick={() => void startRecording()} aria-label="Record a voice note" title="Record a voice note"><Icon name="mic" size={17} /></button>}
    </div>
    {recording && <section className="chat-media-recording-panel" role="status" aria-live="off" aria-label="Voice note recording">
      <div className="chat-media-recording-copy">
        <span className="chat-recording-dot" />
        <span><strong>{paused ? 'Recording paused' : 'Recording your voice'}</strong><small>{paused ? 'Resume when you are ready' : 'Speak naturally. You can pause before finishing.'}</small></span>
        <time>{formatDuration(elapsedMs)}</time>
      </div>
      <div className={'chat-media-recording-wave' + (paused ? ' is-paused' : '')} aria-hidden="true">
        {Array.from({ length: 26 }, (_, index) => <i key={index} style={{ animationDelay: ((index % 8) * -0.11) + 's', height: (8 + ((index * 7) % 19)) + 'px' }} />)}
      </div>
      <div className="chat-media-recording-actions">
        <button type="button" className="chat-media-recording-secondary" onClick={cancelRecording}><Icon name="x" size={14} />Discard</button>
        <button type="button" className="chat-media-recording-secondary" onClick={togglePause}><Icon name={paused ? 'play' : 'pause'} size={14} />{paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="chat-media-recording-finish" onClick={stopRecording}><Icon name="check" size={14} />Use voice note</button>
      </div>
    </section>}
    {files.length > 0 || voiceNote ? <div className="chat-media-pending" aria-label="Attachments to send">
      {files.map((file, index) => <PendingFilePreview
        key={file.name + '-' + file.size + '-' + file.lastModified + '-' + index}
        file={file}
        caption={attachmentCaptions[index] || ''}
        showCaption={showCaptions}
        disabled={disabled || recording}
        onCaptionChange={value => updateCaptions(attachmentCaptions.map((caption, itemIndex) => itemIndex === index ? value : caption))}
        onRemove={() => {
          onFilesChange(files.filter((_, itemIndex) => itemIndex !== index))
          updateCaptions(attachmentCaptions.filter((_, itemIndex) => itemIndex !== index))
        }}
      />)}
      {voiceNote && <VoicePreview note={voiceNote} disabled={disabled || recording} onRemove={() => onVoiceNoteChange(null)} />}
    </div> : null}
    {issue && <p className="chat-media-issue" role="alert">{issue}</p>}
  </div>
}


type ComposerDropZoneProps = {
  children: ReactNode
  className: string
  files: File[]
  onFilesChange: (files: File[]) => void
  voiceNote?: VoiceNoteDraft | null
  captions?: string[]
  onCaptionsChange?: (captions: string[]) => void
  disabled?: boolean
  onError?: (message: string) => void
}

/** Shared drop target that feeds the same staged-file queue as the plus menu. */
export function ComposerDropZone({
  children, className, files, onFilesChange, voiceNote = null, captions = [],
  onCaptionsChange, disabled = false, onError,
}: ComposerDropZoneProps) {
  const [dragging, setDragging] = useState(false)
  const carriesFiles = (event: ReactDragEvent<HTMLDivElement>) =>
    Array.from(event.dataTransfer.types || []).includes('Files')

  function handleDragEnter(event: ReactDragEvent<HTMLDivElement>) {
    if (disabled || !carriesFiles(event)) return
    event.preventDefault()
    setDragging(true)
  }
  function handleDragOver(event: ReactDragEvent<HTMLDivElement>) {
    if (disabled || !carriesFiles(event)) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
    setDragging(true)
  }
  function handleDragLeave(event: ReactDragEvent<HTMLDivElement>) {
    const next = event.relatedTarget
    if (!(next instanceof Node) || !event.currentTarget.contains(next)) setDragging(false)
  }
  function stageIncomingFiles(incoming: File[]) {
    if (!incoming.length || disabled) return
    if (incoming.some(file => file.size <= 0)) {
      onError?.('One of the selected files is empty. Choose another file.')
      return
    }
    if (incoming.some(file => file.size > MAX_FILE_BYTES)) {
      onError?.('Each file must be 25 MB or smaller.')
      return
    }
    const unsupported = incoming.find(file => !ACCEPTED_EXTENSIONS.has(file.name.split('.').pop()?.toLowerCase() || ''))
    if (unsupported) {
      onError?.(unsupported.name + ' is not a supported file type.')
      return
    }
    if (files.length + incoming.length + (voiceNote ? 1 : 0) > MAX_FILES) {
      onError?.('Send up to 8 files or voice notes in one message.')
      return
    }
    onFilesChange([...files, ...incoming])
    onCaptionsChange?.([...captions, ...incoming.map(() => '')])
  }

  function handleDrop(event: ReactDragEvent<HTMLDivElement>) {
    if (!carriesFiles(event)) return
    event.preventDefault()
    setDragging(false)
    stageIncomingFiles(Array.from(event.dataTransfer.files || []))
  }

  function handlePaste(event: ReactClipboardEvent<HTMLDivElement>) {
    const incoming = Array.from(event.clipboardData.files || [])
    if (!incoming.length) return
    event.preventDefault()
    stageIncomingFiles(incoming)
  }

  return <div
    className={'composer-drop-zone ' + className + (dragging ? ' is-drop-active' : '')}
    data-composer-dropzone
    onDragEnter={handleDragEnter}
    onDragOver={handleDragOver}
    onDragLeave={handleDragLeave}
    onDrop={handleDrop}
    onPaste={handlePaste}
  >
    {children}
  </div>
}

function PendingFilePreview({ file, caption, disabled, onCaptionChange, onRemove, showCaption = true }: {
  file: File
  caption: string
  disabled: boolean
  onCaptionChange: (value: string) => void
  onRemove: () => void
  showCaption?: boolean
}) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    const next = URL.createObjectURL(file)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [file])

  return <article className={'chat-media-pending-item' + (file.type.startsWith('image/') ? ' is-image' : file.type.startsWith('video/') ? ' is-video' : file.type.startsWith('audio/') ? ' is-audio' : ' is-document')}>
    <div className="chat-media-pending-item__top">
      <span className="chat-media-file-icon"><Icon name={file.type.startsWith('image/') ? 'image' : file.type.startsWith('video/') ? 'video' : file.type.startsWith('audio/') ? 'wave' : 'file'} size={16} /></span>
      <span className="chat-media-file-copy"><b title={file.name}>{file.name}</b><small>{file.type.startsWith('image/') ? 'Image' : file.type.startsWith('video/') ? 'Video' : file.type.startsWith('audio/') ? 'Audio' : file.type === 'application/pdf' ? 'PDF document' : 'Document'} · {formatBytes(file.size)}</small></span>
      <button type="button" disabled={disabled} aria-label={'Remove ' + file.name} title="Remove attachment" onClick={onRemove}><Icon name="x" size={14} /></button>
    </div>
    {url && <EvidencePreview url={url} name={file.name} mimeType={file.type} compact />}
    {showCaption && <label className="chat-media-caption">
      <span>Caption <small>Optional context for your team</small></span>
      <textarea value={caption} onChange={event => onCaptionChange(event.target.value)} maxLength={600} rows={2} disabled={disabled} placeholder="Add a short note about this attachment…" />
    </label>}
  </article>
}

function VoicePreview({ note, disabled, onRemove }: { note: VoiceNoteDraft; disabled: boolean; onRemove: () => void }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    const next = URL.createObjectURL(note.file)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [note.file])
  return <div className="chat-media-pending-item is-voice">
    <span className="chat-media-file-icon"><Icon name="mic" size={14} /></span>
    <span className="chat-media-file-copy"><b>Voice note ready</b><small>{formatDuration(note.durationMs)} · {formatBytes(note.file.size)}</small></span>
    {url && <VoiceAudioPlayer src={url} label="Preview voice note" compact />}
    <button type="button" disabled={disabled} aria-label="Remove voice note from draft" title="Remove voice note" onClick={onRemove}><Icon name="x" size={14} /></button>
  </div>
}

function VoiceAudioPlayer({ src, label, compact = false }: { src: string; label: string; compact?: boolean }) {
  const audioRef = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState(false)
  const [duration, setDuration] = useState(0)
  const [current, setCurrent] = useState(0)
  async function togglePlayback() {
    const audio = audioRef.current
    if (!audio) return
    try {
      if (audio.paused) await audio.play()
      else audio.pause()
    } catch { setPlaying(false) }
  }
  function seek(value: number) {
    const audio = audioRef.current
    if (!audio) return
    audio.currentTime = value
    setCurrent(value)
  }
  return <div className={'chat-voice-player' + (compact ? ' is-compact' : '')}>
    <audio ref={audioRef} src={src} preload="metadata" onLoadedMetadata={event => setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0)} onTimeUpdate={event => setCurrent(event.currentTarget.currentTime)} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => { setPlaying(false); setCurrent(0) }} />
    <button type="button" className="chat-voice-play" onClick={() => void togglePlayback()} aria-label={playing ? 'Pause voice note' : 'Play voice note'} title={playing ? 'Pause' : 'Play'}><Icon name={playing ? 'pause' : 'play'} size={compact ? 14 : 16} /></button>
    <div className="chat-voice-player__track">
      <div className="chat-voice-wave" aria-hidden="true">{Array.from({ length: compact ? 18 : 30 }, (_, index) => <i key={index} style={{ height: (7 + ((index * 11) % 17)) + 'px' }} />)}</div>
      <input type="range" min={0} max={duration || 1} step="0.05" value={Math.min(current, duration || 1)} onChange={event => seek(Number(event.target.value))} aria-label={'Seek ' + label} />
    </div>
    <time className="chat-voice-player__time">{formatDuration(current * 1000)} <span>/ {formatDuration(duration * 1000)}</span></time>
  </div>
}

type AttachmentPreviewKind = 'image' | 'video' | 'audio' | 'pdf' | 'text' | 'document'

function attachmentPreviewKind(attachment: ChatAttachment): AttachmentPreviewKind {
  const mime = (attachment.mimeType || '').toLowerCase()
  const name = attachment.name.toLowerCase()
  if (attachment.kind === 'voice' || mime.startsWith('audio/')) return 'audio'
  if (mime.startsWith('image/')) return 'image'
  if (mime.startsWith('video/')) return 'video'
  if (mime === 'application/pdf' || name.endsWith('.pdf')) return 'pdf'
  if (mime.startsWith('text/') || /\\.(txt|md|csv|json|xml|html|log)$/i.test(name)) return 'text'
  return 'document'
}

function attachmentKindLabel(kind: AttachmentPreviewKind) {
  return kind === 'image' ? 'Image'
    : kind === 'video' ? 'Video'
      : kind === 'audio' ? 'Audio'
        : kind === 'pdf' ? 'PDF document'
          : kind === 'text' ? 'Text document' : 'Document'
}

function attachmentKindIcon(kind: AttachmentPreviewKind) {
  return kind === 'image' ? 'image'
    : kind === 'video' ? 'video'
      : kind === 'audio' ? 'file-audio'
        : kind === 'pdf' ? 'file-text'
          : kind === 'text' ? 'file-text' : 'file'
}

function ChatAttachmentMediaGallery({ attachments }: { attachments: ChatAttachment[] }) {
  const app = useApp()
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [failed, setFailed] = useState<string[]>([])
  const [activeIndex, setActiveIndex] = useState<number | null>(null)
  const viewerPanelRef = useRef<HTMLElement | null>(null)
  const current = activeIndex === null ? null : attachments[activeIndex]
  const currentUrl = current ? urls[current.path] || '' : ''
  const currentKind = current ? attachmentPreviewKind(current) : null

  useEffect(() => {
    let alive = true
    const getUrl = app.backend?.getChatFileUrl
    if (!getUrl) {
      setFailed(attachments.map(item => item.path))
      return () => { alive = false }
    }
    void Promise.all(attachments.map(async item => {
      try {
        const url = await getUrl(item.path)
        return { path: item.path, url }
      } catch {
        return { path: item.path, url: '' }
      }
    })).then(items => {
      if (!alive) return
      setUrls(Object.fromEntries(items.filter(item => item.url).map(item => [item.path, item.url])))
      setFailed(items.filter(item => !item.url).map(item => item.path))
    })
    return () => { alive = false }
  }, [app.backend, attachments])

  useEffect(() => {
    if (activeIndex === null) return
    const oldBody = document.body.style.overflow
    const oldRoot = document.documentElement.style.overflow
    document.body.style.overflow = 'hidden'
    document.documentElement.style.overflow = 'hidden'
    const focus = window.requestAnimationFrame(() => viewerPanelRef.current?.focus())
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setActiveIndex(null)
      }
      if (attachments.length > 1 && event.key === 'ArrowRight') {
        event.preventDefault()
        setActiveIndex(value => value === null ? null : (value + 1) % attachments.length)
      }
      if (attachments.length > 1 && event.key === 'ArrowLeft') {
        event.preventDefault()
        setActiveIndex(value => value === null ? null : (value - 1 + attachments.length) % attachments.length)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.cancelAnimationFrame(focus)
      document.body.style.overflow = oldBody
      document.documentElement.style.overflow = oldRoot
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [activeIndex, attachments])

  const previous = () => setActiveIndex(value => value === null ? null : (value - 1 + attachments.length) % attachments.length)
  const next = () => setActiveIndex(value => value === null ? null : (value + 1) % attachments.length)

  return <>
    <div className="chat-media-gallery" aria-label="Attachments">
      {attachments.map((item, index) => {
        const url = urls[item.path]
        const kind = attachmentPreviewKind(item)
        if (url && kind === 'audio' && item.kind === 'voice') {
          return <div key={item.path} className="chat-media-gallery__voice"><VoiceAudioPlayer src={url} label="Voice note" compact /></div>
        }
        return <button key={item.path} type="button" className={'chat-media-gallery__tile is-' + kind} onClick={() => setActiveIndex(index)} disabled={!url} aria-label={'Open ' + item.name}>
          {url && kind === 'image'
            ? <img src={url} alt={item.name} loading="lazy" />
            : url && kind === 'video'
              ? <><video src={url} muted preload="metadata" /><span className="chat-media-gallery__video"><Icon name="play" size={16} /></span></>
              : <span className="chat-media-gallery__file">
                  <Icon name={attachmentKindIcon(kind)} size={28} />
                  <strong>{kind === 'audio' && item.kind === 'voice' ? 'Voice note' : attachmentKindLabel(kind)}</strong>
                  <small>{url ? formatBytes(item.size) : failed.includes(item.path) ? 'Preview unavailable' : 'Loading attachment…'}</small>
                </span>}
          <span className="chat-media-gallery__filename">{item.caption || item.name}</span>
        </button>
      })}
    </div>
    {activeIndex !== null && current && typeof document !== 'undefined' && createPortal(
      <div className="ql-evidence-viewer ql-media-gallery-viewer" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setActiveIndex(null) }}>
        <section ref={viewerPanelRef} className="ql-evidence-viewer__panel" role="dialog" aria-modal="true" aria-label={'Attachment preview: ' + current.name} tabIndex={-1}>
          <header className="ql-evidence-viewer__header">
            <div className="ql-evidence-viewer__title"><span className="ql-evidence-preview__type">{currentKind ? attachmentKindLabel(currentKind) : 'Attachment'}</span><strong>{current.name}</strong><small>{formatBytes(current.size)}{current.mimeType ? ' · ' + current.mimeType : ''}</small></div>
            <div className="chat-media-viewer__head-actions">
              <span>{activeIndex + 1} / {attachments.length}</span>
              <button type="button" className="ql-evidence-viewer__close" onClick={() => setActiveIndex(null)} aria-label="Close attachment preview">×</button>
            </div>
          </header>
          <div className="ql-evidence-viewer__body chat-media-viewer__body">
            {attachments.length > 1 && <button type="button" className="chat-media-viewer__nav is-prev" onClick={previous} aria-label="Previous attachment"><Icon name="chevron-left" size={24} /></button>}
            {!currentUrl
              ? <p className="chat-media-muted">{failed.includes(current.path) ? 'This private attachment is unavailable. Check your community access or try again.' : 'Preparing a secure preview…'}</p>
              : currentKind === 'image'
                ? <img className="ql-evidence-viewer__image" src={currentUrl} alt={current.name} />
                : currentKind === 'video'
                  ? <video className="ql-evidence-viewer__media" src={currentUrl} controls autoPlay playsInline />
                  : currentKind === 'audio'
                    ? <div className="chat-media-viewer__audio"><Icon name="file-audio" size={34} /><strong>{current.kind === 'voice' ? 'Voice note' : current.name}</strong>{current.caption && <p>{current.caption}</p>}<VoiceAudioPlayer src={currentUrl} label={current.kind === 'voice' ? 'Voice note' : current.name} /></div>
                    : currentKind === 'pdf' || currentKind === 'text'
                      ? <iframe className={'ql-evidence-viewer__frame' + (currentKind === 'pdf' ? ' ql-evidence-viewer__frame--pdf' : '')} src={currentKind === 'pdf' ? currentUrl + '#view=FitH' : currentUrl} title={'Document preview: ' + current.name} />
                      : <div className="chat-media-viewer__document">
                          <Icon name="file-text" size={42} />
                          <strong>{current.name}</strong>
                          <span>{current.mimeType || 'Document'} · {formatBytes(current.size)}</span>
                          <p>This document format is best opened or downloaded in its original app. Your attachment is still stored securely in this community.</p>
                          <a className="btn p" href={currentUrl} target="_blank" rel="noreferrer" download={current.name}><Icon name="download" size={14} />Download document</a>
                        </div>}
            {attachments.length > 1 && <button type="button" className="chat-media-viewer__nav is-next" onClick={next} aria-label="Next attachment"><Icon name="chevron-right" size={24} /></button>}
          </div>
          <footer className="ql-evidence-viewer__footer">
            <span>{current.caption || (attachments.length > 1 ? 'Use the arrows or your keyboard to browse all attachments.' : current.mimeType || 'Attachment')}</span>
            {currentUrl && <a className="btn" href={currentUrl} target="_blank" rel="noreferrer" download={current.name}><Icon name="download" size={14} />Download</a>}
          </footer>
        </section>
      </div>,
      document.body,
    )}
  </>
}

export function ChatAttachmentList({ attachments }: { attachments?: ChatAttachment[] }) {
  if (!attachments?.length) return null
  return <div className="chat-media-attachments">
    <ChatAttachmentMediaGallery attachments={attachments} />
  </div>
}
