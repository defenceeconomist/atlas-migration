(() => {
  const get = id => document.getElementById(id);
  const {regions, routes} = JSON.parse(get('route-data').textContent);
  const arrivals = JSON.parse(get('arrival-data').textContent);
  const flowFor = new Map(arrivals.flows.map(flow => [flow.route, flow]));
  const routeFor = new Map(routes.map(route => [route.id, route]));
  const maximumArrivals = Math.max(...arrivals.flows.map(flow => flow.arrivals));
  const number = new Intl.NumberFormat('en-GB');
  const observationFor = new Map(arrivals.observations.map(record => [record.route, record]));
  const totalArrivals = arrivals.flows.reduce((sum, flow) => sum + flow.arrivals, 0);
  for (const flow of arrivals.flows) {
    const destination = arrivals.destinations.find(item => item.id === flow.destination);
    observationFor.set(flow.route, {
      route: flow.route, value: flow.arrivals, place: flow.place, anchor: flow.points.at(-1),
      unit: 'arrivals', source: arrivals.source, publisher: 'IOM · European arrivals, p. 5',
      note: 'Annual total for the whole ' + routeFor.get(flow.route).name + ' route to ' + destination.label + '.',
    });
  }
  function amount(record) {
    return (record.approximate ? '≈' : '') + number.format(record.value);
  }
  function measure(record) {
    return record.unit + (record.period ? ' · ' + record.period : '');
  }
  const regionFor = new Map(regions.map(region => [region.id, region]));
  const controls = get('regions');
  const routeList = get('route-list');
  const frame = get('map').parentElement;
  const routePanel = get('route-panel');
  const routeToggle = get('routes-toggle');
  const fullscreen = get('fullscreen-toggle');
  const detail = {
    title: get('detail-title'),
    summary: get('detail-summary'),
    via: get('detail-via'),
    period: get('detail-period'),
    source: get('detail-source'),
    clear: get('clear-selection'),
  };

  get('arrivals-source').href = arrivals.source;

  const worldBounds = L.latLngBounds([[-60, -180], [84, 180]]);
  const map = L.map('map', {
    crs: L.CRS.EPSG4326,
    minZoom: -2,
    maxZoom: 6,
    zoomSnap: 0.1,
    zoomDelta: 0.5,
    scrollWheelZoom: false,
    attributionControl: false,
    trackResize: false,
  });

  map.createPane('geography').style.zIndex = '350';
  map.createPane('flow-band').style.zIndex = '400';
  map.getPane('flow-band').style.pointerEvents = 'none';
  map.createPane('route-hit').style.zIndex = '410';
  map.createPane('route-line').style.zIndex = '420';
  map.getPane('route-line').style.pointerEvents = 'none';
  map.createPane('route-arrow').style.zIndex = '430';
  map.getPane('route-arrow').style.pointerEvents = 'none';

  let selected = null;
  let activeRegion = 'world';
  let framedBounds = null;
  let fitting = false;
  let drawer = null;

  function labelItems() {
    const overview = !selected && activeRegion === 'world' && map.getZoom() < 2.4;
    const compact = overview && map.getSize().x < 700 && map.getSize().y > map.getSize().x * 0.4 + 215;
    const items = [];
    if (overview) items.push({
      id: 'europe-total', place: 'European arrival routes', color: '#294c61', anchor: [37,12],
      rows: [[number.format(totalArrivals), 'arrivals · 4 routes']], more: 'med',
    });
    if (compact) {
      const europe = items[0];
      europe.place = 'Europe';
      europe.corner = 'ne';
      europe.rows.push([amount(observationFor.get('western-balkans')), 'transits in Bosnia and Herzegovina']);
    }
    for (const region of regions) {
      if (compact && region.id === 'med') continue;
      if (activeRegion !== 'world' && activeRegion !== region.id) continue;
      const records = routes.filter(route => route.region === region.id &&
        (!selected || route.id === selected) && !(overview && flowFor.has(route.id)))
        .map(route => observationFor.get(route.id));
      if (compact && records.length === 2) {
        const titles = {americas: 'Darién & Caribbean', africa: 'Yemen & Ethiopia'};
        items.push({id: region.id, place: titles[region.id], color: region.color, anchor: records[0].anchor,
          corner: region.id === 'americas' ? 'nw' : 'sw',
          rows: records.map(record => {
            const unit = region.id === 'africa' ? record.unit + ' · ' + record.place : measure(record);
            return [amount(record), unit];
          }), more: region.id});
      } else {
        for (const record of records) items.push({
          id: record.route, place: record.place, anchor: record.anchor, corner: compact ? 'se' : null,
          color: flowFor.get(record.route)?.color || region.color, rows: [[amount(record),measure(record)]],
        });
      }
    }
    return items;
  }

  const redrawCounts = createCountLabels(map, get('count-labels'), labelItems, item => {
    if (item.more) {
      showDrawer(null);
      selectRegion(item.more);
      regionButtons.get(item.more).focus({preventScroll: true});
    } else {
      showDrawer(routePanel);
      selectRoute(routeFor.get(item.id));
      get('detail-title').focus({preventScroll: true});
    }
  });

  function fit(bounds, maxZoom) {
    framedBounds = {bounds, maxZoom};
    fitting = true;
    const mobile = matchMedia('(max-width: 800px)').matches;
    const padding = drawer ? [mobile ? 24 : drawer.offsetWidth + 24, mobile ? drawer.offsetHeight + 18 : 24] : [24, 24];
    map.fitBounds(bounds, {paddingTopLeft: [24, 24], paddingBottomRight: padding, maxZoom, animate: false});
    fitting = false;
  }

  function showDrawer(next) {
    drawer = next;
    redrawCounts();
    routePanel.hidden = drawer !== routePanel;
    routeToggle.setAttribute('aria-expanded', String(drawer === routePanel));
  }

  routeToggle.addEventListener('click', () => {
    showDrawer(drawer === routePanel ? null : routePanel);
    if (framedBounds) fit(framedBounds.bounds, framedBounds.maxZoom);
  });

  if (document.fullscreenEnabled) {
    fullscreen.hidden = false;
    fullscreen.addEventListener('click', async () => {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await document.documentElement.requestFullscreen();
      } catch {
        fullscreen.hidden = true;
      }
    });
    document.addEventListener('fullscreenchange', () => {
      fullscreen.textContent = document.fullscreenElement ? 'Exit full screen' : 'Full screen';
    });
  }

  fit(worldBounds, 2);

  const graticule = {color: '#aac4cb', weight: 1, opacity: 0.35, interactive: false, pane: 'geography'};
  for (let lat = -60; lat <= 80; lat += 20) {
    L.polyline([[lat, -180], [lat, 180]], graticule).addTo(map);
  }
  for (let lon = -180; lon <= 180; lon += 30) {
    L.polyline([[-60, lon], [84, lon]], graticule).addTo(map);
  }

  L.geoJSON(JSON.parse(get('basemap').textContent), {
    style: {color: '#acbcb9', weight: 0.7, fillColor: '#f9f6eb', fillOpacity: 1, interactive: false, pane: 'geography'},
  }).addTo(map);

  const overviewNames = [
    ['North America', 51, -106], ['South America', -22, -60],
    ['Europe', 53, 17], ['Africa', 2, 17], ['Asia', 52, 95], ['Oceania', -24, 139],
    ['Pacific Ocean', 9, -133, 'water'], ['Atlantic Ocean', 8, -40, 'water'], ['Indian Ocean', -19, 80, 'water'],
  ];
  const regionalNames = [
    ['United States', 33, -104], ['Mexico', 22.5, -104], ['Honduras', 15.3, -86.3],
    ['Nicaragua', 13.7, -84.8], ['Costa Rica', 9.5, -85.4], ['Panama', 8.2, -80.2],
    ['Colombia', 5.4, -74.2], ['Darién', 7.9, -77.8], ['Guna Yala', 9.75, -78.07],
    ['Caribbean Sea', 15.9, -77, 'water'],
    ['Canary Islands', 29.7, -16.2], ['Morocco', 31.8, -7], ['Mauritania', 19, -10],
    ['Senegal', 14.9, -13.7], ['Guinea-Bissau', 11.8, -14.95], ['Guinea', 9.65, -11.1],
    ['Spain', 40.5, -3.7], ['Algeria', 32.4, 2.1], ['Tunisia', 34.1, 9.15],
    ['Italy', 43.1, 12.6], ['Malta', 35.6, 15.3], ['Libya', 29.2, 18.6],
    ['Greece', 39, 22.6], ['Crete', 34.65, 25.75], ['Türkiye', 39, 32.3],
    ['Bulgaria', 42.7, 25.35], ['Hungary', 47.2, 19.2], ['Croatia', 45.2, 15.1],
    ['Bosnia and Herz.', 44.1, 16.6], ['Serbia', 43.8, 21.85], ['Montenegro', 43, 18.7],
    ['Albania', 41, 19.15], ['North Macedonia', 41.7, 22.9],
    ['Mediterranean Sea', 34.8, 18.6, 'water'],
    ['Ethiopia', 8.8, 41.1], ['Djibouti', 12.2, 42.65], ['Somalia', 4.4, 46.05], ['Yemen', 15.2, 46.8],
    ['Gulf of Aden', 12.4, 46.7, 'water'], ['Kenya', 0.7, 38.45], ['Tanzania', -6.2, 35.2],
    ['Malawi', -13.4, 34.9], ['Mozambique', -16.4, 36.7], ['Zimbabwe', -18.4, 29.4],
    ['South Africa', -29.6, 25.4], ['Bangladesh', 23.6, 90.2], ['Myanmar', 20.5, 96],
    ['Andaman Sea', 11, 97.1, 'water'], ['Rakhine', 19.1, 94.3], ['Thailand', 13.9, 101.15], ['Malaysia', 4.3, 102.35], ['Indonesia', 2.9, 97.1],
    ['Bay of Bengal', 15.1, 88.4, 'water'],
  ];
  const labels = L.layerGroup().addTo(map);

  function refreshLabels() {
    labels.clearLayers();
    const zoom = map.getZoom();
    const showRegionalNames = zoom >= 2.8 || activeRegion !== 'world';
    const entries = showRegionalNames ? regionalNames : overviewNames;
    const used = [];
    for (const [name, lat, lon, kind] of entries) {
      const location = L.latLng(lat, lon);
      const point = map.latLngToContainerPoint(location);
      const halfWidth = name.length * 3.4 + 7;
      const box = L.bounds([point.x - halfWidth, point.y - 10], [point.x + halfWidth, point.y + 10]);
      if (!map.getSize().x || !L.bounds([0, 0], map.getSize()).overlaps(box) ||
          used.some(other => other.intersects(box))) continue;
      used.push(box);
      L.marker(location, {
        icon: L.divIcon({className: 'map-label ' + (kind || (showRegionalNames ? '' : 'continent')), html: name}),
        interactive: false,
        keyboard: false,
        alt: '',
      }).addTo(labels);
    }
  }

  const routeLayers = new Map();
  const arrowLayer = L.layerGroup().addTo(map);

  for (const route of routes) {
    const flow = flowFor.get(route.id);
    const color = flow?.color || regionFor.get(route.region).color;
    const weight = flow ? flow.arrivals / maximumArrivals * 21 : 0;
    const band = flow ? L.polyline(flow.points, {
      pane: 'flow-band', color, opacity: 0.43, weight, interactive: false,
    }).addTo(map) : null;
    const bounds = L.latLngBounds([]);
    const segments = route.segments.map(segment => {
      const points = segment.points.map(point => L.latLng(point));
      points.forEach(point => bounds.extend(point));
      const dashArray = segment.mode === 'sea' ? '5 5' : null;
      L.polyline(points, {
        pane: 'route-hit', color, opacity: 0, weight: 18, bubblingMouseEvents: false,
      }).addTo(map).on('click', () => {
        showDrawer(routePanel);
        selectRoute(route);
      });
      const underlay = L.polyline(points, {
        pane: 'route-line', color: '#fff', opacity: flow ? 0.25 : 0.85, weight: 5.5, interactive: false, dashArray,
      }).addTo(map);
      const line = L.polyline(points, {
        pane: 'route-line', color, weight: 2.7, interactive: false, dashArray,
      }).addTo(map);
      return {points, line, underlay};
    });
    routeLayers.set(route.id, {segments, bounds, color, band});
  }

  function refreshArrows() {
    arrowLayer.clearLayers();
    for (const [id, {segments, color}] of routeLayers) {
      if (selected && selected !== id) continue;
      for (const {points} of segments) {
        const pixels = points.map(point => map.latLngToLayerPoint(point));
        const lengths = pixels.slice(1).map((point, index) => point.distanceTo(pixels[index]));
        const total = lengths.reduce((sum, length) => sum + length, 0);
        if (total < 11) continue;

        const positions = total > 170 ? [0.27, 0.56, 0.83] : [0.65];
        for (const fraction of positions) {
          let remaining = total * fraction;
          for (const [index, length] of lengths.entries()) {
            if (remaining > length || length === 0) {
              remaining -= length;
              continue;
            }
            const from = pixels[index];
            const vector = pixels[index + 1].subtract(from);
            const point = from.add(vector.multiplyBy(remaining / length));
            const angle = Math.atan2(vector.y, vector.x) * 180 / Math.PI;
            const size = selected ? 12 : 9;
            const marker = L.marker(map.layerPointToLatLng(point), {
              pane: 'route-arrow', interactive: false, keyboard: false,
              icon: L.divIcon({className: 'route-arrow', iconSize: [size, size], iconAnchor: [size / 2, size / 2]}),
            }).addTo(arrowLayer);
            marker.getElement().style.setProperty('--route-color', color);
            marker.getElement().style.setProperty('--angle', angle + 'deg');
            break;
          }
        }
      }
    }
  }

  const routeButtons = new Map();
  const regionButtons = new Map([['world', controls.querySelector('button')]]);

  regionButtons.get('world').addEventListener('click', () => {
    showDrawer(null);
    selectRegion('world');
  });
  for (const region of regions) {
    const regionButton = document.createElement('button');
    regionButton.type = 'button';
    regionButton.textContent = region.name;
    regionButton.dataset.region = region.id;
    regionButton.setAttribute('aria-pressed', 'false');
    regionButton.addEventListener('click', () => selectRegion(region.id));
    regionButtons.set(region.id, regionButton);
    controls.append(regionButton);

    const group = document.createElement('section');
    group.className = 'route-group';
    const heading = document.createElement('h3');
    heading.textContent = region.name;
    const list = document.createElement('ul');
    group.append(heading, list);
    for (const route of routes.filter(route => route.region === region.id)) {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'route-link';
      button.dataset.route = route.id;
      button.dataset.mode = route.segments.every(segment => segment.mode === 'sea') ? 'sea' : 'land';
      const caption = document.createElement('span');
      caption.textContent = route.name;
      const count = document.createElement('small');
      const record = observationFor.get(route.id);
      count.textContent = amount(record) + ' ' + measure(record) + ' · ' + record.place;
      caption.append(count);
      button.append(caption);
      button.style.setProperty('--route-color', routeLayers.get(route.id).color);
      button.setAttribute('aria-pressed', 'false');
      button.addEventListener('click', () => selectRoute(route));
      item.append(button);
      list.append(item);
      routeButtons.set(route.id, button);
    }
    routeList.append(group);
  }

  function updateView(route) {
    for (const [id, button] of regionButtons) button.setAttribute('aria-pressed', String(id === activeRegion));
    for (const [id, button] of routeButtons) button.setAttribute('aria-pressed', String(id === selected));
    for (const [id, {segments, band}] of routeLayers) {
      band?.setStyle({opacity: selected ? (id === selected ? 0.62 : 0.16) : 0.43});
      for (const {line, underlay} of segments) {
        const active = id === selected;
        line.setStyle({opacity: selected && !active ? 0.27 : 1, weight: active ? 4 : 2.7});
        underlay.setStyle({opacity: selected && !active ? 0 : band ? 0.25 : 0.85, weight: active ? 7 : 5.5});
        if (active) {
          underlay.bringToFront();
          line.bringToFront();
        }
      }
    }
    detail.title.textContent = route?.name || 'Explore the routes';
    const record = route && observationFor.get(route.id);
    detail.summary.textContent = route?.summary || 'Select a route to zoom in, see the areas it passes through and read the reporting behind it.';
    get('detail-count').hidden = !record;
    if (record) {
      get('detail-number').textContent = amount(record) + ' ' + record.unit;
      get('detail-measure').textContent = record.place + ' · ' + (record.period || arrivals.period);
      get('detail-note').textContent = record.note;
      get('count-source').href = record.source;
      get('count-source').textContent = 'Count source · ' + record.publisher;
    }
    detail.via.textContent = route?.via || '';
    detail.period.textContent = route ? 'Reporting period · ' + route.period : '';
    detail.source.textContent = route?.source.title || '';
    if (route) detail.source.href = route.source.url;
    else detail.source.removeAttribute('href');
    for (const field of [detail.via, detail.period, detail.source, detail.clear]) field.hidden = !route;
    redrawCounts();
    refreshLabels();
    refreshArrows();
  }

  function selectRoute(route) {
    selected = route.id;
    activeRegion = route.region;
    updateView(route);
    routePanel.scrollTop = 0;
    fit(routeLayers.get(route.id).bounds, 5.8);
  }

  function selectRegion(id) {
    activeRegion = id;
    selected = null;
    fit(id === 'world' ? worldBounds : L.latLngBounds(regionFor.get(id).bounds), 4.6);
    updateView(null);
  }

  detail.clear.addEventListener('click', () => {
    const button = regionButtons.get(activeRegion);
    selectRegion(activeRegion);
    button.focus();
  });

  map.on('moveend', () => {
    if (!fitting) framedBounds = null;
    refreshLabels();
  });
  map.on('zoomend', refreshArrows);
  new ResizeObserver(() => {
    const view = framedBounds;
    map.invalidateSize({pan: false});
    if (view) fit(view.bounds, view.maxZoom);
    refreshLabels();
  }).observe(frame);

  refreshLabels();
  refreshArrows();
})();
