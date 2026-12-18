import '../styles/qbot-composer-experience.css'
import { type ChangeEvent, type CSSProperties, type DragEvent, type KeyboardEvent, useEffect, useRef, useState } from 'react'
import { BotIcon as Icon } from './BotIcon'

type ComposerPanel = 'attachments' | 'voice' | null
type VoiceFile = File & { __qbotVoiceDurationMs?: number }

const MAX_FILES = 8
const MAX_FILE_BYTES = 25 * 1024 * 1024
const ACCEPTED_EXTENSIONS = new Set([
  'avif', 'gif', 'jpg', 'jpeg', 'png', 'webp',
  'mp4', 'mov', 'webm',
  'm4a', 'mp3', 'wav', 'aac', 'ogg', 'flac',
  'pdf', 'doc', 'docx', 'odt', 'rtf', 'txt', 'md', 'csv',
  'xls', 'xlsx', 'ods', 'ppt', 'pptx', 'odp',
])

type Props = {
  value: string
  onChange: (value: string) => void
  files: File[]
  onFilesChange: (files: File[]) => void
  placeholder: string
  disabled?: boolean
  busy?: boolean
  uploading?: boolean
  voiceTypingActive?: boolean
  liveActive?: boolean
  onVoiceTyping: () => void
  onStartLive: () => void
  onStopLive: () => void
  onSend: () => void
  onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void
  onError: (message: string) => void
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + ' KB'
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
}

function formatTime(milliseconds: number): string {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000))
  return String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0')
}

function fileKey(file: File, index: number): string {
  return file.name + ':' + file.size + ':' + file.lastModified + ':' + index
}

