# 開發進度

更新：2027-01-01

## 狀態

規格四個階段皆已完成，並已改為高解析分層美術。主選單背景使用擁有者提供的原圖；戰鬥角色與立繪由擁有者提供的手繪動作包（`provide_data/Breakwater_Fighters_demo/`）製作，港灣背景與 HUD 依對戰示意圖重做；特效、音效仍是程式產生的暫代品。本機 Git 倉庫（`main`）未設定遠端，也未部署。

## 高解析美術與渲染架構

- 五個圖層分離：`#bg` 背景、`#art` 立繪、Phaser 畫布（角色與特效）、`#ui` HUD／介面，說明見 README「畫面圖層」。
- 遊戲畫面由固定 480×270 改為 Render Scale 2～4 倍（1920×1080 視窗即 1920×1080 畫布），邏輯座標不變。畫面等比填滿視窗，不再限整數倍。
- 角色影格改為 3 倍解析度重新算圖，動作與觸及距離沿用原骨架；舞台、特效、字型、HUD 重做。網點、Dithering 與像素化取樣已移除。
- 角色圖集在進入對戰前才載入，離開後釋放。
- `src/core`、`src/data` 未變動。

## 測試

- 型別檢查通過；單元測試 1282 項、瀏覽器測試 85 項通過。瀏覽器測試並行數請維持預設的 3，過高時輸入時序的測試可能逾時。
- 正式建置掛在 `/gofighting/` 實測：重新整理、圖片、字型正常。
- Canvas 後備、缺角色圖、缺主視覺、缺字型、缺音效：可進入對戰。
- Apple M1 實際 GPU、1920×1080 畫布：對戰約 60 幀。純軟體渲染同尺寸約 15 幀。
- AI 對打（每組 3000 場，三組種子、角色與左右位置平均）：普通對簡單 76%、困難對普通 75%、困難對簡單 90%；調整前為 99.6%、95%、100%。同難度 REX 對 RIN 約 51～59%。

## 本次修正的重點問題

掉幀補算多步時，每步都只看到最後的按鍵狀態，236 會掉方向而變成普通拳。現在依事件時間分配到各步，並有固定重現測試（`tests/e2e/flow.spec.ts` 的訓練項目、`tests/unit/io.test.ts`）。

## 角色動作精修

- 重攻擊、所有必殺、擊飛、倒地與起身重做，其後再重做輕攻擊、行走、衝刺、跳躍、受擊並新增防禦後座；影格 REX 192→267、RIN 197→273。`src/core`、`src/data` 未變動。
- 命中停頓時顯示乾淨的打擊姿勢；KO 會播放落地反彈。
- 行走步幅由移動速度推算（`poses.py` 的 `walk`）；若調整 `walkF`／`walkB` 速度，需同步修改並重產圖集。
- 蹲姿動作結束後不再閃回半站姿。
- 動作對照圖：`docs/screenshots/05-moves.png`（REX 對 RIN）、`06-basics.png`（REX 同角）、`08-rin-moves.png`（RIN 重攻擊與必殺）。

## 手繪動作版角色（目前使用）

- 兩位角色的 37 種動作改用 `tools/art/painted` 由每人 18 張手繪圖產生，取代先前的拆件版（舊工具在 Git 歷史 `eddb56d`）。`src/core`、`src/data` 未變動。
- 手繪圖沒有的姿勢以同一套圖組合，清單見 ASSETS.md。
- 原圖拳腳比攻擊框長 20 單位以上，因此把手臂、腿縮短並後移重心，讓前緣落在攻擊框外約 4～7 單位。
- 選角、VS、結算立繪改用手繪包的透明立繪。

## 六位可選角色

- KENJI、VICTOR、LUNA、DIEGO 已開放，選角、VS CPU、VERSUS、TRAINING 皆可用；選角順序與名單由 `src/data/moves.ts` 的 `CHARS` 決定。
- AI 打法集中在 `src/ai/cpu.ts` 的 `PLANS`；三組難度參數未變。普通難度六人互打勝率 44%～55%，由 `tests/unit/ai.test.ts` 把關（35%～65%）。
- 追加角色圖集以原圖解析度輸出；素材總量約 85 MB，每場只載入雙方所需的圖集。
- 仍需補畫：蹲下與空中攻擊。

