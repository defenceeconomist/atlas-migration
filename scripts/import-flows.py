"""Extract 2023 bilateral estimates from the pinned Gaskin and Abel release."""

import argparse
import csv
import hashlib
import json
import math
from pathlib import Path

SOURCE = "https://zenodo.org/records/18508919"
CHECKSUM = "b9e8609343fef44a4239ffa2311fb85f"
ROOT = Path(__file__).resolve().parents[1]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv_file", type=Path)
    parser.add_argument("map_units", type=Path, help="Natural Earth 5.1.2 1:10m admin-0 map units GeoJSON")
    parser.add_argument("countries", type=Path, help="Natural Earth 5.1.2 1:50m admin-0 countries GeoJSON")
    args = parser.parse_args()
    with args.csv_file.open("rb") as source:
        if hashlib.file_digest(source, "md5").hexdigest() != CHECKSUM:
            parser.error("CSV checksum does not match Zenodo v5")

    countries = {}
    for path, name_field in ((args.countries, "NAME_LONG"), (args.map_units, "GEOUNIT")):
        for feature in json.loads(path.read_text())["features"]:
            unit = feature["properties"]
            for field in ("ISO_A3", "ISO_A3_EH", "GU_A3", "SU_A3"):
                code = unit.get(field)
                if code and code != "-99":
                    countries.setdefault(code, [unit.get(name_field) or unit["NAME"],
                                                round(unit["LABEL_Y"], 4), round(unit["LABEL_X"], 4)])

    pairs = {}
    codes = set()
    with args.csv_file.open(newline="", encoding="utf-8") as source:
        for row in csv.DictReader(source):
            if row["Year"] != "2023":
                continue
            origin, destination = row["Origin ISO"], row["Destination ISO"]
            codes.update((origin, destination))
            if origin == destination:
                continue
            values = []
            for column in ("mig_prev", "mig_brth"):
                raw = row[column].strip()
                value = float(raw) if raw else None
                if value is not None:
                    if not math.isfinite(value) or value < 0:
                        raise ValueError(f"Invalid estimate for {origin} → {destination}")
                    value = max(round(value, 3), 0.001) if value else 0
                values.append(value)
            key = (origin, destination)
            if key in pairs:
                raise ValueError(f"Duplicate estimate for {key}")
            pairs[key] = values

    names = {"BES": "Bonaire, Sint Eustatius and Saba", "BLM": "Saint Barthélemy",
             "CHI": "Channel Islands", "SHN": "Saint Helena, Ascension and Tristan da Cunha",
             "XKX": "Kosovo", "XK": "Kosovo"}
    ordered = sorted(codes)
    index = {code: i for i, code in enumerate(ordered)}
    entries = []
    for code in ordered:
        name, lat, lon = countries.get(code, [code, None, None])
        entries.append([code, names.get(code, name), lat, lon])
    if len(entries) < 220 or len(pairs) < 45_000:
        raise ValueError("Incomplete 2023 release")
    data = {
        "year": 2023, "source": SOURCE, "countries": entries,
        "pairs": [[index[origin], index[destination], *values]
                  for (origin, destination), values in sorted(pairs.items())],
    }
    output = ROOT / "src" / "country-flows.json"
    output.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"{len(entries)} countries or territories, {len(pairs)} pairs")
    print("Missing label points:", ", ".join(code for code in ordered if code not in countries))


if __name__ == "__main__":
    main()
