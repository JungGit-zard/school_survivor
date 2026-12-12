#!/usr/bin/env node
// Builds the side-by-side QA app (com.jungyoon.zombieschool.qa, "좀비학교 QA") as a
// debug-signed APK. Separate from the release pipeline on purpose:
//   - no prebuild/postbuild release guards, no release .env gate
//   - web bundle goes to dist-qa/ (never dist/)
//   - Gradle runs `assembleQa -PezsQaApp`; release build type/keystore are never touched
//
// Usage:  npm run build:qa-apk [-- --env-file <path-to-.env>] [-- --skip-web]
// Output: dist-qa-apk/ezs-qa-<versionName>-<YYYYMMDD_HHMM>-<sha12>.apk (path printed at the end)
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const androidDir = path.join(root, 'android')
const appDir = path.join(androidDir, 'app')
const webOut = path.join(root, 'dist-qa')
const qaAssets = path.join(appDir, 'src', 'qa', 'assets')
const apkOutDir = path.join(root, 'dist-qa-apk')
const BASE_APP_ID = 'com.jungyoon.zombieschool'
const QA_APP_ID = `${BASE_APP_ID}.qa`
const QA_APP_NAME = '좀비학교 QA'
const DEFAULT_SDK = 'C:/Users/admin/AppData/Local/Android/Sdk'
const DEFAULT_JDK = 'C:/Program Files/Android/Android Studio/jbr'

const args = process.argv.slice(2)
const argValue = (name) => {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : undefined
}
const skipWeb = args.includes('--skip-web')

function step(msg) {
  console.log(`\n[build-qa-apk] ${msg}`)
}

function fail(msg) {
  console.error(`\n[build-qa-apk] FAIL: ${msg}`)
  process.exit(1)
}

function run(cmd, cmdArgs, opts) {
  const res = spawnSync(cmd, cmdArgs, { stdio: 'inherit', ...opts })
  if (res.error) fail(`${cmd} could not start: ${res.error.message}`)
  if (res.status !== 0) fail(`${cmd} ${cmdArgs.join(' ')} exited with ${res.status}`)
}

function parseDotEnv(text) {
  const env = {}
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/)
    if (!m) continue
    let v = m[2].trim()
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1)
    env[m[1]] = v
  }
  return env
}

// ---- 1. Web bundle (VITE_QA_APP=1) -> dist-qa/ ----
const webEnv = { ...process.env, VITE_QA_APP: '1' }
const localEnv = path.join(root, '.env')
const extraEnvFile = argValue('--env-file') || process.env.EZS_QA_ENV_FILE
if (!fs.existsSync(localEnv)) {
  if (extraEnvFile && fs.existsSync(extraEnvFile)) {
    const parsed = parseDotEnv(fs.readFileSync(extraEnvFile, 'utf8'))
    let n = 0
    for (const [k, v] of Object.entries(parsed)) {
      if (k.startsWith('VITE_') && webEnv[k] === undefined) {
        webEnv[k] = v
        n += 1
      }
    }
    console.log(`[build-qa-apk] Firebase web config: ${n} VITE_* keys from ${extraEnvFile} (values not printed)`)
  } else {
    console.warn('[build-qa-apk] WARNING: no .env and no --env-file: Firebase web config is empty, so sign-in will not work in this APK.')
  }
} else {
  console.log('[build-qa-apk] Firebase web config: project .env')
}

