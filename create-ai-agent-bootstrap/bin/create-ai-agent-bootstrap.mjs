#!/usr/bin/env node

import { spawn } from 'node:child_process';
import { access, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import readline from 'node:readline/promises';

const DEFAULT_TEMPLATE_REPO = 'https://github.com/mostafa8026/ai-agent-bootstrap.git';
const DEFAULT_TEMPLATE_BRANCH = 'main';

function printHelp() {
  console.log(`Usage:
  npm create ai-agent-bootstrap@latest <project-name>
  npx create-ai-agent-bootstrap@latest <project-name>

Options:
  --repo <git-url>      Override template repository URL
  --branch <name>       Clone a specific template branch (default: main)
  -h, --help            Show this help message
`);
}

function fail(message) {
  throw new Error(message);
}

function toValidPackageName(projectName) {
  return projectName
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/^[._]+/, '')
    .replace(/[^a-z0-9._-]/g, '-');
}

function parseArgs(argv) {
  const args = {
    target: '',
    repo: DEFAULT_TEMPLATE_REPO,
    branch: DEFAULT_TEMPLATE_BRANCH,
    help: false,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];

    if (token === '-h' || token === '--help') {
      args.help = true;
      continue;
    }

    if (token === '--repo') {
      const value = argv[index + 1];
      if (!value) fail('Missing value for --repo');
      args.repo = value;
      index += 1;
      continue;
    }

    if (token.startsWith('--repo=')) {
      args.repo = token.slice('--repo='.length);
      continue;
    }

    if (token === '--branch') {
      const value = argv[index + 1];
      if (!value) fail('Missing value for --branch');
      args.branch = value;
      index += 1;
      continue;
    }

    if (token.startsWith('--branch=')) {
      args.branch = token.slice('--branch='.length);
      continue;
    }

    if (token.startsWith('-')) {
      fail(`Unknown option: ${token}`);
    }

    if (args.target) {
      fail('Project name must be a single argument');
    }
    args.target = token;
  }

  return args;
}

async function pathExists(targetPath) {
  try {
    await access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function ensureTargetDirectoryIsUsable(targetDir) {
  if (!(await pathExists(targetDir))) {
    return;
  }

  const targetStat = await stat(targetDir);
  if (!targetStat.isDirectory()) {
    fail(`Target exists and is not a directory: ${targetDir}`);
  }

  const entries = await readdir(targetDir);
  if (entries.length > 0) {
    fail(`Target directory is not empty: ${targetDir}`);
  }
}

async function runCommand(command, args, cwd = process.cwd()) {
  await new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      stdio: 'inherit',
    });

    child.on('error', reject);
    child.on('exit', (exitCode) => {
      if (exitCode === 0) {
        resolve();
        return;
      }
      reject(new Error(`Command failed: ${command} ${args.join(' ')}`));
    });
  });
}

async function askProjectName() {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  try {
    return (await rl.question('Project name: ')).trim();
  } finally {
    rl.close();
  }
}

async function updatePackageName(projectRoot, packageName) {
  const packageJsonPath = path.join(projectRoot, 'package.json');
  const exists = await pathExists(packageJsonPath);
  if (!exists) {
    return;
  }

  const packageJsonRaw = await readFile(packageJsonPath, 'utf8');
  const packageJson = JSON.parse(packageJsonRaw);
  packageJson.name = packageName;
  await writeFile(packageJsonPath, `${JSON.stringify(packageJson, null, 2)}\n`, 'utf8');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    return;
  }

  const targetInput = args.target || (await askProjectName());
  if (!targetInput) {
    fail('Project name is required');
  }

  const targetDir = path.resolve(process.cwd(), targetInput);
  await ensureTargetDirectoryIsUsable(targetDir);

  const projectName = targetInput === '.' ? path.basename(process.cwd()) : path.basename(targetInput);
  const packageName = toValidPackageName(projectName);
  if (!packageName) {
    fail(`Could not derive a valid package name from "${projectName}"`);
  }

  console.log(`\nScaffolding "${projectName}" from: ${args.repo}`);
  await runCommand('git', ['clone', '--depth', '1', '--branch', args.branch, args.repo, targetDir]);

  await rm(path.join(targetDir, '.git'), { recursive: true, force: true });
  await rm(path.join(targetDir, 'create-ai-agent-bootstrap'), { recursive: true, force: true });
  await updatePackageName(targetDir, packageName);

  console.log('\nProject created successfully.');
  if (packageName !== projectName) {
    console.log(`package.json name was normalized to "${packageName}".`);
  }

  const relativeDir = path.relative(process.cwd(), targetDir) || '.';
  console.log('\nNext steps:');
  if (relativeDir !== '.') {
    console.log(`  cd ${relativeDir}`);
  }
  console.log('  npm ci');
  console.log('  cp .env.sample .env');
}

main().catch((error) => {
  console.error(`\nError: ${error.message}`);
  process.exit(1);
});
