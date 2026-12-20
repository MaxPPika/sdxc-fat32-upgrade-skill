---
name: SDXC 卡 FAT32 擴容
description: 讓只支援 SDHC(32GB 上限)的裝置改用 64GB 以上的 SDXC 記憶卡。已在 KIDsREAD 魔法錄音點讀筆實測成功;點讀筆、兒童學習機等同世代裝置理論適用(見「驗證狀態」)。流程:偵測磁碟 → robocopy 完整備份與驗證 → 官方 fat32format 格式化(含 UAC 提權與「裝置被鎖」排解)→ 搬移資料 → 逐項驗證。Use when a device rejects or cannot read a microSD/SD card larger than 32GB, or before upgrading such a device to a bigger card.
---

# SDXC 卡 FAT32 擴容(讓 32GB 裝置吃下大卡)

## 原理(為什麼可行)

- 舊裝置「只支援 32G」通常不是硬體極限:SDHC(≤32GB)與 SDXC(≥64GB)在初始化協議層面**完全相同**,韌體多半分不出來。
- SDXC 卡出廠格式是 **exFAT**,舊裝置的 FAT32 驅動看不懂 —— 這才是真正的原因。
- **把 SDXC 卡格式化成 FAT32**,多數裝置即可正常使用。叢集大小對齊原卡(常見 32KB)可把風險降到最低。
- 失敗模式是「全有或全無」:若韌體真的寫死擋容量,筆就完全讀不到,不會出現半壞狀態;卡片本身不會損壞。

## 驗證狀態(協助前必讀,並主動告知用戶)

| 等級 | 裝置類型 | 說明 |
|---|---|---|
| ✅ 已實測 | KIDsREAD 魔法錄音點讀筆(2026-12,128GB microSDXC + Windows 11) | 完整流程跑通,點讀/錄音正常 |
| 🔬 理論適用 | 其他點讀筆、兒童學習機等 SDHC 世代嵌入裝置 | 儲存層原理相同,但**未逐一實測**;成功率為社群通則經驗,非實測統計 |
| ⚠️ 先別套用 | 使用**內建焊死儲存**的裝置、非卸除式卡槽、企業/特殊加密卡 | 本流程完全不適用 |

不在已實測清單的裝置,Step 0 時就要告訴用戶:「此方法在你這款裝置屬**理論適用、未經實測**;過程不會損壞裝置或卡片,但可能最終讀不到(全有或全無)。」取得同意再進行。歡迎實測後回報,擴充已驗證清單。

## 鐵則(每一步都要遵守)

1. **格式化前必須三重確認**:用 `Get-Volume` 確認磁碟代號、容量、匯流排(USB),並**開口向用戶確認卡內沒有重要資料**。絕不格式化 C: 或任何非目標磁碟。
2. **先備份、後動作**:原廠小卡(32G)的內容一律先完整備份到電腦並驗證成功,才開始格式化新卡。原廠卡本身**永遠保持原狀**不格式化。
3. **每個長時間步驟開始前**,提醒用戶:過程中不要拔卡、不要開啟瀏覽該磁碟的視窗。
4. **所有下載的工具放在用戶指定的資料夾**(預設:工作目錄下 `tools/`),不亂放系統目錄。
5. **提權動作(UAC)**:事先告訴用戶「畫面會跳出 UAC 視窗,請按是」,再執行。
6. **每次複製完成都要驗證**:檔案數與總位元組兩側完全一致才繼續。

## 環境需求

- Windows 10/11 + PowerShell(流程以 Windows 為準;macOS/Linux 見 README)
- winget(取得官方工具)、系統管理員權限(格式化時,經 UAC)
- 一個可讀到卡的讀卡機;建議單槽讀卡機,依序插原卡 → 新卡

## 標準流程

> 以下 `<DRIVE>` = 新卡磁碟代號、`<OLD_DRIVE>` = 原卡磁碟代號、`<TOOLS>` = 工具資料夾、`<BACKUP>` = 備份資料夾。

### Step 0:訪談確認

先對照上方「驗證狀態」表:已實測裝置直接進行;理論適用裝置先明確告知未實測與風險性質;不適用場景直接勸退。接著向用戶確認:裝置型號、原卡容量、新卡容量、原卡內是否已有重要資料、讀卡機是否就緒。說明計畫與「全有或全無」風險,取得同意後才動手。

### Step 1:偵測磁碟(不需提權)

