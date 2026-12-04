import '../styles/chat-media.css'
import { ChangeEvent, useEffect, useRef, useState } from 'react'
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

function formatBytes(size: number) {
  if (size < 1024) return size + ' B'
  if (size < 1024 * 1024) return Math.round(size / 1024) + ' KB'
  return (size / (1024 * 1024)).toFixed(1) + ' MB'
}
function formatDuration(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
}

export function ChatMediaComposer({ files, onFilesChange, voiceNote, onVoiceNoteChange, captions, onCaptionsChange, disabled = false }: {
  files: File[]
  onFilesChange: (files: File[]) => void
  voiceNote: VoiceNoteDraft | null
  onVoiceNoteChange: (note: VoiceNoteDraft | null) => void
  captions?: string[]
  onCaptionsChange?: (captions: string[]) => void
  disabled?: boolean
}) {
  const [recording, setRecording] = useState(false)
  const [localCaptions, setLocalCaptions] = useState<string[]>([])
  const attachmentCaptions = captions ?? localCaptions
  const updateCaptions = onCaptionsChange ?? setLocalCaptions
  const [elapsedMs, setElapsedMs] = useState(0)
  const [issue, setIssue] = useState('')
  const recorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const startedAtRef = useRef(0)
  const fileInput = useRef<HTMLInputElement>(null)
  const menuRoot = useRef<HTMLDivElement>(null)
  const [menuOpen, setMenuOpen] = useState(false)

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
    if (!recording) return
    const timer = window.setInterval(() => setElapsedMs(Date.now() - startedAtRef.current), 250)
    return () => window.clearInterval(timer)
  }, [recording])
  useEffect(() => () => {
    try {
      if (recorderRef.current?.state === 'recording') recorderRef.current.stop()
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
      recorder.ondataavailable = event => { if (event.data.size > 0) chunksRef.current.push(event.data) }
      recorder.onerror = () => setIssue('The voice note could not be recorded. Check microphone access and try again.')
      recorder.onstop = () => {
        const mimeType = recorder.mimeType || chunksRef.current[0]?.type || 'audio/webm'
        const blob = new Blob(chunksRef.current, { type: mimeType })
        const extension = mimeType.includes('mp4') ? 'm4a' : mimeType.includes('ogg') ? 'ogg' : 'webm'
        const durationMs = Math.max(500, Date.now() - startedAtRef.current)
        stream.getTracks().forEach(track => track.stop())
        streamRef.current = null
        recorderRef.current = null
        chunksRef.current = []
        setRecording(false)
        setElapsedMs(durationMs)
        if (blob.size > MAX_FILE_BYTES) {
          setIssue('This voice note is larger than 25 MB. Record a shorter note and try again.')
          return
        }
        if (files.length + 1 > MAX_FILES) {
          setIssue('Remove a file before adding a voice note. The limit is 8 items per message.')
          return
        }
        onVoiceNoteChange({ file: new File([blob], 'voice-note.' + extension, { type: mimeType }), durationMs })
      }
      recorder.start(250)
      setRecording(true)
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
      if (recorderRef.current?.state === 'recording') recorderRef.current.stop()
    } catch {
      setIssue('The recording could not be stopped cleanly. Please try again.')
      streamRef.current?.getTracks().forEach(track => track.stop())
      streamRef.current = null
      setRecording(false)
    }
  }

  const pendingCount = files.length + (voiceNote ? 1 : 0)
  const mediaLimitReached = pendingCount >= MAX_FILES

  return <div className="chat-media-composer">
    <div className="chat-media-actions">
      <div className="chat-media-menu-root" ref={menuRoot}>
        {recording
          ? <button type="button" className="chat-media-recording-state" disabled={disabled} onClick={stopRecording} aria-label="Stop voice recording">
              <span className="chat-recording-dot" /> <span>Recording · {formatDuration(elapsedMs)}</span> <span className="chat-media-stop">Stop</span>
            </button>
          : <button
              type="button"
              className="chat-media-symbol"
              disabled={disabled || mediaLimitReached}
              onClick={() => setMenuOpen(open => !open)}
              aria-label="Add an attachment or voice note"
              title="Add an attachment or voice note"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
            ><Icon name="paperclip" size={17} />{pendingCount > 0 && <span className="chat-media-symbol-count">{pendingCount}</span>}</button>}
        {menuOpen && !recording && <div className="chat-media-menu" role="menu" aria-label="Add to message">
          <button type="button" role="menuitem" disabled={disabled || mediaLimitReached} onClick={() => { setMenuOpen(false); fileInput.current?.click() }}>
            <Icon name="upload" size={15} /><span><b>Upload files</b><small>Images, documents, audio and more</small></span>
          </button>
          <button type="button" role="menuitem" disabled={disabled || mediaLimitReached} onClick={() => void startRecording()}>
            <Icon name="mic" size={15} /><span><b>Record voice note</b><small>Record directly from your microphone</small></span>
          </button>
        </div>}
      </div>
      <input ref={fileInput} className="chat-media-file-input" type="file" multiple accept={ACCEPTED} onChange={selectFiles} aria-label="Attach files" />
    </div>
    {(files.length > 0 || voiceNote) && <div className="chat-media-pending" aria-label="Attachments to send">
      {files.map((file, index) => <PendingFilePreview
        key={file.name + '-' + file.size + '-' + file.lastModified + '-' + index}
        file={file}
        caption={attachmentCaptions[index] || ''}
        disabled={disabled || recording}
        onCaptionChange={value => updateCaptions(attachmentCaptions.map((caption, itemIndex) => itemIndex === index ? value : caption))}
        onRemove={() => {
          onFilesChange(files.filter((_, itemIndex) => itemIndex !== index))
          updateCaptions(attachmentCaptions.filter((_, itemIndex) => itemIndex !== index))
        }}
      />)}
      {voiceNote && <VoicePreview note={voiceNote} disabled={disabled || recording} onRemove={() => onVoiceNoteChange(null)} />}
    </div>}
    {issue && <p className="chat-media-issue" role="alert">{issue}</p>}
  </div>
}

