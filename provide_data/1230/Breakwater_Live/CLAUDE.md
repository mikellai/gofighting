# BREAKWATER 六場景動態整合指令

請直接修改現有 BREAKWATER 網頁格鬥遊戲，完成實作及測試。先找出場景管理、貼圖載入、戰鬥主迴圈、鏡頭、暫停與設定頁。沿用目前框架及美術，保留所有角色、招式、音效、選單、血條、計時、勝負與碰撞規則。不要建立新專案或用預覽頁取代遊戲。

## 素材與對位

把 maps/ 的六張 WebP 放入現有靜態資產目錄，將 weather.mjs 放入程式碼目錄。以現有載入器解析路徑，支援網站部署於子目錄。preview.html 可離線開啟比對，內嵌角色只用來查看遮擋。不要在遊戲中載入該頁或影片。

|ID|舞台|效果|
|---|---|---|
|harbor|黃昏港口|海面波光、港燈與地面反光|
|arena1|雪月天守閣|遠近飄雪、月暈、薄霧|
|arena2|櫻潮海上鳥居|櫻瓣翻轉飄落、海面閃光|
|arena3|熔火鍛冶場|爐火、飛散火星、火山與地板反光|
|arena4|花火河町|煙火升空、綻放、消散、河面倒映與燈籠|
|arena5|翠竹飛瀑|多道加速水流、水霧、水面光斑與竹葉|

花火河町請更新舊快取，使用 maps/arena4.webp 的無煙火版。根目錄 arena4-original.webp 是舊版靜態備份，只有完全停用動畫時才可選用。若沿用舊 ID，請做映射。預先解碼當場底圖，準備完成再切換場景與特效 ID，避免閃白或新舊混用。

## 比賽流程

若已有等效抽選功能就沿用。否則匯入 stages.mjs 的 createRotation，在遊戲啟動時只建立一次 rotation，進入新比賽時用 rotation.start(matchId) 取得 {id,name,file,width,height}。同場各回合共用 ID，重賽或下一場才給新 ID。每六場洗牌一次，跨批不連續重複。保留訓練模式原本指定場景的功能。預覽頁的定時輪播僅供展示，正式對戰中禁止自動換圖。

## 繪製範例

請將下列範例適配現有遊戲。由遊戲主迴圈提供 deltaMs 毫秒，時間只累加一次。若現有時間已是秒，移除除以 1000 的步驟。暫停、分頁隱藏時凍結時鐘，切回時重設時間差。每場新比賽重設 fxSeconds。

```js
import { drawWeather } from './weather.mjs'
let fxSeconds = 0

function renderMatch(ctx, stage, image, rect, deltaMs, paused, quality, intensity) {
  if (!paused && !document.hidden) {
    fxSeconds += Math.min(0.05, Math.max(0, deltaMs / 1000))
  }
  const {x, y, width, height} = rect
  const fx = layer => drawWeather(ctx, stage.id, fxSeconds, x, y, width, height,
    { layer, quality, intensity })
  ctx.drawImage(image, x, y, width, height)
  fx('back')
  drawFightersAndCombatEffects(ctx)
  fx('front')
  drawHUD(ctx)
}
```

將範例中的角色及 HUD 呼叫替換為原有函式。維持原本清屏流程。rect 是整張底圖的實際繪製矩形，包含負偏移、縮放與震屏，兩層共用相同鏡頭變換。若有裁切，先 clip 到可視區域，再以未裁切的完整矩形畫圖和特效。維持角色腳底位置。HUD 使用原本螢幕座標。所有粒子純視覺，禁止加入碰撞、傷害或戰鬥亂數。

若使用 Phaser 或 WebGL，可重用兩張透明 CanvasTexture，依序放在背景上方及角色上方，HUD 之下。每次更新先清透明層再繪製並刷新紋理，換場和停用時同步清除。禁止每幀建立貼圖或增加第二條動畫迴圈，離開戰鬥時釋放資源。

## 設定與驗收

- 在現有設定加入精細 high、省效能 low、關閉 off。強度範圍 0 到 1，預設 1。保存設定，首次遇到 prefers-reduced-motion 可預設關閉。low 已減少粒子並停用前景。需要時只降低特效層解析度或更新頻率，保留戰鬥更新率。
- 用 node test.mjs 檢查抽選，再於實際遊戲逐一測試六張圖、暫停恢復、換回合、重賽、視窗縮放、全螢幕、手機橫向與特效開關。確認火焰對準爐口、流水留在瀑布上、煙火熄滅後天空沒有固定煙火。特效不能遮住血條與倒數。
- 完成後列出修改檔案、啟動方式、實測結果及無法驗證的項目。請實際修改程式並交付可執行版本。
