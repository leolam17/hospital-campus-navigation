# 輪椅動線設計 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 將虛構院區的輪椅可達性規則明確化，讓三棟大樓以升降機、無障礙入口及無階天橋連接，並把樓梯、救護車臨床通道與職員區排除在公眾輪椅路線之外。

**Architecture:** 延用 `Campus` 建立的單一路線圖。走廊、入口、公共升降機與公眾天橋使用可通行狀態，樓梯明確標成 blocked，限制區繼續由 public 邊界隔離。前端只補充輪椅模式下的設計假設提示，路線計算仍由 `app.py` 的 Dijkstra 負責。

**Tech Stack:** Python 3.11+, FastAPI, pytest, React 18, TypeScript, Vite。

## Global Constraints

- 不新增依賴。
- 保留現有步行模式、停用天橋／升降機情境與三棟樓平面圖。
- 輪椅路線不得經過 stairs、restricted floor、staff bridge 或 ambulance clinical corridor。
- 本模型是虛構設計，輪椅可通行狀態以設計假設呈現。

---

### Task 1: 明確標記輪椅可達性邊界

**Files:**
- Modify: `campus.py:80-125, 300-360, 620-660`
- Test: `tests/test_routes.py`

**Interfaces:**
- `Campus._edge` 仍接受 `wheelchair_status`，公共步行／入口／升降機／天橋邊預設為 verified，樓梯固定為 blocked。
- `Campus._poi` 對公眾目的地輸出 verified，限制或非公眾目的地不進入公眾路線。

- [x] **Step 1: 寫可達性規則測試**

```python
def test_wheelchair_route_uses_verified_public_transfers():
    result = route().json()
    assert result["wheelchair_accessibility"] == {"status": "verified", "unverified_steps": 0}
    assert all(step["wheelchair_status"] == "verified" for step in result["steps"])

def test_wheelchair_route_still_rejects_stairs():
    result = route(closed_facility_ids=["b-high-lift"]).json()
    assert result["status"] == "no_route"
```

- [x] **Step 2: 執行測試確認新斷言先失敗**

Run: `python3 -m pytest tests/test_routes.py -q`
Expected: 新增的 verified 斷言 FAIL，現有樓梯阻擋測試保持可定位。

- [x] **Step 3: 在 `Campus` 統一套用虛構設計狀態**

```python
def _default_wheelchair_status(kind, public):
    if kind in {"stairs", "vehicle"}:
        return "blocked"
    if public and kind != "stairs":
        return "verified"
    return "unknown"
```

讓 `_edge` 在未傳入狀態時使用上述規則，讓 `_poi` 的公眾目的地使用 verified。保留明確傳入的 blocked／unknown 值。

- [x] **Step 4: 執行路由測試**

Run: `python3 -m pytest tests/test_routes.py -q`
Expected: 輪椅正常路線回報 verified，停用 B 座高層升降機後仍回報 no_route，步行模式仍可使用樓梯。

### Task 2: 在輪椅模式呈現設計假設

**Files:**
- Modify: `frontend/src/main.tsx:440-451`
- Modify: `frontend/src/model.ts:145-153`
- Test: `tests/test_frontend_geometry.py`

**Interfaces:**
- API 既有 `wheelchair_accessibility` 欄位不變。
- `main.tsx` 在 verified 路線顯示「按虛構院區無障礙配置規劃」，unknown 路線維持現有待核實提示。

- [x] **Step 1: 加入前端字串存在性測試**

```python
def test_wheelchair_route_explains_virtual_accessibility_design():
    source = (FRONTEND / "main.tsx").read_text(encoding="utf-8")
    assert "虛構院區無障礙配置" in source
```

- [x] **Step 2: 實作最小提示**

在既有輪椅摘要中，當 `status === "verified"` 顯示一行設計假設，避免把虛構資料誤讀成現場測量結果。

- [x] **Step 3: 建置前端並執行測試**

Run: `npm --prefix frontend run build && python3 -m pytest -q`
Expected: TypeScript build 成功，所有測試通過。