## 專屬必殺、超必殺、勝利動畫與打擊特效

- 六人各三招必殺、一招超必殺改用 `provide_data/Breakwater_Specials_PNG/` 的專屬圖；名稱、指令與三階段步數與素材包相同，招式 id 統一為 `<角色>_special1`～`3`、`<角色>_super`。
- 每招有自己的攻擊框、突進與傷害；多段超必殺前段用 hit、最後一段用 superHit 特效。超必殺之後已全部改版，見下方兩節。
- 特效只由命中事件產生：揮空沒有，防禦沿用藍白防禦火花。
- 舊的砲焰不再使用；弧光依角色上色。KENJI 原本的格反依素材包改為破空肘／斷岩足。
- AI 會使用全部新招式；VICTOR、LUNA 的中段招式在貼身時使用（`PLANS` 的 `near`）。
- 招式表改為一次顯示一位角色的完整表，可切換雙方。
- 截圖：`05`、`08`、`13`～`16`（六人招式）、`17-victory.png`、`18-movelist.png`。

## 場景與 HUD

- 對戰場景改為六個動態場景（素材與特效引擎取自 `provide_data/1230/`），每場隨機輪替，各回合不變。原本只有一個港口場景，沒有輪替。
- 底圖與前後兩層特效共用同一矩形；後景在角色之後，前景（雪、櫻瓣、竹葉）在角色與戰鬥特效之前、HUD 之下。特效畫在兩張重用的貼圖，離開對戰即釋放；時鐘跟著對戰步進，暫停時完全凍結。
- 1920×1080、Render Scale 4 實測六個場景的精細模式皆為 60 FPS，最長單格 19 ms，特效每格約 2.7～4.2 ms；省效能約 1.5 ms。
- 場景音訊：`src/services/audio.ts` 是唯一的音訊管理器，選單音樂與音效走 Phaser，場景音樂與環境音走 `stageAudio.mjs`，共用一個 AudioContext 與主音量。只保留當場的音檔，回主選單即釋放。原本對戰沿用的選單曲不再於對戰中播放。
- 舊港景圖層、海鷗與其產生器，以及先前算圖版角色的工具已於 2026-12-30 移除，需要時可從 Git 紀錄取回。
- HUD 改為 SVG，座標與示意圖一致；血條與能量條左右對稱，都往外側縮減。
- `src/core`、`src/data` 與角色圖集未變動。

## 打擊火花

- 站、蹲、空中、必殺與超必殺的命中，以及防禦，都改為 `03-fight.png` 的樣式：白色核心、青藍尖刺、金色火星（`tools/art/hd/effects.py` 的 `BURST`）。防禦火花較窄長，與命中區分。
- 影格數、播放速度與生成位置不變；格反光圈與塵土未改。
- REX 的砲焰、升潮擊與掃岸踢弧光（金橘），RIN 的踢擊弧光（青藍）改為同樣的層次：白熱核心、拖絲、柔光與火星（`effects.py` 的 `BLAST`、`ARC`）。砲焰之後已由專屬打擊特效取代。

## 六鍵系統與 KENJI 蒼雷武者

- 規格：`provide_data/1231_2/KENJI_Claude_Implementation_Prompt.md`。取代原本的赤雷氣功波、破空肘、斷岩足、天轟波。
- 角色以 `CharDef.layout` 宣告 `sixKey`；未宣告者為四鍵，`src/core/arts.ts` 將 MP→LP、MK→LK 合併後才進入原有邏輯。其他角色要升級：在角色資料加 `layout`、補齊 MP／MK 普通技，指令技放進 `arts`，取消路線放進 `cancels`，格式照 `src/data/kenji.ts`。
- 規則：`arts.ts`（指令辨識、EX）、`pulse.ts`（蒼雷彈）、`rush.ts`（天雷極限拳鎖定演出）、`shot.ts`（掃掠碰撞）。四鍵角色的模擬結果由 `tests/unit/sixkey.test.ts` 與改版前的紀錄逐步比對。
- 設定為第 3 版（`src/services/settings.ts`），由舊版轉換並備份；無法寫入時使用暫時設定。觸控簡易模式的手勢在 `src/input/simple.ts`。
- 素材：`python3 tools/art/painted/specials.py kenji` 依 `provide_data/1231_2/KENJI_Claude_Kit.zip` 的 `kenji_manifest.json` 取 13 組 117 格（對應表在 `kenji6.py` 的 `SEQ`；各組倍率以臉部大小對齊待機，記在 `HEAD`，不可只對齊總高度），`tests/unit/kenjiart.test.ts` 逐格核對。
- 雷氣凝聚每張圖 8 步，第 72 步完成後立即恢復行動；放開也立即恢復。
- AI 普通難度十二人互打（每人 264 場）KENJI 49%。
- 「閃光減弱」會關閉白閃並將粒子減到約三成；「畫面震動：關閉」時鏡頭完全不動。

