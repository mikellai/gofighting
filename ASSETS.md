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
| `specials/rin_arts_{p1,p2}.webp` | 16 組 144 格 | RIN 六組中攻擊、四招特殊技、月影步、飛燕踏、三角跳躍、新月劈踢與兩招超必殺，兩配色；每格倍率與素材 ID 記於 `rin.json` 的 `arts` | 正式（取自 `provide_data/1231_2/RIN_Claude_Kit_v2.zip`，原圖向左，已鏡像） |
| `specials/rex_arts_{p1,p2}.webp` | 4096×3954，20 組 180 格 | REX 六組中攻擊、五招特殊技與三種迅雷派生、烈焰疾走與三種派生、兩招超必殺，兩配色；統一縮到每單位 2.95 像素以符合 4096 上限，素材 ID 記於 `rex.json` 的 `arts` | 正式（取自 `provide_data/0101/REX_Claude_Kit.zip`） |
| `specials/victor_arts_{p1,p2}.webp` | 17 組 153 格，單頁不超過 4096 | VICTOR 六組中攻擊、四招特殊技、音速超載、三招方向技、空中摔與兩招超必殺，兩配色；統一縮到每單位 2.7 像素，素材 ID 記於 `victor.json` 的 `arts` | 正式（取自 `provide_data/0101/VICTOR_Claude_Kit.zip`） |
| `specials/victor_sonic.webp` | 2700×2100，7 列 9 欄 | 七組獨立特效 63 格：彈心、命中、上踢弧線、刃盾、十字彈、旋風、終結爆發 | 正式（同上） |
| `specials/luna_arts_{p1,p2}.webp` | 20 組 180 格，單頁不超過 4096 | LUNA 六組中攻擊、五招特殊技、空襲三種分支、月影集中、三招方向技與兩招超必殺，兩配色；統一縮到每單位 2.7 像素，素材 ID 記於 `luna.json` 的 `arts` | 正式（取自 `provide_data/0101/LUNA_Claude_Kit.zip`） |
| `specials/luna_moonlight.webp` | 2700×2100，7 列 9 欄，每格 300×300 | LUNA 旋踢氣旋、升龍月牙、突進殘影、俯衝氣流、命中衝擊、集中氣場、終結爆發 | 正式（同上素材包） |
| `specials/diego_arts_{p1,p2}.webp` | 23 組 207 格，單頁 4096×3760 | DIEGO 十二組中攻擊與腳鍵拳擊、五招特殊技、拳王鬥氣、三招方向技與兩招超必殺，兩配色；統一縮到每單位 2.5 像素，素材 ID 記於 `diego.json` 的 `arts` | 正式（取自 `provide_data/0101/DIEGO_Claude_Kit.zip`） |
| `specials/diego_impact.webp` | 2700×2100，7 列 9 欄，每格 300×300 | DIEGO 直拳拳風、貼地震波、上勾拳勢、閃步殘影、命中爆發、鬥氣火環、終結爆發 | 正式（同上素材包） |
| `specials/nagi_arts_{p1,p2}.webp`、`nagi_{p1,p2}.webp` | 26 組 234 格，單頁不超過 4096 | NAGI 十二組普通技、六招特殊技、怒濤、彈刀、四招方向技與兩招超必殺，兩配色；其中 18 格未播放，編號在 `nagi.json` 的 `spare` | 正式（取自 `provide_data/0101/NAGI_Claude_Kit.zip`） |
| `specials/akane_{p1,p2}.webp`、`akane_arts_{p1,p2}.webp` | 30 組 270 格，單頁不超過 4096 | AKANE 的普通技、方向技、特殊技、翔空分支、超必殺與勝利動作，兩配色；其中 8 格未播放，編號在 `akane.json` 的 `spare` | 正式（取自 `provide_data/0102/AKANE_Full.zip`） |
| `specials/akane_hawk_{p1,p2}.webp` | 12 列 9 欄，每格 336×336 | 飛鷹朱羽十二組動作 108 格，兩配色 | 正式（同上） |
| `specials/akane_feather.webp` | 14 列 9 欄，每格 290×290 | AKANE 十四組特效 126 格：斬光、飛羽、反射、飛行風、俯衝、共鳴、旋風與朱翼 | 正式（同上） |
| `specials/ganzo_{p1,p2}.webp`、`ganzo_arts_{p1,p2}.webp` | 32 組 288 格，單頁不超過 4096 | GANZO 的普通技、方向技、特殊技、爆氣、反跳與超必殺，兩配色；其中 8 格未播放，編號在 `ganzo.json` 的 `spare` | 正式（取自 `provide_data/0102/GANZO_Claude_Kit.zip`） |
| `specials/ganzo_hammer.webp` | 8 列 9 欄，每格 250×250 | 離手的鎚頭與鎖鏈 W01～W08，72 格 | 正式（同上） |
| `specials/ganzo_forge.webp` | 16 列 9 欄，每格 290×290 | GANZO 十六組特效 FX01～FX16，144 格 | 正式（同上） |
| `specials/nagi_tide.webp` | 11 列 9 欄，每格 300×300 | NAGI 十一組特效 99 格：刀光、龍捲、昇月、裂地、火花、怒濤、海浪與交叉斬 | 正式（同上素材包） |
| `specials/rex_flame.webp` | 透明 | 烈焰氣功彈本體，裁自 S1 第 7 格 | 正式（同上） |
| `specials/rin_moon.webp` | 透明 | 紫月氣功彈本體 | 正式（同上） |
| `specials/kenji_pulse.webp` | 透明 | 蒼雷彈本體 | 正式（同上） |
| `fx/chi.png`、`fx/nova.png` | 1536×1024 | 舊版 KENJI 飛行物，遊戲已不使用；與 `provide_data` 內原檔相同，可刪除 | 停用 |
| `fx/supers/{rex,rin,diego,luna,victor}.png` | 約 1254×1254，透明 | 五位角色超必殺的主體特效（五人都改六鍵後已不再載入，只留作素材包對照）；碎片粒子（水花、火焰、紫晶、岩塊、電光）也由各圖裁出，只載入本場需要的角色 | 正式（原檔取自 `provide_data/Breakwater_Supers/`，未重新壓縮） |
| `fx/waves/rex.png`、`rin.png` | 1536×1024、1254×1254，透明 | 舊版 REX 蒼雷穿波與 RIN 碧潮輪的主體，兩人改版後遊戲已不載入 | 停用（原檔取自 `provide_data/Breakwater_Duo/`，未重新壓縮） |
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
| 天雷極限拳的守方受擊（KENJI、RIN 已有專屬三格，其餘十人決定沿用後仰圖，不再補圖） | 沿用後仰圖 | 每角色 3 格 | `src/data/kenji.ts` 的 `RUSH.track` |
| KENJI 專屬語音與雷電音效 | 沿用共用音效 | 約 10 個短音檔 | `public/assets/audio/`、`src/scenes/battle.ts` |

