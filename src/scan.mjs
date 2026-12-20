// Deterministic repo scan: stack, manifests, entry points, harness, env names and the unit partition.
// No LLM involved — this is the cheap, repeatable inventory that playbooks hand to the agent.
import fs from 'node:fs';
import path from 'node:path';
import { indexFiles, listPaths, KB_DIR } from './files.mjs';
import { projectName, loadDocs, docGlobs } from './kb.mjs';
import { git, gitHead, isGitRepo, readText, readJson, writeJson, exists, estimateTokens, makeMatcher, sha1, nowIso, fmtNum, fmtTokens, plural } from './util.mjs';

export const SCAN_VERSION = 2; // 2: units carry packs, and the scan plans areas
export const DEFAULT_UNIT_TOKENS = 40_000;
export const cachePath = (root, name) => path.join(root, KB_DIR, '.cache', name);

// ---------- dependency → stack signals, per ecosystem ----------

const S = (name, category, label) => [name, category, label];
const DEP_SIGNALS = {
  js: [
    S('next', 'framework', 'Next.js'), S('react', 'framework', 'React'), S('react-native', 'framework', 'React Native'),
    S('expo', 'framework', 'Expo'), S('vue', 'framework', 'Vue'), S('nuxt', 'framework', 'Nuxt'), S('svelte', 'framework', 'Svelte'),
    S('@sveltejs/kit', 'framework', 'SvelteKit'), S('@angular/core', 'framework', 'Angular'), S('astro', 'framework', 'Astro'),
    S(/^@remix-run\//, 'framework', 'Remix'), S('solid-js', 'framework', 'Solid'), S('express', 'framework', 'Express'),
    S('fastify', 'framework', 'Fastify'), S('koa', 'framework', 'Koa'), S('hono', 'framework', 'Hono'),
    S('@nestjs/core', 'framework', 'NestJS'), S('electron', 'framework', 'Electron'), S(/^@tauri-apps\//, 'framework', 'Tauri'),
    S('@modelcontextprotocol/sdk', 'framework', 'MCP SDK'),
    S('prisma', 'data', 'Prisma'), S('@prisma/client', 'data', 'Prisma'), S('drizzle-orm', 'data', 'Drizzle'),
    S('typeorm', 'data', 'TypeORM'), S('sequelize', 'data', 'Sequelize'), S('mongoose', 'data', 'MongoDB (Mongoose)'),
    S('knex', 'data', 'Knex'), S('kysely', 'data', 'Kysely'), S('pg', 'data', 'PostgreSQL'), S('postgres', 'data', 'PostgreSQL'),
    S('mysql2', 'data', 'MySQL'), S('mongodb', 'data', 'MongoDB'), S('redis', 'data', 'Redis'), S('ioredis', 'data', 'Redis'),
    S('@upstash/redis', 'data', 'Redis (Upstash)'), S('better-sqlite3', 'data', 'SQLite'), S('sqlite3', 'data', 'SQLite'),
    S(/^@supabase\//, 'data', 'Supabase'), S('firebase', 'data', 'Firebase'), S('firebase-admin', 'data', 'Firebase'),
    S('@aws-sdk/client-dynamodb', 'data', 'DynamoDB'), S('@elastic/elasticsearch', 'data', 'Elasticsearch'), S('convex', 'data', 'Convex'),
    S('graphql', 'api', 'GraphQL'), S(/^@apollo\//, 'api', 'Apollo'), S(/^@trpc\//, 'api', 'tRPC'), S(/^@grpc\//, 'api', 'gRPC'),
    S('socket.io', 'api', 'Socket.IO'), S('ws', 'api', 'WebSockets (ws)'), S('axios', 'api', 'axios'),
    S('redux', 'ui', 'Redux'), S('@reduxjs/toolkit', 'ui', 'Redux Toolkit'), S('zustand', 'ui', 'Zustand'), S('mobx', 'ui', 'MobX'),
    S('jotai', 'ui', 'Jotai'), S('recoil', 'ui', 'Recoil'), S('@tanstack/react-query', 'ui', 'TanStack Query'), S('swr', 'ui', 'SWR'),
    S('tailwindcss', 'ui', 'Tailwind CSS'), S('styled-components', 'ui', 'styled-components'), S(/^@emotion\//, 'ui', 'Emotion'),
    S(/^@mui\//, 'ui', 'MUI'), S(/^@radix-ui\//, 'ui', 'Radix UI'), S('@chakra-ui/react', 'ui', 'Chakra UI'), S('antd', 'ui', 'Ant Design'),
    S('bullmq', 'jobs', 'BullMQ'), S('bull', 'jobs', 'Bull'), S('agenda', 'jobs', 'Agenda'), S('node-cron', 'jobs', 'node-cron'),
    S('kafkajs', 'jobs', 'Kafka'), S('amqplib', 'jobs', 'RabbitMQ'), S('inngest', 'jobs', 'Inngest'), S(/^@temporalio\//, 'jobs', 'Temporal'),
    S('next-auth', 'auth', 'NextAuth'), S('passport', 'auth', 'Passport'), S(/^@clerk\//, 'auth', 'Clerk'), S(/^@auth0\//, 'auth', 'Auth0'),
    S('jsonwebtoken', 'auth', 'JWT (jsonwebtoken)'), S('jose', 'auth', 'JWT (jose)'), S('bcrypt', 'auth', 'bcrypt'),
    S('bcryptjs', 'auth', 'bcrypt'), S('better-auth', 'auth', 'Better Auth'), S('lucia', 'auth', 'Lucia'),
    S('ai', 'ai', 'Vercel AI SDK'), S('openai', 'ai', 'OpenAI SDK'), S('@anthropic-ai/sdk', 'ai', 'Anthropic SDK'),
    S('langchain', 'ai', 'LangChain'), S(/^@langchain\//, 'ai', 'LangChain'), S('@google/generative-ai', 'ai', 'Google GenAI'),
    S('zod', 'validation', 'Zod'), S('yup', 'validation', 'Yup'), S('joi', 'validation', 'Joi'), S('ajv', 'validation', 'Ajv'),
    S('valibot', 'validation', 'Valibot'),
    S('stripe', 'services', 'Stripe'), S(/^@sentry\//, 'services', 'Sentry'), S('twilio', 'services', 'Twilio'),
    S('@sendgrid/mail', 'services', 'SendGrid'), S('resend', 'services', 'Resend'), S('nodemailer', 'services', 'Nodemailer'),
    S(/^@aws-sdk\//, 'services', 'AWS SDK'), S('aws-sdk', 'services', 'AWS SDK'), S(/^@google-cloud\//, 'services', 'Google Cloud'),
    S('posthog-js', 'services', 'PostHog'), S('posthog-node', 'services', 'PostHog'), S(/^@opentelemetry\//, 'services', 'OpenTelemetry'),
    S('jest', 'test', 'Jest'), S('vitest', 'test', 'Vitest'), S('mocha', 'test', 'Mocha'), S('ava', 'test', 'AVA'),
    S('jasmine', 'test', 'Jasmine'), S('@playwright/test', 'test', 'Playwright'), S('playwright', 'test', 'Playwright'),
    S('cypress', 'test', 'Cypress'), S(/^@testing-library\//, 'test', 'Testing Library'), S('supertest', 'test', 'Supertest'),
    S('msw', 'test', 'MSW'), S('storybook', 'test', 'Storybook'),
    S('typescript', 'build', 'TypeScript'), S('vite', 'build', 'Vite'), S('webpack', 'build', 'webpack'), S('esbuild', 'build', 'esbuild'),
    S('rollup', 'build', 'Rollup'), S('turbo', 'build', 'Turborepo'), S('nx', 'build', 'Nx'), S('tsup', 'build', 'tsup'),
    S('parcel', 'build', 'Parcel'), S('lerna', 'build', 'Lerna'), S(/^@swc\//, 'build', 'SWC'), S('@babel/core', 'build', 'Babel'),
    S('eslint', 'lint', 'ESLint'), S('prettier', 'lint', 'Prettier'), S('@biomejs/biome', 'lint', 'Biome'), S('husky', 'lint', 'Husky'),
    S('lint-staged', 'lint', 'lint-staged'), S('stylelint', 'lint', 'Stylelint'),
  ],
  py: [
    S('django', 'framework', 'Django'), S('djangorestframework', 'framework', 'Django REST Framework'), S('flask', 'framework', 'Flask'),
    S('fastapi', 'framework', 'FastAPI'), S('starlette', 'framework', 'Starlette'), S('tornado', 'framework', 'Tornado'),
    S('aiohttp', 'framework', 'aiohttp'), S('streamlit', 'framework', 'Streamlit'), S('gradio', 'framework', 'Gradio'),
    S('typer', 'framework', 'Typer'), S('click', 'framework', 'Click'), S('scrapy', 'framework', 'Scrapy'),
    S('sqlalchemy', 'data', 'SQLAlchemy'), S('alembic', 'data', 'Alembic'), S(/^psycopg/, 'data', 'PostgreSQL'), S('asyncpg', 'data', 'PostgreSQL'),
    S('pymongo', 'data', 'MongoDB'), S('pymysql', 'data', 'MySQL'), S('redis', 'data', 'Redis'), S('pandas', 'data', 'pandas'),
    S('numpy', 'data', 'NumPy'), S('polars', 'data', 'Polars'), S('duckdb', 'data', 'DuckDB'), S('elasticsearch', 'data', 'Elasticsearch'),
    S('boto3', 'services', 'AWS SDK (boto3)'), S('stripe', 'services', 'Stripe'), S('sentry-sdk', 'services', 'Sentry'),
    S('requests', 'api', 'requests'), S('httpx', 'api', 'httpx'), S('grpcio', 'api', 'gRPC'), S(/^strawberry-graphql|^graphene/, 'api', 'GraphQL'),
    S('celery', 'jobs', 'Celery'), S('rq', 'jobs', 'RQ'), S('apache-airflow', 'jobs', 'Airflow'), S('dramatiq', 'jobs', 'Dramatiq'),
    S('prefect', 'jobs', 'Prefect'), S('pydantic', 'validation', 'Pydantic'), S('marshmallow', 'validation', 'Marshmallow'),
    S('pytest', 'test', 'pytest'), S('tox', 'test', 'tox'), S('hypothesis', 'test', 'Hypothesis'),
    S('ruff', 'lint', 'Ruff'), S('black', 'lint', 'Black'), S('mypy', 'lint', 'mypy'), S('flake8', 'lint', 'Flake8'),
    S('pylint', 'lint', 'Pylint'), S('pre-commit', 'lint', 'pre-commit'),
    S('torch', 'ai', 'PyTorch'), S('tensorflow', 'ai', 'TensorFlow'), S('transformers', 'ai', 'Hugging Face Transformers'),
    S('scikit-learn', 'ai', 'scikit-learn'), S('openai', 'ai', 'OpenAI SDK'), S('anthropic', 'ai', 'Anthropic SDK'),
    S(/^langchain/, 'ai', 'LangChain'), S('langgraph', 'ai', 'LangGraph'), S('llama-index', 'ai', 'LlamaIndex'),
    S('gunicorn', 'infra', 'Gunicorn'), S('uvicorn', 'infra', 'Uvicorn'),
  ],
  go: [
    S(/gin-gonic\/gin$/, 'framework', 'Gin'), S(/labstack\/echo/, 'framework', 'Echo'), S(/gofiber\/fiber/, 'framework', 'Fiber'),
    S(/go-chi\/chi/, 'framework', 'chi'), S(/gorilla\/mux$/, 'framework', 'gorilla/mux'), S(/spf13\/cobra$/, 'framework', 'Cobra'),
    S(/gorm\.io\/gorm$/, 'data', 'GORM'), S(/jmoiron\/sqlx$/, 'data', 'sqlx'), S(/jackc\/pgx/, 'data', 'PostgreSQL (pgx)'),
    S(/go-redis\/redis|redis\/go-redis/, 'data', 'Redis'), S(/google\.golang\.org\/grpc$/, 'api', 'gRPC'),
    S(/stretchr\/testify$/, 'test', 'Testify'),
  ],
  rs: [
    S('tokio', 'framework', 'Tokio'), S('axum', 'framework', 'Axum'), S('actix-web', 'framework', 'Actix Web'), S('rocket', 'framework', 'Rocket'),
    S('clap', 'framework', 'clap'), S('serde', 'data', 'Serde'), S('sqlx', 'data', 'SQLx'), S('diesel', 'data', 'Diesel'),
    S('tonic', 'api', 'gRPC (tonic)'), S('reqwest', 'api', 'reqwest'),
  ],
  rb: [
    S('rails', 'framework', 'Rails'), S('sinatra', 'framework', 'Sinatra'), S('sidekiq', 'jobs', 'Sidekiq'), S(/^rspec/, 'test', 'RSpec'),
    S('devise', 'auth', 'Devise'), S('rubocop', 'lint', 'RuboCop'), S('pg', 'data', 'PostgreSQL'), S('redis', 'data', 'Redis'),
  ],
  php: [
    S('laravel/framework', 'framework', 'Laravel'), S(/^symfony\//, 'framework', 'Symfony'), S('phpunit/phpunit', 'test', 'PHPUnit'),
  ],
  jvm: [
    S(/spring-boot/, 'framework', 'Spring Boot'), S(/hibernate/, 'data', 'Hibernate'), S(/junit/, 'test', 'JUnit'),
    S(/^ktor/, 'framework', 'Ktor'), S(/postgresql/, 'data', 'PostgreSQL'), S(/kafka/, 'jobs', 'Kafka'),
  ],
  dotnet: [
    S(/^Microsoft\.AspNetCore/, 'framework', 'ASP.NET Core'), S(/^Microsoft\.EntityFrameworkCore/, 'data', 'Entity Framework Core'),
    S(/^xunit/i, 'test', 'xUnit'), S(/^NUnit/, 'test', 'NUnit'),
  ],
  dart: [S('flutter', 'framework', 'Flutter'), S('flutter_bloc', 'ui', 'BLoC'), S('provider', 'ui', 'Provider'), S('riverpod', 'ui', 'Riverpod')],
  ex: [S('phoenix', 'framework', 'Phoenix'), S('ecto', 'data', 'Ecto'), S('oban', 'jobs', 'Oban')],
};

const FILE_SIGNALS = [
  [/(^|\/)(Dockerfile[^/]*|Containerfile)$|\.dockerfile$/i, 'infra', 'Docker'],
  [/(^|\/)(docker-)?compose[^/]*\.ya?ml$/, 'infra', 'Docker Compose'],
  [/\.tf$/, 'infra', 'Terraform'], [/(^|\/)(k8s|kubernetes)\/.*\.ya?ml$/, 'infra', 'Kubernetes'],
  [/(^|\/)Chart\.yaml$/, 'infra', 'Helm'], [/(^|\/)serverless\.ya?ml$/, 'infra', 'Serverless Framework'],
  [/^vercel\.(json|ts)$/, 'infra', 'Vercel'], [/^netlify\.toml$/, 'infra', 'Netlify'], [/^fly\.toml$/, 'infra', 'Fly.io'],
  [/^render\.yaml$/, 'infra', 'Render'], [/^Procfile$/, 'infra', 'Procfile'], [/^wrangler\.(toml|jsonc?)$/, 'infra', 'Cloudflare Workers'],
  [/^app\.yaml$/, 'infra', 'Google App Engine'], [/(^|\/)cdk\.json$/, 'infra', 'AWS CDK'], [/(^|\/)Pulumi\.yaml$/, 'infra', 'Pulumi'],
  [/(^|\/)nginx\.conf$/, 'infra', 'nginx'], [/^\.devcontainer\//, 'infra', 'Dev Container'],
  [/^\.github\/workflows\/.+\.ya?ml$/, 'ci', 'GitHub Actions'], [/^\.gitlab-ci\.yml$/, 'ci', 'GitLab CI'],
  [/^\.circleci\/config\.yml$/, 'ci', 'CircleCI'], [/^Jenkinsfile$/, 'ci', 'Jenkins'], [/^azure-pipelines\.yml$/, 'ci', 'Azure Pipelines'],
  [/^bitbucket-pipelines\.yml$/, 'ci', 'Bitbucket Pipelines'], [/^\.travis\.yml$/, 'ci', 'Travis CI'], [/^\.buildkite\//, 'ci', 'Buildkite'],
  [/(^|\/)tsconfig(\.[^/]*)?\.json$/, 'build', 'TypeScript'], [/(^|\/)(GNU)?[Mm]akefile$/, 'build', 'Make'],
  [/^[Jj]ustfile$/, 'build', 'just'], [/^Taskfile\.ya?ml$/, 'build', 'Task'], [/^turbo\.json$/, 'build', 'Turborepo'],
  [/^nx\.json$/, 'build', 'Nx'], [/^pnpm-workspace\.yaml$/, 'build', 'pnpm workspaces'], [/^lerna\.json$/, 'build', 'Lerna'],
  [/(^|\/)CMakeLists\.txt$/, 'build', 'CMake'], [/^(BUILD|WORKSPACE)(\.bazel)?$/, 'build', 'Bazel'],
  [/^(\.nvmrc|\.node-version|\.tool-versions|\.python-version|\.ruby-version|mise\.toml)$/, 'build', 'pinned toolchain version'],
  [/^\.pre-commit-config\.yaml$/, 'lint', 'pre-commit'], [/^\.husky\//, 'lint', 'Husky'], [/^lefthook\.ya?ml$/, 'lint', 'Lefthook'],
  [/^\.editorconfig$/, 'lint', 'EditorConfig'], [/^(\.eslintrc[^/]*|eslint\.config\.[cm]?[jt]s)$/, 'lint', 'ESLint'],
  [/^(\.prettierrc[^/]*|prettier\.config\.[cm]?[jt]s)$/, 'lint', 'Prettier'], [/^biome\.jsonc?$/, 'lint', 'Biome'],
  [/^\.?ruff\.toml$/, 'lint', 'Ruff'], [/^\.rubocop\.yml$/, 'lint', 'RuboCop'], [/^\.golangci\.ya?ml$/, 'lint', 'golangci-lint'],
  [/(^|\/)schema\.prisma$/, 'data', 'Prisma'], [/(^|\/)alembic\.ini$/, 'data', 'Alembic'],
  [/(^|\/)(migrations|migrate)\/[^/]+/, 'data', 'schema migrations'],
];

const LOCK_SIGNALS = {
  'package-lock.json': 'npm', 'yarn.lock': 'Yarn', 'pnpm-lock.yaml': 'pnpm', 'bun.lock': 'Bun', 'bun.lockb': 'Bun',
  'poetry.lock': 'Poetry', 'uv.lock': 'uv', 'Pipfile.lock': 'Pipenv', 'pdm.lock': 'PDM', 'Cargo.lock': 'Cargo',
  'go.sum': 'Go modules', 'Gemfile.lock': 'Bundler', 'composer.lock': 'Composer', 'mix.lock': 'Mix', 'pubspec.lock': 'pub',
  'deno.lock': 'Deno',
};

const HARNESS_PATTERNS = [
  [/(^|\/)CLAUDE\.md$/, 'Claude Code', 'instructions'], [/(^|\/)CLAUDE\.local\.md$/, 'Claude Code', 'local instructions'],
  [/^\.claude\/settings(\.local)?\.json$/, 'Claude Code', 'settings (permissions, hooks, env)'],
  [/^\.claude\/skills\/[^/]+\/SKILL\.md$/, 'Claude Code', 'skill'], [/^\.claude\/commands\//, 'Claude Code', 'slash command'],
  [/^\.claude\/agents\//, 'Claude Code', 'subagent'], [/^\.claude\/hooks\//, 'Claude Code', 'hook script'],
  [/^\.claude\/rules\//, 'Claude Code', 'rule'], [/^\.claude-plugin\//, 'Claude Code', 'plugin manifest'],
  [/(^|\/)AGENTS\.md$/, 'AGENTS.md (Codex and others)', 'instructions'], [/^\.codex\//, 'Codex', 'config'],
  [/^\.agents\/skills\/[^/]+\/SKILL\.md$/, 'Agent Skills', 'skill'],
  [/^\.cursor\/rules\/|^\.cursorrules$/, 'Cursor', 'rules'], [/^\.cursor\/(?!rules\/)/, 'Cursor', 'config'],
  [/^GEMINI\.md$|^\.gemini\//, 'Gemini CLI', 'instructions'],
  [/^\.github\/copilot-instructions\.md$|^\.github\/(instructions|prompts)\//, 'GitHub Copilot', 'instructions'],
  [/^\.windsurfrules$|^\.windsurf\//, 'Windsurf', 'rules'], [/^\.clinerules/, 'Cline', 'rules'], [/^\.roo\//, 'Roo', 'rules'],
  [/^\.kiro\//, 'Kiro', 'specs/steering'], [/^\.aider/, 'Aider', 'config'], [/^opencode\.jsonc?$|^\.opencode\//, 'opencode', 'config'],
  [/(^|\/)\.?mcp\.json$/, 'MCP', 'server configuration'], [/^llms(-full)?\.txt$/, 'llms.txt', 'LLM-facing docs'],
];

const TEST_CONFIG = /(^|\/)(jest\.config\.[cm]?[jt]s|vitest\.config\.[cm]?[jt]s|vitest\.workspace\.[cm]?[jt]s|playwright\.config\.[cm]?[jt]s|cypress\.config\.[cm]?[jt]s|karma\.conf\.[cm]?js|\.mocharc[^/]*|pytest\.ini|conftest\.py|tox\.ini|noxfile\.py|\.rspec|phpunit\.xml(\.dist)?|\.coveragerc|codecov\.ya?ml|jest\.setup\.[cm]?[jt]s|setupTests\.[jt]s)$/;

const ENTRY_PATTERNS = [
  [/^(src\/)?(index|main|app|server|cli)\.(js|mjs|cjs|ts|tsx|jsx)$/, 'conventional JS/TS entry file'],
  [/^(src\/)?main\.py$|^(app|manage|wsgi|asgi)\.py$|(^|\/)__main__\.py$/, 'Python entry'],
  [/^(cmd\/[^/]+\/)?main\.go$/, 'Go main package'],
  [/^src\/(main|lib)\.rs$|^src\/bin\/[^/]+\.rs$/, 'Rust crate root'],
  [/^(src\/)?app\/(layout|page)\.(tsx|jsx|js|ts)$/, 'Next.js App Router root'],
  [/^(src\/)?pages\/(_app|index)\.(tsx|jsx|js|ts)$/, 'Next.js Pages Router root'],
  [/^src\/(App|main)\.(tsx|jsx|vue|svelte|ts|js)$/, 'single-page app root'],
  [/^config\/routes\.rb$|^config\.ru$/, 'Rails/Rack entry'],
  [/^artisan$|^public\/index\.php$/, 'PHP entry'],
  [/(^|\/)(Program|Startup)\.cs$/, '.NET entry'],
  [/src\/main\/(java|kotlin)\/.*Application\.(java|kt)$/, 'JVM application class'],
  [/^lib\/main\.dart$/, 'Flutter entry'],
  [/^bin\/[^/]+$/, 'executable script'],
  [/(^|\/)urls\.py$|(^|\/)routes?\.(js|ts|rb|py|php)$|(^|\/)router\.(js|ts)$/, 'route table'],
  [/^(Dockerfile|Procfile|docker-compose\.ya?ml|compose\.ya?ml)$/, 'runtime definition'],
  [/^middleware\.(ts|js)$|^src\/middleware\.(ts|js)$/, 'request middleware'],
];

const DOC_PATTERNS = /^(readme|changelog|changes|history|contributing|architecture|design|roadmap|security)(\.[a-z]+)?$/i;
const ADR_PATH = /(^|\/)(adrs?|decisions|rfcs?|design-docs?|architecture-decisions?)\//i;

// ---------- manifests ----------

const normPy = (s) => s.toLowerCase().replace(/[_.]+/g, '-');

function tomlInfo(text) {
  const deps = new Set();
  const info = { name: null, version: null };
  let section = '';
  let inArray = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\s+#.*$/, '').trim();
    if (!line || line.startsWith('#')) continue;
    if (inArray) {
      for (const m of line.matchAll(/["']([A-Za-z0-9_.-]+)/g)) deps.add(normPy(m[1]));
      if (line.includes(']')) inArray = false;
      continue;
    }
    const sec = /^\[+\s*([^\]]+?)\s*\]+$/.exec(line);
    if (sec) {
      section = sec[1].replace(/["']/g, '');
      const table = /(?:^|\.)(?:dev-|build-)?dependencies\.([A-Za-z0-9_-]+)$/.exec(section);
      if (table) deps.add(normPy(table[1]));
      continue;
    }
    const kv = /^["']?([A-Za-z0-9_.-]+)["']?\s*=\s*(.*)$/.exec(line);
    if (!kv) continue;
    const [, key, val] = kv;
    if ((section === 'project' || section === 'tool.poetry' || section === 'package') && (key === 'name' || key === 'version')) {
      const m = /^["']([^"']+)["']/.exec(val);
      if (m) info[key] = m[1];
      continue;
    }
    const keyedSection = /(?:^|\.)(?:dev-|build-)?dependencies$|^(?:dev-)?packages$/.test(section);
    const arraySection = /^(project\.optional-dependencies|dependency-groups)$/.test(section);
    const arrayKey = (section === 'project' && key === 'dependencies') || key === 'dev-dependencies';
    if (keyedSection && !arrayKey) {
      if (key !== 'python') deps.add(normPy(key));
    } else if (arraySection || arrayKey) {
      for (const m of val.matchAll(/["']([A-Za-z0-9_.-]+)/g)) deps.add(normPy(m[1]));
      if (val.includes('[') && !val.includes(']')) inArray = true;
    }
  }
  return { ...info, deps: [...deps] };
}

function readManifest(root, f) {
  const base = f.path.slice(f.path.lastIndexOf('/') + 1);
  const text = () => readText(path.join(root, f.path)) || '';
  if (base === 'package.json') {
    const j = readJson(path.join(root, f.path));
    if (!j || typeof j !== 'object') return null;
    const deps = Object.keys({ ...j.dependencies, ...j.peerDependencies, ...j.optionalDependencies });
    const dev = Object.keys(j.devDependencies || {});
    return {
      path: f.path, type: 'npm', eco: 'js', name: j.name || null, version: j.version || null, deps, devDeps: dev,
      scripts: j.scripts && typeof j.scripts === 'object' ? j.scripts : {},
      entry: { main: j.main, module: j.module, bin: j.bin, exports: typeof j.exports === 'string' ? j.exports : undefined },
      workspaces: Array.isArray(j.workspaces) ? j.workspaces : j.workspaces && j.workspaces.packages,
      engines: j.engines, moduleType: j.type, packageManager: j.packageManager,
      overrides: Object.keys({ ...j.overrides, ...j.resolutions, ...(j.pnpm && j.pnpm.overrides) }),
      specs: { ...j.dependencies, ...j.devDependencies },
    };
  }
  if (base === 'pyproject.toml' || base === 'Pipfile') {
    const t = tomlInfo(text());
    return { path: f.path, type: base === 'Pipfile' ? 'pipenv' : 'pyproject', eco: 'py', name: t.name, version: t.version, deps: t.deps, devDeps: [] };
  }
  if (/^(requirements|constraints).*\.txt$/.test(base)) {
    const deps = [];
    for (const line of text().split(/\r?\n/)) {
      const m = /^\s*([A-Za-z0-9][A-Za-z0-9_.-]*)/.exec(line);
      if (m && !line.trim().startsWith('-') && !line.trim().startsWith('#')) deps.push(normPy(m[1]));
    }
    return { path: f.path, type: 'pip', eco: 'py', name: null, version: null, deps, devDeps: [] };
  }
  if (base === 'setup.py' || base === 'setup.cfg') {
    const deps = [...text().matchAll(/["']([A-Za-z0-9][A-Za-z0-9_.-]*)\s*(?:[=<>~!]=?[^"']*)?["']/g)].map((m) => normPy(m[1]));
    return { path: f.path, type: 'setuptools', eco: 'py', name: null, version: null, deps, devDeps: [] };
  }
  if (base === 'go.mod') {
    const t = text();
    const mod = /^module\s+(\S+)/m.exec(t);
    const deps = [...t.matchAll(/^\s*(?:require\s+)?([\w.-]+\/[\w./-]+)\s+v\S+/gm)].map((m) => m[1]);
    const goVer = /^go\s+(\S+)/m.exec(t);
    return { path: f.path, type: 'go', eco: 'go', name: mod ? mod[1] : null, version: goVer ? `go ${goVer[1]}` : null, deps, devDeps: [] };
  }
  if (base === 'Cargo.toml') {
    const t = tomlInfo(text());
    return { path: f.path, type: 'cargo', eco: 'rs', name: t.name, version: t.version, deps: t.deps, devDeps: [] };
  }
  if (base === 'Gemfile' || base.endsWith('.gemspec')) {
    const deps = [...text().matchAll(/(?:gem|add(?:_runtime|_development)?_dependency)\s*\(?\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
    return { path: f.path, type: 'bundler', eco: 'rb', name: null, version: null, deps, devDeps: [] };
  }
  if (base === 'composer.json') {
    const j = readJson(path.join(root, f.path)) || {};
    return { path: f.path, type: 'composer', eco: 'php', name: j.name || null, version: j.version || null, deps: Object.keys(j.require || {}), devDeps: Object.keys(j['require-dev'] || {}) };
  }
  if (base === 'pom.xml') {
    const deps = [...text().matchAll(/<artifactId>([^<]+)<\/artifactId>/g)].map((m) => m[1]);
    return { path: f.path, type: 'maven', eco: 'jvm', name: deps[0] || null, version: null, deps, devDeps: [] };
  }
  if (/^build\.gradle(\.kts)?$/.test(base)) {
    const t = text();
    const deps = [...t.matchAll(/['"]([\w.-]+):([\w.-]+)(?::[^'"]*)?['"]/g)].map((m) => m[2]);
    deps.push(...[...t.matchAll(/\bid\s*\(?\s*['"]([\w.-]+)['"]/g)].map((m) => m[1]));
    return { path: f.path, type: 'gradle', eco: 'jvm', name: null, version: null, deps, devDeps: [] };
  }
  if (base.endsWith('.csproj') || base.endsWith('.fsproj')) {
    const deps = [...text().matchAll(/<PackageReference\s+Include="([^"]+)"/g)].map((m) => m[1]);
    return { path: f.path, type: 'dotnet', eco: 'dotnet', name: base.replace(/\.[cf]sproj$/, ''), version: null, deps, devDeps: [] };
  }
  if (base === 'pubspec.yaml') {
    const t = text();
    const name = /^name:\s*(\S+)/m.exec(t);
    const deps = [...t.matchAll(/^ {2}([a-z_0-9]+):/gm)].map((m) => m[1]);
    return { path: f.path, type: 'pub', eco: 'dart', name: name ? name[1] : null, version: null, deps, devDeps: [] };
  }
  if (base === 'mix.exs') {
    const deps = [...text().matchAll(/\{:([a-z_0-9]+),/g)].map((m) => m[1]);
    return { path: f.path, type: 'mix', eco: 'ex', name: null, version: null, deps, devDeps: [] };
  }
  return null;
}

const FIXTURE_PATH = /(^|\/)(fixtures?|__fixtures__|testdata|test-data|examples?|samples?|templates?)\//i;
const MANIFEST_NAME = /^(package\.json|pyproject\.toml|Pipfile|(requirements|constraints).*\.txt|setup\.py|setup\.cfg|go\.mod|Cargo\.toml|Gemfile|.*\.gemspec|composer\.json|pom\.xml|build\.gradle(\.kts)?|.*\.[cf]sproj|pubspec\.yaml|mix\.exs)$/;

function detectStack(root, files) {
  const stack = {};
  const add = (category, label) => {
    const list = stack[category] || (stack[category] = []);
    if (!list.includes(label)) list.push(label);
  };
  const manifests = [];
  const depsByEco = {};
  for (const f of files) {
    const base = f.path.slice(f.path.lastIndexOf('/') + 1);
    if (LOCK_SIGNALS[base] && !f.path.includes('/')) add('package_manager', LOCK_SIGNALS[base]);
    if (f.kind === 'vendored' || f.kind === 'generated' || FIXTURE_PATH.test(f.path)) continue; // not this project's own stack
    for (const [re, category, label] of FILE_SIGNALS) if (re.test(f.path)) add(category, label);
    if (f.kind === 'test') continue;
    if (!MANIFEST_NAME.test(base) || manifests.length >= 80) continue;
    let m = null;
    try { m = readManifest(root, f); } catch { m = null; }
    if (!m) continue;
    manifests.push(m);
    const set = depsByEco[m.eco] || (depsByEco[m.eco] = new Set());
    for (const d of [...m.deps, ...m.devDeps]) set.add(d);
  }
  for (const [eco, set] of Object.entries(depsByEco)) {
    for (const [name, category, label] of DEP_SIGNALS[eco] || []) {
      const hit = typeof name === 'string' ? set.has(name) : [...set].some((d) => name.test(d));
      if (hit) add(category, label);
    }
  }
  return { stack, manifests, depsByEco };
}

function findEntryPoints(files, manifests) {
  const out = [];
  const seen = new Set();
  const add = (p, reason) => { if (p && !seen.has(p)) { seen.add(p); out.push({ path: p, reason }); } };
  const present = new Set(files.map((f) => f.path));
  for (const m of manifests) {
    if (m.type !== 'npm') continue;
    const dir = m.path.includes('/') ? m.path.slice(0, m.path.lastIndexOf('/') + 1) : '';
    const resolve = (p) => (typeof p === 'string' ? (dir + p.replace(/^\.\//, '')) : null);
    const e = m.entry || {};
    for (const [key, val] of [['main', e.main], ['module', e.module], ['exports', e.exports]]) {
      const p = resolve(val);
      if (p && present.has(p)) add(p, `${m.path} "${key}"`);
    }
    const bins = typeof e.bin === 'string' ? { [m.name || 'bin']: e.bin } : e.bin || {};
    for (const [name, val] of Object.entries(bins)) {
      const p = resolve(val);
      if (p && present.has(p)) add(p, `${m.path} bin "${name}"`);
    }
  }
  for (const f of files) {
    if (f.kind === 'vendored' || f.kind === 'generated' || f.kind === 'binary') continue;
    for (const [re, reason] of ENTRY_PATTERNS) if (re.test(f.path)) { add(f.path, reason); break; }
    if (out.length >= 60) break;
  }
  return out;
}

function collectHarness(root, files) {
  const agent = [];
  const test = [];
  for (const f of files) {
    for (const [re, tool, kind] of HARNESS_PATTERNS) {
      if (re.test(f.path)) { agent.push({ path: f.path, tool, kind }); break; }
    }
    if (TEST_CONFIG.test(f.path)) test.push(f.path);
  }
  if (exists(path.join(root, 'graphify-out', 'GRAPH_REPORT.md'))) {
    agent.push({ path: 'graphify-out/GRAPH_REPORT.md', tool: 'graphify', kind: 'knowledge graph report' });
  }
  return { agent: agent.slice(0, 120), test: test.slice(0, 60) };
}

// ---------- units ----------

/**
 * Partition analyzable files into documentation units by directory, sized to be read in one sitting.
 * A directory that fits the budget is one unit; one that does not is split into its children, and its loose
 * files plus any tiny child directories become a `<dir>/_rest` unit (`_root` at the top level). Small sibling
 * directories (up to a quarter of the budget each) are packed together into `<dir>/_pack-<first>` units, so that a
 * large repository is not cut into hundreds of sessions that each read a few files.
 */
export function partitionUnits(files, budget = DEFAULT_UNIT_TOKENS) {
  const mk = (p) => ({ path: p, files: [], dirs: new Map(), tokens: 0, count: 0 });
  const rootNode = mk('');
  for (const f of files) {
    if (!f.analyzable) continue;
    const t = estimateTokens(f.bytes);
    const segs = f.path.split('/');
    let node = rootNode;
    node.tokens += t;
    node.count++;
    for (let i = 0; i < segs.length - 1; i++) {
      const p = segs.slice(0, i + 1).join('/');
      if (!node.dirs.has(segs[i])) node.dirs.set(segs[i], mk(p));
      node = node.dirs.get(segs[i]);
      node.tokens += t;
      node.count++; // counted separately from tokens: a directory of empty files still has to land in a unit
    }
    node.files.push(f);
  }
  const collect = (node) => [...node.files, ...[...node.dirs.values()].flatMap(collect)];
  const tiny = Math.max(1500, Math.floor(budget * 0.08));
  const small = Math.floor(budget * 0.25);
  const units = [];
  const push = (id, covers, list, oversized) => {
    if (!list.length) return;
    const kinds = {};
    let bytes = 0;
    let lines = 0;
    for (const f of list) { kinds[f.kind] = (kinds[f.kind] || 0) + 1; bytes += f.bytes; lines += f.lines; }
    units.push({
      id, doc: `modules/${id}.md`, covers, files: list.map((f) => f.path).sort(), file_count: list.length,
      tokens: estimateTokens(bytes), lines, kinds, ...(oversized ? { oversized: true } : {}),
    });
  };
  const tokensOf = (list) => list.reduce((s, f) => s + estimateTokens(f.bytes), 0);
  // A file list that cannot be split by directory (a flat folder of hundreds of files) is cut into
  // name-ordered parts that each fit the budget; those parts list their files explicitly.
  const pushSized = (id, covers, list) => {
    const total = tokensOf(list);
    if (total <= budget * 1.5 || list.length < 2) { push(id, covers, list, total > budget * 1.5); return; }
    const chunks = [];
    let cur = [];
    let curTokens = 0;
    for (const f of [...list].sort((a, b) => a.path.localeCompare(b.path))) {
      const t = estimateTokens(f.bytes);
      if (cur.length && curTokens + t > budget) { chunks.push(cur); cur = []; curTokens = 0; }
      cur.push(f);
      curTokens += t;
    }
    if (cur.length) chunks.push(cur);
    const sep = id === '_root' || id.endsWith('/_rest') ? '-' : '/_part-';
    chunks.forEach((chunk, i) => push(`${id}${sep}${String(i + 1).padStart(2, '0')}`, chunk.map((f) => f.path), chunk, tokensOf(chunk) > budget * 1.5));
  };
  const visit = (node) => {
    if (node.count === 0) return;
    const dirs = [...node.dirs.values()].filter((d) => d.count > 0).sort((a, b) => a.path.localeCompare(b.path));
    if (node.tokens <= budget || dirs.length === 0) {
      pushSized(node.path || '_root', [node.path ? `${node.path}/**` : '**'], collect(node));
      return;
    }
    const rest = [...node.files];
    const covers = node.files.length ? [node.path ? `${node.path}/*` : '*'] : [];
    const packable = [];
    for (const d of dirs) {
      // A tiny directory never becomes a unit of its own; if that makes the rest too big, pushSized cuts it into parts.
      if (d.tokens <= tiny) {
        rest.push(...collect(d));
        covers.push(`${d.path}/**`);
      } else if (d.tokens <= small) {
        packable.push(d);
      } else {
        visit(d);
      }
    }
    // Small siblings share a unit, in name order, up to the budget. A pack of one is just that directory's unit.
    const packs = [];
    let cur = [];
    let curTokens = 0;
    for (const d of packable) {
      if (cur.length && curTokens + d.tokens > budget) { packs.push(cur); cur = []; curTokens = 0; }
      cur.push(d);
      curTokens += d.tokens;
    }
    if (cur.length) packs.push(cur);
    for (const pack of packs) {
      if (pack.length === 1) { visit(pack[0]); continue; }
      // Named after the pack's first directory rather than numbered: adding a small directory elsewhere renames nothing.
      const first = pack[0].path.slice(pack[0].path.lastIndexOf('/') + 1);
      push(`${node.path ? `${node.path}/` : ''}_pack-${first}`, pack.map((d) => `${d.path}/**`), pack.flatMap(collect), false);
    }
    pushSized(node.path ? `${node.path}/_rest` : '_root', covers, rest);
  };
  visit(rootNode);
  return units.sort((a, b) => a.id.localeCompare(b.id));
}

/**
 * A module doc that is already written keeps its unit. The partition decides how to cut up code that nobody has
 * documented yet; when it later draws the lines differently inside a written doc's `covers` (a directory grew past
 * the budget and would be split into parts), what it proposes there gives way to the doc. Otherwise a unit would
 * change its name, and lose its doc, the day its code crossed a threshold.
 */
export function keepDocumentedUnits(units, files, docs, budget = DEFAULT_UNIT_TOKENS) {
  const proposed = new Set(units.map((u) => u.doc));
  const kept = [];
  for (const d of docs) {
    if (d.type !== 'module' || d.stub || proposed.has(d.rel)) continue; // unwritten, or the partition still agrees
    const match = makeMatcher(docGlobs(d));
    const list = match.empty ? [] : files.filter((f) => f.analyzable && match(f.path));
    if (!list.length) continue; // its code is gone; `ctx status` reports that
    const kinds = {};
    let bytes = 0;
    let lines = 0;
    for (const f of list) { kinds[f.kind] = (kinds[f.kind] || 0) + 1; bytes += f.bytes; lines += f.lines; }
    const tokens = estimateTokens(bytes);
    kept.push({
      id: String(d.fm.unit || d.rel.replace(/^modules\//, '').replace(/\.md$/, '')), doc: d.rel, covers: docGlobs(d),
      files: list.map((f) => f.path).sort(), file_count: list.length, tokens, lines, kinds,
      ...(tokens > budget * 1.5 ? { oversized: true } : {}),
    });
  }
  if (!kept.length) return units;
  const owned = new Set(kept.flatMap((u) => u.files));
  return [...units.filter((u) => !u.files.every((p) => owned.has(p))), ...kept].sort((a, b) => a.id.localeCompare(b.id));
}

// ---------- areas ----------

export const AREA_DEFAULTS = { after: 30, size: 25 };

/**
 * Group units into areas when there are too many module docs for one session to read: past `after` units, each
 * area gathers at most `size` of them by path prefix, and the synthesis reads the area docs instead of every
 * module doc. A prefix with too many units is split one directory level further down; prefixes with fewer than
 * three units are pooled into a `<prefix>/_rest` area (`_rest` at the top), cut into `-NN` parts when large. A pool
 * too small to be an area of its own (fewer than three units) moves up into the pool of the level above.
 * Returns [] for a repository small enough to be synthesized from its module docs directly.
 */
export function planAreas(units, { after = AREA_DEFAULTS.after, size = AREA_DEFAULTS.size } = {}) {
  if (units.length <= after) return [];
  const areas = [];
  const byId = (a, b) => a.id.localeCompare(b.id);
  const add = (id, list) => areas.push({
    id, doc: `areas/${id}.md`, units: list.map((u) => u.id).sort(), docs: list.map((u) => u.doc).sort(),
    covers: [...new Set(list.flatMap((u) => u.covers))].sort(),
  });
  const chunked = (id, list) => {
    if (list.length <= size) { add(id, list); return; }
    for (let i = 0; i < list.length; i += size) add(`${id}-${String(i / size + 1).padStart(2, '0')}`, list.slice(i, i + size));
  };
  const split = (prefix, list, depth) => { // returns the units it leaves for the level above to pool
    const groups = new Map();
    const pool = [];
    for (const u of list) {
      const segs = u.id.split('/');
      if (segs.length <= depth + 1) { pool.push(u); continue; } // the unit sits at this level
      const key = segs.slice(0, depth + 1).join('/');
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(u);
    }
    for (const [key, members] of [...groups].sort((a, b) => a[0].localeCompare(b[0]))) {
      if (members.length < 3) pool.push(...members);
      else if (members.length <= size) add(key, members.sort(byId));
      else pool.push(...split(key, members, depth + 1));
    }
    if (prefix && pool.length < 3) return pool;
    if (pool.length) chunked(prefix ? `${prefix}/_rest` : '_rest', pool.sort(byId));
    return [];
  };
  split('', units, 0);
  return areas.sort(byId);
}

// ---------- git summary ----------

function gitSummary(root) {
  if (!isGitRepo(root)) return null;
  const head = gitHead(root);
  const info = { head, branch: null, commits: 0, first: null, last: null, shallow: false, dirty: 0 };
  const status = git(root, ['status', '--porcelain']) || '';
  info.dirty = status.split('\n').filter(Boolean).length;
  if (!head) return info;
  info.branch = (git(root, ['rev-parse', '--abbrev-ref', 'HEAD']) || '').trim() || null;
  info.commits = Number((git(root, ['rev-list', '--count', 'HEAD']) || '0').trim()) || 0;
  info.last = (git(root, ['log', '-1', '--format=%ad', '--date=short']) || '').trim() || null;
  const roots = (git(root, ['rev-list', '--max-parents=0', 'HEAD']) || '').trim().split('\n').filter(Boolean);
  if (roots.length) info.first = (git(root, ['show', '-s', '--format=%ad', '--date=short', roots[roots.length - 1]]) || '').trim() || null;
  info.shallow = (git(root, ['rev-parse', '--is-shallow-repository']) || '').trim() === 'true';
  return info;
}

// ---------- scan ----------

/** Run the full scan. Writes `.context/.cache/scan.json` when a knowledge base exists. */
export function runScan(root, { unitTokens, write = true } = {}) {
  const started = Date.now();
  const cfg = readJson(path.join(root, KB_DIR, 'config.json'), {}) || {};
  const budget = Number(unitTokens || cfg.unit_tokens || DEFAULT_UNIT_TOKENS);
  const index = indexFiles(root, { deep: true });
  const files = index.files;
  const analyzable = files.filter((f) => f.analyzable);

  const langStats = new Map();
  for (const f of analyzable) {
    if (!f.lang || (f.kind !== 'source' && f.kind !== 'test')) continue;
    const s = langStats.get(f.lang) || { lang: f.lang, files: 0, lines: 0, bytes: 0 };
    s.files++; s.lines += f.lines; s.bytes += f.bytes;
    langStats.set(f.lang, s);
  }
  const codeBytes = [...langStats.values()].reduce((s, l) => s + l.bytes, 0) || 1;
  const languages = [...langStats.values()].sort((a, b) => b.bytes - a.bytes).map((l) => ({ ...l, pct: Math.round((l.bytes / codeBytes) * 100) }));

  const { stack, manifests, depsByEco } = detectStack(root, files);
  const kinds = {};
  for (const f of files) kinds[f.kind] = (kinds[f.kind] || 0) + 1;
  const units = keepDocumentedUnits(partitionUnits(files, budget), files, exists(path.join(root, KB_DIR)) ? loadDocs(root) : [], budget);
  const unitOf = new Map();
  for (const u of units) for (const p of u.files) unitOf.set(p, u.id);
  const areas = planAreas(units, { ...AREA_DEFAULTS, ...(cfg.areas || {}) });

  const scan = {
    version: SCAN_VERSION,
    generated_at: nowIso(),
    ms: 0,
    name: projectName(root),
    is_git: index.isGit,
    git: gitSummary(root),
    unit_tokens: budget,
    totals: {
      files: files.length,
      analyzable: analyzable.length,
      bytes: analyzable.reduce((s, f) => s + f.bytes, 0),
      lines: analyzable.reduce((s, f) => s + f.lines, 0),
      tokens: estimateTokens(analyzable.reduce((s, f) => s + f.bytes, 0)),
      kinds,
    },
    languages,
    stack,
    manifests: manifests.map(({ specs, ...m }) => m),
    entry_points: findEntryPoints(files, manifests),
    docs: files.filter((f) => f.kind === 'doc' && (DOC_PATTERNS.test(f.path.slice(f.path.lastIndexOf('/') + 1)) || /^docs?\//i.test(f.path) || ADR_PATH.test(f.path))).map((f) => f.path).slice(0, 80),
    adrs: files.filter((f) => f.kind === 'doc' && ADR_PATH.test(f.path)).map((f) => f.path).slice(0, 80),
    harness: collectHarness(root, files),
    env: Object.entries(index.extra.env).map(([name, where]) => ({ name, files: where })).sort((a, b) => a.name.localeCompare(b.name)),
    skipped: {
      secret: files.filter((f) => f.kind === 'secret').map((f) => f.path),
      large: files.filter((f) => f.large).map((f) => ({ path: f.path, bytes: f.bytes })),
    },
    units,
    areas,
    files: files.map((f) => ({ path: f.path, bytes: f.bytes, lines: f.lines, kind: f.kind, lang: f.lang, analyzable: f.analyzable, unit: unitOf.get(f.path) || null, ...(f.large ? { large: true } : {}) })),
  };
  scan.ms = Date.now() - started;
  scan.paths_digest = pathsDigest(root);
  // Not serialized: raw material that signals.mjs turns into decision clues.
  Object.defineProperty(scan, 'raw', { value: { index, manifests, depsByEco }, enumerable: false });
  if (write && exists(path.join(root, KB_DIR))) writeJson(cachePath(root, 'scan.json'), scan);
  return scan;
}

/** Every candidate path with its size: cheap to compute, and different whenever a file was added, removed, renamed or resized. */
const pathsDigest = (root) => sha1(listPaths(root).map((p) => {
  try { return `${p}\t${fs.statSync(path.join(root, p)).size}`; } catch { return p; }
}).join('\n'));

/**
 * Cached scan if it still describes this tree, otherwise a fresh one. Playbooks use this so parallel agents do not
 * all rescan; a file added, removed, renamed or resized since the cache was written invalidates it.
 */
export function loadScan(root, { fresh = false } = {}) {
  if (!fresh) {
    const cached = readJson(cachePath(root, 'scan.json'));
    if (cached && cached.version === SCAN_VERSION && cached.paths_digest === pathsDigest(root)) return cached;
  }
  return runScan(root);
}

// ---------- rendering ----------

const STACK_LABELS = {
  framework: 'frameworks', data: 'data', api: 'API/network', ui: 'UI/state', jobs: 'background work', auth: 'auth', ai: 'AI',
  validation: 'validation', services: 'services', test: 'tests', build: 'build', lint: 'lint/format', infra: 'infra', ci: 'CI',
  package_manager: 'package managers',
};

export function stackLine(scan) {
  return Object.entries(STACK_LABELS)
    .filter(([k]) => scan.stack[k] && scan.stack[k].length)
    .map(([k, label]) => `${label}: ${scan.stack[k].join(', ')}`);
}

/** Markdown summary of the scan, embedded in playbooks. */
export function summarizeScan(scan) {
  const lines = [];
  const g = scan.git;
  if (g && g.head) {
    lines.push(`- **Repo**: \`${scan.name}\` · branch \`${g.branch}\` at \`${g.head.slice(0, 7)}\` · ${plural(g.commits, 'commit')} (${g.first} → ${g.last})${g.shallow ? ' · SHALLOW CLONE: history is truncated' : ''}${g.dirty ? ` · ${plural(g.dirty, 'uncommitted path')}` : ''}`);
  } else {
    lines.push(`- **Repo**: \`${scan.name}\` · ${g ? 'git repository with no commits yet' : 'not a git repository'} — history-based evidence is unavailable`);
  }
  const t = scan.totals;
  lines.push(`- **Size**: ${fmtNum(t.analyzable)} files to read (~${fmtTokens(t.tokens)} tokens, ${fmtNum(t.lines)} lines) of ${fmtNum(t.files)} total, in ${plural(scan.units.length, 'unit')}`);
  if (scan.languages.length) lines.push(`- **Languages**: ${scan.languages.slice(0, 8).map((l) => `${l.lang} ${l.pct}%`).join(' · ')}`);
  const stack = stackLine(scan);
  if (stack.length) lines.push(`- **Stack** (detected from manifests and file names — verify before repeating): ${stack.join(' · ')}`);
  if (scan.manifests.length) {
    lines.push(`- **Manifests**: ${scan.manifests.slice(0, 12).map((m) => `\`${m.path}\`${m.name ? ` (${m.name}${m.version ? '@' + m.version : ''})` : ''}`).join(', ')}${scan.manifests.length > 12 ? `, +${scan.manifests.length - 12} more` : ''}`);
    const rootPkg = scan.manifests.find((m) => m.path === 'package.json');
    if (rootPkg && rootPkg.scripts && Object.keys(rootPkg.scripts).length) {
      lines.push(`- **Root scripts**: ${Object.keys(rootPkg.scripts).slice(0, 20).map((s) => `\`${s}\``).join(' ')}`);
    }
  }
  if (scan.entry_points.length) lines.push(`- **Entry points** (heuristic): ${scan.entry_points.slice(0, 14).map((e) => `\`${e.path}\` (${e.reason})`).join('; ')}`);
  if (scan.docs.length) lines.push(`- **Existing docs**: ${scan.docs.slice(0, 14).map((d) => `\`${d}\``).join(', ')}${scan.docs.length > 14 ? `, +${scan.docs.length - 14} more` : ''}`);
  if (scan.adrs.length) lines.push(`- **Existing decision records**: ${plural(scan.adrs.length, 'file')} under ${[...new Set(scan.adrs.map((a) => '`' + a.slice(0, a.lastIndexOf('/') + 1) + '`'))].join(', ')} — import these, do not re-infer them`);
  if (scan.harness.agent.length) {
    const byTool = new Map();
    for (const h of scan.harness.agent) byTool.set(h.tool, [...(byTool.get(h.tool) || []), h.path]);
    lines.push(`- **Agent harness**: ${[...byTool].map(([tool, paths]) => `${tool}: ${paths.slice(0, 4).map((p) => '`' + p + '`').join(', ')}${paths.length > 4 ? ` +${paths.length - 4}` : ''}`).join(' · ')}`);
  } else {
    lines.push('- **Agent harness**: none found (no CLAUDE.md, AGENTS.md, rules, skills or MCP config)');
  }
  if (scan.harness.test.length) lines.push(`- **Test harness config**: ${scan.harness.test.slice(0, 10).map((p) => '`' + p + '`').join(', ')}`);
  if (scan.env.length) lines.push(`- **Env vars referenced**: ${scan.env.length} names (${scan.env.slice(0, 12).map((e) => e.name).join(', ')}${scan.env.length > 12 ? ', …' : ''}) — full list with usage sites in \`.context/.cache/scan.json\` under \`env\``);
  const k = t.kinds;
  const notRead = ['binary', 'lock', 'generated', 'vendored', 'asset', 'data'].filter((x) => k[x]).map((x) => `${k[x]} ${x}`);
  if (notRead.length) lines.push(`- **Not for reading**: ${notRead.join(', ')}`);
  if (scan.skipped.secret.length) lines.push(`- **Secret files — never open, never quote**: ${scan.skipped.secret.slice(0, 10).map((p) => '`' + p + '`').join(', ')}`);
  if (scan.skipped.large.length) lines.push(`- **Oversized text files** (skim only if relevant): ${scan.skipped.large.slice(0, 8).map((f) => '`' + f.path + '`').join(', ')}`);
  return lines.join('\n');
}