## RIN 紫月踢術（六鍵）

- 規格：`provide_data/1231_2/RIN_Claude_Kit_v2.zip` 內的 `RIN_Claude_Implementation_Prompt.md`。取代潮影步、回風架・碧潮輪、月弧踢、滄龍・迴天舞；舊編號經 `CharDef.alias` 對應到新招（`rin_special1→rin_s3_l`、`rin_special2→rin_s1_l`、`rin_special3→rin_s4_h`、`rin_super→rin_sp2`）。範圍型超必殺與水輪的引擎程式保留，只是 RIN 不再使用。
- 共用核心新增的資料欄位（其他角色沒有設定，行為不變）：`commands`（方向普通技）、`wallJump`、`dash`、`hop`、`front`、`juggle`、`CancelRule.supers`。飛行物種類 `moon` 與 `pulse` 共用 `pulse.ts`。
- KENJI 不受影響：`tests/unit/rin.test.ts` 逐步比對 `fixtures/kenji6.json`（改動前錄製）；四鍵角色比對 `fixtures/legacy4.json`。後者因 RIN 改版而以改動前的程式重錄十人。
- 素材：`python3 tools/art/painted/specials.py rin`（對應表在 `rin6.py` 的 `SEQ`），`tests/unit/rinart.test.ts` 逐格核對。
- 連打受擊圖：天雷極限拳與鳳凰亂舞的地面連打中，KENJI、RIN 當守方時依命中段數輪播頭部、腹部、側面三格（`combo-hit`）。只在 `poseOf` 換圖，段數由 `core/rush.ts` 的 `groundHits` 從攻方步數推得，不改 `RUSH.track`、傷害與位置；沒有素材的角色沿用後仰圖。測試：`tests/unit/combohit.test.ts`、`tests/e2e/combohit.spec.ts`。
- 演出在 `src/render/moon.ts`；觸控簡易模式依招式資料送拳或腳（`SimplePad.style`）。
- 規格中的「S2 三連按腳鍵觸發」屬選用且預設關閉，未實作。
- AI 普通難度：RIN 對十一人 52%、對 KENJI 54%（每組 80 場）。

## REX 烈焰突進（六鍵）

- 素材與規格在 `provide_data/0101/REX_Claude_Kit.zip`；招式在 `src/data/rex.ts`，圖頁由 `tools/art/painted/rex6.py` 產生，特效在 `src/render/flame.ts`。
- 共用核心新增的欄位都是選用，只有 REX 使用：`follow`（派生窗口）、`run`（疾走派生）、`relift`（第二次離地）、`slam`（砸地反彈）、`near`、`fire`，以及角色的 `jump`。
- 迅雷派生窗口為接觸後 12 個有效步；命中前按下、按住不放或兩顆腳鍵同按都不算。窗口內超必殺指令優先。
- 九條規格連段在 `tests/unit/rexkit.ts`，對十二位對手、左右兩側與牆邊都驗證；傷害 131～466。
- 回歸：KENJI、RIN 與四鍵角色以改版前程式錄下的紀錄比對（`fixtures/kenji6.json`、`rin6.json`、`legacy4.json`）。
- 舊版蒼雷穿波、升潮擊、掃岸踢、破音拳已移除；舊編號對應到新招。`src/core/waves.mjs` 與 `supers.mjs` 的 REX 資料只供素材包對照測試使用。
- 普通難度電腦互打（660 場），REX 整體勝率約 55%。

