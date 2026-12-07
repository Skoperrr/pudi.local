"""Build the two deployment copies from the GeoNames South Africa download."""
import argparse
import json
import zipfile
from collections import Counter
from pathlib import Path

PROVINCES = {
    "02": "KwaZulu-Natal", "03": "Free State", "05": "Eastern Cape",
    "06": "Gauteng", "07": "Mpumalanga", "08": "Northern Cape",
    "09": "Limpopo", "10": "North West", "11": "Western Cape",
}
ADMIN_SEATS = {"PPLC", "PPLA", "PPLA2", "PPLA3", "PPLA4"}
# Keep the IDs, names and coordinates already used in the Limpopo pilot.
PILOT = {
    "7576313": ("bela-bela", "Bela-Bela", -24.885, 28.295),
    "1001860": ("giyani", "Giyani", -23.303, 30.718),
    "994037": ("jane-furse", "Jane Furse", -24.761, 29.87),
    "12718813": ("lebowakgomo", "Lebowakgomo", -24.294, 29.482),
    "7730334": ("lephalale", "Lephalale", -23.683, 27.744),
    "981827": ("makhado", "Louis Trichardt (Makhado)", -23.043, 29.904),
    "968665": ("modimolle", "Modimolle", -24.702, 28.407),
    "964315": ("mokopane", "Mokopane", -24.184, 29.009),
    "8030223": ("musina", "Musina", -22.349, 30.041),
    "965528": ("phalaborwa", "Phalaborwa", -23.948, 31.141),
    "965289": ("polokwane", "Polokwane", -23.9045, 29.4689),
    "949224": ("thohoyandou", "Thohoyandou", -22.945, 30.485),
    "946973": ("tzaneen", "Tzaneen", -23.833, 30.163),
}
# The Tshwane place has no population value in the GeoNames dump.
EXTRA_PLACES = {"979635"}
# Existing listings may already store the unqualified name for this location.
PRESERVED_LABELS = {"13527169"} | {value[0] for value in PILOT.values()}
NAMES = {"980595": "Mahikeng"}
ALIASES = {
    "939270": ["Witbank"], "946058": ["Umtata"], "946877": ["Uitenhage"],
    "964315": ["Potgietersrus"], "964420": ["Port Elizabeth", "PE"],
    "965289": ["Pietersburg"], "968665": ["Nylstroom"], "971534": ["Nelspruit"],
    "980595": ["Mafikeng", "Mafeking"], "993800": ["Joburg", "Jozi", "Egoli"],
    "7730334": ["Ellisras"], "7576313": ["Warmbaths"],
}


def build_catalog(archive):
    with zipfile.ZipFile(archive) as source:
        rows = [line.split("\t") for line in source.read("ZA.txt").decode().splitlines()]
    towns = []
    for ident, name, _, _, lat, lon, feature_class, feature, country, _, province, *fields in rows:
        population = int(fields[3] or 0)
        # The Mogwase administrative-seat record duplicates the populated town.
        if country != "ZA" or province not in PROVINCES or ident == "974932":
            continue
        if ident not in PILOT and ident not in EXTRA_PLACES and not (feature_class == "P" and (
            feature in ADMIN_SEATS or (feature == "PPL" and population >= 500)
        )):
            continue
        town_id, label, latitude, longitude = PILOT.get(
            ident, (ident, NAMES.get(ident, name), float(lat), float(lon)),
        )
        town = dict(id=town_id, label=label, province=PROVINCES[province],
                    latitude=latitude, longitude=longitude)
        if ident in ALIASES:
            town["aliases"] = ALIASES[ident]
        towns.append(town)
    if not PILOT.keys() <= {row[0] for row in rows}:
        raise ValueError("Source is missing an existing pilot town")
    counts = Counter(town["label"].casefold() for town in towns)
    for town in towns:
        if counts[town["label"].casefold()] > 1 and town["id"] not in PRESERVED_LABELS:
            town["label"] = f'{town["label"]} ({town["province"]})'
    if len({town["label"].casefold() for town in towns}) != len(towns):
        raise ValueError("Duplicate town labels need further disambiguation")
    if any(len(town["label"]) > 100 for town in towns):
        raise ValueError("A town label exceeds the listing database limit")
    return sorted(towns, key=lambda town: town["label"].casefold())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    args = parser.parse_args()
    catalog = build_catalog(args.archive)
    # Vercel builds FastAPI and Vite from separate roots.
    content = "[\n" + ",\n".join(
        "  " + json.dumps(town, ensure_ascii=False, separators=(",", ":")) for town in catalog
    ) + "\n]\n"
    root = Path(__file__).resolve().parents[1]
    for name in ("frontend/src/town-catalog.json", "backend/town-catalog.json"):
        (root / name).write_text(content, encoding="utf-8")
    print(f"{len(catalog)} places across {len({town['province'] for town in catalog})} provinces")
