import test from 'node:test'
import assert from 'node:assert/strict'
import {
  extractUrlsFromText,
  isPublicIp,
  normalizePreviewUrl,
  parseOpenGraph,
} from './link-preview.mjs'

test('link preview URL validation allows public HTTP and HTTPS links only', () => {
  assert.equal(normalizePreviewUrl('https://example.com/path#section').href, 'https://example.com/path')
  assert.equal(normalizePreviewUrl('http://example.com').protocol, 'http:')
  for (const value of [
    'javascript:alert(1)',
    'file:///etc/passwd',
    'https://user:pass@example.com',
    'http://localhost/admin',
    'http://127.0.0.1/',
    'http://169.254.169.254/latest/meta-data/',
    'http://192.168.1.10/',
    'https://example.com:8443/',
  ]) assert.throws(() => normalizePreviewUrl(value), undefined, value)
})

test('public IP filtering blocks private, loopback, link-local, reserved and documentation ranges', () => {
  for (const ip of ['127.0.0.1', '10.0.0.8', '172.16.0.5', '192.168.1.1', '169.254.169.254', '100.64.0.1', '203.0.113.8', '224.0.0.1', '::1', '::', 'fe80::1', 'fd00::1', '2001:db8::1']) {
    assert.equal(isPublicIp(ip), false, ip)
  }
  for (const ip of ['1.1.1.1', '8.8.8.8', '93.184.216.34', '2606:4700:4700::1111', '2001:4860:4860::8888']) {
    assert.equal(isPublicIp(ip), true, ip)
  }
})

test('Open Graph and Twitter metadata are extracted, decoded and clipped', () => {
  const html = [
    '<!doctype html><html><head>',
    '<title>Fallback title</title>',
    '<meta property="og:title" content="A &amp; B project">',
    '<meta property="og:description" content="An example description">',
    '<meta property="og:site_name" content="Example Studio">',
    '<meta property="og:image" content="/images/cover.jpg">',
    '</head></html>',
  ].join('')
  assert.deepEqual(parseOpenGraph(html, new URL('https://example.com/portfolio')), {
    url: 'https://example.com/portfolio',
    title: 'A & B project',
    description: 'An example description',
    siteName: 'Example Studio',
    image: 'https://example.com/images/cover.jpg',
  })
})

test('Twitter cards and title tags are used when Open Graph values are absent', () => {
  const data = parseOpenGraph('<title>Fallback</title><meta name="twitter:title" content="Twitter title"><meta name="twitter:description" content="A short note">', new URL('https://example.com'))
  assert.equal(data.title, 'Twitter title')
  assert.equal(data.description, 'A short note')
  assert.equal(data.siteName, 'example.com')
})

test('text URL extraction is unique, capped and ignores non-web schemes', () => {
  assert.deepEqual(
    extractUrlsFromText('See https://example.com/page, then https://example.com/page and http://example.org/test. javascript:alert(1)', 3),
    ['https://example.com/page', 'http://example.org/test'],
  )
})


test('Open Graph metadata supports single-quoted HTML attributes', () => {
  const data = parseOpenGraph("<meta property='og:title' content='A single-quoted title'><meta property='og:image' content='/cover.png'>", new URL('https://example.org/'))
  assert.equal(data.title, 'A single-quoted title')
  assert.equal(data.image, 'https://example.org/cover.png')
})

test('private and unusual schemes are rejected in extracted message URLs', () => {
  assert.deepEqual(extractUrlsFromText('Try http://127.0.0.1/admin and file:///tmp/private plus https://example.com/safe.'), ['https://example.com/safe'])
})
