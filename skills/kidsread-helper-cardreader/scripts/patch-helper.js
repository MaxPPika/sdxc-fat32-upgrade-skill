#!/usr/bin/env node
'use strict';

/**
 * KIDsREAD 轉檔小幫手「讀卡機模式」修補腳本
 *
 * 將官方小幫手複製一份到 tools\kidsread-helper-cardreader\,
 * 並把副本內寫死的點讀筆 USB VID/PID (0C45:3201) 換成指定讀卡機的 VID/PID。
 * 原安裝檔完全不會被修改。
 *
 * 適用: KIDsREAD 轉檔小幫手 v1.0.0.2 (2026-09-15)
 * 需求: Node.js 18+ (Windows)
 */

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

// .NET single-file bundle v6 的 32-byte 簽章
const BUNDLE_SIGNATURE = Buffer.from([
  0x8b, 0x12, 0x02, 0xb9, 0x6a, 0x61, 0x20, 0x38, 0x72, 0x7b, 0x93, 0x02, 0x14, 0xd7, 0xa0, 0x32,
  0x13, 0xf5, 0xb9, 0xe6, 0xef, 0xae, 0x33, 0x18, 0xee, 0x3b, 0x2d, 0xce, 0x24, 0xb3, 0x6a, 0xae,
]);

const ORIGINAL_VID = 0x0c45; // SONiX (點讀筆)
const ORIGINAL_PID = 0x3201;
const EMBEDDED_DLL = 'KIDsREAD_AudioRenamer_WIN.dll';
const PATCHED_EXE = 'KIDsREAD_AudioRenamer_WIN_cardreader.exe';
const LAUNCHER_NAME = '啟動轉檔小幫手_讀卡機模式.cmd';
const SHORTCUT_NAME = 'KIDsREAD 轉檔小幫手(讀卡機模式).lnk';

function usage() {
  console.log(`用法:
  node patch-helper.js --vid <4位十六進位> --pid <4位十六進位> [選項]

必填:
  --vid <HEX>   讀卡機的 USB Vendor ID,例如 05E3
  --pid <HEX>   讀卡機的 USB Product ID,例如 0745

選項:
  --src <路徑>      官方 KIDsREAD_AudioRenamer_WIN.exe(或安裝資料夾)
                    預設自動找 Program Files (x86)\\KIDsREAD 轉檔小幫手
  --out <資料夾>    修改版輸出位置,預設 .\\tools\\kidsread-helper-cardreader
  --shortcut        一併在桌面建立「${SHORTCUT_NAME}」捷徑
  -h, --help        顯示本說明

說明:
  只會修改「副本」,官方安裝檔不動。小幫手更新後若程式碼改變,腳本會拒絕修改。`);
}

function parseHex(value, label) {
  const m = /^(?:0x)?([0-9a-fA-F]{1,4})$/.exec(String(value || '').trim());
  if (!m) throw new Error(`${label} 必須是 1~4 位十六進位數字,例如 05E3`);
  const n = parseInt(m[1], 16);
  if (n > 0xffff) throw new Error(`${label} 超出 16-bit 範圍`);
  return n;
}

function parseArgs(argv) {
  const opts = { shortcut: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') { opts.help = true; continue; }
    if (a === '--shortcut') { opts.shortcut = true; continue; }
    if (a === '--vid' || a === '--pid' || a === '--src' || a === '--out') {
      const v = argv[++i];
      if (v === undefined) throw new Error(`${a} 需要一個參數`);
      if (a === '--vid') opts.vid = parseHex(v, '--vid');
      else if (a === '--pid') opts.pid = parseHex(v, '--pid');
      else if (a === '--src') opts.src = v;
      else if (a === '--out') opts.out = v;
      continue;
    }
    throw new Error(`不認識的參數: ${a}`);
  }
  return opts;
}

function resolveSource(srcArg) {
  const exeName = 'KIDsREAD_AudioRenamer_WIN.exe';
  if (srcArg) {
    let p = path.resolve(srcArg);
    if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, exeName);
    if (!fs.existsSync(p)) throw new Error(`找不到指定的官方小幫手: ${p}`);
    return p;
  }
  const roots = [
    process.env['ProgramFiles(x86)'],
    process.env.ProgramFiles,
    'C:\\Program Files (x86)',
    'C:\\Program Files',
  ].filter(Boolean);
  for (const root of [...new Set(roots)]) {
    const p = path.join(root, 'KIDsREAD 轉檔小幫手', exeName);
    if (fs.existsSync(p)) return p;
  }
  throw new Error('找不到官方小幫手,請用 --src 指定 KIDsREAD_AudioRenamer_WIN.exe 的路徑');
}

