import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify, indexFiles, stripManagedBlock } from '../src/files.mjs';
import { makeFixture, write, tmpDir } from './helpers.mjs';

test('classify: secrets are recognised by name and never treated as readable', () => {
  for (const p of ['.env', '.env.local', 'config/.env.production', 'deploy/id_rsa', 'certs/server.pem', 'infra/prod.tfvars', '.npmrc', 'secrets.yaml', 'credentials.json', 'terraform.tfstate']) {
    assert.equal(classify(p).kind, 'secret', p);
  }
  for (const p of ['.env.example', '.env.sample', '.env.template', 'src/secrets.js', 'docs/credentials.md']) {
    assert.notEqual(classify(p).kind, 'secret', p);
  }
});

test('classify: the kinds that decide what an agent reads', () => {
  const kind = (p) => classify(p).kind;
  assert.equal(kind('src/app/server.ts'), 'source');
  assert.equal(kind('src/app/server.test.ts'), 'test');
  assert.equal(kind('tests/test_models.py'), 'test');
  assert.equal(kind('pkg/store/store_test.go'), 'test');
  assert.equal(kind('package.json'), 'config');
  assert.equal(kind('.eslintrc.json'), 'config');
  assert.equal(kind('src/src.js'), 'source', 'a file merely ending in "rc.js" is not config');
  assert.equal(kind('package-lock.json'), 'lock');
  assert.equal(kind('yarn.lock'), 'lock');
  assert.equal(kind('node_modules/x/index.js'), 'vendored');
  assert.equal(kind('vendor/github.com/x/y.go'), 'vendored');
  assert.equal(kind('dist/bundle.min.js'), 'generated');
  assert.equal(kind('assets/logo.png'), 'binary');
  assert.equal(kind('README.md'), 'doc');
  assert.equal(kind('docs/adr/0001-x.md'), 'doc');
  assert.equal(classify('src/main.rs').lang, 'Rust');
  assert.equal(classify('app/models/user.rb').lang, 'Ruby');
});

test('indexFiles: reads what is readable, hashes it, and leaves secrets and binaries closed', () => {
  const { root } = makeFixture();
  const { files, extra, isGit } = indexFiles(root, { deep: true });
  assert.equal(isGit, true);
  const by = Object.fromEntries(files.map((f) => [f.path, f]));

  assert.equal(by['.env'].kind, 'secret');
  assert.equal(by['.env'].analyzable, false);
  assert.equal(by['.env'].sha, null, 'a secret file is never read, so it has no content hash');
  assert.equal(by['logo.png'].analyzable, false);
  assert.equal(by['package-lock.json'].analyzable, false);
  assert.ok(by['src/index.js'].analyzable);
  assert.equal(by['src/index.js'].lines, 7);
  assert.match(by['src/index.js'].sha, /^[0-9a-f]{40}$/);
  assert.ok(!files.some((f) => f.path.startsWith('.git/')));

  // Env var names come from code and from the example file — never from the real .env.
  assert.ok(extra.env.DATABASE_URL.includes('src/db/pool.js'));
  assert.ok(extra.env.SESSION_SECRET);
  assert.ok(extra.env.PORT);
  assert.ok(!JSON.stringify(extra).includes('do-not-leak'), 'no secret value may reach the scan');
  assert.ok(!JSON.stringify(extra).includes('hunter2'));

  const comments = extra.comments.map((c) => `${c.path}:${c.line}`);
  assert.ok(comments.includes('src/auth/session.js:3'), 'a "because" comment is a rationale comment');
  assert.ok(comments.includes('src/auth/session.js:6'), 'HACK is a rationale comment');
  assert.ok(comments.includes('src/legacy/report.js:1'));
  assert.deepEqual(extra.skippedTests, [{ path: 'test/report.test.js', count: 1 }]);
});

test('indexFiles: works without git, honours .contextignore, never descends into .context or node_modules', () => {
  const root = tmpDir();
  write(root, 'src/a.js', 'export const a = 1;\n');
  write(root, 'src/gen/big.js', 'export const b = 2;\n');
  write(root, 'node_modules/x/index.js', 'module.exports = 1;\n');
  write(root, '.context/BRIEF.md', '# brief\n');
  write(root, '.contextignore', 'src/gen/\n');
  const { files, isGit } = indexFiles(root);
  assert.equal(isGit, false);
  assert.deepEqual(files.map((f) => f.path).sort(), ['.contextignore', 'src/a.js']);
});

test('indexFiles: a binary file with a text extension is not handed to an agent', () => {
  const root = tmpDir();
  write(root, 'data/blob.txt', Buffer.from([0, 1, 2, 3, 0, 255, 254, 0, 7, 8]));
  write(root, 'notes.txt', 'hello\n');
  const by = Object.fromEntries(indexFiles(root).files.map((f) => [f.path, f]));
  assert.equal(by['data/blob.txt'].analyzable, false);
  assert.equal(by['notes.txt'].analyzable, true);
});

test('the managed bridge block does not count as a change to AGENTS.md / CLAUDE.md', () => {
  const plain = '# Rules\n\nRun the tests.\n';
  const withBlock = '# Rules\n\nRun the tests.\n\n<!-- ctx:begin -->\nanything at all\n<!-- ctx:end -->\n';
  assert.equal(stripManagedBlock(withBlock), stripManagedBlock(plain));
  assert.notEqual(stripManagedBlock('# Rules\n\nRun the linter.\n'), stripManagedBlock(plain));

  const root = tmpDir();
  write(root, 'AGENTS.md', plain);
  const before = indexFiles(root).files.find((f) => f.path === 'AGENTS.md').sha;
  write(root, 'AGENTS.md', withBlock);
  assert.equal(indexFiles(root).files.find((f) => f.path === 'AGENTS.md').sha, before);
  write(root, 'AGENTS.md', withBlock.replace('Run the tests.', 'Run the linter.'));
  assert.notEqual(indexFiles(root).files.find((f) => f.path === 'AGENTS.md').sha, before);
});