## VICTOR 音速特戰（六鍵）

- 素材與規格在 `provide_data/0101/VICTOR_Claude_Kit.zip`；招式在 `src/data/victor.ts`，圖頁由 `tools/art/painted/victor6.py` 產生，特效在 `src/render/sonic.ts`。
- 新增核心模組：`charge.ts`（方向蓄力、保留 6 步、超必殺快照 15 步）、`shield.ts`（刃盾、抵銷與融合，依掃掠接觸先後處理）、`airthrow.ts`（空中摔）。有蓄力技的角色才有 `FighterState.sonic`，其他角色為 `null`。
- 招式欄位都是選用，只有 VICTOR 使用：`over`（生效那一步才消耗超載）、`focusEnd`、`shield`、`fuse`、`pose`、`resume`、`airGrab`、`draw`（旋風吸附）、rush 的 `sink` 與 `vary`，角色的 `overload`、`airThrow`。
- 往上收尾的蓄力技優先於跳躍：起跳準備 4 步內指令完成就改為出招。用掉後或下的蓄力時，左下一併歸零，同一次蓄力不能再接天空破滅閃。
- 規格未定的初值（出招步數、判定框、硬直、彈速 4.8、各段傷害分配、旋風位置）都在 `victor.ts` 的資料表。
- 回歸：KENJI、RIN、REX 與八位四鍵角色以改版前程式重錄的紀錄比對（`fixtures/kenji6.json`、`rin6.json`、`rex6.json`、`legacy4.json`），對手用四鍵角色（LUNA 改版後為 DIEGO）。
- 舊四招（鋼肩突進、重錘落、鐵靴衝、斷層・翡翠崩城）已移除；舊編號對應到新招。`supers.mjs` 的 VICTOR 資料只供素材包對照測試使用。
- 普通難度電腦互打（264 場），VICTOR 整體勝率約 53%。

## LUNA 月影跆拳（六鍵）

- 素材與規格在 `provide_data/0101/LUNA_Claude_Kit.zip`；招式在 `src/data/luna.ts`，圖頁由 `tools/art/painted/luna6.py` 產生，特效在 `src/render/lunar.ts`。
- 共用核心新增的欄位都是選用，只有 LUNA 使用：`leap`（俯衝與空襲的速度）、`landTo`（落地換招）、`branch`（空襲分支窗口）、`shotproof`（只對飛行物免疫）、`minHeight`、`airGrab.ground`（可抓地面對手）、rush 的 `sink.own`、指令的 `quick`（觸控超必殺短按與長按），以及角色的 `dashRate`。月影集中沿用 VICTOR 的 `over`。
- 空襲分支在翻轉後輸入，每次只能用一種；`↓＋腳` 先於 `腳` 判斷，不會同時觸發。EX 只在空襲開始時扣一次能量。
- 規格未定的初值（出招步數、判定框、硬直、各段傷害分配）都在 `luna.ts` 的資料表。平衡時把月影旋踢與幻影突拳的收招加長 2～6 步。
- 回歸：KENJI、RIN、REX、VICTOR 與七位四鍵角色以改版前程式重錄的紀錄比對（`fixtures/kenji6.json`、`rin6.json`、`rex6.json`、`victor6.json`、`legacy4.json`），對手用 DIEGO。
- 舊四招（旋風側踢、星落踵、疾風膝、星蝕・三日月）已移除；舊編號對應到新招。`supers.mjs` 的 LUNA 資料只供素材包對照測試使用。
- 普通難度電腦互打（880 場），LUNA 整體勝率約 50%。

## DIEGO 重砲拳擊（六鍵）

