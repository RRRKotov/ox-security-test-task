import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizeGithubUrl } from './github-url';

test('normalizes GitHub repository URLs', () => {
  for (const url of [
    'https://github.com/OWASP/NodeGoat',
    'https://github.com/OWASP/NodeGoat/',
    ' https://github.com/OWASP/NodeGoat.git ',
  ]) {
    assert.equal(normalizeGithubUrl(url), 'https://github.com/OWASP/NodeGoat.git');
  }
});

test('rejects anything else', () => {
  for (const url of [
    '',
    'http://github.com/a/b',
    'https://github.com/a',
    'https://github.com/a/..',
    'https://github.com/a/b/tree/main',
    'https://github.com.evil.com/a/b',
    'https://user:pass@github.com/a/b',
    'https://github.com@evil.com/a/b',
    'https://169.254.169.254/a/b',
    'file:///etc/passwd',
    '--upload-pack=touch /tmp/x',
    'https://github.com/a/b\n--config=x',
  ]) {
    assert.equal(normalizeGithubUrl(url), null, url);
  }
});