function PendingFilePreview({ file, caption, disabled, onCaptionChange, onRemove }: {
  file: File
  caption: string
  disabled: boolean
  onCaptionChange: (value: string) => void
  onRemove: () => void
}) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    const next = URL.createObjectURL(file)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [file])

  return <article className="chat-media-pending-item">
    <div className="chat-media-pending-item__top">
      <span className="chat-media-file-icon"><Icon name="file" size={15} /></span>
      <span className="chat-media-file-copy"><b title={file.name}>{file.name}</b><small>{formatBytes(file.size)} · {file.type || 'File'}</small></span>
      <button type="button" disabled={disabled} aria-label={'Remove ' + file.name} title="Remove attachment" onClick={onRemove}><Icon name="x" size={14} /></button>
    </div>
    {url && <EvidencePreview url={url} name={file.name} mimeType={file.type} compact />}
    <label className="chat-media-caption">
      <span>Caption <small>Optional context for your team</small></span>
      <textarea value={caption} onChange={event => onCaptionChange(event.target.value)} maxLength={600} rows={2} disabled={disabled} placeholder="Add a short note about this attachment…" />
    </label>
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
    <span className="chat-media-file-icon"><Icon name="mic" size={14} /></span><span className="chat-media-file-copy"><b>Voice note</b><small>{formatDuration(note.durationMs)} · {formatBytes(note.file.size)}</small></span>
    {url && <audio controls preload="metadata" src={url} aria-label="Preview voice note" />}
    <button type="button" disabled={disabled} aria-label="Remove voice note" onClick={onRemove}><Icon name="x" size={14} /></button>
  </div>
}