- 素材與規格在 `provide_data/0101/DIEGO_Claude_Kit.zip`；招式在 `src/data/diego.ts`，圖頁由 `tools/art/painted/diego6.py` 產生，特效在 `src/render/boxer.ts`。
- 共用核心新增的欄位都是選用，只有 DIEGO 使用：角色的 `wind`（雙鍵蓄力的兩鍵、等級與招式，規則在 `src/core/wind.ts`）、招式的 `armor`（起手吸收一次普通攻擊）、rush 的 `blast`（最後一擊打飛）。方向蓄力沿用 `charge.ts`，鬥氣沿用 `over`。
- 極限迴旋拳：單按重拳或重腳立即出普通技；3 步內補按另一顆時收回剛起手的那招並改為蓄力。計時在打擊停頓與超必殺定格時照走。放開後保留 5 步，只在可行動時出招。
- 規格未定的初值（出招步數、判定框、硬直、各段傷害分配）都在 `diego.ts` 的資料表。平衡時把特殊技與跨步直拳的起手、收招加長 1～6 步。蹲重拳的原圖是蹲姿向前直拳，判定框照圖，不能當對空技。
- 回歸：KENJI、RIN、REX、VICTOR、LUNA 與六位兵器角色以改版前程式重錄的紀錄比對（`fixtures/*6.json`、`legacy4.json`），對手用 NAGI。
- 舊四招（赤焰肘、騰龍膝、裂風脛、焚天・鳳凰膝）已移除；舊編號對應到新招。已沒有角色使用範圍型超必殺，`supers.mjs` 的判定由 `tests/unit/supers.test.ts` 以測試用角色驗證。
- 普通難度電腦互打（1320 場），DIEGO 整體勝率約 52%；對 NAGI 71%、REX 35%、VICTOR 40%。

## NAGI 怒濤一刀流（六鍵）

- 素材與規格在 `provide_data/0101/NAGI_Claude_Kit.zip`；招式在 `src/data/nagi.ts`，圖頁由 `tools/art/painted/nagi6.py` 產生，特效在 `src/render/torrent.ts`。
- 武器判定在 `src/core/weapon.ts`，任何角色都能用：招式填 `blade`，再提供每格刀根與刀尖座標。判定是刀根到刀尖的膠囊，每步補 6 個中間位置，首個有效步不補。順序為彈刀、刀刃碰撞、防禦或受擊。其他兵器角色還沒有座標資料，沿用原本判定框，不會碰撞也不會被彈刀。
- 共用核心新增的欄位都是選用。回歸以改版前程式重錄的紀錄比對：`fixtures/*6.json`、`legacy4.json`。
- 規格未定的初值都在 `nagi.ts` 的資料表。海天一線・極含打擊停頓約 283 步，規格約 240。
- 身形大小：素材包的頭身比待機圖大且各組不一，以頭部影像比對逐組校正（`nagi6.py` 的 `HEAD`、`FIX`，刀刃座標一併縮放）；舊圖集的差異在 `src/services/tide.ts` 的 `BODY` 校正。待機原本兩張圖頭部差約 5～9%，改用同一張圖、只讓腰以上起伏。
- 已知限制：疾風破浪斬、站輕拳與突刺打不到蹲姿；重斬在最遠距離碰到後退防禦的對手會落空。
- 普通難度電腦互打（264 場），NAGI 整體勝率約 54%；最低為對 VICTOR 9 勝 15 敗，最高為對 RIN 17 勝 7 敗。
- 舊四招（霧切、斂潮、逆浪、海天一線）已移除；舊編號對應到新招。

## AKANE 赤潮薙刀術與飛鷹朱羽（六鍵）

