import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const source = path => readFile(new URL('../' + path, import.meta.url), 'utf8')

test('Community Projects retains the shared Work theme instead of a page-wide white override', async () => {
  const screen = await source('src/screens/Projects.tsx')
  assert.match(screen, /styles\/standalone-workspaces\.css/)
  assert.doesNotMatch(screen, /projects-light-theme\.css/)
  assert.doesNotMatch(screen, /className="projects-page"/)
})

test('My Projects summary is white and legible while project cards keep their own styling', async () => {
  const [work, list, styles] = await Promise.all([
    source('src/screens/Work.tsx'),
    source('src/screens/StandaloneWorkspaces.tsx'),
    source('src/styles/my-projects-cards.css'),
  ])
  assert.match(work, /my-projects-cards\.css/)
  assert.match(list, /className="sw-list-heading"[^]*YOUR PROJECTS/)
  assert.match(list, /invitedCount\} invitation[^]*waiting/)
  assert.match(styles, /\.sw-list-heading h3[^]*color:#FFFFFF!important/)
  assert.match(styles, /\.sw-list-heading \.sw-count[^]*color:#FFFFFF!important/)
  assert.match(styles, /\.sw-project-card[^]*background:linear-gradient\(145deg,#FFFFFF,#FBF7F1\)!important/)
  assert.match(styles, /\.sw-project-card :is\(h3,h4,strong,b\)[^]*color:#171310!important/)
})

test('Community milestone outcomes use ivory surfaces, black writeups and orange timeline icons', async () => {
  const styles = await source('src/styles/workspace-ivory-contract.css')
  assert.match(styles, /background:linear-gradient\(145deg,#FFFCF6 0%,#F1E8DB 100%)!important/)
  assert.match(styles, /color:#080807!important/)
  assert.match(styles, /color:#A94723!important/)
  assert.match(styles, /\.ql-status-chip\.status-in_progress[\s\S]*?background:#F8DDCA!important/)
  assert.match(styles, /\.ql-milestone-marker>span[\s\S]*?background:linear-gradient/)
})

  const [styles, shared] = await Promise.all([
    source('src/styles/precision-contrast-polish.css'),
    source('src/styles/sitewide-contrast-contract.css'),
  ])
  const finalRule = styles.slice(styles.lastIndexOf('/* Final milestone contrast contract'))
  const sharedRule = shared.slice(shared.lastIndexOf('/* Final dark-canvas milestone contract'))
  assert.match(finalRule, /color:#FFFFFF!important/)
  assert.match(finalRule, /color:#E9E2D9!important/)
  assert.match(finalRule, /color:#F3A06E!important/)
  assert.match(sharedRule, /color:#FFFFFF!important/)
  assert.match(sharedRule, /color:#F3A06E!important/)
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
