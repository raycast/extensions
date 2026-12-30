import test from 'node:test'
import assert from 'node:assert/strict'
import vectors from 'linkopen/vectors.json' with { type: 'json' }
import { isAppLink, toLink } from '../src/link.ts'

test('makes the links linkopen.app makes', () => {
    for (const { url, auto, manual, refused } of vectors.vectors) {
        if (refused) {
            assert.throws(() => toLink(url), undefined, url)
            continue
        }
        assert.equal(toLink(url), auto, url)
        assert.equal(toLink(url, true), auto, url)
        assert.equal(toLink(url, false), manual, url)
    }
})

test('trims spaces and newlines like linkopen.app', () => {
    assert.equal(toLink('  slack://open\n'), 'https://linkopen.app/1/slack%3A%2F%2Fopen')
})

test('takes app links from the clipboard and the selection', () => {
    for (const text of [
        'obsidian://open?vault=Notes&file=Inbox',
        'obsidian://open?vault=My Notes',
        ' slack://open\n',
        'spotify:track:6rqhFgbbKwnb9MLmUQDhG6',
        'things:///add?title=Buy%20milk',
        'mailto:hello@example.com',
    ]) {
        assert.equal(isAppLink(text), true, text)
    }
})

test('leaves other text alone', () => {
    for (const text of [
        undefined,
        '',
        'hello',
        'Note: buy milk',
        'https://example.com',
        'https://linkopen.app/s/1kAHDkPYC4KYM6PAHBJAdgIzADyA',
        'obsidian://open?vault=Notes\nslack://open',
        'see obsidian://open?vault=Notes',
        'javascript:alert(1)',
        'data:text/html,hi',
    ]) {
        assert.equal(isAppLink(text), false, String(text))
    }
})