export function QuorlythBotComposer({
  value,
  onChange,
  files,
  onFilesChange,
  placeholder,
  disabled = false,
  busy = false,
  uploading = false,
  voiceTypingActive = false,
  liveActive = false,
  onVoiceTyping,
  onStartLive,
  onStopLive,
  onSend,
  onKeyDown,
  onError,
}: Props) {
  const [panel, setPanel] = useState<ComposerPanel>(null)
  const [dragActive, setDragActive] = useState(false)
  const [recording, setRecording] = useState(false)
  const [paused, setPaused] = useState(false)
  const [elapsedMs, setElapsedMs] = useState(0)
  const [previews, setPreviews] = useState<Record<string, string>>({})
  const rootRef = useRef<HTMLDivElement>(null)
  const photoInput = useRef<HTMLInputElement>(null)
  const audioInput = useRef<HTMLInputElement>(null)
  const documentInput = useRef<HTMLInputElement>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const startedAtRef = useRef(0)
  const pausedTotalRef = useRef(0)
  const pauseStartedAtRef = useRef(0)
  const elapsedRef = useRef(0)
  const discardRecordingRef = useRef(false)

  useEffect(() => {
    const next: Record<string, string> = {}
    const objectUrls: string[] = []
    files.forEach((file, index) => {
      if (!file.type.startsWith('image/') && !file.type.startsWith('video/') && !file.type.startsWith('audio/')) return
      const url = URL.createObjectURL(file)
      next[fileKey(file, index)] = url
      objectUrls.push(url)
    })
    setPreviews(next)
    return () => objectUrls.forEach(url => URL.revokeObjectURL(url))
  }, [files])

  useEffect(() => {
    if (!recording || paused) return
    const timer = window.setInterval(() => {
      const elapsed = Date.now() - startedAtRef.current - pausedTotalRef.current
      elapsedRef.current = Math.max(0, elapsed)
      setElapsedMs(elapsedRef.current)
    }, 120)
    return () => window.clearInterval(timer)
  }, [recording, paused])

  useEffect(() => {
    if (!panel) return
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setPanel(null)
    }
    const onEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setPanel(null)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onEscape)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onEscape)
    }
  }, [panel])

  useEffect(() => () => {
    try {
      discardRecordingRef.current = true
      const recorder = recorderRef.current
      if (recorder && recorder.state !== 'inactive') recorder.stop()
    } catch {}
    streamRef.current?.getTracks().forEach(track => track.stop())
  }, [])

  function validateAndAdd(selected: File[]) {
    if (!selected.length) return
    if (files.length + selected.length > MAX_FILES) {
      onError('You can attach up to 8 files to one message.')
      return
    }
    for (const file of selected) {
      const extension = file.name.split('.').pop()?.toLowerCase() || ''
      if (!ACCEPTED_EXTENSIONS.has(extension)) {
        onError(file.name + ' is not a supported file type.')
        return
      }
      if (file.size <= 0) {
        onError(file.name + ' is empty.')
        return
      }
      if (file.size > MAX_FILE_BYTES) {
        onError(file.name + ' is larger than the 25 MB per-file limit.')
        return
      }
    }
    onFilesChange([...files, ...selected])
    setPanel(null)
  }

  function chooseFiles(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.currentTarget.files || [])
    event.currentTarget.value = ''
    validateAndAdd(selected)
  }

  function hasFilePayload(event: DragEvent<HTMLDivElement>): boolean {
    return Array.from(event.dataTransfer.types || []).includes('Files')
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    if (disabled || !hasFilePayload(event)) return
    event.preventDefault()
    setDragActive(false)
    validateAndAdd(Array.from(event.dataTransfer.files || []))
  }

  async function startVoiceRecording() {
    if (disabled || recording) return
    if (files.length >= MAX_FILES) {
      onError('You can attach up to 8 files to one message. Remove a file before recording a voice note.')
      return
    }
    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      onError('Voice recording is not supported in this browser. You can still use Voice typing or attach an audio file.')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mimeType = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find(type => {
        try { return MediaRecorder.isTypeSupported(type) } catch { return false }
      })
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
      streamRef.current = stream
      recorderRef.current = recorder
      chunksRef.current = []
      discardRecordingRef.current = false
      startedAtRef.current = Date.now()
      pausedTotalRef.current = 0
      pauseStartedAtRef.current = 0
      elapsedRef.current = 0
      setElapsedMs(0)
      recorder.ondataavailable = event => {
        if (event.data.size > 0) chunksRef.current.push(event.data)
      }
      recorder.onerror = () => {
        discardRecordingRef.current = true
        onError('The voice recording could not continue. Check microphone permission and try again.')
        try { if (recorder.state !== 'inactive') recorder.stop() } catch {}
      }
      recorder.onstop = () => {
        stream.getTracks().forEach(track => track.stop())
        streamRef.current = null
        recorderRef.current = null
        if (!discardRecordingRef.current) {
          const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' })
          if (blob.size > MAX_FILE_BYTES) {
            onError('That voice recording is larger than the 25 MB attachment limit. Please record a shorter note.')
          } else if (blob.size > 0) {
            const durationMs = Math.max(500, elapsedRef.current || (Date.now() - startedAtRef.current - pausedTotalRef.current))
            const extension = blob.type.includes('mp4') ? 'm4a' : blob.type.includes('ogg') ? 'ogg' : 'webm'
            const voiceFile = new File([blob], 'quorlyth-voice-note-' + Date.now() + '.' + extension, {
              type: blob.type || 'audio/webm',
              lastModified: Date.now(),
            }) as VoiceFile
            Object.defineProperty(voiceFile, '__qbotVoiceDurationMs', { value: durationMs, configurable: true })
            onFilesChange([...files, voiceFile])
          }
        }
        chunksRef.current = []
        setRecording(false)
        setPaused(false)
        setPanel(null)
      }
      recorder.start(250)
      setRecording(true)
      setPaused(false)
      setPanel('voice')
    } catch (error) {
      const message = error instanceof Error && /notallowed|permission/i.test(error.name + ' ' + error.message)
        ? 'Microphone permission was denied. Allow microphone access in your browser settings.'
        : 'Could not start voice recording. Check your microphone and try again.'
      onError(message)
      streamRef.current?.getTracks().forEach(track => track.stop())
      streamRef.current = null
      recorderRef.current = null
    }
  }

  function pauseVoiceRecording() {
    const recorder = recorderRef.current
    if (!recorder || recorder.state !== 'recording') return
    try {
      const now = Date.now()
      elapsedRef.current = Math.max(0, now - startedAtRef.current - pausedTotalRef.current)
      setElapsedMs(elapsedRef.current)
      recorder.pause()
      pauseStartedAtRef.current = now
      setPaused(true)
    } catch {
      onError('The voice recording could not be paused.')
    }
  }

  function resumeVoiceRecording() {
    const recorder = recorderRef.current
    if (!recorder || recorder.state !== 'paused') return
    try {
      if (pauseStartedAtRef.current) pausedTotalRef.current += Date.now() - pauseStartedAtRef.current
      pauseStartedAtRef.current = 0
      recorder.resume()
      setPaused(false)
    } catch {
      onError('The voice recording could not be resumed.')
    }
  }

  function finishVoiceRecording() {
    const recorder = recorderRef.current
    if (!recorder || recorder.state === 'inactive') return
    elapsedRef.current = paused
      ? elapsedRef.current
      : Math.max(0, Date.now() - startedAtRef.current - pausedTotalRef.current)
    setElapsedMs(elapsedRef.current)
    try {
      recorder.stop()
    } catch {
      onError('The voice recording could not be saved. Please try again.')
    }
  }

  function discardVoiceRecording() {
    discardRecordingRef.current = true
    const recorder = recorderRef.current
    if (recorder && recorder.state !== 'inactive') {
      try { recorder.stop() } catch {}
    }
    streamRef.current?.getTracks().forEach(track => track.stop())
    streamRef.current = null
    recorderRef.current = null
    chunksRef.current = []
    setRecording(false)
    setPaused(false)
    setElapsedMs(0)
    setPanel(null)
  }

  function togglePanel(next: Exclude<ComposerPanel, null>) {
    if (disabled || busy || uploading || recording) return
    setPanel(current => current === next ? null : next)
  }

  const canSend = !disabled && !busy && !uploading && (value.trim().length > 0 || files.length > 0)

  return (
    <div
      ref={rootRef}
      className={'qbot-composer-experience' + (dragActive ? ' is-drop-active' : '') + (recording ? ' is-recording' : '')}
      onDragEnter={event => {
        if (disabled || !hasFilePayload(event)) return
        event.preventDefault()
        setDragActive(true)
      }}
      onDragOver={event => {
        if (disabled || !hasFilePayload(event)) return
        event.preventDefault()
        event.dataTransfer.dropEffect = 'copy'
      }}
      onDragLeave={event => {
        if (event.currentTarget.contains(event.relatedTarget as Node)) return
        setDragActive(false)
      }}
      onDrop={handleDrop}
    >
      {(panel === 'attachments' || panel === 'voice') && (
        <div className={'qbot-composer-dock ' + (panel === 'voice' ? 'is-voice' : 'is-attachments')} role="dialog" aria-label={panel === 'voice' ? 'Voice studio' : 'Attachment studio'}>
          {panel === 'attachments' ? (
            <>
              <div className="qbot-composer-dock__head">
                <div>
                  <span className="qbot-composer-eyebrow">ATTACHMENT STUDIO</span>
                  <strong>Bring more context into the chat</strong>
                  <small>Choose a type, or drop files anywhere in this composer.</small>
                </div>
                <button type="button" className="qbot-composer-close" aria-label="Close attachment studio" onClick={() => setPanel(null)}><Icon name="x" size={16} /></button>
              </div>
              <div className="qbot-composer-action-grid">
                <button type="button" className="qbot-composer-action" onClick={() => photoInput.current?.click()}>
                  <span className="qbot-composer-action__icon"><Icon name="camera" size={20} /></span>
                  <span className="qbot-composer-action__copy"><b>Photos & video</b><small>Images, clips, camera roll</small></span>
                  <Icon name="arrow-up-right" size={14} />
                </button>
                <button type="button" className="qbot-composer-action" onClick={() => audioInput.current?.click()}>
                  <span className="qbot-composer-action__icon"><Icon name="volume" size={20} /></span>
                  <span className="qbot-composer-action__copy"><b>Audio files</b><small>MP3, WAV, M4A, and more</small></span>
                  <Icon name="arrow-up-right" size={14} />
                </button>
                <button type="button" className="qbot-composer-action" onClick={() => documentInput.current?.click()}>
                  <span className="qbot-composer-action__icon"><Icon name="folder" size={20} /></span>
                  <span className="qbot-composer-action__copy"><b>Files & documents</b><small>PDF, DOCX, CSV, and more</small></span>
                  <Icon name="arrow-up-right" size={14} />
                </button>
                <button type="button" className="qbot-composer-action is-accent" onClick={() => setPanel('voice')}>
                  <span className="qbot-composer-action__icon"><Icon name="mic" size={20} /></span>
                  <span className="qbot-composer-action__copy"><b>Voice message</b><small>Record, pause, review, attach</small></span>
                  <Icon name="arrow-up-right" size={14} />
                </button>
              </div>
              <div className="qbot-composer-dock__foot"><span>UP TO 8 FILES</span><span>25 MB EACH</span><span>PRIVATE UPLOAD</span></div>
            </>
          ) : (
            <>
              <div className="qbot-composer-dock__head">
                <div>
                  <span className="qbot-composer-eyebrow">VOICE STUDIO</span>
                  <strong>{recording ? 'Your voice, captured clearly.' : 'Speak in your own way.'}</strong>
                  <small>{recording ? 'Pause when you need to, then attach the recording.' : 'Record an audio message or dictate directly into the message field.'}</small>
                </div>
                {!recording && <button type="button" className="qbot-composer-close" aria-label="Close voice studio" onClick={() => setPanel(null)}><Icon name="x" size={16} /></button>}
              </div>
              {recording ? (
                <div className="qbot-composer-recorder">
                  <div className="qbot-composer-recorder__status">
                    <span className="qbot-composer-record-dot" />
                    <span>{paused ? 'PAUSED' : 'RECORDING'}</span>
                    <time>{formatTime(elapsedMs)}</time>
                  </div>
                  <div className={'qbot-composer-waveform' + (paused ? ' is-paused' : '')} aria-label="Audio recording waveform" role="img">
                    {Array.from({ length: 42 }, (_, index) => <i key={index} style={{ animationDelay: ((index % 9) * -0.095) + 's', '--wave-index': index } as CSSProperties} />)}
                  </div>
                  <div className="qbot-composer-recorder__actions">
                    <button type="button" className="qbot-composer-text-action" onClick={paused ? resumeVoiceRecording : pauseVoiceRecording}>
                      <Icon name={paused ? 'play' : 'pause'} size={15} />{paused ? 'Resume' : 'Pause'}
                    </button>
                    <button type="button" className="qbot-composer-text-action is-muted" onClick={discardVoiceRecording}>
                      <Icon name="x" size={15} />Discard
                    </button>
                    <button type="button" className="qbot-composer-primary-action" onClick={finishVoiceRecording}>
                      <Icon name="check" size={16} />Finish & attach
                    </button>
                  </div>
                  <p className="qbot-composer-recorder__hint">Your recording stays here until you send the message.</p>
                </div>
              ) : (
                <div className="qbot-composer-voice-options">
                  <button type="button" className="qbot-composer-voice-option is-primary" onClick={() => { void startVoiceRecording() }}>
                    <span className="qbot-composer-voice-option__icon"><Icon name="mic" size={20} /></span>
                    <span><b>Record a voice message</b><small>Capture audio, preview it, then attach.</small></span>
                    <Icon name="arrow-up-right" size={15} />
                  </button>
                  <button type="button" className={'qbot-composer-voice-option' + (voiceTypingActive ? ' is-listening' : '')} onClick={() => { setPanel(null); onVoiceTyping() }}>
                    <span className="qbot-composer-voice-option__icon"><Icon name="voice" size={20} /></span>
                    <span><b>{voiceTypingActive ? 'Stop voice typing' : 'Voice typing'}</b><small>{voiceTypingActive ? 'Listening for your words…' : 'Speak and see your words appear as text.'}</small></span>
                    <Icon name="arrow-up-right" size={15} />
                  </button>
                  <p className="qbot-composer-voice-note">Voice typing uses your browser’s speech recognition. Review the text before sending.</p>
                </div>
              )}
            </>
          )}
        </div>
      )}

      <input ref={photoInput} className="qbot-composer-file-input" type="file" multiple accept="image/*,video/*" aria-label="Choose photos and video" onChange={chooseFiles} />
      <input ref={audioInput} className="qbot-composer-file-input" type="file" multiple accept="audio/*,.m4a,.mp3,.wav,.aac,.ogg,.flac" aria-label="Choose audio files" onChange={chooseFiles} />
      <input ref={documentInput} className="qbot-composer-file-input" type="file" multiple accept=".pdf,.doc,.docx,.odt,.rtf,.txt,.md,.csv,.xls,.xlsx,.ods,.ppt,.pptx,.odp" aria-label="Choose files and documents" onChange={chooseFiles} />

      {files.length > 0 && (
        <div className="qbot-composer-staged" aria-label="Attachments ready to send">
          <div className="qbot-composer-staged__head">
            <span>READY TO SEND</span>
            <span>{files.length} / {MAX_FILES} FILES</span>
          </div>
          <div className="qbot-composer-staged__grid">
            {files.map((file, index) => {
              const url = previews[fileKey(file, index)]
              const voiceDuration = (file as VoiceFile).__qbotVoiceDurationMs
              const isVoice = typeof voiceDuration === 'number'
              const kind = file.type.startsWith('image/') ? 'image' : file.type.startsWith('video/') ? 'video' : file.type.startsWith('audio/') ? 'audio' : 'document'
              return (
                <div className={'qbot-composer-file-card is-' + kind + (isVoice ? ' is-voice' : '')} key={fileKey(file, index)}>
                  <div className="qbot-composer-file-card__preview">
                    {kind === 'image' && url ? <img src={url} alt={file.name} /> :
                      kind === 'video' && url ? <video src={url} muted playsInline preload="metadata" /> :
                      <span className="qbot-composer-file-card__glyph"><Icon name={kind === 'audio' ? 'volume' : kind === 'document' ? 'folder' : 'video'} size={20} /></span>}
                    {kind === 'video' && <span className="qbot-composer-file-card__video-play"><Icon name="voice" size={13} /></span>}
                  </div>
                  <div className="qbot-composer-file-card__meta">
                    <b title={file.name}>{file.name}</b>
                    <small>{isVoice ? 'VOICE NOTE · ' + formatTime(voiceDuration) : kind.toUpperCase() + ' · ' + formatSize(file.size)}</small>
                    {kind === 'audio' && url && <audio controls preload="metadata" src={url} aria-label={'Preview ' + file.name} />}
                  </div>
                  <button type="button" className="qbot-composer-file-card__remove" aria-label={'Remove ' + file.name} disabled={uploading || disabled} onClick={() => onFilesChange(files.filter((_, fileIndex) => fileIndex !== index))}>
                    <Icon name="x" size={14} />
                  </button>
                </div>
              )
            })}
          </div>
        </div>
      )}

      <div className="qbot-composer-editor">
        <button type="button" className="qbot-composer-round-action qbot-composer-add" aria-label="Open attachment studio" title="Add photos, video, audio or files" disabled={disabled || busy || uploading} onClick={() => togglePanel('attachments')}>
          <Icon name="plus" size={19} />
        </button>
        <textarea
          rows={1}
          value={value}
          placeholder={placeholder}
          aria-label="Message QuorlythBot"
          disabled={disabled || uploading}
          onChange={event => onChange(event.target.value)}
          onKeyDown={onKeyDown}
        />
        <div className="qbot-composer-editor__actions">
          <button type="button" className={'qbot-composer-round-action qbot-composer-voice' + ((panel === 'voice' || recording || voiceTypingActive) ? ' is-active' : '')} aria-label="Open voice studio" title="Voice message or voice typing" disabled={disabled || busy || uploading} onClick={() => togglePanel('voice')}>
            <Icon name="mic" size={18} />
          </button>
          <button type="button" className={'qbot-composer-live' + (liveActive ? ' is-active' : '')} aria-label={liveActive ? 'End Live Talk' : 'Start Live Talk'} title={liveActive ? 'End Live Talk' : 'Start Live Talk'} disabled={disabled || uploading} onClick={liveActive ? onStopLive : onStartLive}>
            <span className="qbot-composer-live__wave" aria-hidden="true"><i /><i /><i /><i /><i /></span>
            <span>{liveActive ? 'End session' : 'Live Talk'}</span>
          </button>
          <button type="button" className="qbot-composer-send" aria-label="Send message" title={busy ? 'QuorlythBot is responding' : 'Send message'} disabled={!canSend} onClick={onSend}>
            {uploading ? <span className="qbot-composer-send__spinner" /> : <Icon name="arrow-up" size={18} />}
          </button>
        </div>
      </div>

      <div className="qbot-composer-footer">
        <span>{uploading ? 'Uploading your files securely…' : voiceTypingActive ? 'VOICE TYPING ACTIVE · SPEAK NATURALLY' : recording ? 'RECORDING VOICE MESSAGE' : 'ENTER TO SEND  ·  SHIFT + ENTER FOR A NEW LINE'}</span>
        <span>{files.length > 0 ? files.length + ' attachment' + (files.length === 1 ? '' : 's') : 'PRIVATE BY DESIGN'}</span>
      </div>

      {dragActive && <div className="qbot-composer-drop-overlay"><span className="qbot-composer-drop-icon"><Icon name="plus" size={22} /></span><b>Drop to attach</b><small>Images, video, audio and documents</small></div>}
    </div>
  )
}