## RIN 待補素材

| 項目 | 目前替代 | 接入位置 |
|---|---|---|
| 紫月氣功陣逐段變大的氣場、位移殘影 | 程式繪製 | `src/render/moon.ts` |
| 鳳凰亂舞的守方受擊（與天雷極限拳共用同一套，其餘十人決定沿用後仰圖，不再補圖） | 沿用後仰圖 | `src/data/rin.ts` 的 `RUSH.track` |
| RIN 專屬語音與氣勁音效 | 沿用共用音效 | `public/assets/audio/`、`src/scenes/battle.ts` |

## REX 待補素材

| 項目 | 目前替代 | 接入位置 |
|---|---|---|
| REX 專屬語音與火焰音效 | 沿用共用音效 | `public/assets/audio/`、`src/scenes/battle.ts` |
| REX 被連打的受擊圖 | 依決定沿用後仰圖，不再補圖 | `src/render/anim.ts` |
| 昇擊火柱、疾走殘影與地面火光 | 程式繪製 | `src/render/flame.ts` |

## VICTOR 待補素材

| 項目 | 目前替代 | 接入位置 |
|---|---|---|
| VICTOR 專屬語音與音速音效 | 沿用共用音效 | `public/assets/audio/`、`src/scenes/battle.ts` |
| VICTOR 被連打的受擊圖 | 依決定沿用後仰圖，不再補圖 | `src/render/anim.ts` |

## LUNA 待補素材

| 項目 | 目前做法 | 位置 |
|---|---|---|
| LUNA 專屬語音與踢擊音效 | 沿用共用音效 | `public/assets/audio/`、`src/scenes/battle.ts` |
| LUNA 被連打的受擊圖 | 依決定沿用後仰圖，不再補圖 | `src/render/anim.ts` |

## DIEGO 待補素材

