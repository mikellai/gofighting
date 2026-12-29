# BREAKWATER《霧港兵錄》六人戰鬥素材接入任務

請直接修改目前 BREAKWATER 網頁格鬥遊戲。先讀取原專案架構、先前霧港兵錄選角資料及本包的 roster.json、motion.mjs 和任一角色的 motion.json。依現有框架整合，不要另開專案、以 iframe 嵌入預覽或覆蓋專案根目錄的 CLAUDE.md。保留 REX、RIN、DIEGO、LUNA、VICTOR、KENJI 的素材、控制、氣功、摔技、AI 及超必殺。

## 交付內容及範圍

這是有獨立圖層的逐幀動畫包與播放範例。角色索引、招式參數與時序為初版，遊戲端須實作輸入、碰撞、物理、防禦、AI、能量、音效與扣血。preview.html 可離線打開，用 1–6 換角色、下拉選招、方向鍵逐格、空白鍵暫停。預覽會重播，僅摔技顯示對手。出招、特效位置與受擊軌跡可依遊戲單位微調。少量衣物、武器長度與手部位置會隨重繪姿勢變化，請檢查個別影格，不要用拉伸或整張圖旋轉補動作。

- art/ 為選角立繪。六個小寫角色目錄各有 36 張獨立透明 PNG、兩頁 WebP 圖集、兩份配套 Phaser Hash JSON 及 motion.json。PNG 與圖集擇一載入，正式版只載入出場人物及所需 FX。
- fx/ 有六張角色主特效與 hit、guard、dust 共九張透明圖，由 motion.mjs 的 paintEffects 依時間展開。效果層不判傷害。名稱為角色小寫 ID 的特效用於對應兵器。菫的飛扇獨立於手部繪製，飛行後由世界物件控制。
- 每人 19 條 clips。idle 待機、walk 前進、back 後退、dash 疾步、jump 跳躍、crouch 蹲下、block 防禦、hit 受擊、knockdown 倒地、getup 起身、victory 勝利、light 輕斬、heavy 重斬、special1 至 special3、super、throw 前摔與 backThrow 背摔。部分姿勢共用，前後摔沿用同組攻方圖，落點及朝向不同。
- 先執行 node test.mjs，以檢查檔案、時序、頁面與幀。不要把 test.mjs 和預覽打包到線上遊戲入口。

## 動畫與程式介面

1. 建議置於 public/assets/tide/，URL 依實際部署 base path。以 id 合併既有角色，禁止新增同名重複項。動畫可用後才解除前一版 playable:false 的鎖定，且允許十二人混戰、鏡像及原模式。不要讓舊角色的預設動作覆蓋新角色。
2. 每秒 60 個固定邏輯步。所有 at 從 0 起算，持續 ticks 步，區間不含尾端。動畫 elapsed 與遊戲狀態同步，暫停、超必殺定格、受擊停頓時不要多走一格。FPS 低時仍要處理所有經過的邏輯步。held 狀態可停留最後一格，其他非循環招式結束即轉到下一狀態。
3. 所有新圖面向右。使用每幀 pivotX、pivotY、scale，基準站高約 132 邏輯單位，原點在雙腳之間。座標 Y 向下。世界縮放請統一乘上，不可直接把裁切圖拉滿同一個長方形。武器、鏈條、衣擺不當作人物受擊框。每步用遊戲自身的物理高度或示範 air 擇一。
4. Phaser 專案可引用 phaser.mjs，以 preloadFighter(scene, baseURL, data) 註冊圖集，載入完成後 displayAction(sprite,data,action,elapsed,x,feetY,dir,worldScale,false)。Canvas 範例見下。WebGL 可在透明 CanvasTexture 上繪製動態效果，清空每步後刷新，或轉成引擎精靈。

```js
import {sample, paint, eventsAt, throwPose, paintEffects} from './motion.mjs'
const pose = sample(data, action, elapsed)
paint(ctx, atlasImages[pose.frame.page], pose.frame, x, feetY, dir, physicsLift)
paintEffects(ctx, fxImages, data, action, elapsed, x, feetY, dir)
// 以下僅於固定邏輯步呼叫一次。spawnEvent 為專案端需要接上的方法。
for (const event of eventsAt(data, action, elapsed)) spawnEvent(event)
```

5. sample.active 表示持續判定，eventsAt 只回傳該步起始事件。使用施放序號、hitId、目標玩家 ID 做去重。事件 reach 為水平建議距離，依武器位置建立適當的高、中、低判定，不可整張圖判傷。防禦和受傷特效在實際接觸點產生。普通飛行物只建立一次、離手獨立移動，不能同時開啟近身判定。蓄力 hold 在指定步等待放開或達到上限，不能每步重複出招。
6. throw 與 backThrow 由原摔技系統決定是否抓中。LP+LK 前摔，背向加 LP+LK 背摔，起手 5 步，拆摔 8 步。抓空、拆摔、起手被打斷時走原分支並取消 slam。成功後用 throwPose(clip,t) 的相對 x、lift、face、attackerFacing 與 key 繪製兩人，相對方向乘以出手瞬間 dir，地面與牆角依舞台邊界限制。舊守方需將 guard、hurt、tumble、down 映射成 block、recoil、fall、down。舊攻方摔新守方時反向映射，mid-07、mid-08 可使用 tumble，mid-05 可使用 kneel。不可因角色 ID 未登錄而退回 REX。落地 120 HP 只結算一次，接回既有倒地、起身、防連摔及 KO。各體型接觸距離由 pair.grip 與對手修正表微調。

## 角色與判定重點

|角色|三招必殺|超必殺|專屬摔技|
|---|---|---|---|
|凪 NAGI|霧切、斂潮、逆浪|海天一線|引舟返|
|茜 AKANE|赤帆突、掃潮、燕回|朱潮千輪|翻帆投|
|岩藏 GANZO|鳴砧、爐火、鐵塔|熔港落星|起錨摔|
|菫 SUMIRE|藤風、返花、蝶返|千藤夜宴|舞袖返|
|疾風 HAYATE|牽錨、潛礁、風車|碎潮風暴|絞盤翻|
|妮菈 NERA|船首撞、逆舵、破浪靴|藍灣封鎖|轉舵摔|

- 236、214、623 為面向右時下右、下左及前下右下的數字鍵盤方向序列，換邊鏡射。LP、HP、LK、HK 分別沿用輕拳、重拳、輕腳、重腳鍵。236236+HP 優先於普通招式。全員沿用原超必殺耗氣，不重扣能量。
- 凪拔刀可短暫蓄力，超必殺先位移再收刀結算一次。茜刀尖較強，貼身重斬降低威力，超必殺三段。岩藏鳴砧滿蓄力才破防，破防事件本身不扣血，爐火可跳過。菫只反射普通飛行物一次，改變 owner 與方向，不反射超必殺。疾風命中才拉近，拉近後保留拆摔時間。妮菈招架僅防正面中上段一次，成功才反擊，不防下段和投技。
- 更新出招表、訓練模式、鍵盤、手把、觸控與 CPU。舊六人仍要能靠跳入、抓取及反擊應對兵器。平衡值先依資料表，提供方便調整的角色設定。

## 驗收

請驗證所有新角色的 19 組動作、左右面向、鏡像對戰、牆角摔投、格擋與跳躍、蓄力中斷、反射歸屬、多段扣血、回合清場、手機記憶體及 60 FPS 目標。測試十二人互摔與舊招式回歸。直接在原遊戲完成整合後，回報修改檔案、已跑測試、未測項目及仍需修整的畫面。
