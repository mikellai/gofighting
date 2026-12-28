# BREAKWATER ｜六人專屬摔技 V2
請直接修改既有網頁格鬥遊戲。先閱讀本包 grapple.mjs、frames.json、base.json，對照 preview.html。請將本包放在獨立目錄，避免蓋掉專案規範。若已有共通摔技，升級原狀態機，只保留一份抓取判定及傷害。若尚未接入，按下文新增。不要把預覽當正式頁面。保留其他所有招式，特別是 REX、RIN、KENJI 氣功及六人超必殺。
## 動作
|角色 ID|招式|動作重點|拆摔期後至落地步數|
|---|---|---|---|
|rex|雷霆過肩摔|收臂轉髖、越肩加速、向下拉|28|
|rin|流水合氣摔|引臂轉體、揚手、送出|30|
|diego|炎獄鎖頸摔|雙手控制、膝撞、下壓，膝撞不另扣血|26|
|luna|星月剪刀摔|起跳、雙腿交剪、倒立、低身落地|31|
|victor|大地爆裂摔|深蹲舉起、頭頂停頓、砸落|32|
|kenji|震岳一本背負投|拉袖、轉背、低肩、跪姿收招|26|

每位攻方使用 frames.json 對應的 throw-0 至 throw-5 六張透明 PNG。不要用普通拳腳替代。前、背摔共用角色圖，以獨立落點和朝向區分。守方、起手、拆摔和起身等使用既有 V2 圖，缺圖才載入 base.json 和 base/。每一幀先按角色 ID 再按 frame 查找，必須用該幀的 nativeFacing；六組新圖都朝右，RIN 原版圖朝左。依下面的順序畫守方再畫攻方。
```js
function drawPose(ctx, id, pose, floorY) {
  const rec = frames[id]?.[pose.frame] ?? base[id][pose.frame]
  const sign = rec.nativeFacing === 'right' ? 1 : -1
  ctx.save()
  ctx.translate(pose.x, floorY - pose.lift)
  ctx.scale(rec.scale * sign * pose.face, rec.scale)
  ctx.drawImage(images[rec.file], -rec.pivotX, -rec.pivotY)
  ctx.restore()
}
```
以 480×270、站高約 132 邏輯單位為基準，使用等比相機縮放。各圖已裁切，禁止依自身尺寸拉滿。若特定組合有抓空隙，逐格微調 grip、track、pivot，不能平移整張畫面。軌跡與朝向以模組 step 回傳為準，禁止第二套重力或自動轉身。預覽可慢動作、暫停、逐格測試。
## 重要介面
呼叫 begin 前設定 attacker.character 為上表的小寫 ID，不能用 P1 取代。attacker.id 和 defender.id 為不同玩家識別值。每次 step 回傳的覆寫只用於當前步。track 資料列為 [進度、攻方幀號、攻方離地高度、守方姿勢、相對水平距離、守方離地高度]。以 60 Hz 推進，移除舊版固定 19 步的拋出時間。只在 slam 事件結算一次。預覽的角色重置、慢速及測試按鍵不移入正式戰鬥。
## 操作
- 同按輕拳 LP 與輕腳 LK 發動前摔。按住背向對手方向再同按則背摔，成功後交換位置。以出手前的相對方向決定。兩鍵同按允許差 2 個固定步，僅認按下邊緣，不能長按連發。另一鍵沒到時補回原單鍵輸入，避免吞掉必殺技。手把沿用相同抽象動作，觸控加摔技鍵，支援改鍵。預覽的 F、B、K 不帶入正式版。
- 守方同按 LP＋LK 拆摔。抓住後 8 步有效，接受前 2 步預輸入。雙方同一個固定步同時出摔且可互抓，視為拆摔，僅建立一個配對並在抓取步送入 tech。距離太遠或對手跳開則抓空。一般防禦及蹲防可抓，防禦硬直中不可抓。
- 60 Hz。起手 5 步，距離為腳底水平中心差 ≤76（基準站高約 140）。不耗氣，摔落扣 120／1000，可 KO。抓空硬直 19 步。拆摔雙方彈開不扣血。落地倒地 27 步，起身 12 步，起身後 6 步防抓，不能無限連摔。
## 接線
1. 從 grapple.mjs 匯入 begin、step、rules。每人有 id、x、hp、grounded、facing（±1）。busy 表示攻方不可出招，守方的 invulnerable、throwImmune、stunned（受擊或防禦硬直）、down、locked 由既有狀態映射。能被抓的普通防禦不要標記為 locked。使用邏輯座標，左右邊界預扣角色寬度。
2. 開始時用 pair = begin(attacker, defender, back, left, right)，回傳 null 表示不允許。配對只更新一次，雙方不可各跑一份。每個未暫停固定步用 result = step(pair, attacker, defender, {tech, interrupt, abort})。技被打斷或起跳用 interrupt，KO、切場、重置或配對失效用 abort 並清理所有鎖定。起手或抓空只鎖攻方，守方仍可移動和攻擊。
3. result.a 和 result.b 是本步的角色覆寫。僅在欄位存在時套用 x、face、frame、lift（地面 Y 減 lift）。逐幀讀取朝向。從 grab 起暫停兩人間推擠、重力、一般傷害和自動轉向，保留拆摔輸入。飛行期間禁用普通攻擊判定。escape 或 done 依時間恢復。摔落後攻方覆寫結束即可行動，守方仍倒地。收到 protection 請從下一步開始倒數防抓。確保取消或 KO 時恢復碰撞，KO 保留倒地姿勢。
4. result.event 為一次性訊號。grab 播抓取音，tech 播拆摔提示，slam 在 result.at 產生地面塵土和輕微震動，將 result.damage 透過原有傷害系統扣一次，不再觸發舊擊倒傷害。不要自行播放第二次倒地動畫。result.done 為 true 時清除配對。示範中每次重置血量和座標只供訓練。
5. CPU 遇到長時間防禦可偶爾靠近摔，依難度加入有反應延遲的拆摔機率，不能讀取尚未發生的輸入。更新操作說明與訓練模式。
6. 先執行 node test.mjs，再在實際對戰測試 6 人、雙方換邊、牆角、同時抓、跳躍、拆摔邊界、被打斷、氣功交互、KO 清理及單鍵回歸。完成實作後列出修改與實測內容。
