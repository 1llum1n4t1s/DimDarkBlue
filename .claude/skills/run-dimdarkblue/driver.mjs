// テーマを専用プロファイルの Chrome for Testing へ読み込み、枠とツールバーの色が変わることを確かめて撮影する（Windows・Bun 専用）。
// 使い方（リポジトリ直下）: PUPPETEER_FROM=<puppeteer を導入済みのフォルダー> bun --no-env-file .claude/skills/run-dimdarkblue/driver.mjs [出力先フォルダー]
// 専用の Windows デスクトップ（run-skills）で動くので使用中の画面には出ない。PrintWindow で Chrome の窓だけを撮る。
// キー入力・マウス操作・前面化はしない。外部通信は遮断する。
import { dlopen, FFIType, JSCallback, ptr, toArrayBuffer } from "bun:ffi";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { deflateSync } from "node:zlib";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
// --on-desktop <ログ> は内部用。別デスクトップの中で動いている印と、出力の書き先
const flag = process.argv.indexOf("--on-desktop");
const desktopLog = flag < 0 ? undefined : process.argv.splice(flag, 2)[1];
const outDir = path.resolve(process.argv[2] ?? path.join(os.tmpdir(), "run-dimdarkblue"));
fs.mkdirSync(outDir, { recursive: true });

// 使用中の画面に窓を出さないため、自分自身を専用の Windows デスクトップで動かし直す。起動した Chrome もそこに出る
if (!desktopLog) process.exit(runOnDesktop("run-skills"));
for (const name of ["log", "error"]) console[name] = (...a) => fs.appendFileSync(desktopLog, a.join(" ") + "\n");
process.on("uncaughtException", (e) => { console.error(e.stack ?? e); process.exit(1); });
process.on("unhandledRejection", (e) => { console.error(e?.stack ?? e); process.exit(1); });

function runOnDesktop(name) {
  const wide = (s) => Buffer.from(s + "\0", "utf16le");
  const u = dlopen("user32.dll", {
    CreateDesktopW: { args: [FFIType.ptr, FFIType.u64, FFIType.u64, FFIType.u32, FFIType.u32, FFIType.u64], returns: FFIType.u64 },
    CloseDesktop: { args: [FFIType.u64], returns: FFIType.i32 },
  }).symbols;
  const k = dlopen("kernel32.dll", {
    CreateProcessW: { args: [FFIType.u64, FFIType.ptr, FFIType.u64, FFIType.u64, FFIType.i32, FFIType.u32, FFIType.u64, FFIType.u64, FFIType.ptr, FFIType.ptr], returns: FFIType.i32 },
    WaitForSingleObject: { args: [FFIType.u64, FFIType.u32], returns: FFIType.u32 },
    GetExitCodeProcess: { args: [FFIType.u64, FFIType.ptr], returns: FFIType.i32 },
    CloseHandle: { args: [FFIType.u64], returns: FFIType.i32 },
  }).symbols;
  const desktop = u.CreateDesktopW(ptr(wide(name)), 0n, 0n, 0, 0x10000000, 0n);
  if (!desktop) throw new Error("CreateDesktopW に失敗");
  const log = path.join(outDir, `driver-${process.pid}.log`);
  try {
    const desktopName = wide(`WinSta0\\${name}`);
    const startup = new DataView(new ArrayBuffer(104)); // STARTUPINFOW（x64）
    startup.setUint32(0, 104, true);
    startup.setBigUint64(16, BigInt(ptr(desktopName)), true);
    const info = new BigUint64Array(3); // PROCESS_INFORMATION
    const command = wide(`"${process.execPath}" --no-env-file "${fileURLToPath(import.meta.url)}" "${outDir}" --on-desktop "${log}"`);
    const flags = 0x08000000; // CREATE_NO_WINDOW
    if (!k.CreateProcessW(0n, ptr(command), 0n, 0n, 0, flags, 0n, 0n, ptr(new Uint8Array(startup.buffer)), ptr(info))) throw new Error("CreateProcessW に失敗");
    k.WaitForSingleObject(info[0], 0xffffffff);
    const code = new Uint32Array(1);
    k.GetExitCodeProcess(info[0], ptr(code));
    k.CloseHandle(info[1]); k.CloseHandle(info[0]);
    if (fs.existsSync(log)) { process.stdout.write(fs.readFileSync(log, "utf8")); fs.rmSync(log); }
    return code[0];
  } finally {
    u.CloseDesktop(desktop);
  }
}
if (!process.env.PUPPETEER_FROM) throw new Error("PUPPETEER_FROM に puppeteer を導入済みのフォルダーを指定してください");
const req = createRequire(path.join(path.resolve(process.env.PUPPETEER_FROM), "package.json"));
const mod = await import(pathToFileURL(req.resolve("puppeteer")).href);
const puppeteer = mod.default ?? mod;

