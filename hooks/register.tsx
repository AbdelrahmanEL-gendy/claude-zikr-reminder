import type { EngineInterface, Register } from 'claude-code'

// The zikr island is a small desktop app: a pill on the edge of the screen.
// This mod opens it while a Claude session runs and closes it with the session.
//
// Where the island comes from, first that works:
//   1. the source folder with Electron installed (developing the mod)
//   2. a ready-to-run build this mod already downloaded (.island/v<version>)
//   3. a ready-to-run build downloaded now from the repository's releases,
//      with the system's own curl and unzip tools: no Node.js needed
//   4. installing Electron with npm, for computers with Node.js but no build

type Manifest = { version?: string; repository?: string | { url?: string } }
type Island = { argv: readonly string[] }

const root = ($: EngineInterface) => $.plugin.root
const overlayDir = ($: EngineInterface) => `${root($)}/overlay`
const soundsArg = ($: EngineInterface) => `--sounds=${root($)}/sounds`

async function manifest($: EngineInterface): Promise<Manifest> {
  try {
    return JSON.parse(String(await $.fs.read(`${root($)}/.claude-plugin/plugin.json`))) as Manifest
  } catch {
    return {}
  }
}

// The release asset for this computer: win32-x64, darwin-arm64 or darwin-x64.
async function target($: EngineInterface): Promise<{ name: string; isWindows: boolean } | undefined> {
  const machine = await $.session.machine()
  const isArm = /arm64|aarch64/i.test(machine.machine)
  if (machine.sysname === 'Windows_NT') return { name: 'win32-x64', isWindows: true }
  if (machine.sysname === 'Darwin') return { name: `darwin-${isArm ? 'arm64' : 'x64'}`, isWindows: false }
  return undefined
}

async function installDir($: EngineInterface): Promise<string> {
  return `${root($)}/.island/v${(await manifest($)).version ?? '0'}`
}

const exeIn = (dir: string, isWindows: boolean) =>
  isWindows ? `${dir}/Zikr Island.exe` : `${dir}/Zikr Island.app/Contents/MacOS/Zikr Island`

async function prebuilt($: EngineInterface): Promise<Island | undefined> {
  const t = await target($)
  if (!t) return undefined
  const exe = exeIn(await installDir($), t.isWindows)
  return (await $.fs.exists(exe)) ? { argv: [exe, soundsArg($)] } : undefined
}

async function fromSource($: EngineInterface): Promise<Island | undefined> {
  try {
    const rel = String(await $.fs.read(`${overlayDir($)}/node_modules/electron/path.txt`)).trim()
    return rel ? { argv: [`${overlayDir($)}/node_modules/electron/dist/${rel}`, overlayDir($), soundsArg($)] } : undefined
  } catch {
    return undefined
  }
}

// The source folder wins where it is set up (developing the mod), so edits show at once.
const installed = async ($: EngineInterface) => (await fromSource($)) ?? (await prebuilt($))

const quotePs = (s: string) => `'${s.replace(/'/g, "''")}'`
const quoteSh = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`

// First run on a machine: fetch the build for it and unpack it beside the mod.
async function download($: EngineInterface): Promise<Island | undefined> {
  const t = await target($)
  const m = await manifest($)
  const repo = typeof m.repository === 'string' ? m.repository : m.repository?.url
  if (!t || !repo || !m.version) return undefined
  const url = `${repo.replace(/\.git$/, '').replace(/\/$/, '')}/releases/download/v${m.version}/zikr-island-${t.name}.zip`
  const dir = await installDir($)
  const part = `${dir}.part`
  const zip = `${dir}.zip`
  $.ui.status('Zikr: downloading the island (first run only, about 140 MB)…')
  try {
    if (t.isWindows) {
      const script = [
        "$ErrorActionPreference = 'Stop'",
        `if (Test-Path -LiteralPath ${quotePs(part)}) { Remove-Item -LiteralPath ${quotePs(part)} -Recurse -Force }`,
        `New-Item -ItemType Directory -Force -Path ${quotePs(part)} | Out-Null`,
        `& "$env:SystemRoot\\System32\\curl.exe" -fsSL -o ${quotePs(zip)} ${quotePs(url)}`,
        'if ($LASTEXITCODE) { exit 1 }',
        `& "$env:SystemRoot\\System32\\tar.exe" -xf ${quotePs(zip)} -C ${quotePs(part)}`,
        'if ($LASTEXITCODE) { exit 1 }',
        `Remove-Item -LiteralPath ${quotePs(zip)} -Force`,
        `Move-Item -LiteralPath ${quotePs(part)} -Destination ${quotePs(dir)}`,
      ].join('; ')
      await $.process.run(['powershell.exe', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], {
        timeoutMs: 600_000,
      })
    } else {
      const script = [
        'set -e',
        `rm -rf ${quoteSh(part)}`,
        `mkdir -p ${quoteSh(part)}`,
        `curl -fsSL -o ${quoteSh(zip)} ${quoteSh(url)}`,
        `ditto -x -k ${quoteSh(zip)} ${quoteSh(part)}`,
        `rm -f ${quoteSh(zip)}`,
        `mv ${quoteSh(part)} ${quoteSh(dir)}`,
      ].join('; ')
      await $.process.run(['/bin/sh', '-c', script], { timeoutMs: 600_000 })
    }
  } catch {
    // Falls through to the next way below.
  } finally {
    $.ui.status(undefined)
  }
  return prebuilt($)
}

// Last resort: install Electron with npm (needs Node.js).
async function npmInstall($: EngineInterface): Promise<Island | undefined> {
  const isWindows = (await $.session.machine()).sysname === 'Windows_NT'
  const npm = isWindows ? ['cmd', '/c', 'npm'] : ['npm']
  $.ui.status('Zikr: setting up the island (first run only)…')
  try {
    const result = await $.process.run([...npm, 'install', '--no-audit', '--no-fund'], { cwd: overlayDir($), timeoutMs: 600_000 })
    if (result.exitCode === 0) {
      await $.process.run(['node', 'node_modules/electron/install.js'], { cwd: overlayDir($), timeoutMs: 600_000 })
    }
  } catch {
    // Reported below.
  } finally {
    $.ui.status(undefined)
  }
  return fromSource($)
}

async function launch($: EngineInterface, island: Island, extra: readonly string[]): Promise<void> {
  // The loop is the island's life: it ends when the island quits, and the
  // session ending (or this mod reloading) closes the island.
  for await (const _piece of $.process.spawn({ argv: [...island.argv, ...extra], cwd: root($) })) {
    // The island writes nothing worth keeping.
  }
}

async function start($: EngineInterface): Promise<void> {
  const island = (await installed($)) ?? (await download($)) ?? (await npmInstall($))
  if (island) await launch($, island, [])
  else $.ui.toast('Zikr island could not be set up on this computer. Check your internet connection, then reopen Claude.', { timeoutMs: 12000 })
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'zikr', description: 'Show a zikr on the island now' })
    void start($).catch(() => $.ui.toast('Zikr island could not start.'))
    return next(e)
  })

  on('command.run', { command: 'zikr' }, async $ => {
    const island = await installed($)
    if (!island) return { text: 'The zikr island is still being set up. Try again in a minute.' }
    void launch($, island, ['--show']).catch(() => undefined)
    return { text: 'Zikr shown on the island.' }
  })
}
