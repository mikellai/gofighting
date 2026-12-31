# 素材清單

## 來源與授權

- `title/harbor_duo.png` 是專案擁有者提供的「夕陽港灣雙鬥士」原檔，未縮小、未加濾鏡。`portraits/face_*.webp` 由它裁切而來。
- `provide_data/Breakwater_Fighters_demo/` 是擁有者提供的手繪動作包（每人 18 張透明動作圖與一張立繪）。戰鬥角色與 `portraits/rex.webp`、`rin.webp` 都由它產生，請勿移動或改名。
- `audio/stage/` 的六首場景音樂、六段環境音與煙火爆炸聲為擁有者提供的原檔（`provide_data/1230_2/Breakwater_Sound/`），未重新壓縮；`src/services/stageAudio.mjs` 也取自該包，內容未改。
- 對戰的六張場景底圖 `maps/*.webp` 為擁有者提供的原檔（`provide_data/1230/Breakwater_Live/maps/`），未重新壓縮；動態特效 `src/render/weather.mjs` 與輪替 `src/services/stages.mjs` 也取自該包，內容未改。
- REX、RIN 的 HUD 頭像 `portraits/hud_{rex,rin}.webp` 裁自擁有者提供的對戰示意圖 `03-fight.png`（`tools/art/hudface.py`）。
- 其餘素材由 `tools/art/` 的程式原創產生，沒有描摹任何現成遊戲的圖片、音樂或字型。
- 授權由專案擁有者決定。介面中文使用玩家系統字型。

重新產生（需 Python 3.8+、numpy、scipy、Pillow、fontTools）：

```bash
python3 tools/art/build.py
```

可只產生部分：`audio hudface effects font portraits fighters`。**會覆寫 `public/assets/` 的同名檔案，換上手繪素材後請勿對該類別執行。**

## 狀態

| 檔案（`public/assets/` 下） | 尺寸 | 內容 | 狀態 |
|---|---|---|---|
| `title/harbor_duo.png` | 1672×941 | 主選單背景 | 正式 |
| `portraits/{rex,rin}.webp` | 680×1160、700×1200，透明 | 選角、VS、結算立繪 | 正式（手繪立繪） |
| `portraits/face_*.webp` | 230×230、120×120 | 選角頭像 | 正式（裁自原圖） |
| `portraits/{kenji,victor,luna,diego}.webp` | 800×1180，透明 | 選角、VS、結算立繪 | 正式（取自追加包 portrait.png） |
| `portraits/face_*.webp`、`hud_*.webp`（四位追加角色） | 384×384、360×239，透明 | 選角與 HUD 頭像 | 正式（取自追加包 avatar.png） |
| `fighters/rex_{p1,p2}_{頁}.webp`＋`.json` | 每頁最大 4096×4096，3.5 倍解析度，2 頁 | REX 基本動作，兩配色；由 18 張手繪動作圖產生 | 正式；缺的姿勢為組合 |
| `fighters/rin_{p1,p2}_{頁}.webp`＋`.json` | 每頁最大 4096×4096，3.5 倍解析度，2 頁 | RIN 基本動作，兩配色；來源與做法同 REX | 正式；缺的姿勢為組合 |
| `portraits/hud_{rex,rin}.webp` | 172×114 | 對戰血條旁的頭像 | 正式（裁自對戰示意圖） |
| `audio/stage/music/{場景}.mp3`、`ambience/{場景}.mp3` | 40～52 秒、19 秒，立體聲 | 場景音樂與環境音，各自循環 | 正式 |
| `audio/stage/events/burst.mp3` | 3 秒 | 煙火爆炸聲，只在綻放時播放 | 正式 |
| `maps/{harbor,arena1～arena5}.webp` | 1672×941 | 六個對戰場景底圖；花火河町為無煙火版，煙火由程式繪製 | 正式 |
| `fx/fx.webp`＋`fx.json` | 2048×2355，3 倍解析度 | 普通技命中與防禦火花、塵土；格反光圈已不使用；砲焰與原色弧光只供產生器取用，遊戲未直接使用 | 暫代 |
| `specials/{角色}_{p1,p2}.webp`＋`.json` | 2.86 倍（原圖解析度，未縮放） | 六人的三招必殺、超必殺、勝利動畫與摔技的 13 個起手、受身、倒地、起身姿勢，兩配色 | 正式（取自 `provide_data/Breakwater_Specials_PNG/`；摔技姿勢取自 `provide_data/1228/Breakwater_Throw/preview.html`） |
| `specials/{角色}_throw_{p1,p2}.webp` | 每單位 3.1～3.8 像素（原圖解析度，未縮放） | 六人專屬摔技 `throw-0～5`，兩配色 | 正式（取自 `provide_data/1229/Breakwater_Signature_Throws/frames/`，錨點與倍率依 `frames.json`） |
| `specials/{角色}_fx.webp` | 原圖解析度 | 專屬打擊特效 hit／superHit；揮擊弧光由 `fx.webp` 依角色重新上色 | 正式；弧光為暫代 |
| `specials/kenji_arts_{p1,p2}.webp` | 4096×3435，117 格 | KENJI 六組中攻擊、四招特殊技、雷氣凝聚與兩招超必殺，兩配色；每格倍率與素材 ID 記於 `kenji.json` 的 `arts` | 正式（取自 `provide_data/1231_2/KENJI_Claude_Kit.zip`） |
| `specials/kenji_pulse.webp` | 透明 | 蒼雷彈本體 | 正式（同上） |
| `fx/chi.png`、`fx/nova.png` | 1536×1024 | 舊版 KENJI 飛行物，遊戲已不使用；與 `provide_data` 內原檔相同，可刪除 | 停用 |
| `fx/supers/{rex,rin,diego,luna,victor}.png` | 約 1254×1254，透明 | 五位角色超必殺的主體特效；碎片粒子（水花、火焰、紫晶、岩塊、電光）也由各圖裁出，只載入本場需要的角色 | 正式（原檔取自 `provide_data/Breakwater_Supers/`，未重新壓縮） |
| `fx/waves/rex.png`、`rin.png` | 1536×1024、1254×1254，透明 | REX 蒼雷穿波、RIN 碧潮輪的主體；進入對戰時由程式縮成顯示用貼圖，只載入本場需要的角色 | 正式（原檔取自 `provide_data/Breakwater_Duo/`，未重新壓縮） |
| `icon/{48,180,192,512}.png` | 方形 | 網頁與手機主畫面圖示，由 `tools/art/hd/icon.py` 從主選單原圖裁出 | 正式 |
| `title/logo.svg` | 向量 | 首頁字標 GO FIGHTING，由 `tools/art/hd/logo.py` 產生 | 正式 |
| `ui/gofighting.woff` | 向量 | 原創介面字型（大寫英數）：選單與 HUD | 暫代 |
| `audio/*.wav` | 單聲道 | 17 個音效（`parry.wav` 已不使用）＋`bgm.wav` | 暫代（程式合成） |
| `fighters/{kenji,victor,luna,diego}_{p1,p2}_{頁}.webp`＋`.json` | 每頁最大 4096×4096，2.86 倍（原圖解析度，未放大），1～2 頁 | 各角色基本動作，兩配色 | 正式；缺的姿勢為組合 |

