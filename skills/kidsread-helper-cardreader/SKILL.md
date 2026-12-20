---
name: KIDsREAD 轉檔小幫手讀卡機模式
description: 讓 KIDsREAD 轉檔小幫手透過讀卡機辨識已擴容(或原廠)的點讀筆記憶卡。當小幫手顯示「未連接」、但記憶卡插在讀卡機裡可正常讀取時使用:偵測讀卡機 USB VID/PID → 用腳本製作小幫手「副本」並改寫寫死的點讀筆 ID → 驗證連線與容量 → 建立桌面捷徑。原安裝檔不動;已於 KIDsREAD 轉檔小幫手 v1.0.0.2 (2026-09-15) + Genesys Logic 讀卡機實測成功。Use when KIDsREAD AudioRenamer shows not connected while the pen's SD card is readable in a card reader, or after an SDXC FAT32 upgrade when direct USB connection of the pen fails.
---

# KIDsREAD 轉檔小幫手:讀卡機模式

## 為什麼需要

- 小幫手 v1.0.0.2 的 `IsTargetDeviceConnected` 寫死只承認點讀筆的 USB 晶片:`VID_0C45` / `PID_3201`(SONiX)。
- 記憶卡放到一般讀卡機時,裝置 ID 是讀卡機自己的(例如 Genesys Logic `VID_05E3` / `PID_0745`),所以即使卡片是正常 FAT32、有 `BOOK` 資料夾,小幫手仍顯示「未連接」。
- 反過來,用 USB 線直接插點讀筆:筆上的 USB 橋接晶片(SONiX SN95303)遇到 SDXC 卡會回報錯誤的磁碟幾何(常見 20.5GB、無檔案系統),Windows 會跳出「需要格式化」。這是筆韌體的限制,電腦端無法讓它讀懂,也**絕對不要按格式化**。
- 解法:複製一份小幫手,把副本裡的兩個 USB ID 常數改成讀卡機的 ID,並以 `DOTNET_ReadyToRun=0` 啟動(強制 JIT 讀取修改後的 IL,而不是原本 precompiled 的原生碼)。點讀筆本體完全不用改。

## 驗證狀態(協助前必讀,並主動告知用戶)

| 等級 | 情境 | 說明 |
|---|---|---|
| ✅ 已實測 | KIDsREAD 轉檔小幫手 v1.0.0.2 (2026-09-15) + Genesys Logic USB 讀卡機 (`05E3:0745`) + 128GB FAT32 卡 | 副本開啟後顯示「魔法錄音點讀筆已連接」、總容量 116.47 GB、可用 87.25 GB,與卡片一致 |
| 🔬 未實測 | 其他讀卡機型號、其他小幫手版本、其他 KIDsREAD 裝置 | 流程相同;換讀卡機只要重跑腳本換 VID/PID。版本更新後腳本會因比對不到程式碼而中止 |
| ⚠️ 不適用 | 小幫手已改版導致腳本拒絕、或卡片本身讀不到 | 先停下來重新分析,不要盲改二進位檔 |

此修改屬**非官方繞道**(只改副本的兩個常數,其餘程式碼不變)。小幫手更新後可能需重做;原安裝檔保持原狀、隨時可用。

## 安全鐵則

