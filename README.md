# Global Migrant Routes

Open [site/index.html](site/index.html) directly in a browser, or visit the [public map](https://defenceeconomist.github.io/atlas-migration/).

The standalone map includes 2023 estimated country flows, the selected 2025 migration corridors, a Natural Earth 1:50m basemap and Leaflet 1.9.4. Route source links and the Defence Atlas link navigate to separate pages. The map itself works offline and fills the viewport. Full screen also hides browser controls where the browser supports it.

## Refresh country-flow data

Country flows come from the CC BY 4.0 [Gaskin and Abel Zenodo v5 dataset](https://zenodo.org/records/18508919). The map uses 2023 values from `mig_prev` for previous residence and `mig_brth` for country of birth. It displays directional pairs between distinct places. Positive values below one are displayed as <1. Country Flows opens with arrivals to and departures from the United Kingdom. The map starts with the 25 largest flows. Choose Top 100 or All flows to widen the view. The ranked list and table retain every matching pair. Selecting a pair beyond the limit brings it into view. Hover over a route for its estimate, or select a country node to explore that country’s flows.

To reproduce the bundled extract, download `mig_bilateral.csv` from the dataset and the [1:10m map units](https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_10m_admin_0_map_units.geojson) and [1:50m countries](https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_50m_admin_0_countries.geojson) from Natural Earth. Run `python3 scripts/import-flows.py mig_bilateral.csv ne_10m_admin_0_map_units.geojson ne_50m_admin_0_countries.geojson` and then rebuild.

## Update the documented migration paths

Edit `src/routes.json`, keeping each segment’s points in travel order as latitude and longitude pairs. Use country- or regional-scale coordinates and cite observations for the direction, mode and reporting period. The drawn lines are approximate corridors. Shared connecting segments may be listed once.

The wide map bands use the four route totals in the [IOM 2025 annual overview](https://dtm.iom.int/reports/europe-mixed-migration-flows-europe-yearly-overview-2025), page 5. Edit `src/arrivals.json` to update the series and the six regional observations. Each regional count carries its own unit, monitoring location, source and reporting period (default 2025). The world view groups nearby labels. Only the four comparable European arrival totals are added together. Each wide band summarizes an entire route. Thin branches show representative geography, including routes outside the IOM comparison.

Build with `python3 scripts/build.py`. The build uses the local World Conflict Map’s pinned basemap and Leaflet assets from `../atlas-conflict/site`. To use the same assets from another checkout, pass `--basemap-project`. The build writes the standalone `site/index.html` and `site/country-flow-summary.json`, which feeds the Observatory’s top-five previous-residence ranking.

## Usability review

The original UK view overlaid hundreds of nearly identical arcs. Its hidden country filter could also exclude a pair entered in the origin and destination fields. The revised controls keep the country, direction and map limit visible. Arrivals and departures have different colours and retain their directional arrows. Setting an endpoint clears the country focus and vice versa. The table shows its current scope and links each pair to the map. World view restores the extent. Reset to UK restores the initial filters.

## Publishing

[Defence Atlas](https://defenceeconomist.github.io/atlas/) links to this map at `/atlas-migration/` on GitHub Pages and the Mac mini. Pushing to main deploys only `site/`. The map includes its navigation and Leaflet 1.9.4 with its licence. Keep the navigation in sync with the Atlas hub.