| 項目 | 目前做法 | 位置 |
|---|---|---|
| DIEGO 專屬語音與拳擊音效 | 沿用共用音效 | `public/assets/audio/`、`src/scenes/battle.ts` |
| DIEGO 被連打的受擊圖 | 依決定沿用後仰圖，不再補圖 | `src/render/anim.ts` |

## NAGI 待補素材

| 項目 | 目前做法 | 位置 |
|---|---|---|
| NAGI 專屬語音、刀刃碰撞與彈刀音效 | 沿用共用音效 | `public/assets/audio/`、`src/scenes/battle.ts` |
| NAGI 摔技、受擊、倒地 | 沿用原本兵器角色圖集 | `public/assets/tide/nagi/` |

## AKANE 待補素材

| 項目 | 目前做法 | 位置 |
|---|---|---|
| AKANE 語音、朱羽鳴叫與振翅音效 | 沿用共用音效 | `public/assets/audio/`、`src/scenes/battle.ts` |
| AKANE 輕攻擊、站蹲跳的重腳、摔技、受擊、倒地 | 沿用原本兵器角色圖集 | `public/assets/tide/akane/` |

## GANZO 待補素材

| 項目 | 目前做法 | 位置 |
|---|---|---|
| GANZO 語音、鎖鏈與鍛鎚音效 | 沿用共用音效 | `public/assets/audio/`、`src/scenes/battle.ts` |
| GANZO 輕攻擊、站蹲跳的重腳、摔技、受擊、倒地、勝利 | 沿用原本兵器角色圖集 | `public/assets/tide/ganzo/` |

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
- 連打受擊圖：`python3 tools/art/painted/hits.py` 只重做這一頁（`specials/{角色}_hit_{p1,p2}.webp`，清單的 `hits` 與動作 `combo-hit`），來源為 `provide_data/0101/Combo_Hit_Batch01.zip`。
- REX 六鍵圖頁：`tools/art/painted/rex6.py`，由 `specials.py rex` 一併產生；`SEQ` 的步數要與 `src/data/rex.ts` 對應，各組倍率在 `HEAD`，原圖人物畫得較小的格在 `FIX` 逐格放大（雙龍爆炎拳四格），P2 換色依 `MARK` 逐格標記的腰帶與腿部位置區分夾克和褲子。
- VICTOR 六鍵圖頁：`tools/art/painted/victor6.py`，由 `specials.py victor` 一併產生；`SEQ` 的步數要與 `src/data/victor.ts` 對應，各組倍率在 `HEAD`，原圖人物畫得較小的格在 `FIX` 逐格放大，把離地高度畫進定位點的格列在 `GROUND`。特效圖集依清單定位點置中。
- LUNA 六鍵圖頁：`tools/art/painted/luna6.py`，由 `specials.py luna` 一併產生；`SEQ` 的步數要與 `src/data/luna.ts` 對應。清單中的空中格定位點在身體中心，離地高度逐格記在 `LIFT`，貼地的格列在 `GROUND`，人物較小的格在 `FIX` 放大。
- DIEGO 六鍵圖頁：`tools/art/painted/diego6.py`，由 `specials.py diego` 一併產生；`SEQ` 的步數要與 `src/data/diego.ts` 對應，各組倍率在 `HEAD`，把離地高度畫進定位點的格列在 `GROUND`。輸出時會清掉出拳格周圍的淡色雜點。輕拳與重拳沿用原本圖頁。
- NAGI 六鍵圖頁：單獨執行 `python3 tools/art/painted/nagi6.py`（不經 `specials.py`），同時輸出 `src/data/nagiblades.ts`（每格刀根與刀尖座標，請勿手改）；`SEQ` 的步數要與 `src/data/nagi.ts` 對應。
- AKANE 六鍵圖頁：單獨執行 `python3 tools/art/painted/akane6.py`（約 25 秒），同時輸出飛鷹、特效圖集與 `src/data/akaneblades.ts`（刀刃、手腕、鳥爪座標，請勿手改）；`SEQ` 的步數要與 `src/data/akane.ts` 對應。
- GANZO 六鍵圖頁：單獨執行 `python3 tools/art/painted/ganzo6.py`（約 25 秒），同時輸出兵器、特效圖集與 `src/data/ganzohammer.ts`（鎚頭、鎖鏈、口部、抓取與落地座標，請勿手改）；`SEQ` 的步數要與 `src/data/ganzo.ts` 對應。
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