- 素材與規格在 `provide_data/0102/AKANE_Full.zip`；招式在 `src/data/akane.ts`，圖頁由 `tools/art/painted/akane6.py` 產生，特效與飛鷹在 `src/render/vermilion.ts`。
- 飛鷹核心在 `src/core/bird.ts`，狀態存在各自的 `FighterState.bird`。離手突擊的路線在發令時鎖定；抓握與停棲由主人的手腕反推位置，畫面與判定讀同一組座標。
- 薙刀沿用 `src/core/weapon.ts`。刀根離身體遠，貼身或刀身被遮住的步數改看柄身框（`akane.ts` 的 `SHAFT`），柄身不參與刀刃碰撞與彈刀。
- 共鳴的冷卻由啟動時起算，和 NAGI 的怒濤（結束後起算）不同；HUD 先顯示剩餘時間，結束後才顯示冷卻。
- 飛行高度 42、上限 84 單位（`AKANE_FLIGHT`）：場景圖上方沒有多餘空間，再高朱羽會被生命條遮住。
- 規格未定的初值都在 `akane.ts`。四招舊招式（赤帆突、掃潮、燕回、舊版朱潮千輪）已移除，舊編號對應到新招。
- 實測最遠命中距離（雙方中心距）：站輕斬 122、站中斬 114、站重斬 119、長刺 146、落斬 122。站重斬是垂直下劈、刀身伸不遠，靠揮刀前踏進 28 單位補足（`akane.ts` 的 `STEP_IN`），貼身 40 以內不再前進；對蹲姿為 113。
- 電腦每次起飛先決定打法，約四分之一飛到正上方用落刃，其餘俯衝。
- 普通難度電腦互打（528 場），AKANE 整體勝率約 47%；最低為對 REX 14 勝 34 敗，最高為對 NERA 30 勝 18 敗。

## GANZO 岩藏與鎖鏈重鎚（六鍵）

- 素材與規格在 `provide_data/0102/GANZO_Claude_Kit.zip`；招式在 `src/data/ganzo.ts`，圖頁由 `tools/art/painted/ganzo6.py` 產生，鎚頭、鎖鏈與特效在 `src/render/forge.ts`。
- 鎖鏈核心在 `src/core/hammer.ts`，狀態存在各自的 `FighterState.hammer`（手中／離手／收回）。離手與否只看當格軌跡，鎚頭不是在人物圖上就是另外畫，不會同時出現；判定只在鎚頭。
- 被打斷的同一步鎚頭就失去判定並收回，打擊停頓期間不會停在半空。擲鎚第一個有效步從手中掃到鎚頭，貼身也打得到。
- 熔鐵狂輪的 EX 用 MP＋HP：→＋LP＋MP 已是精準彈刀。爆氣冷卻 15 秒由啟動時起算。
- 規格未定的初值都在 `ganzo.ts`。四招舊招式（鳴砧、爐火、鐵塔、熔港落星）已移除，舊編號對應到新招。
- 普通難度電腦互打，GANZO 整體勝率約 54%。鎖鏈破城鎚收招加長到 22／31／38 步，並降低電腦出遠距招與超必殺的頻率，原本勝率約 80%。

## 五位角色的超必殺

（RIN 已改用六鍵超必殺，以下 RIN 部分為舊版紀錄。）

- REX 蒼雷・破音拳、RIN 滄龍・迴天舞、DIEGO 焚天・鳳凰膝、LUNA 星蝕・三日月、VICTOR 斷層・翡翠崩城。舊的近身攻擊框與前移都已移除，傷害只由範圍判定造成。
- 規則：`src/core/supers.mjs`（素材包的數值、時序與判定）→ `casts.ts`（產生、推進、打斷、接觸點）→ `sim.ts` 的 `applyCasts`。發動時定格 20 步（`MoveDef.freeze`），起效前被打斷就取消，起效後獨立打完；KO、回合結束與重置會清空。
- 演出：`src/render/supers.ts`，與 KENJI 共用粒子池、震動與防禦光環；`vfxtex.ts` 的 `LiveFlow` 著色器讓原圖筆觸流動。素材包的 Canvas 2D `renderFX` 沒有使用，位置與時序依它重做。
- 與素材包不同：REX 判定上緣 133→92、VICTOR 岩柱判定高度 68+16k→68+8k（原值在本作的跳躍高度下幾乎無法跳過），畫面大小不變；多段之間不互相折減，前段命中會讓蹲姿對手站起，避免後段落空；英文招名為自訂。
- AI 時機在 `src/ai/cpu.ts` 的 `SUPER_USE`：REX 中遠距離壓制、RIN 近身、DIEGO 迎擊跳入、LUNA 中距離、VICTOR 在對手上升時出手以捕捉落地。

## REX 破浪拳・蒼雷穿波、RIN 回風架・碧潮輪（兩人改六鍵後已停用）