1. **只改副本,不動原安裝**:原始 `KIDsREAD_AudioRenamer_WIN.exe` 永遠不修改;備份檔放 `tools\kidsread-helper-cardreader\`,不重新散布 exe。
2. **插筆直連跳出「格式化」一律按取消**:不要格式化任何磁碟,尤其不可格式化 C: 或系統磁碟。裝著大卡時避免用 USB 線直接插筆。
3. 卡片必須維持 **FAT32**;寫入前先確認磁碟代號、容量、`BOOK` 資料夾都存在。
4. 建立桌面捷徑、開啟修改版小幫手屬於使用者環境變更,動作前先告知並取得同意。
5. 腳本比對不到預期位元組就中止 —— 代表小幫手版本可能變了,這是刻意的安全設計。

## 環境需求

- Windows 10/11 + PowerShell
- 官方 KIDsREAD 轉檔小幫手已安裝(預設 `C:\Program Files (x86)\KIDsREAD 轉檔小幫手\`)
- Node.js 18+(已用 v24 測試;只用內建模組,不需 npm install)
- USB 讀卡機 + 已插好的記憶卡

## 標準流程

> `<SKILL_DIR>` = 本 SKILL.md 所在資料夾,腳本在 `<SKILL_DIR>\scripts\patch-helper.js`。

### Step 0:確認現況

1. 卡插在讀卡機,確認 Windows 看得到磁碟區、可開啟 `BOOK`:

   ```powershell
   Get-Volume | Where-Object DriveType -eq 'Removable' |
     Format-Table DriveLetter, FileSystem, @{n='Size(GB)';e={[math]::Round($_.Size/1GB,2)}}, @{n='Free(GB)';e={[math]::Round($_.SizeRemaining/1GB,2)}} -AutoSize
   ```

   應為 FAT32。若顯示 RAW 或讀不到,先處理讀卡機/卡片,不要進入下一步。

2. 確認官方小幫手在讀卡機模式下顯示「未連接」(代表是 VID/PID 判定問題)。

### Step 1:偵測讀卡機的 USB VID/PID

```powershell
# 找出 USB 磁碟
Get-Disk | Where-Object BusType -eq 'USB' |
  Format-Table Number, FriendlyName, @{n='Size(GB)';e={[math]::Round($_.Size/1GB,2)}} -AutoSize

Get-CimInstance Win32_DiskDrive | Where-Object InterfaceType -eq 'USB' |
  Select-Object Model, PNPDeviceID | Format-List

# 找出對應的 USB 裝置 ID
Get-PnpDevice -PresentOnly -Class USB |
  Where-Object { $_.InstanceId -match '^USB\\VID_[0-9A-F]{4}&PID_[0-9A-F]{4}' } |
  Select-Object Status, FriendlyName, InstanceId | Format-List
