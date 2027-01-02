# BREAKWATER ｜六場景音樂與環境音整合

請直接修改現有 BREAKWATER 網頁格鬥遊戲，讀取目前的場景輪替、音訊管理、weather.mjs、暫停與設定流程，完成實作並執行測試。保留 12 名角色、技能、玩法、隨機換場、既有打擊音及美術。不要建立新專案或將試聽頁嵌進遊戲。

## 資產對照

|stage.id|場景|配樂|環境|
|---|---|---|---|
|harbor|黃昏港口|逆光航線|碼頭水波、海風|
|arena1|雪月天守閣|霜刃無聲|寒風、樹木搖動|
|arena2|櫻潮海上鳥居|櫻潮破曉|浪潮、枝葉、風鈴|
|arena3|熔火鍛冶場|熔鋼之心|爐火、炭火爆裂、低鳴|
|arena4|花火河町|千輪夜祭|河岸夜色與獨立煙火|
|arena5|翠竹飛瀑|竹影奔流|瀑布、溪流、林間聲響|

保留 music/<id>.mp3、ambience/<id>.mp3、events/burst.mp3 的相對路徑。前兩者獨立循環，最後一個只在煙火綻放觸發。以 stage.id 為唯一來源，不要另抽一次。配樂不疊加舊戰鬥歌曲，主選單及結算音樂保留原有流程。

## 接線示例

將 stageAudio.mjs 與三個目錄放在同一個可由 HTTP 提供的位置。若採用打包工具，顯式提供實際靜態資產 base URL（含尾端斜線，支援子路徑）。透過現有音訊管理器持有唯一實例。已有 Web Audio 時可傳入 {context: audioCtx, output: masterGain}，兩者必須同一 Context。不要把環境音接到會被關閉的舊 BGM bus。

```js
import {stageAudio} from './stageAudio.mjs'
let sound
function onStartGesture() {
  sound ??= stageAudio()
  sound.unlock().catch(console.warn)
  sound.volume(0.62, 0.46)
}
function onMatchReady(stage) {
  sound?.change(stage.id).catch(console.warn)
}
function onWeatherFrame(fxSeconds, visible) {
  sound?.tick(fxSeconds, visible)
}
```

- 第一次點擊、觸控或按鍵的同步處理內啟用音訊。若當時已選定場景，立即補呼叫 change。失敗時提供點擊啟用途徑，不能卡住戰鬥。
- 選定場景後載入，切換時模組自動交叉淡化約 550 ms。相同 ID 會延續播放，勿在每一幀或每一回合 stop。禁止播放額外 HTML Audio 副本。
- 每個畫面只呼叫一次 tick，傳入 drawWeather 使用的同一個秒數，visible 為煙火可見且強度大於零。依現有 weather.mjs，第一個新爆點是 0.96 秒，之後每 1.68 秒。若已改用實際煙火事件，請改接該事件並取消時間推算，避免重複。關閉動畫仍要保留環境音和配樂。
- 音訊設定提供背景音樂、環境音兩條獨立滑桿與靜音，儲存偏好。volume 兩個值都為 0～1，預設 0.62、0.46。超必殺及 KO 可短暫降低兩軌，結束後恢復玩家當下設定。保留打擊、語音及 UI 提示清晰度。
- 暫停或分頁隱藏呼叫 pause() 並凍結特效秒數。僅在分頁可見且遊戲解除暫停後 resume()，處理瀏覽器要求使用者再次點擊的情況。回主選單 stop()，下次開戰記得 resume()。只有銷毀遊戲才 dispose()。
- 不能在戰鬥中每幀抓取音檔或建立 Context。確認部署後可讀取 MP3、MIME 正確、無 404 或 CORS 問題。某個檔案失敗仍要能玩。
- 請逐場測試兩軌、循環接點、快速切場、同一場第二回合、關閉特效、煙火同步、暫停續播、背景分頁、靜音持久化及回到選單。桌機與手機瀏覽器能測的都測。交付修改檔、啟動方式、實測結果和未驗證項目。