## KENJI 待補素材

目前都有替代圖，可直接遊玩。補上時高度比照現有 KENJI 全身圖（約 390 px，透明背景、腳底對齊、面向右）。

| 項目 | 目前替代 | 建議格數 | 接入位置 |
|---|---|---|---|
| 空中疾風雷旋踢 | 沿用地面版 | 8 格 | `tools/art/painted/kenji6.py` 的 `SEQ` |
| 天雷極限拳收招 | 沿用落地格 | 4 格 | 同上 |
| 蒼雷轟滅砲光束、地面裂電 | 程式繪製 | 光束 512×128，4～6 格 | `src/render/vfxtex.ts`、`chi.ts` |
| 天雷極限拳的守方受擊 | 沿用摔技與受擊姿勢 | 每角色 4～6 格 | `src/data/kenji.ts` 的 `RUSH.track` |
| KENJI 專屬語音與雷電音效 | 沿用共用音效 | 約 10 個短音檔 | `public/assets/audio/`、`src/scenes/battle.ts` |

## 兵器角色（NAGI、AKANE、GANZO、SUMIRE、HAYATE、NERA）

| 檔案 | 內容 |
|---|---|
| `tide/{角色}/atlas*.webp`、`atlas*_p2.webp` | 每人 36 張手繪動作，原圖解析度；P2 由程式換衣物顏色 |
| `tide/{角色}/motion.json` | 影格座標、pivot、scale 與 60 Hz 時間軸，與素材包相同 |
| `tide/fx/*.png` | 各角色刀光、命中、防護光、塵土；`chain`、`sickle` 由 HAYATE 原圖裁出 |
| `portraits/{角色}.webp`、`face_*`、`hud_*` | 選角立繪（原圖高約 890～1000 px，未放大）與頭像 |

- 來源是 `provide_data/1229_2/Tide_Battle/`，請勿移動或改名（單元測試會與遊戲數值比對）。素材包的 preview 與 test 不進入正式建置。
- 重新產生：`python3 tools/art/tide.py`（可加角色 id；`--sheet 目錄` 輸出兩配色對照圖）。
- 讀取在 `src/services/tide.ts`，刀光、飛扇、震波與鎖鏈在 `src/render/tide.ts`，招式在 `src/data/tide.ts`。
- NERA 原圖邊緣的殘留雜點在產生時清除，其餘像素不變。
- 蹲姿、空中與部分腳技沒有專用圖，由現有 36 張組合，優先補畫。

## 替換角色