```powershell
Get-Disk | Format-Table Number, FriendlyName, BusType, @{n='Size(GB)';e={[math]::Round($_.Size/1GB,1)}}, OperationalStatus -AutoSize
Get-Volume | Sort-Object DriveLetter | Format-Table DriveLetter, FriendlyName, FileSystem, DriveType, @{n='Size(GB)';e={[math]::Round($_.Size/1GB,1)}} -AutoSize
```

判讀:
- 卡未抓到 → `OperationalStatus: No Media`:請用戶確認卡插到底、轉卡防寫開關、換 USB 埠;仍失敗則可能是讀卡機不支援 UHS-I,換讀卡機。
- 新卡應顯示 exFAT(出廠預設);`RAW` 通常代表讀卡機接觸不良或卡故障,先別格式化。

### Step 2:備份原卡

1. 請用戶把**原卡**插上,確認磁碟代號。
2. 列出根目錄與統計(檔案數、總大小),讓用戶知道要搬什麼:
   ```powershell
   Get-ChildItem <OLD_DRIVE>:\ -Force | Format-Table Mode, Name, Length -AutoSize
   $f = Get-ChildItem <OLD_DRIVE>:\ -Recurse -File -Force; "檔案 $($f.Count) 個, $([math]::Round(($f | Measure-Object Length -Sum).Sum/1GB,2)) GB"
   ```
3. 用背景執行(或拉高 timeout)執行 robocopy:
   ```powershell
   robocopy "<OLD_DRIVE>:\" "<BACKUP>" /E /COPY:DAT /DCOPY:DAT /R:2 /W:2 /XJ /NP /LOG+:"<TOOLS>\backup_log.txt"
   ```
   - 32GB 約需 15~25 分鐘(USB 2.0 讀卡機)。
4. **驗證備份**(比較檔案數與總位元組,排除 Windows 自建的 `System Volume Information`):
   ```powershell
   $s = Get-ChildItem "<OLD_DRIVE>:\" -Recurse -File -Force | Where-Object { $_.FullName -notmatch 'System Volume Information' } | Measure-Object Length -Sum
   $d = Get-ChildItem "<BACKUP>" -Recurse -File -Force | Where-Object { $_.FullName -notmatch 'System Volume Information' } | Measure-Object Length -Sum
   # $s.Count/$s.Sum 必須與 $d.Count/$d.Sum 完全相等
   ```
   驗證失敗 → 停下來重試,不可進入格式化。

### Step 3:記下原卡叢集大小(不需提權)

```powershell
Add-Type -Name K32 -Namespace W2 -MemberDefinition '[DllImport("kernel32.dll", CharSet=CharSet.Unicode)] public static extern bool GetDiskFreeSpace(string root, out uint sectorsPerCluster, out uint bytesPerSector, out uint freeClusters, out uint totalClusters);'
$spc=0;$bps=0;$fc=0;$tc=0; [void][W2.K32]::GetDiskFreeSpace("<OLD_DRIVE>:\", [ref]$spc, [ref]$bps, [ref]$fc, [ref]$tc); "叢集 = $($spc * $bps) bytes"
```

32G 卡常見 32KB(64 磁區)。新卡格式化時用相同叢集大小,把變數降到最少。

### Step 4:取得格式化工具(不要用來路不明的 exe)

Windows 內建工具**無法**把 >32GB 磁碟格式化成 FAT32,需用官方 Ridgecrop 的 fat32format:

```powershell
winget download --id Ridgecrop.fat32format --exact -d "<TOOLS>" --accept-source-agreements --accept-package-agreements
Expand-Archive "<TOOLS>\FAT32 Formatter_*.zip" -DestinationPath "<TOOLS>\fat32format" -Force
```

下載後做安全檢查:確認 exe 開頭為 `MZ`(PE 執行檔)、計算 SHA256、並用 Defender 掃描:

```powershell
& "$env:ProgramFiles\Windows Defender\MpCmdRun.exe" -Scan -ScanType 3 -File "<TOOLS>\fat32format\fat32format.exe"
```

備援來源(winget 不可用時):`https://www.ridgecrop.co.uk/download/fat32format.zip`(注意舊站 ridgecrop.demon.co.uk 已失效)。

### Step 5:格式化新卡(需要 UAC 提權)