```

判讀:
- 讀卡機通常顯示 `USB Mass Storage Device`,序號(`InstanceId` 最後一段)會出現在 `USBSTOR\...` 的 `PNPDeviceID` 裡;用序號對應出正確的 USB 裝置。
- 從 `USB\VID_05E3&PID_0745\...` 取出 VID=`05E3`、PID=`0745`(十六進位,不分大小寫)。
- 若同時插著多個 USB 儲存裝置,請使用者只留讀卡機,避免認錯。

### Step 2:用腳本建立修改版副本

先把原安裝的小幫手關閉(若正在執行):

```powershell
node "<SKILL_DIR>\scripts\patch-helper.js" --vid 05E3 --pid 0745
```

- 預設輸出到目前工作目錄的 `tools\kidsread-helper-cardreader\`(可用 `--out` 指定)。
- 腳本會:解析 exe 的 .NET single-file bundle → 取出內嵌 `KIDsREAD_AudioRenamer_WIN.dll` → 確認恰好有一組 `20 45 0C 00 00` / `20 01 32 00 00` 且位於同一建構子 → 改成指定 VID/PID → 一併複製 `ffmpeg.exe` 與 `LICENSE_FFMPEG.txt` → 產生啟動 `.cmd`。
- 缺少 `ffmpeg.exe` 轉檔會失敗,所以腳本會強制複製;不要只搬 exe。
- 版本不符或已改過時腳本會報錯中止,不會寫出壞檔。
- 若官方安裝在非預設路徑,加上 `--src "完整路徑\KIDsREAD_AudioRenamer_WIN.exe"`。
- 要在桌面建立捷徑,經使用者同意後加 `--shortcut`,會建立 `KIDsREAD 轉檔小幫手(讀卡機模式).lnk`,工作目錄指向輸出資料夾。

### Step 3:啟動並驗證

1. 先關閉原本的小幫手(避免誤認視窗)。
2. 用啟動檔開啟:`tools\kidsread-helper-cardreader\啟動轉檔小幫手_讀卡機模式.cmd`(桌面捷徑就是指向它)。
   - 啟動檔內含 `DOTNET_ReadyToRun=0` 與 `cd /d "%~dp0"`,兩者都必要:前者讓修改後的 IL 生效,後者讓 `ffmpeg.exe` 找得到。不要直接雙擊修改版 exe 取代啟動檔。
3. 用 UI Automation 讀取視窗文字驗證(或請使用者看畫面):

   ```powershell
   Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
   $proc = Get-Process -Name 'KIDsREAD_AudioRenamer_WIN_cardreader' -ErrorAction SilentlyContinue | Select-Object -First 1
   if (-not $proc) { '修改版小幫手未執行' } else {
     $root = [System.Windows.Automation.AutomationElement]::FromHandle($proc.MainWindowHandle)
     $all = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
     foreach ($a in $all) {
       $id = $a.Current.AutomationId
       if ($id -in @('lblUsbStatus','lblTotalSize','lblAvaliableSize')) { "$id = $($a.Current.Name)" }
     }
   }
   ```

   預期:`lblUsbStatus = 魔法錄音點讀筆已連接`,且容量與 Step 0 的卡片一致。
4. 建議再做一次實際轉檔測試(選一個小音檔轉存到卡片),確認 `ffmpeg.exe` 可正常運作且輸出檔有出現在卡片上;完成後安全移除讀卡機。

### Step 4:交還使用者

- 之後流程:卡片插讀卡機 → 桌面「KIDsREAD 轉檔小幫手(讀卡機模式)」→ 確認已連接 → 照常轉檔/下載 ISBN 音檔到 `BOOK` → 安全移除 → 卡裝回點讀筆點讀。
- 裝著大卡時不要用 USB 線直連點讀筆;若 Windows 跳出格式化視窗,按取消。
- 換另一台讀卡機(或想改回原本點讀筆 ID)時:重新執行 Step 1~3,用新的 `--vid` / `--pid` 再產生一次副本即可。
- 小幫手更新後:先重跑腳本;若版本變更導致拒絕,停下來重新反編譯/分析新版本,不要繞過檢查硬改。
- 卡片仍須永久維持 FAT32(見入門 skill `sdxc-fat32-upgrade`)。

## 疑難排解速查

| 症狀 | 原因 | 解法 |
|---|---|---|
| 腳本說找不到預期的 VID/PID 程式碼 | 小幫手版本不同,或 exe 已改過 | 確認小幫手版本;重新分析新 exe 的 IL,不要盲改 |
| 腳本說無法寫入 exe(EBUSY) | 修改版小幫手還在執行 | 關閉該視窗後重跑 |
| 畫面仍顯示「未連接」 | 直接雙擊 exe 少了 `DOTNET_ReadyToRun=0`,或 VID/PID 認錯,或卡片沒有 `BOOK`,或同時開著舊的小幫手 | 先關閉所有小幫手視窗,改用啟動 `.cmd`/桌面捷徑;等 5~10 秒讓 USB 監控更新;重新核對讀卡機 ID 與卡片根目錄 |
| 第一次開啟短暫顯示「未連接」後才變已連接 | USB 監控執行緒還在初始化 | 等幾秒或關閉重開即可 |
| 已連接但轉檔失敗 | 缺少 `ffmpeg.exe` | 重跑腳本(會從官方資料夾一併複製),或手動複製到修改版資料夾 |
| 容量顯示 0 或不符 | 卡片不是 FAT32 / 讀卡機接觸不良 | 重插、換埠;回到 Step 0 檢查檔案系統 |
| 原本的小幫手仍顯示未連接 | 原版只認點讀筆 ID,這是正常 | 用修改版捷徑,不要用原版 |

## Plan B:腳本不支援的小幫手版本

1. 先確認小幫手版本與安裝路徑,取出內嵌 DLL(解析 .NET single-file bundle 標頭),用 IL 反組譯找到 `UsbDeviceService` / `IsTargetDeviceConnected` 附近設定 VID/PID 的建構子。
2. 確認要改的是 USB VID/PID 常數,而非檔案標籤或 `BOOK` 判斷;只修改副本的這兩個常數,保留其餘程式碼。
3. 更新 `scripts/patch-helper.js` 的簽章比對後再使用;若無法確認,停下來向使用者說明。

## 實戰案例

- 日期:2026-12-20
- 小幫手:KIDsREAD 轉檔小幫手 v1.0.0.2 (2026-09-15),`C:\Program Files (x86)\KIDsREAD 轉檔小幫手\KIDsREAD_AudioRenamer_WIN.exe`
- 讀卡機:Generic STORAGE DEVICE(Genesys Logic,`VID_05E3&PID_0745`)
- 卡片:SanDisk 128GB microSDXC,FAT32,116.47 GB,含 `BOOK` 等資料夾
- 原版小幫手:顯示未連接 → 副本(改 VID/PID + `DOTNET_ReadyToRun=0`):顯示「魔法錄音點讀筆已連接」,總容量 116.47 GB、可用 87.25 GB
