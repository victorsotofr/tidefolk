"""Build the ODbL spot extract from the Overpass query documented in README."""
import argparse
import json
import re
from pathlib import Path

from shapely.geometry import Point, shape
from shapely.strtree import STRtree
from timezonefinder import TimezoneFinder

parser = argparse.ArgumentParser()
parser.add_argument("overpass", type=Path)
parser.add_argument("countries", type=Path)
parser.add_argument("--out", type=Path, default=Path("src/data/osm-spots.json"))
args = parser.parse_args()

source = json.loads(args.overpass.read_text())
features = json.loads(args.countries.read_text())["features"]
countries = []
for feature in features:
    props = feature["properties"]
    name = props.get("NAME_EN") or props.get("ADMIN")
    if name:
        countries.append((name, shape(feature["geometry"])))
country_index = STRtree([geometry for _, geometry in countries])
zones = TimezoneFinder()

water_types = {"lake", "reservoir", "river", "pond", "basin", "canal"}
natural_spots = {"beach", "reef", "bay", "water", "shoal"}
leisure_spots = {"beach_resort", "slipway", "marina", "swimming_area", "surfing", "river_surfing", "water_sports"}
seamark_sports = {
    "surf": "surf", "surfing": "surf", "boardsurfing": "surf",
    "windsurfing": "windsurf", "windsurf": "windsurf", "sailboarding": "windsurf",
}

rows = []
for element in source["elements"]:
    tags = element.get("tags", {})
    if tags.get("access") in {"no", "private"} or any(tags.get(key) for key in ("shop", "club", "office")):
        continue
    if tags.get("amenity") not in (None, "boat_rental"):
        continue
    if tags.get("building") not in (None, "no") or tags.get("leisure") in {"sports_hall", "fitness_centre", "water_park", "swimming_pool"}:
        continue
    sport_tags = tags.get("sport", "").lower().split(";") + tags.get("seamark:water_sport:category", "").lower().split(";")
    sports = {seamark_sports[s.strip()] for s in sport_tags if s.strip() in seamark_sports}
    if not sports:
        continue
    name = tags.get("name:en") or tags.get("name") or tags.get("seamark:name")
    nature = tags.get("natural")
    leisure = tags.get("leisure")
    water = tags.get("water")
    is_place = nature in natural_spots or leisure in leisure_spots or tags.get("seamark:type") == "water_sport"
    is_session_area = not leisure and not tags.get("tourism") and not tags.get("amenity")
    if not is_place and name and re.search(r"school|schule|école|escuela|escola|rental|shop|^club\b", name, re.I):
        continue
    if not is_place and not (is_session_area and name):
        continue
    coord = element.get("center", element)
    if "lat" not in coord or "lon" not in coord:
        continue
    lat, lon = coord["lat"], coord["lon"]
    country, _ = countries[country_index.nearest(Point(lon, lat))]
    zone = zones.timezone_at(lng=lon, lat=lat)
    if not zone or zone.startswith("Etc/"):
        # Offshore reefs and islands can be just outside the inhabited time zone.
        probes = ((0.03, 0), (-0.03, 0), (0, 0.03), (0, -0.03),
                  (0.12, 0), (-0.12, 0), (0, 0.12), (0, -0.12))
        for dx, dy in probes:
            if -180 <= lon + dx <= 180 and -90 <= lat + dy <= 90:
                candidate = zones.timezone_at(lng=lon + dx, lat=lat + dy)
                if candidate and not candidate.startswith("Etc/"):
                    zone = candidate
                    break
    inland = water in water_types or leisure == "river_surfing"
    kind = ("River" if water == "river" or leisure == "river_surfing" else
            "Lake" if inland else "Beach" if nature == "beach" else
            "Reef" if nature == "reef" else "Bay" if nature == "bay" else
            "Launch" if leisure in {"slipway", "marina"} else "Mapped spot")
    if not name:
        name = "Surf spot" if "surf" in sports else "Windsurf spot"
    place = tags.get("addr:city") or tags.get("addr:town") or tags.get("addr:village") or ""
    aliases = sorted({part.strip() for key in ("name", "alt_name", "loc_name")
                      for part in tags.get(key, "").split(";") if part.strip() and part.strip() != name})
    rows.append([
        f'{element["type"]}/{element["id"]}', name, place, country,
        zone or "UTC", round(lat, 6), round(lon, 6),
        ("s" if "surf" in sports else "") + ("w" if "windsurf" in sports else ""),
        kind, aliases, inland,
    ])

rows.sort(key=lambda r: (r[3], r[1].casefold(), r[0]))
args.out.parent.mkdir(parents=True, exist_ok=True)
metadata = {"date": source.get("osm3s", {}).get("timestamp_osm_base"),
            "attribution": "© OpenStreetMap contributors",
            "license": "https://opendatacommons.org/licenses/odbl/1-0/"}
with args.out.open("w", encoding="utf-8") as file:
    file.write(json.dumps(metadata)[:-1] + ', "spots": [\n')
    file.write(",\n".join(json.dumps(row, ensure_ascii=False, separators=(",", ":")) for row in rows))
    file.write("\n]}\n")
print(f"{len(rows)} mapped locations: {sum('s' in row[7] for row in rows)} surf, "
      f"{sum('w' in row[7] for row in rows)} windsurf")
