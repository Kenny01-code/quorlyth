import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const source = path => readFile(new URL('../' + path, import.meta.url), 'utf8')

test('Projects page is deliberately light with dark copy and Quorlyth orange accents', async () => {
  const [screen, styles] = await Promise.all([
    source('src/screens/Projects.tsx'),
    source('src/styles/projects-light-theme.css'),
  ])
  assert.match(screen, /className="projects-page"/)
  assert.match(screen, /projects-light-theme\.css/)
  assert.match(styles, /background:#FFFEFC!important/)
  assert.match(styles, /color:#211A17!important/)
  assert.match(styles, /color:#C2410C!important/)
  assert.match(styles, /prefers-reduced-motion:reduce/)
})

test('milestone final contract uses dark writing on its light card and legible orange icons', async () => {
  const styles = await source('src/styles/precision-contrast-polish.css')
  const finalRule = styles.slice(styles.lastIndexOf('/* Final milestone contrast contract'))
  assert.match(finalRule, /color:#191512!important/)
  assert.match(finalRule, /color:#A94723!important/)
  assert.doesNotMatch(finalRule, /color:#F0EAD9!important/)
  assert.match(finalRule, /\.ql-workspace-evidence-notice/)
  assert.match(finalRule, /\.ql-milestone-actions/)
})

test('QuorlythBot plus opens real attachments and message types preserve metadata', async () => {
  const [bot, types, backend, styles] = await Promise.all([
    source('src/bot/QuorlythBot.tsx'),
    source('src/lib/types.ts'),
    source('src/backend.ts'),
    source('src/styles/bot-premium-chat.css'),
  ])
  assert.match(bot, /aria-label="Add attachments"[^]*attachmentPicker\.current\?\.click\(\)/)
  assert.match(bot, /type="file" multiple accept="image\/\*,video\/\*[^"]*\.pdf/)
  assert.match(bot, /chatBackend\.uploadChatFile\(messageChatId!, file\)/)
  assert.match(bot, /ChatMessageAttachments attachments=\{m\.attachments\}/)
  assert.match(types, /interface ChatMsg[^\n]*attachments\?: ChatAttachment\[\]/)
  assert.match(backend, /async uploadChatFile\(contextId, file\)/)
  assert.match(backend, /async getChatFileUrl\(path\)/)
  assert.match(styles, /qbot-chat-attachment__preview/)
  assert.match(styles, /qbot-chat-attachment__video/)
})

test('QuorlythBot keeps voice and mic icons distinct and removes the extra transcript layer', async () => {
  const [bot, styles] = await Promise.all([
    source('src/bot/QuorlythBot.tsx'),
    source('src/styles/bot-premium-chat.css'),
  ])
  assert.match(bot, /qbot-compose-live[^]*<Icon name="voice" size=\{16\} \/>/)
  assert.doesNotMatch(bot, /qbot-compose-live[^]*?<Icon name=\{live \? 'mic' : 'voice'\}/)
  assert.match(bot, /qbot-compose-mic[^]*?<Icon name="mic" size=\{16\} \/>/)
  assert.doesNotMatch(bot, /className="qbot-activity-feed"/)
  assert.match(styles, /qbot-conversation\.qbot-chat-surface > \.ast-log[^]*background:transparent!important/)
  assert.match(styles, /qbot-assistant-byline[^]*display:inline-flex!important/)
  assert.match(styles, /\.bh \.bha > \.bib:last-child \{margin-left:10px!important\}/)
})

test('community explorer keeps its three animated companions while individual covers stay character-free', async () => {
  const [screen, styles, character] = await Promise.all([
    source('src/screens/Communities.tsx'),
    source('src/styles/community-companions.css'),
    source('public/creator-companion-03.svg'),
  ])
  assert.equal((screen.match(/creator-companion-03\.svg/g) || []).length, 1)
  assert.doesNotMatch(screen, /ccv-space-cover__companions/)
  assert.match(screen, /community-explorer__crew/)
  assert.match(styles, /img:nth-child\(3\)/)
  assert.match(styles, /prefers-reduced-motion: reduce/)
  assert.match(character, /^<svg[\s\S]*<\/svg>$/)
})

test('shared sitewide contrast contract is loaded after the existing style system', async () => {
  const [main, styles] = await Promise.all([
    source('src/main.tsx'),
    source('src/styles/sitewide-contrast-contract.css'),
  ])
  assert.match(main, /mobile-experience\.css'\s*\nimport '\.\/styles\/sitewide-contrast-contract\.css'/)
  assert.match(styles, /\.sw-task-execution/)
  assert.match(styles, /\.ql-milestone-card__body/)
  assert.match(styles, /:focus-visible/)
})