if (!skipWeb) {
  step('vite build (VITE_QA_APP=1) -> dist-qa/')
  run(process.execPath, [path.join(root, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--outDir', 'dist-qa', '--emptyOutDir'], {
    cwd: root,
    env: webEnv,
  })
}
if (!fs.existsSync(path.join(webOut, 'index.html'))) fail('dist-qa/index.html missing; web build did not produce output')

// ---- 2. Copy web bundle + Capacitor config into the qa source set (what `cap copy` does) ----
step('copy dist-qa -> android/app/src/qa/assets/public (+ capacitor config/plugins)')
fs.rmSync(qaAssets, { recursive: true, force: true })
fs.mkdirSync(qaAssets, { recursive: true })
fs.cpSync(webOut, path.join(qaAssets, 'public'), { recursive: true })

const capConfig = JSON.parse(fs.readFileSync(path.join(root, 'capacitor.config.json'), 'utf8'))
capConfig.appId = QA_APP_ID
capConfig.appName = QA_APP_NAME
capConfig.webDir = 'dist-qa'
fs.writeFileSync(path.join(qaAssets, 'capacitor.config.json'), `${JSON.stringify(capConfig, null, 2)}\n`)

const plugins = [
  {
    pkg: '@capacitor-firebase/authentication',
    classpath: 'io.capawesome.capacitorjs.plugins.firebase.authentication.FirebaseAuthenticationPlugin',
  },
]
for (const p of plugins) {
  const javaFile = path.join(root, 'node_modules', p.pkg, 'android', 'src', 'main', 'java', ...p.classpath.split('.')) + '.java'
  if (!fs.existsSync(javaFile)) fail(`Capacitor plugin class not found: ${javaFile}`)
}
fs.writeFileSync(path.join(qaAssets, 'capacitor.plugins.json'), `${JSON.stringify(plugins, null, '\t')}\n`)

// google-services plugin needs a client entry for the .qa package. This is a local build
// input only (gitignored); it registers nothing with Firebase.
const gs = JSON.parse(fs.readFileSync(path.join(appDir, 'google-services.json'), 'utf8'))
for (const client of gs.client ?? []) {
  const info = client.client_info?.android_client_info
  if (info?.package_name === BASE_APP_ID) info.package_name = QA_APP_ID
}
fs.writeFileSync(path.join(appDir, 'src', 'qa', 'google-services.json'), `${JSON.stringify(gs, null, 2)}\n`)

// ---- 3. Gradle assembleQa (debug key) ----
step('gradlew assembleQa -PezsQaApp')
const gradleEnv = { ...process.env }
if (!gradleEnv.JAVA_HOME && fs.existsSync(DEFAULT_JDK)) gradleEnv.JAVA_HOME = DEFAULT_JDK
if (!gradleEnv.ANDROID_HOME && !fs.existsSync(path.join(androidDir, 'local.properties'))) gradleEnv.ANDROID_HOME = DEFAULT_SDK
const isWin = process.platform === 'win32'
// Absolute path: cmd.exe may not search the cwd (NoDefaultCurrentDirectoryInExePath).
run(isWin ? `"${path.join(androidDir, 'gradlew.bat')}"` : path.join(androidDir, 'gradlew'), ['assembleQa', '-PezsQaApp=1', '--no-daemon'], {
  cwd: androidDir,
  env: gradleEnv,
  shell: isWin,
})

// ---- 4. Freeze APK identity under a unique name ----
const builtApk = path.join(appDir, 'build', 'outputs', 'apk', 'qa', 'app-qa.apk')
if (!fs.existsSync(builtApk)) fail(`APK not found at ${builtApk}`)
const buf = fs.readFileSync(builtApk)
const sha256 = crypto.createHash('sha256').update(buf).digest('hex')
const versionName = (fs.readFileSync(path.join(appDir, 'build.gradle'), 'utf8').match(/versionName\s+"([^"]+)"/) || [])[1] || 'unknown'
const d = new Date()
const pad = (n) => String(n).padStart(2, '0')
const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}`
fs.mkdirSync(apkOutDir, { recursive: true })
const finalApk = path.join(apkOutDir, `ezs-qa-${versionName}-${stamp}-${sha256.slice(0, 12)}.apk`)
fs.copyFileSync(builtApk, finalApk)

console.log('\n[build-qa-apk] DONE')
console.log(`  package : ${QA_APP_ID} ("${QA_APP_NAME}", debug-signed)`)
console.log(`  apk     : ${finalApk}`)
console.log(`  size    : ${buf.length} bytes (${(buf.length / 1024 / 1024).toFixed(1)} MB)`)
console.log(`  sha256  : ${sha256}`)
