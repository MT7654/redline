import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

const root = new URL('../', import.meta.url);
let apiKey;
try {
  const dotenv = readFileSync(new URL('.env', root), 'utf8');
  apiKey = parseEnv(dotenv).INWORLD_API_KEY?.trim();
} catch {
  console.error('Inworld MCP could not read the project .env file.');
  process.exit(1);
}

if (!apiKey) {
  console.error('Inworld MCP requires INWORLD_API_KEY in the project .env file.');
  process.exit(1);
}

// Run the npm package's inworld entry point directly to avoid Windows shell quoting.
const cli = fileURLToPath(new URL('node_modules/@inworld/cli/dist/index.js', root));
const server = spawn(process.execPath, [cli, 'mcp'], {
  cwd: fileURLToPath(root),
  env: { ...process.env, INWORLD_API_KEY: apiKey, DISABLE_TELEMETRY: '1' },
  stdio: 'inherit',
  windowsHide: true,
});

server.on('error', () => {
  console.error('Inworld MCP could not start the local CLI.');
  process.exitCode = 1;
});
server.on('exit', (code) => {
  process.exitCode = code ?? 1;
});