1. 每格以 256×256 邏輯單位作畫，乘上 `scale` 即實際像素（現為 3 倍，768×768）。透明背景、朝右，腳底中心對準 (128,220)。朝左由程式翻轉。
2. 打包成一頁或多頁圖集，P1、P2 的排列必須相同。每頁建議不超過 4096×4096。
3. 更新 `<角色>.json`：
   - `scale`：解析度倍率；`filter`：`linear`（高清）或 `nearest`（Pixel Art）
   - `textures`：各配色的頁面檔名
   - `rects`：每格 `[x, y, 寬, 高, 頁碼]`；`pivots`：腳底錨點，相對於該矩形左上角（皆為實際像素）
   - `anims.<動作>.frames`：`f` 為影格編號，`phase` 為 `s` 起手／`a` 有效／`r` 收招／`-` 其他，`ticks` 為每格步數（1/60 秒）
   - `loop`、`events`
4. 攻擊動作每個階段至少一格。出招時間由 `src/data/moves.ts` 決定，圖格會自動分配，換圖不改變平衡。
5. 執行 `npm test`，會檢查動作是否齊全。
6. 開啟 `http://localhost:5173/?viewer`（僅開發環境），逐格檢查錨點與判定框。

動作命名：`idle walkF walkB crouch guard crouchGuard guardHit crouchGuardHit jump …`（`*Hit` 為擋下攻擊的後座，缺少時自動退回防禦姿勢）；攻擊為 `5`（站）、`2`（蹲）、`j`（空中）加 `LP HP LK HK`；必殺為 `<角色>_special1`～`3`、`<角色>_super`，另有 `win`。

對戰底圖比畫面大 15%，隨鏡頭平移；各圖地面上緣的比例寫在 `src/render/stage.ts` 的 `FLOOR`，換圖時需一併調整。HUD 為 SVG，版面座標與示意圖相同，寫在 `src/render/hud.ts`，顏色在 `src/style.css`。

舞台、肖像、音效直接覆寫同名檔即可，比例請維持不變。檔名集中在 `src/services/assets.ts` 與 `src/render/backdrop.ts`。

六位角色使用 `tools/art/painted/`。四位追加角色的原圖在 `provide_data/Breakwater_Fighters_Expansion/`（請勿移動或改名），接點與招式組合寫在 `roster.py`：
- `poses.py` 是 37 種動作的影格清單；`parts.py` 是接點、切割範圍與 P2 換色；`make.py` 組圖並打包。
- 重新產生：`python3 tools/art/painted/make.py`（或加角色 id，每人約半分鐘）；預覽：`python3 tools/art/painted/make.py --sheet out.png rin 5HP 2HK`，P2 配色用 `--sheet2`。
- 待機、走路、防禦、站姿拳腳、跳躍、受擊、倒地直接使用手繪圖。蹲姿與空中攻擊與低段受擊，以腰帶為界組合上下半身，或轉動手臂與踢腿。
- `atk(招式, 距離, …)` 的距離是有效影格拳腳前緣的位置，比攻擊框多約 4～7 單位；修改招式判定時要一併更新。
- 日後若有專屬動作圖，放進 `provide_data/Breakwater_Fighters_demo/<角色>/frames/`、在 `moves.json` 加上原點，再到 `poses.py` 換掉對應影格即可。

### 必殺、超必殺、勝利動畫與打擊特效

- 來源是 `provide_data/Breakwater_Specials_PNG/`，請勿移動或改名（單元測試也會讀取其中的名稱與步數）。`Breakwater_Specials_WebP/` 是同內容的另一種格式，目前沒有使用。
- 重新產生：`python3 tools/art/painted/specials.py`（可加角色 id）；`--sheet 目錄` 輸出兩配色對照圖。
- REX `special1` 與 RIN `special2` 的補間格（mid-18～23）與步數取自 `provide_data/Breakwater_Duo/`，請勿移動或改名。
- 載入時由 `src/services/specials.ts` 接在基本圖集後面。這些動作標示 `exact`，影格步數與 `src/data/moves.ts` 的起手／有效／收招逐步對應；改時間時兩邊要一起改，測試會檢查。
- 超必殺六張圖的時間重新分配過：部分角色的第三張其實是蓄力或騰空，平均分配會在蓄力時就命中。
- 打擊特效的位置由每段判定的 `tip`（拳腳前端）決定，取對手身上最靠近它的一點。

`tools/art/cutout/source/fight.png` 是 REX、RIN 血條頭像的來源圖。

缺檔時遊戲仍可進行：角色圖以半透明框代替，缺少的音效不發聲。

## 視覺差距與需手工修整之處

六位角色以每人 18 張手繪圖為基礎，不是整套逐格手繪：

- **角度**：沒有轉身的圖，空中踢擊以側面旋轉呈現。
- **臉部**：普通技出招時沒有喊叫表情，只有受擊與倒地的表情不同。
- **優先補畫**：蹲下與空中攻擊，目前仍是現有圖的組合。
- **動作**：關鍵姿勢之間直接切換，沒有中間格；走路只有同一側的腳步。
- **立繪**：同角對戰時，P2 立繪沿用同一張圖，以邊框顏色區分。
- **HUD 頭像**：原圖只有 172×114，在 1920 寬以上的視窗會略為柔和。
- **音樂**：單一合成循環。
