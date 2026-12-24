"""Bundle a map that works directly from disk and on the Observatory portal."""

import argparse
import json
from pathlib import Path
from tempfile import NamedTemporaryFile

ROOT = Path(__file__).resolve().parents[1]


def write_output(path, content):
    path.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent, delete=False) as output:
        output.write(content)
        output_path = Path(output.name)
    output_path.chmod(0o644)
    output_path.replace(path)


def country_flow_summary(data):
    countries = data["countries"]
    ranked = sorted(
        ({"origin": countries[origin][1], "destination": countries[destination][1], "value": value}
         for origin, destination, value, _ in data["pairs"]
         if origin != destination and value is not None and value > 0),
        key=lambda flow: (-flow["value"], flow["origin"], flow["destination"]),
    )
    return {"year": data["year"], "basis": "previous residence", "top": ranked[:5]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--basemap-project", type=Path, default=ROOT.parent / "atlas-conflict")
    parser.add_argument("--output", type=Path, default=ROOT / "site" / "index.html")
    args = parser.parse_args()
    source = ROOT / "src"
    base = args.basemap_project / "site"

    flows = (source / "country-flows.json").read_text()
    substitutions = {
        "LEAFLET_CSS": (base / "assets" / "leaflet.css").read_text(),
        "LEAFLET_JS": (base / "assets" / "leaflet.js").read_text().split("\n//# sourceMappingURL=")[0],
        "ATLAS_NAV": (source / "nav.js").read_text(),
        "MAP_CSS": (source / "map.css").read_text(),
        "COUNT_LABELS_JS": (source / "count-labels.js").read_text(),
        "COUNTRY_FLOWS_JS": (source / "country-flows.js").read_text(),
        "COUNTRY_FLOW_JSON": flows,
        "MAP_JS": (source / "map.js").read_text(),
        "BASEMAP_JSON": (base / "data" / "world.json").read_text(),
        "ROUTES_JSON": (source / "routes.json").read_text(),
        "ARRIVALS_JSON": (source / "arrivals.json").read_text(),
    }
    for name in ("BASEMAP_JSON", "ROUTES_JSON", "ARRIVALS_JSON", "COUNTRY_FLOW_JSON"):
        data = json.loads(substitutions[name])
        substitutions[name] = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")

    page = (source / "index.html").read_text()
    for name, content in substitutions.items():
        page = page.replace(f"/* {name} */", content)
    license_text = (base / "assets" / "leaflet-LICENSE.txt").read_text()
    page = page.replace("</body>", f"<!-- Leaflet license\n{license_text}-->\n</body>")

    summary = country_flow_summary(json.loads(flows))
    write_output(args.output, page)
    write_output(args.output.with_name("country-flow-summary.json"), json.dumps(summary, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
