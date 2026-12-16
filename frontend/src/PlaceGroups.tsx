import { groupPoisByLocation, type Directory, type Poi } from "./model";

type Props = {
  directory: Directory;
  places: Poi[];
  locationLabel: (poi: Poi) => string;
  onSelect: (poi: Poi) => void;
  searchActive?: boolean;
  expandCampus?: boolean;
};

/** 將篩選後的地點依院區、大樓和樓層整理成可展開群組。 */
export function PlaceGroups({
  directory, places, locationLabel, onSelect, searchActive = false, expandCampus = false,
}: Props) {
  // 起點與目的地共用相同的地點分組方式。
  const groups = groupPoisByLocation(places, directory);

  return <div className="place-groups">
    {groups.map(group => <details key={group.id} className="place-building-group"
      open={searchActive || (expandCampus && group.id === "campus")}>
      <summary><span>{group.label}</span><small>{group.floors.reduce((count, floor) => count + floor.places.length, 0)} 個地點</small></summary>
      {group.id === "campus" ? group.floors.flatMap(floor => floor.places).map(poi =>
        <button type="button" key={poi.id} onClick={() => onSelect(poi)}>
          <span>{poi.name}</span><small>{locationLabel(poi)}</small>
        </button>
      ) : group.floors.map(floor => <details key={floor.id} className="place-floor-group" open={searchActive}>
        <summary><span>{floor.label}</span><small>{floor.places.length} 個地點</small></summary>
        <div className="place-group-places">
          {floor.places.map(poi => <button type="button" key={poi.id} onClick={() => onSelect(poi)}>
            <span>{poi.name}</span><small>{locationLabel(poi)}</small>
          </button>)}
        </div>
      </details>)}
    </details>)}
  </div>;
}
