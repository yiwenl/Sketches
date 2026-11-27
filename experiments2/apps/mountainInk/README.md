# Mountain Ink

以舊實驗 River 的高度場與墨底圖重做的單山版本。參考圖為 `2023.7.7-10.27.58.jpg`；預設構圖保留直幅留白、米白紙面、淡山體和沿山勢分布的棕黑墨點。

## 執行

在本資料夾執行：

```sh
pnpm dev
```

開啟 <http://127.0.0.1:5188/>，使用支援 WebGPU 的瀏覽器。

依賴是新版 `@belfast/wasm`，透過本地連結指向同層 Development 下的 `belfast/packages/belfast-wasm`。該套件需先有建置好的 `dist`。本機現有相依套件已接好；其他環境需在 experiments2 workspace 安裝套件。未使用 experiments2/libs/belfast 的舊版 dist。

## 控制項

| 參數 | 預設 | 行為 |
| --- | --- | --- |
| 隱藏底墨 | 關閉 | 隱藏山體底色與墨底圖，保留深度遮擋，只顯示前方墨點。 |
| Height threshold | 0.012 | 山體與墨點共用；原始高度 ≤ 門檻即 discard。 |
| 最小／最大線距 | 0.016／0.052 | 在 z 方向隨機排列固定 z 的取樣列，每列沿 x 延伸。 |
| 最小／最大點距 | 0.008／0.030 | 各列沿 x 的墨點間距獨立變化。 |
| 墨點 z jitter | 0.003 | 每顆點沿 z 隨機位移 ± 此幅度，再取位移後山高；0 可回到規整取樣列。 |
| 墨點 y offset | 0.004 | 裁切判斷後才抬高墨點，減少被山體遮住。 |
| 墨點大小 | 0.0062 | 每點另有固定 seed 的大小、形狀與色差。 |
| 山腳墨點 | 開啟 | 在 xz 平面散點，保留高度門檻附近的一圈。 |
| 山腳帶寬 | 0.002 | 保留 `height > 0` 且 `abs(height − threshold) ≤ 帶寬` 的點；0 隱藏墨圈。 |
| 山腳點距 | 0.020 | 平面取樣的平均間距，越小越密。 |
| Invert color | 關閉 | 將底墨取樣改成 `1 − ink`，再套用底墨濃度。 |

「山腳墨圈」可調墨圈開關、帶寬與密度。「山形與底墨」可調山高、山腳展開、noise、底墨濃度、Invert color 與 seed。頂部的「隱藏底墨」保留山體遮擋；「圖層檢視」可隱藏山面墨點。拖曳轉動、滾輪縮放；「還原參考設定」會還原參數與視角。

「儲存 PNG」輸出 2160 × 3840 的作品，不包含介面。`screenshot.png` 是實際瀏覽器畫面，`artwork.png` 是預設設定匯出的作品。`screenshot-dots-only.png` 與 `artwork-dots-only.png` 記錄開啟「隱藏底墨」的結果。

## 實作

- River 風格的 sine envelope 加上 seeded noise，mesh 與墨點使用同一個 `heightAt(x,z)`。
- 紙面先繪製，再畫山體與底墨、山腳平面墨點，最後畫山面墨點。三個圖層共用 depth buffer。
- Belfast 的 canvas draw 目前沒有 color-write mask，depthOnly 也不能共用 canvas depth。因此「隱藏底墨」仍畫山體並寫入深度，改以共用的螢幕座標紙紋函式輸出背景顏色；包含紙邊外的白色。整個流程不使用透明混合或透明排序。
- 山體與山面墨點共用 WGSL `keepHeight`；山腳採門檻附近的高度帶，依原始山高裁切，渲染中心則位於 y offset 平面。所有裁切都使用未加 y offset 的高度。
- 山腳預設產生 10,000 個候選點，由 shader discard 高度帶之外的點；狀態列顯示的是裁切前取樣數。
- 目前 Belfast 的 uniform + sampled texture 配置需要額外的 shadow layout，因此將底圖以雙線性取樣烘焙到山體頂點，再由 GPU 插值。底墨與山體共用一次 draw，沒有額外建立假 shadow pass。
- 墨點使用 instanced billboard，保留深度測試，以 fragment discard 畫出不規則墨邊。
- 固定 seed；修改高度門檻、山腳帶寬、y offset 與底墨反相不重抽墨點。z jitter 使用獨立亂數，不改變 x 取樣與墨點外觀。

底墨資產 `public/ink.jpg` 複用自本 repository 的 `experiments/River/dist/assets/inkDrops/inkDrops13.jpg`。

## 驗證

```sh
pnpm test
pnpm build
```

測試涵蓋高度場邊界、幾何法線與拓撲、固定 seed、不等間隔取樣、密度上限，以及底墨雙線性取樣與資料排列。

已驗證：21 項測試、production build，以及 Chrome WebGPU 實際畫面。瀏覽器檢查包含高度裁切、offset 不復活已裁點、山腳墨圈／帶寬／密度、z jitter、反相僅影響底墨、還原設定及 PNG 匯出。參考圖的山形與紙紋仍屬重建版本，預設參數可作為後續調整起點。

隱藏底墨驗證：直接讀取 WebGPU 畫布原始像素，比較顯示／隱藏時的墨點遮擋遮罩，兩者一致；所有墨點關閉時，隱藏山體與純紙面逐像素相同。另檢查門檻裁切、重建山形、反相隔離、尺寸變更及高解析匯出。