// ---- Win32（撮影だけに使う） ----
const user32 = dlopen("user32.dll", {
  SetProcessDpiAwarenessContext: { args: [FFIType.i64], returns: FFIType.i32 },
  EnumWindows: { args: [FFIType.function, FFIType.i64], returns: FFIType.i32 },
  GetWindowThreadProcessId: { args: [FFIType.u64, FFIType.ptr], returns: FFIType.u32 },
  IsWindowVisible: { args: [FFIType.u64], returns: FFIType.i32 },
  GetWindowRect: { args: [FFIType.u64, FFIType.ptr], returns: FFIType.i32 },
  PrintWindow: { args: [FFIType.u64, FFIType.u64, FFIType.u32], returns: FFIType.i32 },
  GetDC: { args: [FFIType.u64], returns: FFIType.u64 },
  ReleaseDC: { args: [FFIType.u64, FFIType.u64], returns: FFIType.i32 },
}).symbols;
const gdi32 = dlopen("gdi32.dll", {
  CreateCompatibleDC: { args: [FFIType.u64], returns: FFIType.u64 },
  CreateDIBSection: { args: [FFIType.u64, FFIType.ptr, FFIType.u32, FFIType.ptr, FFIType.u64, FFIType.u32], returns: FFIType.u64 },
  SelectObject: { args: [FFIType.u64, FFIType.u64], returns: FFIType.u64 },
  DeleteObject: { args: [FFIType.u64], returns: FFIType.i32 },
  DeleteDC: { args: [FFIType.u64], returns: FFIType.i32 },
}).symbols;
user32.SetProcessDpiAwarenessContext(-4n);

function windowOf(pid) {
  let found;
  const pidBuf = new Uint32Array(1), rect = new Int32Array(4);
  const cb = new JSCallback((hwnd) => {
    user32.GetWindowThreadProcessId(hwnd, ptr(pidBuf));
    if (pidBuf[0] !== pid || !user32.IsWindowVisible(hwnd)) return 1;
    user32.GetWindowRect(hwnd, ptr(rect));
    if (rect[2] - rect[0] > 400 && rect[3] - rect[1] > 300) found = hwnd;
    return 1;
  }, { args: [FFIType.u64, FFIType.i64], returns: FFIType.i32 });
  user32.EnumWindows(cb.ptr, 0n);
  cb.close();
  if (!found) throw new Error("Chrome の窓が見つかりません");
  return found;
}

function capture(hwnd) {
  const rect = new Int32Array(4);
  user32.GetWindowRect(hwnd, ptr(rect));
  const w = rect[2] - rect[0], h = rect[3] - rect[1];
  const info = new DataView(new ArrayBuffer(40));
  info.setUint32(0, 40, true); info.setInt32(4, w, true); info.setInt32(8, -h, true);
  info.setUint16(12, 1, true); info.setUint16(14, 32, true);
  const screen = user32.GetDC(0n), dc = gdi32.CreateCompatibleDC(screen), bits = new BigUint64Array(1);
  const bmp = gdi32.CreateDIBSection(screen, ptr(info), 0, ptr(bits), 0n, 0);
  const old = gdi32.SelectObject(dc, bmp);
  const ok = user32.PrintWindow(hwnd, dc, 2); // PW_RENDERFULLCONTENT
  const bgra = new Uint8Array(toArrayBuffer(Number(bits[0]), 0, w * h * 4)).slice();
  gdi32.SelectObject(dc, old); gdi32.DeleteObject(bmp); gdi32.DeleteDC(dc); user32.ReleaseDC(0n, screen);
  if (!ok) throw new Error("PrintWindow に失敗");
  return { w, h, bgra };
}

