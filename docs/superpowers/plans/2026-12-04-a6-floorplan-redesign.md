# A座 6 樓平面圖重整實作計畫

> **For agentic workers:** Execute tasks inline in this session. The user approved the A6-first approach. Follow test-driven development for code changes.

**Goal:** 重畫 A 座 6 樓，讓房間入口、連續走廊、治療流程和設施位置在地圖與路線網絡中保持一致。

**Architecture:** `campus.json` 提供 A6 的房間外形、門口朝向、通道顯示輪廓和設施落點。`campus.py` 將幾何資料和導航圖一起載入並驗證。`MapView.tsx` 以連續走廊區域、房間牆線開口和分離標籤呈現樓層。其餘樓層維持目前資料格式和外觀，直到 A6 驗收。

**Tech Stack:** Python, FastAPI, React, TypeScript, SVG, pytest, Vite.

## Global Constraints

- A6 專用幾何不得改壞其他 24 層現有圖面或路線。
- 2D 圖面與導航網絡共用 A6 資料，房間入口必須實際接到指定通道。
- 保留目前地圖元件視覺風格，只調整樓層圖的圖面結構與標籤。
- 不新增外部套件。

---

### Task 1: 記錄 A6 幾何與標籤的預期行為

**Files:**
- Modify: `tests/test_multicore_layouts.py`
- Modify: `tests/test_frontend_geometry.py`

- [x] 新增測試，確認 A6 房間具有門口朝向且各門口落在相鄰可通行區邊界。
- [x] 新增測試，確認 A6 的顯示走廊輪廓連續覆蓋其導航通道，且不需要在走廊面上顯示 wing 標籤。
- [x] 新增前端測試，確認房間標籤在房間內或使用引線，不會超出小型房間範圍。
- [x] 執行 A6 新測試，確認失敗原因對應缺少幾何或呈現行為。

### Task 2: 擴充 A6 幾何資料與後端驗證

**Files:**
- Modify: `campus.json`
- Modify: `campus.py`
- Modify: `tests/test_multicore_layouts.py`

- [x] 為 A6 定義連續走廊顯示區、房間門口朝向及設備靠牆落點。
- [x] 在載入時保留既有 corridor graph，並把 A6 顯示幾何加入 floor plan 回應。
- [x] 驗證門口位於房間邊界、門口朝向合理、門口與所屬通道相鄰。
- [x] 以測試確認其他樓層缺少新欄位時仍採用既有矩形走廊渲染。
- [x] 執行相關後端測試，確認新測試通過且既有 A6 代表路線成功。

### Task 3: 更新 SVG 樓層圖呈現

**Files:**
- Modify: `frontend/src/model.ts`
- Modify: `frontend/src/MapView.tsx`
- Modify: `frontend/src/style.css`
- Modify: `tests/test_frontend_geometry.py`

- [x] A6 使用連續走廊區域繪製，其他樓層沿用原本的矩形通道。
- [x] 按門口朝向切開房間牆線，為可導航房間繪出清楚入口符號。
- [x] 對 A6 隱藏覆蓋在走廊上的英文 wing 標籤，保留必要的繁體中文空間名稱。
- [x] 將飲水機與其他小型設施定位在牆邊凹位，樓梯和升降機周圍呈現入口／大堂空間。
- [x] 調整長房間名稱換行或採引線標籤，處理 A6 的治療前準備及報到室。
- [x] 執行前端幾何測試與 TypeScript/Vite 建置。

### Task 4: 驗證 A6 路線、全樓層相容與預覽

**Files:**
- Modify: `tests/test_multicore_layouts.py`
- Modify: `tests/test_frontend_geometry.py`

- [x] 驗證 A6 準備區至內視鏡中心的路線，以及各房門與通道邊界連接。
- [x] 執行完整 pytest 套件，確保其餘樓層仍可載入並計算代表路線。
- [x] 執行 `npm run build`。
- [x] 在本機桌面預覽檢查 A6 平面圖、門口、標籤、設施圖標與路線疊圖。
- [ ] 窄螢幕 A6 預覽檢查。
- [ ] 若任何走廊斷開、標籤溢出或設備遮路，先修正並重跑對應驗證。
