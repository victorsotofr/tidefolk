"""Import mapped French surf and windsurf practice sites from open Data ES."""
import argparse
from collections import defaultdict
from datetime import date
import json
from pathlib import Path
import re
from urllib.parse import urlencode
from urllib.request import urlopen

BASE = "https://equipements.sports.gouv.fr/api/explore/v2.1/catalog/datasets/"
SOURCE = "https://equipements.sports.gouv.fr/"
COASTAL = {"06", "11", "13", "14", "17", "2A", "2B", "22", "29", "30", "33", "34", "35",
           "40", "44", "50", "56", "59", "62", "64", "66", "76", "80", "83", "85"}
OVERSEAS = {
    "971": ("Guadeloupe", "America/Guadeloupe"),
    "972": ("Martinique", "America/Martinique"),
    "973": ("French Guiana", "America/Cayenne"),
    "974": ("Réunion", "Indian/Reunion"),
    "975": ("Saint Pierre and Miquelon", "America/Miquelon"),
    "976": ("Mayotte", "Indian/Mayotte"),
    "977": ("Saint Barthélemy", "America/St_Barthelemy"),
    "978": ("Saint Martin", "America/Marigot"),
    "986": ("Wallis and Futuna", "Pacific/Wallis"),
    "988": ("New Caledonia", "Pacific/Noumea"),
}
WATER_TYPES = {
    "Site d'activités aquatiques et nautiques",
    "Point d'embarquement et de débarquement isolé",
    "Site de glisse aérotractée",
    "Baignade aménagée",
}
INLAND = re.compile(r"\b(lac|étang|etang|barrage|rivière|riviere|fleuve|gravière d'eau douce|lacustre)\b", re.I)
COAST_NAME = re.compile(r"\b(plage|océan|ocean|baie|surf|anse|pointe|mer|houle|littoral)\b", re.I)
SERVICE = re.compile(r"\b(piscine|magasin|stockage|garage|gymnase|accueil|vestiaires)\b", re.I)
GENERIC = re.compile(r"^(site d'activités aquatiques et nautiques|site nautique|spot de surf|site de surf|base nautique|centre nautique|plage|embarcadère)(\s*\d+)?$", re.I)


def records(dataset, **params):
    url = BASE + dataset + "/records?" + urlencode(params)
    with urlopen(url, timeout=20) as response:
        return json.load(response)


def pages(dataset, **params):
    page_size = 100
    offset = 0
    while True:
        page = records(dataset, limit=page_size, offset=offset, **params)
        yield from page["results"]
        offset += len(page["results"])
        if offset >= page["total_count"] or not page["results"]:
            return


def place_name(row):
    equipment = " ".join((row["equip_nom"] or "").split())
    facility = " ".join((row["inst_nom"] or "").split())
    name = equipment
    if not name or (GENERIC.fullmatch(name) and facility and not GENERIC.fullmatch(facility)):
        name = facility
    if name and name.isupper():
        name = name.capitalize()
    return name


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, default=Path("src/data/data-es-spots.json"))
    args = parser.parse_args()
    sports = defaultdict(set)
    for activity in pages("data-es-activite", where="aps_code in (7601,8501)",
                          select="equip_numero,aps_code", order_by="equip_numero, aps_code"):
        sports[activity["equip_numero"]].add(activity["aps_code"])
    codes = sorted(sports)
    spots = []
    selection = "equip_numero,inst_nom,equip_nom,equip_type_name,equip_coordonnees,dep_code,dep_nom,new_name"
    for start in range(0, len(codes), 75):
        batch = ",".join(json.dumps(number) for number in codes[start:start + 75])
        for row in pages("data-es", where=f"equip_numero in ({batch})", select=selection):
            coord, kind, dept = row["equip_coordonnees"], row["equip_type_name"], row["dep_code"]
            name = place_name(row)
            if not coord or kind not in WATER_TYPES or not name or SERVICE.search(name):
                continue
            marker = row["equip_numero"]
            country, zone = OVERSEAS.get(dept, ("France", "Europe/Paris"))
            if dept == "987":
                country = "French Polynesia"
                zone = "Pacific/Marquesas" if -143 < coord["lon"] < -138 and coord["lat"] > -12 else (
                    "Pacific/Gambier" if coord["lon"] > -136 else "Pacific/Tahiti")
            ocean_dept = dept in COASTAL or dept in OVERSEAS or dept == "987"
            evidence = name + " " + (row["inst_nom"] or "")
            inland = bool(INLAND.search(evidence)) or not ocean_dept
            activities = sports[marker]
            # A generic registered water facility inland is sufficient for lake windsurfing.
            # For surf, require a named wave area or a coastal practice site.
            surf = 7601 in activities and ((not inland and COAST_NAME.search(evidence)) or bool(re.search(r"\brivière\b", evidence, re.I)))
            windsurf = 8501 in activities
            if not surf and not windsurf:
                continue
            place = row["new_name"] or row["dep_nom"]
            spots.append([marker, name, place, country, row["dep_nom"], zone,
                          round(coord["lat"], 6), round(coord["lon"], 6),
                          ("s" if surf else "") + ("w" if windsurf else ""), inland])
    spots.sort(key=lambda row: (row[3], row[4], row[1].casefold(), row[0]))
    if not spots:
        raise RuntimeError("Data ES returned no usable spots")
    args.out.write_text(json.dumps({
        "date": date.today().isoformat(), "source": SOURCE,
        "license": "https://www.etalab.gouv.fr/licence-ouverte-open-licence/",
        "attribution": "Ministère chargé des Sports · Data ES", "spots": spots,
    }, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{len(spots)} registered practice sites, {sum('s' in r[8] for r in spots)} surf and {sum('w' in r[8] for r in spots)} windsurf")


if __name__ == "__main__":
    main()