- 規則：`src/core/waves.mjs`（素材包的數值與掃掠碰撞）→ `projectiles.ts`（種類 `thunder`、`tide`），結算與 KENJI 的氣功波共用。原本的近身攻擊框、前移，以及回風架的格反與反擊都已移除（包含 `parry`／`counter` 招式類型）。
- 演出：`src/render/waves.ts`，主體為素材包原圖，粒子、震動與 KENJI 共用。素材包的 Canvas 2D `drawWave`、`burst` 沒有使用，依它以 WebGL 重做。
- 與素材包不同：發射點依本作人物大小對準拳面（前 75、高 73）與掌心（前 62、高 97）；RIN 的水輪全程水平飛行，只有判定中心比畫面低 37（`drop`，與天轟波相同做法）；判定若也在掌心高度，本作的跳躍無法越過。
- 原地跳可閃避的起跳時機：REX 19 步、RIN 14 步。
- 訓練假人新增「跳躍閃避氣功波」。
- AI：REX 對手逼近時也會在中遠距離截擊；RIN 放出水輪後收招立刻前衝。普通難度六人互打勝率（每組 100 場，含下述 VICTOR 調整）：REX 44%、KENJI 54%、RIN 55%、VICTOR 50%、LUNA 49%、DIEGO 48%；氣功波改版前為 53、52、49、43、53、51。

## 必殺攻擊距離與對空技

- 加長 7 招的前移量（攻擊框不變，仍對齊圖上的拳腳）：升潮擊 18→36、破空肘 26→42、月弧踢 20→36、疾風膝 26→42、星落踵 26→40、騰龍膝 26→40、重錘落 18→36。對站姿的最遠距離為 98～114，都超過重腳（94）；重拳在最遠處命中後也接得到。
- 5 招對空技新增 `MoveDef.invuln`：第 1 步到出招後第 2 步沒有受擊框。電腦互打時，迎擊逼近的跳躍攻擊命中 23%→66%，起手被打斷 55%→0%。
- 電腦看到對手被打飛（`airhit`，不能追打）時不再出招，改為靠近準備起身壓制。困難難度 600 場中，對被打飛對手出的必殺由 990 次降到 42 次；剩下的是反應延遲內已經輸入的。
- 六人互打勝率（每人每難度 1000 場，REX／KENJI／RIN／VICTOR／LUNA／DIEGO）：簡單 46、59、54、50、47、44；普通 43、51、58、51、45、52；困難 38、54、53、50、47、58。REX 在困難難度偏弱，尚未調整。

## 電腦走位與必殺比例

- 原本普通難度七成以上時間貼身、出招約三成是必殺，也沒有「拉開距離」的行為。現在一次攻防後會依角色的 `retreat` 機率拉開一段時間（`spacing`），在 `space` 範圍內前後踏步，搆得到才以必殺牽制；背後沒有空間、或自己沒有飛行物卻被牽制時會改為進攻。
- `PLANS` 改版：`style`、`near`（單招）、`nearRate`、`rushRate` 移除，改為 `skills`（招式與比重）、`near`／`poke`（貼身／中距離的必殺比例）、`zoneRate`。剛用過的必殺再被選中的比重打 0.35 折。
- 普通難度貼身時間：REX、KENJI、RIN、LUNA 約五成，VICTOR 約 56%，DIEGO 約 63%（刻意維持近身壓迫）；必殺與超必殺約占出招四到六成。
- 六人互打勝率（每人每難度 600 場，REX／KENJI／RIN／VICTOR／LUNA／DIEGO）：簡單 55、60、54、48、42、42；普通 50、54、57、48、49、43；困難 40、51、60、49、54、46。難度差距：普通對簡單 77%、困難對普通 77%、困難對簡單 91%。`TUNING` 未變。
- 電腦互打的平均場長為簡單 95 秒、普通 82 秒、困難 72 秒。尚未以真人對戰校準。

## 六人專屬摔技