function savePng({ w, h, bgra }, file) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const s = (y * w + x) * 4, d = y * (w * 3 + 1) + 1 + x * 3;
    raw[d] = bgra[s + 2]; raw[d + 1] = bgra[s + 1]; raw[d + 2] = bgra[s];
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(Bun.hash.crc32(body) >>> 0, body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(w, 0); header.writeUInt32BE(h, 4); header[8] = 8; header[9] = 2;
  fs.writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]));
  console.log(`撮影: ${file}`);
}

// 上端 120px の中で、その色の画素が占める割合
function ratio({ w, bgra }, [r, g, b]) {
  let n = 0;
  for (let i = 0; i < w * 120; i++) if (bgra[i * 4] === b && bgra[i * 4 + 1] === g && bgra[i * 4 + 2] === r) n++;
  return n / (w * 120);
}

// Windows アカウントのロック防止: 起動前に Local State を書く（省かない）
const work = fs.mkdtempSync(path.join(outDir, "work-"));
const profile = path.join(work, "profile"), ext = path.join(work, "theme");
fs.mkdirSync(profile);
fs.writeFileSync(path.join(profile, "Local State"), JSON.stringify({
  password_manager: { os_password_blank: false, os_password_last_changed: "9223372036854775000" },
}));
// Chrome は読み込んだフォルダーに Cached Theme.pak を書くので、コピーを読み込む
for (const name of ["manifest.json", "_locales", "icons"]) fs.cpSync(path.join(REPO, name), path.join(ext, name), { recursive: true });
const manifest = JSON.parse(fs.readFileSync(path.join(ext, "manifest.json"), "utf8"));
const { frame, frame_inactive, toolbar } = manifest.theme.colors;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let browser;
try {
  browser = await puppeteer.launch({
    headless: false, pipe: true, enableExtensions: true, userDataDir: profile, defaultViewport: null,
    args: ["--window-position=0,0", "--window-size=1100,600", "--force-device-scale-factor=1",
      "--host-resolver-rules=MAP * ~NOTFOUND", "--lang=en-US", "--no-first-run"],
  });
  const pid = browser.process().pid;
  console.log(`起動: ${await browser.version()} PID ${pid}`);
  await sleep(2500);
  const hwnd = windowOf(pid);
  const before = capture(hwnd);
  savePng(before, path.join(outDir, "before.png"));
  const installed = await browser.installExtension(ext);
  console.log(`読み込み: テーマ ID ${installed.id ?? installed} v${manifest.version}`);
  await sleep(3000);
  const after = capture(hwnd);
  savePng(after, path.join(outDir, "after.png"));
  const result = {
    frame: Math.max(ratio(after, frame), ratio(after, frame_inactive)),
    toolbar: ratio(after, toolbar),
    frameBefore: Math.max(ratio(before, frame), ratio(before, frame_inactive)),
  };
  console.log(`上端 120px の画素の割合: 読み込み前の枠色 ${result.frameBefore.toFixed(3)} → 枠色 ${result.frame.toFixed(3)} / ツールバー色 ${result.toolbar.toFixed(3)}`);
  if (result.frameBefore > 0.01 || result.frame < 0.1 || result.toolbar < 0.1) throw new Error("テーマの色が反映されていません");
} finally {
  await browser?.close(); // この driver が起動した Chrome だけが終了する
  fs.rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
console.log("OK");
