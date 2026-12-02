// Generates src/api/generated/schema.d.ts from the backend OpenAPI document.
// Usage: OPENAPI_URL=http://localhost:8080/openapi.json npm run generate:types
// Without OPENAPI_URL it reads the schema from `python -c "app.openapi()"` inside a backend image
// named by QUEEZO_BACKEND_IMAGE (default queezo-backend). The hand-written types in src/api/types.ts
// remain the source of truth for the app; the generated file is a reference for drift checks.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const url = process.env.OPENAPI_URL;
let schema;
if (url) {
  schema = await (await fetch(url)).text();
} else {
  schema = execFileSync('docker', ['run', '--rm', '-e', 'DATABASE_URL=sqlite:////tmp/o.db', process.env.QUEEZO_BACKEND_IMAGE ?? 'queezo-backend',
    'python', '-c', 'import json;from app.main import app;print(json.dumps(app.openapi()))'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}
const input = join(tmpdir(), 'queezo-openapi.json');
writeFileSync(input, schema);
mkdirSync('src/api/generated', { recursive: true });
execFileSync('npx', ['--yes', 'openapi-typescript@7.9.1', input, '-o', 'src/api/generated/schema.d.ts'], { stdio: 'inherit', shell: true });