function ChatAttachmentItem({ attachment }: { attachment: ChatAttachment }) {
  const app = useApp()
  const [url, setUrl] = useState('')
  const [loading, setLoading] = useState(true)
  const [unavailable, setUnavailable] = useState(false)
  useEffect(() => {
    let active = true
    setUrl('')
    setUnavailable(false)
    setLoading(true)
    const getUrl = app.backend?.getChatFileUrl
    if (!getUrl) {
      setUnavailable(true)
      setLoading(false)
      return () => { active = false }
    }
    void getUrl(attachment.path).then(value => {
      if (active) setUrl(value)
    }).catch(() => {
      if (active) setUnavailable(true)
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => { active = false }
  }, [app.backend, attachment.path])

  if (attachment.kind === 'voice' || attachment.mimeType.startsWith('audio/')) {
    return <div className="chat-media-attachment is-audio">
      <span className="chat-media-file-icon"><Icon name="mic" size={15} /></span>
      <div className="chat-media-attachment-copy">
        <b>Voice note</b>
        <small>{attachment.durationMs ? formatDuration(attachment.durationMs) + ' · ' : ''}{formatBytes(attachment.size)}</small>
        {attachment.caption && <p className="chat-media-attachment-caption">{attachment.caption}</p>}
      </div>
      {url ? <audio controls preload="metadata" src={url} aria-label="Voice note" /> : <small className="chat-media-muted">{loading ? 'Loading audio…' : unavailable ? 'Audio unavailable' : ''}</small>}
    </div>
  }

  return <div className="chat-media-attachment">
    <span className="chat-media-file-icon"><Icon name={attachment.mimeType.startsWith('image/') ? 'image' : 'file'} size={15} /></span>
    <div className="chat-media-attachment-copy">
      <b title={attachment.name}>{attachment.name}</b>
      <small>{formatBytes(attachment.size)} · {attachment.mimeType || 'File'}</small>
      {attachment.caption && <p className="chat-media-attachment-caption">{attachment.caption}</p>}
    </div>
    {url
      ? <EvidencePreview url={url} name={attachment.name} mimeType={attachment.mimeType} compact />
      : <small className="chat-media-muted">{loading ? 'Preparing secure preview…' : unavailable ? 'File unavailable' : ''}</small>}
    {url && <a href={url} target="_blank" rel="noreferrer" download={attachment.name}>Download <Icon name="arrow-down" size={12} /></a>}
  </div>
}

function ChatAttachmentMediaGallery({ attachments }: { attachments: ChatAttachment[] }) {
  const app = useApp()
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [failed, setFailed] = useState<string[]>([])
  const [activeIndex, setActiveIndex] = useState<number | null>(null)
  const current = activeIndex === null ? null : attachments[activeIndex]
  const currentUrl = current ? urls[current.path] || '' : ''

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
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setActiveIndex(null)
      if (attachments.length > 1 && event.key === 'ArrowRight') setActiveIndex(value => value === null ? null : (value + 1) % attachments.length)
      if (attachments.length > 1 && event.key === 'ArrowLeft') setActiveIndex(value => value === null ? null : (value - 1 + attachments.length) % attachments.length)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = oldBody
      document.documentElement.style.overflow = oldRoot
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [activeIndex, attachments])

  const previous = () => setActiveIndex(value => value === null ? null : (value - 1 + attachments.length) % attachments.length)
  const next = () => setActiveIndex(value => value === null ? null : (value + 1) % attachments.length)

  return <>
    <div className="chat-media-gallery" aria-label="Attached media">
      {attachments.map((item, index) => {
        const url = urls[item.path]
        return <button key={item.path} type="button" className="chat-media-gallery__tile" onClick={() => setActiveIndex(index)} disabled={!url} aria-label={'Open ' + item.name}>
          {url
            ? item.mimeType.startsWith('video/')
              ? <><video src={url} muted preload="metadata" /><span className="chat-media-gallery__video"><Icon name="play" size={16} /></span></>
              : <img src={url} alt={item.name} loading="lazy" />
            : <span className="chat-media-gallery__loading">{failed.includes(item.path) ? 'Preview unavailable' : 'Loading media…'}</span>}
          <span className="chat-media-gallery__filename">{item.name}</span>
        </button>
      })}
    </div>
    {activeIndex !== null && current && typeof document !== 'undefined' && createPortal(
      <div className="ql-evidence-viewer ql-media-gallery-viewer" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setActiveIndex(null) }}>
        <section className="ql-evidence-viewer__panel" role="dialog" aria-modal="true" aria-label={'Media preview: ' + current.name} tabIndex={-1}>
          <header className="ql-evidence-viewer__header">
            <div className="ql-evidence-viewer__title"><span className="ql-evidence-preview__type">{current.mimeType.startsWith('video/') ? 'Video' : 'Image'}</span><strong>{current.name}</strong><small>{formatBytes(current.size)}</small></div>
            <div className="chat-media-viewer__head-actions">
              <span>{activeIndex + 1} / {attachments.length}</span>
              <button type="button" className="ql-evidence-viewer__close" onClick={() => setActiveIndex(null)} aria-label="Close media preview">×</button>
            </div>
          </header>
          <div className="ql-evidence-viewer__body chat-media-viewer__body">
            {attachments.length > 1 && <button type="button" className="chat-media-viewer__nav is-prev" onClick={previous} aria-label="Previous attachment"><Icon name="chevron-left" size={24} /></button>}
            {currentUrl ? current.mimeType.startsWith('video/')
              ? <video className="ql-evidence-viewer__media" src={currentUrl} controls autoPlay playsInline />
              : <img className="ql-evidence-viewer__image" src={currentUrl} alt={current.name} />
              : <p className="chat-media-muted">This media preview is unavailable. You can still try downloading the original file.</p>}
            {attachments.length > 1 && <button type="button" className="chat-media-viewer__nav is-next" onClick={next} aria-label="Next attachment"><Icon name="chevron-right" size={24} /></button>}
          </div>
          <footer className="ql-evidence-viewer__footer">
            <span>{attachments.length > 1 ? 'Use the arrows or your keyboard to browse attachments.' : current.mimeType}</span>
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
  const media = attachments.filter(item => item.mimeType.startsWith('image/') || item.mimeType.startsWith('video/'))
  const other = attachments.filter(item => !media.includes(item))
  return <div className="chat-media-attachments">
    {media.length > 0 && <ChatAttachmentMediaGallery attachments={media} />}
    {other.map((attachment, index) => <ChatAttachmentItem key={attachment.path + '-' + index} attachment={attachment} />)}
  </div>
}
