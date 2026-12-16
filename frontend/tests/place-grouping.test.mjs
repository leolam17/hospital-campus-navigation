import assert from "node:assert/strict";
import test from "node:test";
import { groupPoisByLocation, isIconOnly3DMark, roomDisplayLines } from "../src/model.ts";

test("groups public places by campus, building, and floor in map order", () => {
  const directory = {
    buildings: [
      { id: "A", name: "門診及醫技大樓" },
      { id: "B", name: "住院大樓" },
    ],
    maps: [
      { id: "campus", building: null, level: null },
      { id: "A-G", building: "A", level: "G" },
      { id: "A-5", building: "A", level: "5" },
      { id: "B-G", building: "B", level: "G" },
    ],
  };
  const places = [
    { id: "ward", map_id: "A-5" },
    { id: "bus", map_id: "campus" },
    { id: "pharmacy", map_id: "A-G" },
    { id: "registration", map_id: "B-G" },
  ];

  const groups = groupPoisByLocation(places, directory);

  assert.deepEqual(groups.map(group => [
    group.id,
    group.label,
    group.floors.map(floor => [floor.id, floor.label, floor.places.map(place => place.id)]),
  ]), [
    ["campus", "院區及交通", [["campus", "院區入口", ["bus"]]]],
    ["A", "A 座 · 門診及醫技大樓", [["A-G", "G", ["pharmacy"]], ["A-5", "5F", ["ward"]]]],
    ["B", "B 座 · 住院大樓", [["B-G", "G", ["registration"]]]],
  ]);
});

test("preserves the floor plan's intended room label lines", () => {
  assert.deepEqual(roomDisplayLines({
    label: "治療前準備及報到",
    label_lines: ["治療前準備", "及報到"],
  }), ["治療前準備", "及報到"]);
  assert.deepEqual(roomDisplayLines({ label: "外科病房 5A" }), ["外科病房 5A"]);
});

test("wraps room labels to a supplied width", () => {
  assert.deepEqual(roomDisplayLines({ label: "心臟科門診及診症室" }, 4), [
    "心臟科門", "診及診症", "室",
  ]);
});

test("uses icons for low-priority 3D facility marks", () => {
  assert.equal(isIconOnly3DMark("water-fountain"), true);
  assert.equal(isIconOnly3DMark("vending-machine"), true);
  assert.equal(isIconOnly3DMark("atm"), true);
  assert.equal(isIconOnly3DMark("entry"), false);
  assert.equal(isIconOnly3DMark("bridge"), false);
});