1. 請用戶插入**新卡**,偵測並**三重確認**目標磁碟代號,確認卡是空的(或有已備份的資料)。
2. fat32format 會互動詢問 y/n,且需要管理員權限。產生一支 .cmd 包裝(先 `echo y` 餵入、導 log、停用會鎖磁碟的服務、格式化後復原):

   ```powershell
   $cmd = @'
   @echo off
   net stop TrkWks  > "%LOG%" 2>&1
   taskkill /f /im explorer.exe > "%LOG%" 2>&1
   timeout /t 2 /nobreak > nul
   echo y | "<TOOLS>\fat32format\fat32format.exe" <DRIVE>: >> "%LOG%" 2>&1
   net start TrkWks > "%LOG%" 2>&1
   start explorer.exe
   exit
   '@
   ```

   - `taskkill explorer` 是關鍵:檔案總管進程會握住卡片的裝置控制碼(即使視窗全關了),不重啟就會「錯誤 32:另一個程式使用中」。工作列會消失 1~2 秒後自動回來,無害。
   - 若想保守一點,可先只 `net stop TrkWks` 不殺 explorer,失敗再加。
3. 執行:`Start-Process -FilePath run_format.cmd -Verb RunAs -Wait`(提醒用戶按 UAC「是」),然後讀 log 確認出現 `Done`。
4. 驗證:`Get-Volume <DRIVE>` 應顯示 **FAT32** 與完整容量。
5. **對齊叢集**:若 Step 3 量到的原卡叢集 ≠ 預設(32KB),重新格式化加參數:`fat32format.exe -c <每叢集磁區數> <DRIVE>:`(32KB = 64)。

### Step 6:搬移資料到新卡

請用戶換插新卡(先安全移除原卡),偵測確認後:

```powershell
robocopy "<BACKUP>" "<DRIVE>:\" /E /COPY:DAT /DCOPY:DAT /R:2 /W:2 /XJ /NP /LOG+:"<TOOLS>\restore_log.txt"
```

再次執行 Step 2 的驗證邏輯(新卡 vs 備份,排除 `System Volume Information`)。根目錄結構應與原卡完全一致(連 macOS 垃圾檔如 `._*`、`.Spotlight-V100` 都照搬 —— 原卡上有它們裝置也能讀,維持 1:1 最安全)。

### Step 7:交還用戶測試

1. 請用戶**安全移除**新卡(右下角圖示 → 退出)。
2. 插入裝置,開機測試:先點**原本就有內容**的項目,多試幾項,連錄音等功能一起測。
3. 成功 → 進入收尾提醒;失敗 → Plan B。

### Step 8:收尾提醒(成功後務必告知)

- 這張卡**永久維持 FAT32**:被相機/手機重新格式化成 exFAT 後裝置就讀不到(重做 FAT32 可救回)。
- 備份資料夾先保留,裝置穩定運作數週後可自行刪除。
- 裝置要送修時,先換回原廠卡,避免售後爭議。
- 原廠小卡收好當備用。

## 疑難排解速查

| 症狀 | 原因 | 解法 |
|---|---|---|
| `No Media`、容量 0 | 卡沒插好 / 讀卡機不支援 UHS-I | 重新插拔、換埠、換讀卡機 |
| `GetLastError()=32`(開啟裝置失敗) | explorer.exe 或 TrkWks 鎖住磁碟區 | 見 Step 5 包裝腳本;精準診斷:QueryDosDevice 查 `\Device\HarddiskVolumeN` 後用 Sysinternals `handle64.exe -a "\Device\HarddiskVolumeN"` 扰出鎖定者 |
| 磁碟代號沒了/變 RAW | 讀卡機接觸不良或卡故障 | 重插;RAW + 容量 0 先檢查硬體再談格式化 |
| UAC 沒反應/腳本沒跑 | 終端機本身非管理員 | 一律用 `Start-Process -Verb RunAs` 包裝執行,log 落地後讀取 |
| 裝置完全讀不到新卡 | 韌體寫死擋容量(少見) | Plan B |

## Plan B:韌體真的擋容量

在卡上切一個較小的**第一分割區**再格式化成 FAT32(有些韌體只讀第一分割區或對大容量幾何過敏):

1. 提權 diskpart:`select disk N` → `clean` → `create partition primary size=32000`(或 64000)→ `assign letter=X`
2. >32GB 的分割區仍要用 fat32format 格式化(內建工具不行)
3. 仍失敗 → 誠實告訴用戶此裝置確實不支援,卡片可改回 exFAT 移作他用

## 實戰案例

- 裝置:KIDsREAD 魔法錄音點讀筆(官方規格最高 32G)
- 卡片:SanDisk 128GB microSDXC,Generic USB 單槽讀卡機
- 過程:原卡 32G(FAT32/32KB 叢集、BOOK 與 REC_* 資料夾結構)→ 備份 29GB(14m51s)→ fat32format 1.07 格式化(期間踩到 explorer.exe 鎖卡,以重啟 explorer 解決)→ 搬回 18m29s → 驗證一致 → **筆正常點讀**,剩餘 87.2GB