function readBundleHeader(buf) {
  const sigPos = buf.lastIndexOf(BUNDLE_SIGNATURE);
  if (sigPos < 8) throw new Error('這個 exe 不是預期的 .NET 單檔打包格式(找不到 bundle 簽章)');
  const headerOffset = Number(buf.readBigInt64LE(sigPos - 8));
  if (!Number.isFinite(headerOffset) || headerOffset <= sigPos || headerOffset >= buf.length) {
    throw new Error('bundle 標頭偏移不正確,檔案格式可能已改變');
  }
  let p = headerOffset;
  const major = buf.readUInt32LE(p); p += 4;
  const minor = buf.readUInt32LE(p); p += 4;
  const fileCount = buf.readInt32LE(p); p += 4;
  if (major !== 6) throw new Error(`不支援的 bundle 版本 ${major}.${minor}(僅支援 6.x)`);
  if (fileCount <= 0 || fileCount > 5000) throw new Error(`bundle 檔案數異常: ${fileCount}`);
  function readString() {
    let len = 0, shift = 0, b;
    do {
      if (p >= buf.length) throw new Error('bundle 標頭損毀');
      b = buf[p++];
      len |= (b & 0x7f) << shift;
      shift += 7;
      if (shift > 35) throw new Error('bundle 字串長度異常');
    } while (b & 0x80);
    const s = buf.toString('utf8', p, p + len);
    p += len;
    return s;
  }
  readString(); // bundleId
  p += 8 * 5; // depsOffset, depsSize, rcOffset, rcSize, flags
  const entries = [];
  for (let i = 0; i < fileCount; i++) {
    const offset = Number(buf.readBigInt64LE(p)); p += 8;
    const size = Number(buf.readBigInt64LE(p)); p += 8;
    const compressedSize = Number(buf.readBigInt64LE(p)); p += 8;
    const type = buf.readUInt8(p); p += 1;
    const relPath = readString();
    entries.push({ offset, size, compressedSize, type, relPath });
  }
  return { major, minor, entries };
}

function extractEmbeddedDll(buf) {
  const { entries } = readBundleHeader(buf);
  const entry = entries.find((e) => e.relPath === EMBEDDED_DLL);
  if (!entry) throw new Error(`exe 內找不到 ${EMBEDDED_DLL},版本可能不同`);
  if (entry.compressedSize !== 0) {
    throw new Error('內嵌 DLL 是壓縮格式,這個版本無法安全修補');
  }
  if (entry.size <= 0 || entry.offset + entry.size > buf.length) {
    throw new Error('內嵌 DLL 的位置超出檔案範圍');
  }
  return { entry, dll: Buffer.from(buf.subarray(entry.offset, entry.offset + entry.size)) };
}

function findAll(haystack, needle) {
  const hits = [];
  let idx = -1;
  while ((idx = haystack.indexOf(needle, idx + 1)) >= 0) hits.push(idx);
  return hits;
}

function patchDll(dll, vid, pid) {
  const vidPattern = Buffer.from([0x20, ORIGINAL_VID & 0xff, (ORIGINAL_VID >> 8) & 0xff, 0x00, 0x00]);
  const pidPattern = Buffer.from([0x20, ORIGINAL_PID & 0xff, (ORIGINAL_PID >> 8) & 0xff, 0x00, 0x00]);
  const vidHits = findAll(dll, vidPattern);
  const pidHits = findAll(dll, pidPattern);
  if (vidHits.length !== 1 || pidHits.length !== 1) {
    throw new Error(
      '找不到預期的 VID/PID 程式碼(或已修改過)。\n' +
      '  小幫手版本可能已更新,請先重新分析再處理,不要盲改。\n' +
      `  符合筆數: VID=${vidHits.length}, PID=${pidHits.length}`
    );
  }
  const v = vidHits[0];
  const p = pidHits[0];
  // 驗證這兩個常數確實位於同一個建構子:
  //   ldarg.0; ldc.i4 ORIGINAL_VID; stfld ...; ldarg.0; ldc.i4 ORIGINAL_PID; stfld ...; call ...; ret
  const ok =
    dll[v - 1] === 0x02 && dll[v + 5] === 0x7d && dll[v + 10] === 0x02 &&
    p === v + 11 && dll[p + 5] === 0x7d && dll[p + 10] === 0x02 && dll[p + 11] === 0x28;
  if (!ok) {
    throw new Error('找到的常數位置不符合預期程式碼結構,為安全起見中止(未寫出任何檔案)');
  }
  dll.writeUInt32LE(vid, v + 1);
  dll.writeUInt32LE(pid, p + 1);
}

