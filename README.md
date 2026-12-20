# SDXC 卡 FAT32 擴容 & KIDsREAD 小幫手讀卡機模式 🚀

這個 repo 收錄兩個給 [OpenCode](https://opencode.ai) 用的 Skill,針對「只支援 SDHC(最高 32GB)的點讀筆」提供完整解法:

| Skill | 用途 |
|---|---|
| [SDXC 卡 FAT32 擴容](skills/sdxc-fat32-upgrade/SKILL.md) | 讓裝置改用 64GB ~ 2TB 的 SDXC 卡:備份 → FAT32 格式化 → 搬移 → 驗證 |
| [KIDsREAD 轉檔小幫手讀卡機模式](skills/kidsread-helper-cardreader/SKILL.md) | 大卡擴容後,小幫手透過讀卡機顯示「未連接」時:修改小幫手副本,讓它接受讀卡機 |

## ✅ 已驗證案例

| 項目 | 內容 |
|---|---|
| 裝置 | KIDsREAD 魔法錄音點讀筆(官方規格最高 32G) |
| 記憶卡 | SanDisk 128GB microSDXC |
| 系統 | Windows 11 + Generic USB 讀卡機 |
| FAT32 擴容 | **成功!** 點讀、錄音正常,可用空間 0.5GB → 87.2GB |
| 小幫手讀卡機模式 | **成功!** 官方小幫手 v1.0.0.2 (2026-09-15) 副本顯示「魔法錄音點讀筆已連接」、116.47 GB |

> 只有上表這款裝置與組合經過完整實測。其他裝置/讀卡機/小幫手版本屬「理論適用、未經實測」—— FAT32 流程不會損壞裝置或卡片,但結果視各廠韌體而定;小幫手新版本若程式碼改變,修補腳本會安全地拒絕執行。歡迎實測後送 PR 更新清單!

## 📦 安裝

### 方法一:git clone(推薦)

```sh
# 全域安裝(所有專案都能用)
git clone https://github.com/MaxPPika/sdxc-fat32-upgrade-skill ~/.config/opencode/skills/sdxc-fat32-upgrade-skill

# 或僅當前專案可用
git clone https://github.com/MaxPPika/sdxc-fat32-upgrade-skill .opencode/skills/sdxc-fat32-upgrade-skill
```

OpenCode 會自動探索下列兩個巢狀 `SKILL.md`,Skill ID 為目錄名稱:

- `sdxc-fat32-upgrade`
- `kidsread-helper-cardreader`

若你之前已把本 repo clone 到 `...\skills\sdxc-fat32-upgrade\`,執行 `git pull` 後新的多 skill 結構同樣會被自動探索。

### 方法二:手動下載

把 `skills\` 底下需要的資料夾各自複製到:

- 全域:`~/.config/opencode/skills/<skill-id>/`
- 專案:`.opencode/skills/<skill-id>/`

```
skills/
├── sdxc-fat32-upgrade/
│   └── SKILL.md
└── kidsread-helper-cardreader/
    ├── SKILL.md
    └── scripts/
        └── patch-helper.js
```

安裝後重啟 OpenCode(或 `/reload`)即可。之後直接用自然語言描述問題,AI 會自動載入對應技能。

## 🧠 Skill 1:SDXC 卡 FAT32 擴容

### 原理

- SDHC(≤32GB)與 SDXC(≥64GB)在初始化協議層面**相同**,舊韌體多半分不出來
- SDXC 出廠是 **exFAT** 格式,舊裝置只看得懂 **FAT32** —— 這才是「不支援」的真相
- 把大卡**格式化成 FAT32**(叢集大小對齊原卡),絕大多數裝置即可正常使用
- 失敗模式是「全有或全無」:裝置若真的擋容量,只是讀不到,卡片不會損壞,隨時可還原

### 使用方式

跟 AI 說:

```
我的點讀筆只支援32G micro SD,我買了128G SDXC卡,可以幫我讓它用大容量嗎?
```

AI 會自動:

1. 訪談確認裝置與風險
2. 偵測讀卡機與磁碟
3. **完整備份原廠小卡**(robocopy + 逐項驗證)
4. 下載官方 Ridgecrop `fat32format`(winget 來源,經防毒掃描)
5. 格式化大卡為 FAT32(處理 UAC 提權、explorer.exe 鎖卡等坑)
6. 搬移所有資料並逐項驗證
7. 引導你裝回裝置測試

### 安全設計

- 格式化前**三重確認**磁碟代號,並要求你開口確認卡內無重要資料
- 原廠小卡**永遠保持原狀**,備份驗證不通過就絕不格式化
- 所有工具下載到指定資料夾、經 Defender 掃描
- 每個破壞性動作前都會先徵詢你

## 🧠 Skill 2:KIDsREAD 轉檔小幫手讀卡機模式

### 為什麼需要

- 小幫手 v1.0.0.2 寫死只承認點讀筆的 USB 晶片 `VID_0C45` / `PID_3201`;卡放讀卡機時 ID 是讀卡機的(例如 `VID_05E3` / `PID_0745`),所以就算卡片正常也顯示「未連接」。
- 用 USB 線直接插點讀筆時,筆上的 USB 橋接晶片遇到 SDXC 卡會回報錯誤幾何(20.5GB、無檔案系統),Windows 跳出「需要格式化」——**一律按取消**,這是筆韌體限制。
- 解法:複製一份小幫手到 `tools\kidsread-helper-cardreader\`,把副本裡的 VID/PID 換成讀卡機的,並用 `DOTNET_ReadyToRun=0` 啟動;同時複製 `ffmpeg.exe`,確保轉檔功能正常。**原始安裝檔完全不修改。**

### 使用方式

大卡已經在讀卡機裡、官方小幫手顯示「未連接」時,跟 AI 說:

```
我的點讀筆用讀卡機接電腦,小幫手顯示未連接,可以幫我改成讀卡機模式嗎?
```

AI 會依 Skill 的流程:偵測讀卡機 VID/PID → 執行 `scripts/patch-helper.js` → 驗證小幫手顯示已連接與正確容量 → 建立桌面捷徑。

也可以自己跑:

```powershell
node skills\kidsread-helper-cardreader\scripts\patch-helper.js --vid 05E3 --pid 0745 --shortcut
```

需求:Windows + Node.js 18+(不需額外套件)、已安裝官方 KIDsREAD 轉檔小幫手。腳本只支援已驗證版本,遇到不同版本會拒絕修改而不是冒險硬改。

### 安全設計

- 只修改副本,原安裝檔保持原狀;repo 不包含任何官方 exe/ffmpeg 執行檔
- 小幫手更新導致程式碼不同時,腳本比對不到預期簽章就中止
- 裝著大卡時避免 USB 線直連點讀筆;跳出格式化視窗一律取消
- 建立桌面捷徑前會先取得你的同意

## ⚠️ 免責聲明

- FAT32 擴容為**非官方**容量擴充:原廠規格仍寫最高 32G,送修前請換回原廠卡
- 極少數裝置韌體會擋容量(全有或全無,不會弄壞裝置或卡片)
- 格式化會清空資料:雖然流程含完整備份,仍請自行再確認重要資料
- 擴容後的卡請**永久維持 FAT32**;被手機/相機重新格式化成 exFAT 後,裝置就讀不到了(重做 FAT32 可救回)
- 小幫手讀卡機模式屬非官方繞道,只為讓自己的讀卡機可搭配官方小幫手使用;小幫手更新後可能需要重新修補,若無法確認程式碼變更請勿使用

## 🍎 其他平台

| 平台 | 做法 |
|---|---|
| macOS | 磁碟工具程式 → 選卡 → 抹掉 → 格式選「MS-DOS (FAT)」(不受 32GB 限制) |
| Linux | `sudo mkfs.fat -F 32 /dev/sdX` |

本 repo 的完整防呆流程(鎖卡排解、驗證、提權包裝、小幫手修補)以 Windows 為主。

## 🛠 軟體授權

Skill 內容採 [MIT License](LICENSE)。引用的第三方工具版權屬各自作者:fat32format(Ridgecrop Consultants Ltd)、Sysinternals Handle(Microsoft)、FFmpeg(小幫手內附,版權與授權見官方安裝資料夾的 `LICENSE_FFMPEG.txt`)。
