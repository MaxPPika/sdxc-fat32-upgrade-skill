# SDXC 卡 FAT32 擴容 Skill 🚀

讓「只支援 SDHC(最高 32GB)」的裝置——點讀筆、兒童學習機、藍牙音響、車機、老相機等——**改用 64GB ~ 2TB 的 SDXC 記憶卡**。

這是一個 [OpenCode](https://opencode.ai) 的 Skill:安裝後,只要跟 AI 說「我的點讀筆只支援 32G,買了 128G 的卡」,AI 就會照著這份實戰流程,一步步幫你完成備份、格式化、搬移、驗證。

## ✅ 已驗證案例

| 項目 | 內容 |
|---|---|
| 裝置 | KIDsREAD 魔法錄音點讀筆(官方規格最高 32G) |
| 記憶卡 | SanDisk 128GB microSDXC |
| 系統 | Windows 11 + Generic USB 讀卡機 |
| 結果 | **成功!** 點讀、錄音正常,可用空間 0.5GB → 87.2GB |

> 目前**只有上表這款裝置經過完整實測**。其他裝置屬「理論適用、未經實測」—— 方法不會損壞裝置或卡片,但結果視各廠韌體而定。歡迎實測後送 PR 更新清單!

## 🧠 原理

- SDHC(≤32GB)與 SDXC(≥64GB)在初始化協議層面**相同**,舊韌體多半分不出來
- SDXC 出廠是 **exFAT** 格式,舊裝置只看得懂 **FAT32** —— 這才是「不支援」的真相
- 把大卡**格式化成 FAT32**(叢集大小對齊原卡),絕大多數裝置即可正常使用
- 失敗模式是「全有或全無」:裝置若真的擋容量,只是讀不到,卡片不會損壞,隨時可還原

## 📦 安裝

### 方法一:git clone(推薦)

```sh
# 全域安裝(所有專案都能用)
git clone https://github.com/MaxPPika/sdxc-fat32-upgrade-skill ~/.config/opencode/skills/sdxc-fat32-upgrade

# 或僅當前專案可用
git clone https://github.com/MaxPPika/sdxc-fat32-upgrade-skill .opencode/skills/sdxc-fat32-upgrade
```

### 方法二:手動下載

把 `SKILL.md` 資料夾(整個 repo)放進:

- 全域:`~/.config/opencode/skills/sdxc-fat32-upgrade/`
- 專案:`.opencode/skills/sdxc-fat32-upgrade/`

安裝後重啟 OpenCode(或 `/reload`)即可。之後直接用自然語言描述問題,AI 會自動載入此技能。

## 💬 使用方式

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

## 🔒 安全設計

- 格式化前**三重確認**磁碟代號,並要求你開口確認卡內無重要資料
- 原廠小卡**永遠保持原狀**,備份驗證不通過就絕不格式化
- 所有工具下載到指定資料夾、經 Defender 掃描
- 每個破壞性動作前都會先徵詢你

## ⚠️ 免責聲明

- 此為**非官方**容量擴充:原廠規格仍寫最高 32G,送修前請換回原廠卡
- 極少數裝置韌體會擋容量(全有或全無,不會弄壞裝置或卡片)
- 格式化會清空資料:雖然流程含完整備份,仍請自行再確認重要資料
- 擴容後的卡請**永久維持 FAT32**;被手機/相機重新格式化成 exFAT 後,裝置就讀不到了(重做 FAT32 可救回)

## 🍎 其他平台

| 平台 | 做法 |
|---|---|
| macOS | 磁碟工具程式 → 選卡 → 抹掉 → 格式選「MS-DOS (FAT)」(不受 32GB 限制) |
| Linux | `sudo mkfs.fat -F 32 /dev/sdX` |

本 Skill 的完整防呆流程(鎖卡排解、驗證、提權包裝)以 Windows 為主。

## 🛠 軟體授權

Skill 內容採 [MIT License](LICENSE) 引用的第三方工具版權屬各自作者:fat32format(Ridgecrop Consultants Ltd)、Sysinternals Handle(Microsoft)。
