import { expect, test } from 'claude-code/testing'

type World = {
  system?: 'Windows_NT' | 'Darwin' | 'Linux'
  hasPrebuilt?: boolean
  hasSource?: boolean
  repository?: string
  downloadWorks?: boolean
}

function engine(on: any, world: World) {
  const spawned: string[][] = []
  const ran: string[][] = []
  let hasPrebuilt = world.hasPrebuilt ?? false
  const manifest = JSON.stringify({ name: 'zikr-reminder', version: '0.4.0', ...(world.repository ? { repository: world.repository } : {}) })

  on('command.register', () => ({ value: { command: 'zikr' } }))
  on('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  on('session.machine', () => ({
    value: { sysname: world.system ?? 'Windows_NT', release: '10', machine: world.system === 'Darwin' ? 'arm64' : 'x86_64', packageManagers: [], runtimes: [] },
  }))
  on('fs.read', (_: unknown, e: { path: string }) => {
    if (e.path.endsWith('plugin.json')) return { value: manifest }
    if (e.path.endsWith('electron/path.txt') && world.hasSource) return { value: 'electron.exe\n' }
    return { deny: 'ENOENT' }
  })
  on('fs.exists', (_: unknown, e: { path: string }) => ({ value: hasPrebuilt && /Zikr Island/.test(e.path) }))
  on('process.run', (_: unknown, e: { argv: string[] }) => {
    ran.push([...e.argv])
    if (world.downloadWorks && /curl/.test(e.argv.join(' '))) hasPrebuilt = true
    return { value: { exitCode: 0, stdout: '', stderr: '' } }
  })
  on('process.spawn', async function* (_: unknown, e: { argv: string[] }) {
    spawned.push([...e.argv])
    return { value: { code: 0, signal: null } }
  })
  on('ui.toast', () => ({ value: undefined }))
  on('ui.status', () => ({ value: undefined }))
  return { spawned, ran }
}

const start = ($: any) => $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
const settle = async () => {
  await new Promise(resolve => (globalThis as any).setTimeout(resolve, 100))
}

test('a downloaded build opens with the voice clips beside the mod', async ($, on) => {
  const { spawned, ran } = engine(on, { hasPrebuilt: true })
  await start($)
  await settle()

  expect(ran.length).toBe(0)
  expect(spawned[0]![0]).toMatch(/\.island\/v0\.4\.0\/Zikr Island\.exe$/)
  expect(spawned[0]![1]).toMatch(/^--sounds=.*\/sounds$/)
})

test('the first run downloads the Windows build with curl and tar, no Node.js', async ($, on) => {
  const { spawned, ran } = engine(on, { repository: 'https://github.com/someone/zikr-reminder', downloadWorks: true })
  await start($)
  await settle()

  const script = ran[0]!.join(' ')
  expect(ran[0]![0]).toBe('powershell.exe')
  expect(script).toContain('https://github.com/someone/zikr-reminder/releases/download/v0.4.0/zikr-island-win32-x64.zip')
  expect(script).toContain('tar.exe')
  expect(ran.some(argv => argv.includes('npm'))).toBe(false)
  expect(spawned[0]![0]).toMatch(/Zikr Island\.exe$/)
})

test('on a Mac it downloads the Apple silicon build and unpacks it with ditto', async ($, on) => {
  const { spawned, ran } = engine(on, { system: 'Darwin', repository: 'https://github.com/someone/zikr-reminder', downloadWorks: true })
  await start($)
  await settle()

  expect(ran[0]![0]).toBe('/bin/sh')
  expect(ran[0]![2]).toContain('zikr-island-darwin-arm64.zip')
  expect(ran[0]![2]).toContain('ditto -x -k')
  expect(spawned[0]![0]).toMatch(/Zikr Island\.app\/Contents\/MacOS\/Zikr Island$/)
})

test('without a release to download it falls back to npm', async ($, on) => {
  const { ran } = engine(on, {})
  await start($)
  await settle()

  expect(ran[0]).toEqual(['cmd', '/c', 'npm', 'install', '--no-audit', '--no-fund'])
})

test('/zikr asks the running island to show a zikr', async ($, on) => {
  const { spawned } = engine(on, { hasPrebuilt: true })
  await start($)
  await $.command.run({ command: 'zikr', args: '' } as never)
  await settle()

  expect(spawned.some(argv => argv.includes('--show'))).toBe(true)
})