- 規則：`src/core/grapple.mjs`（素材包 `provide_data/1229/Breakwater_Signature_Throws`）決定時序、距離、軌跡與雙方位置 → `throws.ts` 接到狀態機，依攻方角色選擇摔技 → 傷害由 `sim.ts` 在落地那一步結算。新增狀態 `grab`（伸手、抓空）、`throw`／`thrown`（抓住後的攻守方）；`throwPose` 有值時，位置與姿勢由配對管理。
- 與素材包不同：抓住後以 6 步漸進拉近（原檔一步到位會瞬移）；守方位置以攻方目前位置為準；軌跡重新對位；背摔的轉身時機每人各自設定（`turn`，原檔共用時 DIEGO 膝撞與 LUNA 剪刀腿會打在錯邊）；落點離牆至少 36，落地時雙方至少相隔 100。一般擊倒起身也有 6 步防抓；摔落時有 6 步打擊停頓。
- 接觸檢查：以實際圖檔合成 36 組配對 × 前後摔 × 中央與兩側牆角，放手前雙方輪廓的間隙最大約 4 單位。
- 輸入：單按 LP、LK 當步就出招，沒有等待。另一鍵晚 1～2 步到時，剛起手的輕攻擊直接轉為摔技，所以原本的連段手感不變。
- 圖：攻方六張專屬圖 `throw-0～5` 以原圖解析度另成一頁 `{角色}_throw_{p1,p2}.webp`（六人兩色合計 3.8 MB，每場只載入雙方所需）。素材包以 0.33 畫既有動作、遊戲為 1/2.86，倍率依此換算才會等高。起手、受身、倒地與起身的 13 個姿勢沿用 1228 素材包。P2 換色的衣物範圍在 `specials.py` 的 `CLOTH`。
- AI：`TUNING` 的 `grab`、`tech`、`react` 與 `PLANS` 的 `grab` 倍率。對手一直防禦時會走近去抓；拆摔以自己「已經被抓住」為準，經過反應步數才按鍵。
- 六人互打勝率（每人每難度 600 場，REX／KENJI／RIN／VICTOR／LUNA／DIEGO）：簡單 53、61、48、49、41、48；普通 48、58、51、47、52、44；困難 46、50、57、48、62、38。難度差距：普通對簡單 84%、困難對普通 80%、困難對簡單 96%。困難難度 LUNA 偏強、DIEGO 偏弱，已決定維持現狀。普通難度每場約出摔 6.9 次、摔成 3.2 次、被拆 1.7 次。
- Apple M1 實際 GPU、1920×1080：連續摔技 60 幀，與只出重拳相同。

## 六位兵器角色

- 選角擴為十二人：桌機 6×2、手機 3×4。素材、數值來自 `provide_data/1229_2/Tide_Battle/`，起手／有效／收招與傷害由 `tests/unit/tide.test.ts` 對照素材包。
- 機制都在純模擬：蓄力、反擊、刀尖、破防、反射、拉近、招架（`src/core/sim.ts`、`tideshots.ts`）。十二人的摔技軌跡在 `grapple.mjs`。
- 與素材包不同：NERA 船首撞命中後可接站姿 HK，否則輸出不足；體力不同，時間到時改以剩餘比例判定勝負。
- 普通難度 12 人互打勝率：REX 53、KENJI 47、RIN 46、VICTOR 52、LUNA 51、DIEGO 50、NAGI 58、AKANE 48、GANZO 54、SUMIRE 50、HAYATE 48、NERA 42（%）。`tests/unit/balance.test.ts` 把關 35～65%。
- 訓練假人新增定時重擊、定時氣功波，用來練招架與反射。
- Apple M 系列 GPU、1920×1080：連續必殺與超必殺約 60 幀。首次開啟時量到一次約 0.5 秒停頓，之後無法重現。

## VS CPU 闖關

- 對手順序與進度在 `src/services/ladder.ts`，畫面在 `results.ts`（過關、倒數、認輸、通關）。難度全程相同，不隨關卡提高。
- `session.setup` 不是闖關排定的組合時，結算沿用原本的再戰選單。

## 待辦

- 真機觸控與實體手把測試。
- Safari、Firefox 測試。
- 手繪素材替換，優先順序見 ASSETS.md。
- 難度參數在 `src/ai/cpu.ts` 的 `TUNING`，`tests/unit/ai.test.ts` 會檢查相鄰難度勝率在 65～85%。尚未以真人對戰校準。

## 下一條命令

```bash
npm install && npm run dev
```
