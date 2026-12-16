import { Icon } from "./MapView";
import { mapLabel, type Mode, type Plan, type Poi, type Route, type Segment, type Step } from "./model";

type RouteStage = {
  segment: Segment;
  steps: Step[];
  transfer?: { step: Step; target: number };
};

/** 將後端路線指引分配到訪客會查看的樓層線段。 */
export function routeStages(route: Route): RouteStage[] {
  // 每條指引先掛到起點樓層，跨層轉乘再標記沿途樓層。
  const stages = route.segments.map((segment): RouteStage => ({ segment, steps: [] }));
  let index = 0;
  for (const step of route.steps) {
    const stage = stages[index];
    if (stage?.segment.map_id !== step.from_map) continue;
    stage.steps.push(step);
    if (step.from_map === step.to_map) continue;
    const target = stages.findIndex((item, i) => i > index && item.segment.map_id === step.to_map);
    if (target < 0) continue;
    // 一則樓梯指引可能跨越多個樓層線段，因此標記沿途每一層。
    for (let i = index; i < target; i++) stages[i].transfer = { step, target };
    index = target;
  }
  return stages;
}

type Props = {
  stages: RouteStage[];
  selected?: number;
  overview: boolean;
  destination?: Poi;
  mode: Mode;
  getMap: (id: string) => Plan | undefined;
  onStage: (index: number) => void;
  onOverview: () => void;
};

/** 顯示目前路線階段、跨層操作和可展開的完整步驟。 */
export function RouteGuide({ stages, selected, overview, destination, mode, getMap, onStage, onOverview }: Props) {
  const stage = selected === undefined ? undefined : stages[selected];
  const transfer = stage?.transfer;
  const walkSteps = stage?.steps.filter(step => step.from_map === step.to_map) ?? [];
  const needsWheelchairCheck = mode === "wheelchair" &&
    (walkSteps.some(step => step.wheelchair_status === "unknown") || transfer?.step.wheelchair_status === "unknown");

  return <>
    <div className="route-stage">
      {stage ? <>
        <div className="route-stage-text">
          <h3>{transfer ? mapLabel(getMap(stage.segment.map_id)) : "路線終點"}</h3>
          {!transfer && <strong>{destination?.name}</strong>}
          {walkSteps.map((step, index) => <p key={index}>{step.instruction}</p>)}
          {needsWheelchairCheck && <small className="step-accessibility">本段輪椅通行條件待核實</small>}
        </div>
        {transfer && <div className="route-stage-action">
          <button className="route-next" type="button" onClick={() => onStage(transfer.target)}>
            <Icon name={transfer.step.kind} size={19} />
            <span>{transfer.step.to_map === "campus" ? "經公眾出口前往室外院區" : transfer.step.instruction}</span>
            <Icon name="arrow" size={17} />
          </button>
        </div>}
      </> : <>
        <div className="route-stage-text">
          <h3>{overview ? "全程路線" : "返回路線"}</h3>
          {overview && <p>前往{destination?.name}</p>}
        </div>
        {overview && stages.length ? <button className="route-next" type="button" onClick={() => onStage(0)}>
          從起點開始 <Icon name="arrow" size={17} />
        </button> : <button className="secondary" type="button" onClick={onOverview}>查看全程路線</button>}
      </>}
    </div>
    <div className="map-segments" aria-label="路線樓層">
      {stages.map(({ segment }, index) => <button key={index} type="button" aria-pressed={selected === index}
        onClick={() => onStage(index)}>{mapLabel(getMap(segment.map_id))}</button>)}
    </div>
    <details className="route-details">
      <summary>查看全部 {stages.reduce((total, stage) => total + stage.steps.length, 0)} 個步驟</summary>
      <ol className="steps">
        {stages.flatMap(({ steps }, index) => steps.map((step, stepIndex) =>
          <li key={index + "-" + stepIndex}>
            <button type="button" onClick={() => onStage(index)}>
              <span className="step-icon"><Icon name={step.kind} size={17} /></span>
              <span>
                <small>{mapLabel(getMap(step.from_map))}{step.from_map !== step.to_map &&
                  " → " + mapLabel(getMap(step.to_map))}</small>
                {step.instruction}
                {mode === "wheelchair" && step.wheelchair_status === "unknown" &&
                  <small className="step-accessibility">輪椅通行條件待核實</small>}
              </span>
            </button>
          </li>))}
      </ol>
    </details>
  </>;
}
