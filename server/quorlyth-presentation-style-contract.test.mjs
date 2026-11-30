import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const source = path => readFile(new URL('../' + path, import.meta.url), 'utf8')

test('QuorlythBot sidebar toggle sits beside Close at the far-right of the header', async () => {
  const [bot, styles] = await Promise.all([
    source('src/bot/QuorlythBot.tsx'),
    source('src/styles/bot-ivory-contract.css'),
  ])
  const headerStart = bot.indexOf('<header className="bh"')
  const header = bot.slice(headerStart, bot.indexOf('</header>', headerStart))
  const title = header.indexOf('className="bht"')
  const actions = header.indexOf('className="bha"')
  const menu = header.indexOf('sidebarToggleRef')
  const close = header.indexOf("aria-label={fullPage ? 'Return to Quorlyth' : 'Close'}")
  assert.ok(title >= 0 && actions > title && menu > actions && close > menu)
  assert.ok(styles.includes('justify-content:flex-end!important'))
  assert.ok(styles.includes('margin-left:auto!important'))
  assert.ok(styles.includes('.bha > .bib'))
})

test('QuorlythBot greeting is generic and never speaks or displays the signed-in name', async () => {
  const [bot, greeting] = await Promise.all([
    source('src/bot/QuorlythBot.tsx'),
    source('src/bot/greetings.ts'),
  ])
  assert.ok(bot.includes('<h3>Hello.</h3>'))
  assert.ok(!bot.includes('greetingName'))
  assert.ok(!bot.includes('greetingTime'))
  assert.ok(!bot.includes('currentHour'))
  assert.ok(!bot.includes('name: a.me?.name'))
  assert.ok(greeting.includes("text: 'Hello.'"))
  assert.ok(!greeting.includes('name?: string'))
  assert.ok(!greeting.includes('Hey '))
})

test('Bot Projects, Skills and other operating views use ivory cards and dark writeups', async () => {
  const [views, bot, styles] = await Promise.all([
    source('src/bot/views.tsx'),
    source('src/bot/QuorlythBot.tsx'),
    source('src/styles/bot-ivory-contract.css'),
  ])
  assert.ok(views.includes('className="bsk qbot-skill-card"'))
  assert.ok(views.includes('className="glass pad qbot-project-card"'))
  assert.ok(views.includes('className="glass pad qbot-project-form"'))
  assert.ok(bot.includes("import '../styles/bot-ivory-contract.css'"))
  assert.ok(styles.includes('.bsk'))
  assert.ok(styles.includes('.qbot-project-card'))
  assert.ok(styles.includes('.qbot-os-panel'))
  assert.ok(styles.includes('#FFFCF6'))
  assert.ok(styles.includes('#171310'))
  assert.ok(styles.includes('#A94723'))
})

test('Standalone project workspaces use ivory cards and readable black form controls', async () => {
  const [screen, styles] = await Promise.all([
    source('src/screens/StandaloneWorkspaces.tsx'),
    source('src/styles/standalone-workspace-ivory.css'),
  ])
  assert.ok(screen.includes("import '../styles/standalone-workspace-ivory.css'"))
  assert.ok(styles.includes('.sw-create'))
  assert.ok(styles.includes('.sw-task-execution__card'))
  assert.ok(styles.includes('.sw-artifact'))
  assert.ok(styles.includes('background:linear-gradient(145deg,#FFFCF6 0%,#F1E8DB 100%)!important'))
  assert.ok(styles.includes('color:#171310!important'))
  assert.ok(styles.includes('color:#A94723!important'))
})


test('Milestone assignment notice uses a clearly visible black headline on ivory', async () => {
  const styles = await source('src/styles/workspace-ivory-contract.css')
  assert.ok(styles.includes('.ql-assignment-response'))
  assert.ok(styles.includes('color:#171310!important'))
  assert.ok(styles.includes('background:linear-gradient(145deg,#FFFDF8 0%,#F6E8D8 100%)!important'))
})