function makeLauncher(outDir) {
  const cmd = [
    '@echo off',
    'chcp 65001 >nul',
    'cd /d "%~dp0"',
    'set "DOTNET_ReadyToRun=0"',
    `start "" "%~dp0${PATCHED_EXE}"`,
    '',
  ].join('\r\n');
  fs.writeFileSync(path.join(outDir, LAUNCHER_NAME), cmd, 'utf8');
}

function createShortcut(outDir) {
  const psQuote = (s) => "'" + String(s).replace(/'/g, "''") + "'";
  const ps = [
    '$ws = New-Object -ComObject WScript.Shell;',
    "$desk = [Environment]::GetFolderPath('Desktop');",
    `$lnk = Join-Path $desk ${psQuote(SHORTCUT_NAME)};`,
    '$sc = $ws.CreateShortcut($lnk);',
    `$sc.TargetPath = ${psQuote(path.join(outDir, LAUNCHER_NAME))};`,
    `$sc.WorkingDirectory = ${psQuote(outDir)};`,
    '$sc.WindowStyle = 7;',
    "$sc.Description = 'KIDsREAD 轉檔小幫手 - 讀卡機模式 (已繞過 USB VID/PID 檢查)';",
    '$sc.Save();',
  ].join(' ');
  execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', ps], {
    stdio: 'pipe',
    windowsHide: true,
  });
}

function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`錯誤: ${err.message}\n`);
    usage();
    process.exit(2);
  }
  if (opts.help) { usage(); return; }
  if (opts.vid === undefined || opts.pid === undefined) {
    console.error('錯誤: 必須同時提供 --vid 與 --pid\n');
    usage();
    process.exit(2);
  }
  if (opts.vid === ORIGINAL_VID && opts.pid === ORIGINAL_PID) {
    throw new Error('這組 VID/PID 就是點讀筆原本的 ID,不需要修改');
  }

  const srcExe = resolveSource(opts.src);
  const srcDir = path.dirname(srcExe);
  const srcFfmpeg = path.join(srcDir, 'ffmpeg.exe');
  if (!fs.existsSync(srcFfmpeg)) {
    throw new Error(`官方小幫手資料夾內找不到 ffmpeg.exe: ${srcFfmpeg}`);
  }
  const outDir = opts.out
    ? path.resolve(opts.out)
    : path.resolve(process.cwd(), 'tools', 'kidsread-helper-cardreader');
  fs.mkdirSync(outDir, { recursive: true });

  const original = fs.readFileSync(srcExe);
  const buf = Buffer.from(original);
  const { entry, dll } = extractEmbeddedDll(buf);
  patchDll(dll, opts.vid, opts.pid);
  dll.copy(buf, entry.offset);

  const outExe = path.join(outDir, PATCHED_EXE);
  try {
    fs.writeFileSync(outExe, buf);
  } catch (err) {
    if (err && (err.code === 'EBUSY' || err.code === 'EPERM' || err.code === 'EACCES')) {
      throw new Error(`無法寫入 ${outExe},請先關閉正在執行的修改版小幫手再試一次`);
    }
    throw err;
  }

  // 小幫手會直接呼叫同資料夾/工作目錄下的 ffmpeg.exe,一定要一併複製
  fs.copyFileSync(srcFfmpeg, path.join(outDir, 'ffmpeg.exe'));
  const license = path.join(srcDir, 'LICENSE_FFMPEG.txt');
  if (fs.existsSync(license)) fs.copyFileSync(license, path.join(outDir, 'LICENSE_FFMPEG.txt'));

  makeLauncher(outDir);
  if (opts.shortcut) createShortcut(outDir);

  const hex = (n) => n.toString(16).toUpperCase().padStart(4, '0');
  console.log('完成:已建立讀卡機模式的小幫手副本(官方安裝檔未修改)');
  console.log(`  官方小幫手 : ${srcExe}`);
  console.log(`  修改版 exe : ${outExe}`);
  console.log(`  接受的 USB : VID_${hex(opts.vid)}&PID_${hex(opts.pid)}(原本是 VID_0C45&PID_3201)`);
  console.log(`  啟動檔     : ${path.join(outDir, LAUNCHER_NAME)}`);
  console.log(`  ffmpeg.exe : 已複製到輸出資料夾`);
  if (opts.shortcut) console.log(`  桌面捷徑   : ${SHORTCUT_NAME}`);
  console.log('\n下一步:先關閉原本的小幫手,再用啟動檔開啟修改版,確認畫面顯示「魔法錄音點讀筆已連接」與正確容量。');
}

try {
  main();
} catch (err) {
  console.error(`\n錯誤: ${err && err.message ? err.message : err}`);
  process.exit(1);
}
