#!/usr/bin/env node
// Atajos de la IaC de Eco-clip. Los mismos comandos en Windows, macOS y Linux:
//   node cdk.mjs <comando> [stack] [opciones de cdk]
// Es lo que corre make, y también la app de `npx cdk ...` ("app" en cdk.json): ahí
// prepara lo que falte (dependencias, venv de Python) y compila la Lambda.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const INFRA = dirname(fileURLToPath(import.meta.url));
const ROOT = dirname(INFRA);
const WINDOWS = process.platform === "win32";
const VENV = join(INFRA, ".venv");
const VENV_PYTHON = WINDOWS ? join(VENV, "Scripts", "python.exe") : join(VENV, "bin", "python");
const MIN_NODE = 24;
const MIN_PYTHON = [3, 11];

// Argumentos fijos de cada comando de CDK. `all`: exige --all para tomar los dos stacks
// (diff y drift ya lo hacen solos).
const CDK_COMMANDS = {
  bootstrap: { args: [] },
  synth: { args: ["--strict", "-q"] },
  list: { args: [] },
  diff: { args: [] },
  deploy: { args: ["--require-approval", "broadening"], all: true },
  drift: { args: [] },
  destroy: { args: [], all: true },
};

const HELP = `Uso: node cdk.mjs <comando> [EcoClipStorage|EcoClipPipeline] [opciones]

  install    Prepara todo: npm ci, CLI de CDK y venv de Python
  build      Compila la Lambda (npm run build:pipeline)
  bootstrap  Una vez por cuenta y región
  synth      Genera las plantillas en cdk.out (no toca la cuenta)
  list       Muestra los stacks
  diff       Compara el código con lo desplegado
  deploy     Despliega (pide confirmación de cambios de IAM)
  drift      Detecta cambios hechos a mano en la cuenta
  destroy    Borra los stacks (el bucket queda salvo destroyBucket=true)
  clean      Borra cdk.out y .build

Opciones:
  --profile <perfil>   Perfil de AWS (sin esto: AWS_PROFILE o default)
  --region <región>    Default us-east-1
  -c "clave=valor"     Parámetro de contexto, repetible (ver README.md)
  Cualquier otra opción pasa tal cual al CLI de CDK.`;

function fail(message) {
  console.error(`Error: ${message}`);
  process.exit(1);
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: INFRA, stdio: "inherit", ...options });
  if (result.error) fail(`no se pudo ejecutar ${command}: ${result.error.message}`);
  if (result.status !== 0) process.exit(result.status ?? 1);
}

// En Windows npm es npm.cmd y solo arranca a través de una shell. Pasar acá solo
// comandos fijos: lo que escribe la persona nunca llega a la shell.
function npm(command, cwd) {
  run(`npm ${command}`, [], { cwd, shell: true });
}

function findPython() {
  const candidates = WINDOWS
    ? [["py", "-3"], ["python"], ["python3"]]
    : [["python3"], ["python"], ["python3.14"], ["python3.13"], ["python3.12"], ["python3.11"]];
  if (process.env.PYTHON) candidates.unshift([process.env.PYTHON]);
  for (const [command, ...args] of candidates) {
    const probe = spawnSync(command, [...args, "-c", "import sys; print(*sys.version_info[:2])"], { encoding: "utf8" });
    if (probe.status !== 0) continue;
    const [major, minor] = probe.stdout.trim().split(" ").map(Number);
    if (major === MIN_PYTHON[0] && minor >= MIN_PYTHON[1]) return [command, ...args];
  }
  return fail(
    `no encuentro Python ${MIN_PYTHON.join(".")} o más nuevo. Instalarlo, o indicar cuál usar con la variable de entorno PYTHON.`,
  );
}

function ensureVenv() {
  const requirements = readFileSync(join(INFRA, "requirements.txt"), "utf8");
  const stamp = join(VENV, ".installed");
  // Un venv creado en otro sistema operativo no tiene este python: se rehace.
  if (!existsSync(VENV_PYTHON)) {
    const [command, ...args] = findPython();
    run(command, [...args, "-m", "venv", "--clear", VENV]);
  }
  if (existsSync(stamp) && readFileSync(stamp, "utf8") === requirements) return;
  run(VENV_PYTHON, ["-m", "pip", "install", "-q", "--disable-pip-version-check", "-r", "requirements.txt"]);
  writeFileSync(stamp, requirements);
}

function ensureCdkCli() {
  const { devDependencies } = JSON.parse(readFileSync(join(INFRA, "package.json"), "utf8"));
  const installed = join(INFRA, "node_modules", "aws-cdk", "package.json");
  if (existsSync(installed) && JSON.parse(readFileSync(installed, "utf8")).version === devDependencies["aws-cdk"]) return;
  npm("ci --no-audit --no-fund", INFRA);
}

function build() {
  if (!existsSync(join(ROOT, "node_modules", "esbuild"))) npm("ci", ROOT);
  npm("run -s build:pipeline", ROOT);
}

function cdk(command, userArgs) {
  const { args, all } = CDK_COMMANDS[command];
  const rest = [];
  let region = "us-east-1";
  for (let i = 0; i < userArgs.length; i++) {
    if (userArgs[i] === "--region") region = userArgs[++i];
    else if (userArgs[i].startsWith("--region=")) region = userArgs[i].slice("--region=".length);
    else rest.push(userArgs[i]);
  }
  if (!region) fail("--region necesita un valor.");
  process.env.AWS_REGION = region;
  process.env.CDK_DEFAULT_REGION = region;

  const hasStack = rest.some((arg) => arg === "--all" || /^EcoClip\w*$/.test(arg));
  ensureCdkCli();
  const cli = join(INFRA, "node_modules", "aws-cdk", "bin", "cdk");
  run(process.execPath, [cli, command, ...args, ...(all && !hasStack ? ["--all"] : []), ...rest]);
}

const [command = "help", ...userArgs] = process.argv.slice(2);

if (command === "help" || command === "--help" || command === "-h") {
  console.log(HELP);
} else if (Number(process.versions.node.split(".")[0]) < MIN_NODE) {
  fail(`hace falta Node ${MIN_NODE} o más nuevo (este es ${process.versions.node}).`);
} else if (command === "app") {
  // Lo llama el CLI de CDK en todos los comandos, también en bootstrap.
  ensureVenv();
  build();
  run(VENV_PYTHON, ["app.py"], { env: { ...process.env, PYTHONUTF8: "1" } });
} else if (command === "install") {
  npm("ci", ROOT);
  ensureCdkCli();
  ensureVenv();
} else if (command === "build") {
  build();
} else if (command === "clean") {
  for (const dir of ["cdk.out", ".build"]) rmSync(join(INFRA, dir), { recursive: true, force: true });
} else if (Object.hasOwn(CDK_COMMANDS, command)) {
  cdk(command, userArgs);
} else {
  console.error(HELP);
  fail(`no existe el comando "${command}".`);
}