test('Evidence review retains dark surfaces and white copy inside ivory workspaces', async () => {
  const styles = await source('src/styles/standalone-workspace-ivory.css')
  for (const selector of [
    '.sw-evidence-register .sw-artifact',
    '.sw-source-confirmation',
    '.sw-ai-evidence-review__summary',
    '.sw-ai-evidence-review__group--actions',
    '.sw-ai-evidence-review__scope',
    '.sw-self-review-note',
    '.sw-guided-review',
    '.ql-evidence-preview__note',
  ]) assert.ok(styles.includes(selector), 'missing contrast rule for ' + selector)
  assert.ok(styles.includes('background:#171615!important'))
  assert.ok(styles.includes('color:#F2ECE4!important'))
  assert.ok(styles.includes('color:#E4D9CD!important'))
})


test('shared link preview renders while composing and after messages or evidence are posted', async () => {
  const [messages, discussion, ideaCard, ideaPage, workspace, evidence, preview, server, localServer, communities] = await Promise.all([
    source('src/screens/Messages.tsx'),
    source('src/components/DiscussionThread.tsx'),
    source('src/components/IdeaCard.tsx'),
    source('src/screens/IdeaPage.tsx'),
    source('src/screens/StandaloneWorkspaces.tsx'),
    source('src/components/EvidencePreview.tsx'),
    source('src/components/LinkPreview.tsx'),
    source('server/link-preview.mjs'),
    source('server/dev-server.mjs'),
    source('src/screens/Communities.tsx'),
  ])
  assert.ok(messages.includes('<LinkPreviewList text={draft} compact />'))
  assert.ok(messages.includes('<LinkPreviewList text={messageText(m)} compact />'))
  assert.ok(discussion.includes('<LinkPreviewList text={comment.text} compact />'))
  assert.ok(ideaCard.includes('<LinkPreviewList text={body} compact />'))
  assert.ok(communities.includes('<LinkPreviewList text={f.body} compact />'))
  assert.ok(ideaPage.includes('<LinkPreviewList text={text} compact />'))
  assert.ok(workspace.includes('<LinkPreviewList text={commentText} compact />'))
  assert.ok(workspace.includes('<LinkPreviewCard url={artifactUrl} compact={false} />'))
  assert.ok(evidence.includes('<LinkPreviewCard url={parsed.href} compact={compact} />'))
  assert.ok(preview.includes("fetch('/api/link-preview?url='"))
  assert.ok(preview.includes('rel="noopener noreferrer nofollow"'))
  assert.ok(server.includes('Private or restricted network addresses cannot be previewed'))
  assert.ok(server.includes('MAX_REDIRECTS'))
  assert.ok(localServer.includes('/api/link-preview'))
})

test('Growth trends retain solid Quorlyth green and the expanded liquid-glass chart while Creator Journey uses burnt orange', async () => {
  const [screen, styles] = await Promise.all([
    source('src/screens/Growth.tsx'),
    source('src/styles/growth.css'),
  ])
  assert.ok(screen.includes('setTrendExpanded(true)'))
  assert.ok(screen.includes('aria-label="Expanded growth trends"'))
  assert.ok(screen.includes('renderTrendChart(true)'))
  assert.ok(screen.includes("event.key === 'Escape'"))
  assert.ok(styles.includes('Preserve Quorlyth\'s original green accent; make it fully opaque rather than redesigning it.'))
  assert.ok(styles.includes('#39D98A !important;'))
  assert.ok(styles.includes('stroke-dasharray: none !important;'))
  assert.ok(styles.includes('Creator Journey burnt-orange treatment and original green glass expanded-chart finish.'))
  assert.ok(styles.includes('background: linear-gradient(90deg,#A94723 0%,#C65A2E 100%) !important;'))
  assert.ok(styles.includes('radial-gradient(ellipse 85% 48% at 0% 0%,rgba(57,217,138,.16),transparent 72%)'))
  assert.ok(styles.includes('backdrop-filter: blur(30px) saturate(150%)'))
})
