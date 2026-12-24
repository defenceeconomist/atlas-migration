(() => {
  const get = id => document.getElementById(id);
  const {year, countries, pairs} = JSON.parse(get('country-flow-data').textContent);
  const countryIndex = new Map();
  const definition = get('flow-definition');
  const countryField = get('flow-country');
  const direction = get('flow-direction');
  const limit = get('flow-limit');
  const panel = get('flow-filter-panel');
  const originField = get('flow-origin');
  const destinationField = get('flow-destination');
  const minimumField = get('flow-minimum');
  const ranking = get('flow-ranking');
  const rankPrev = get('flow-rank-prev');
  const rankNext = get('flow-rank-next');
  const status = get('flow-status');
  const listToggle = get('flow-list-toggle');
  const number = new Intl.NumberFormat('en-GB', {maximumFractionDigits: 0});
  const thresholdNumber = new Intl.NumberFormat('en-GB', {maximumSignificantDigits: 16});
  const collator = new Intl.Collator('en-GB');
  const PAGE_SIZE = 50;
  const dataView = get('data-view');
  const sortButtons = [...dataView.querySelectorAll('[data-flow-sort]')];
  const previousPage = get('flow-page-prev');
  const nextPage = get('flow-page-next');
  let minimum = 0;
  let dataRows = [];
  let page = 0;
  let rankPage = 0;
  let rankedRows = [];
  let rankedActive = null;
  let sortBy = 'moves';
  let ascending = false;

  for (const [i, [code, name]] of countries.entries()) {
    const label = name + ' (' + code + ')';
    const option = document.createElement('option');
    option.value = label;
    get('flow-countries').append(option);
    for (const key of [label, name, code]) countryIndex.set(key.toLowerCase(), i);
  }

  countryIndex.set('uk', countryIndex.get('gbr'));

  const world = L.latLngBounds([[-59, -178], [81, 178]]);
  const map = L.map('country-map', {
    crs: L.CRS.EPSG4326, minZoom: -2, maxZoom: 6, zoomSnap: 0.1, zoomDelta: 0.5,
    scrollWheelZoom: false, attributionControl: false, trackResize: false,
    maxBounds: [[-100, -540], [100, 540]],
  });
  map.createPane('flow-geography').style.zIndex = '350';
  const basemap = JSON.parse(get('basemap').textContent);
  const renderer = L.canvas({pane: 'flow-geography'});
  for (const shift of [-360, 0, 360]) {
    L.geoJSON(basemap, {
      renderer,
      coordsToLatLng: ([lng, lat]) => L.latLng(lat, lng + shift),
      style: {color: '#a9bec1', weight: 0.65, fillColor: '#f7f4ea', fillOpacity: 1, interactive: false},
    }).addTo(map);
  }
  const markers = L.layerGroup().addTo(map);
  const name = index => countries[index][1];
  const count = value => value == null ? 'Estimate unavailable' : value > 0 && value < 1 ? '<1' : number.format(value);
  const point = index => countries[index][2] == null ? null : countries[index].slice(2);
  const key = (origin, destination) => origin + ':' + destination;
  const lookup = new Map(pairs.map(row => [key(row[0], row[1]), row]));
  const rad = Math.PI / 180;
  let selected = null;
  let fitted = world;
  let fitting = false;

  function fit(bounds) {
    fitted = bounds;
    if (get('flow-view').hidden) return;
    fitting = true;
    const open = listToggle.getAttribute('aria-expanded') === 'true';
    const narrow = matchMedia('(max-width: 720px)').matches;
    const panel = listToggle.closest('aside');
    const right = open && !narrow ? panel.offsetWidth + 24 : 28;
    const bottom = open && narrow ? panel.offsetHeight + 18 : 28;
    map.fitBounds(bounds, {paddingTopLeft: [28, 28], paddingBottomRight: [right, bottom], maxZoom: 5, animate: false});
    fitting = false;
  }

  function vector([lat, lon]) {
    return [Math.cos(lat * rad) * Math.cos(lon * rad), Math.cos(lat * rad) * Math.sin(lon * rad), Math.sin(lat * rad)];
  }

  // Spherical interpolation and longitude unwrapping give one continuous arc.
  // Opposite directions bend to opposite sides of the shared great circle.
  function arc(from, to, reciprocal, steps = 64) {
    const start = vector(from);
    const end = vector(to);
    const angle = Math.acos(Math.max(-1, Math.min(1, start.reduce((sum, v, i) => sum + v * end[i], 0))));
    const normal = [
      start[1] * end[2] - start[2] * end[1],
      start[2] * end[0] - start[0] * end[2],
      start[0] * end[1] - start[1] * end[0],
    ];
    const sine = Math.sin(angle);
    const turn = reciprocal ? Math.min(0.028, angle * 0.20) : 0;
    let longitude = from[1];
    return Array.from({length: steps + 1}, (_, step) => {
      const t = step / steps;
      if (Math.abs(sine) < 1e-8) {
        const delta = ((to[1] - from[1] + 540) % 360) - 180;
        return [from[0] + (to[0] - from[0]) * t, from[1] + delta * t];
      }
      const a = Math.sin((1 - t) * angle) / sine;
      const b = Math.sin(t * angle) / sine;
      const offset = turn * Math.sin(t * Math.PI) / sine;
      const [x, y, z] = start.map((v, i) => a * v + b * end[i] + offset * normal[i]);
      const next = Math.atan2(y, x) / rad;
      longitude = next + 360 * Math.round((longitude - next) / 360);
      return [Math.atan2(z, Math.hypot(x, y)) / rad, longitude];
    });
  }

  function readCountry(field) {
    return countryIndex.get(field.value.trim().toLowerCase());
  }

  function readFilters() {
    const country = readCountry(countryField);
    const origin = readCountry(originField);
    const destination = readCountry(destinationField);
    const column = Number(definition.value);
    const invalid = [countryField, originField, destinationField].some(field => field.value.trim() && readCountry(field) === undefined);
    const exact = origin !== undefined && destination !== undefined;
    const same = exact && origin === destination;
    return {country, origin, destination, column, invalid, exact, same};
  }

  function meetsMinimum(row, column) {
    return row[column] > 0 && row[column] >= minimum;
  }

  function matchingFlows({country, origin, destination, column, invalid, same}) {
    return invalid || same ? [] : pairs.filter(row =>
      (country === undefined || direction.value !== 'in' || row[1] === country) &&
      (country === undefined || direction.value !== 'out' || row[0] === country) &&
      (country === undefined || row[0] === country || row[1] === country) &&
      (origin === undefined || row[0] === origin) && (destination === undefined || row[1] === destination) &&
      meetsMinimum(row, column));
  }

  function renderData() {
    const {column, invalid, same} = readFilters();
    const start = page * PAGE_SIZE;
    const rows = dataRows.slice(start, start + PAGE_SIZE);
    const threshold = minimum > 0 ? ' · At least ' + thresholdNumber.format(minimum) + ' estimated moves' : '';
    const summary = invalid ? 'Choose a country from the suggestions.' :
      same ? 'Choose two different countries or territories.' :
      !rows.length ? 'No flows match these filters.' :
      'Showing ' + number.format(start + 1) + '–' + number.format(start + rows.length) + ' of ' + number.format(dataRows.length) + ' flows';
    const {country,origin,destination} = readFilters();
    const scope = country !== undefined ? name(country) + ' · ' + direction.selectedOptions[0].textContent :
      (origin !== undefined || destination !== undefined) ? (origin === undefined ? 'Anywhere' : name(origin)) + ' → ' + (destination === undefined ? 'Anywhere' : name(destination)) : 'All countries';
    get('flow-data-status').textContent = scope + ' · ' + year + ' · ' + definition.selectedOptions[0].textContent + threshold + ' · ' + summary;

    get('flow-data-rows').replaceChildren(...rows.map(row => {
      const tr = document.createElement('tr');
      for (const text of [name(row[0]), name(row[1]), count(row[column])]) tr.insertCell().textContent = text;
      const button = document.createElement('button');
      button.textContent = 'View';
      button.setAttribute('aria-label', 'View ' + name(row[0]) + ' to ' + name(row[1]) + ' on map');
      button.addEventListener('click', () => {
        activateTab(get('show-flows'));
        map.invalidateSize({pan: false});
        choose(row);
        listToggle.focus({preventScroll:true});
      });
      tr.insertCell().append(button);
      return tr;
    }));
    previousPage.parentElement.hidden = dataRows.length <= PAGE_SIZE;
    previousPage.disabled = page === 0;
    nextPage.disabled = start + rows.length >= dataRows.length;
    dataView.scrollTop = 0;
  }

  function sortData() {
    const column = Number(definition.value);
    const comparePlace = (a, b, index) => collator.compare(name(a[index]), name(b[index]));
    const direction = ascending ? 1 : -1;
    dataRows.sort((a, b) => {
      const result = sortBy === 'moves' ? a[column] - b[column] : comparePlace(a, b, sortBy === 'origin' ? 0 : 1);
      return result * direction || comparePlace(a, b, 0) || comparePlace(a, b, 1);
    });
    for (const button of sortButtons) {
      const active = button.dataset.flowSort === sortBy;
      const heading = button.closest('th');
      if (active) heading.setAttribute('aria-sort', ascending ? 'ascending' : 'descending');
      else heading.removeAttribute('aria-sort');
      button.querySelector('span').textContent = active ? (ascending ? '↑' : '↓') : '↕';
    }
    page = 0;
    renderData();
  }

  function refresh() {
    const filters = readFilters();
    const {country, origin, destination, column, invalid, exact, same} = filters;
    const definitionName = definition.selectedOptions[0].textContent;
    const candidates = matchingFlows(filters).sort((a, b) => b[column] - a[column]);
    const pairInCountry = country === undefined || country === origin || country === destination;
    const match = exact && !same && pairInCountry ? lookup.get(key(origin, destination)) : null;
    const visible = candidates.filter(row => point(row[0]) && point(row[1]));
    const active = selected || (match && meetsMinimum(match, column) ? match : null);
    const mapped = visible.slice(0, Number(limit.value) || visible.length);
    if (active && visible.includes(active) && !mapped.includes(active)) {
      mapped[mapped.length - 1] = active;
    }
    direction.disabled = country === undefined;
    get('direction-key').hidden = country === undefined;
    for (const field of [countryField, originField, destinationField]) {
      field.setAttribute('aria-invalid', String(Boolean(field.value.trim()) && readCountry(field) === undefined));
    }
    if (rankPage * PAGE_SIZE >= candidates.length) rankPage = 0;

    status.textContent = invalid ? 'Choose a country from the suggestions.' :
      same ? 'Choose two different countries or territories.' :
      exact && !pairInCountry ? 'This pair does not include the selected country.' :
      exact && match?.[column] == null ? 'Estimate unavailable for this pair.' :
      exact && match[column] > 0 && !meetsMinimum(match, column) ? 'Selected flow is below the minimum.' :
      candidates.length === 0 && minimum > 0 ? 'No flows meet the minimum for this selection.' :
      candidates.length === 0 ? 'No positive estimates for this selection.' :
      exact ? 'Selected direction' :
      number.format(visible.length) + ' flows on the map';
    const summary = mapped.length
      ? count(mapped.length) + ' of ' + count(candidates.length) + ' flows mapped'
      : status.textContent;
    get('summary').textContent = summary + ' · ' + definitionName + (minimum ? ' · Min ' + thresholdNumber.format(minimum) : '');
    status.textContent = candidates.length ? 'All matching flows · ' + count(candidates.reduce((sum, row) => sum + row[column], 0)) + ' estimated moves' : status.textContent;
    listToggle.textContent = exact ? 'Route details' : 'Ranked flows (' + count(candidates.length) + ')';
    get('flow-reverse').disabled = !exact || same;
    get('flow-detail').hidden = !active;
    if (active) {
      const missingMarker = !point(active[0]) || !point(active[1]);
      get('flow-pair').textContent = name(active[0]) + ' → ' + name(active[1]);
      get('flow-value').textContent = count(active[column]) + (active[column] == null ? '' : ' estimated moves');
      get('flow-context').textContent = year + ' · ' + definitionName + (missingMarker ? ' · Map marker unavailable' : '');
    }

    rankedRows = candidates;
    rankedActive = active;
    renderRanking();
    updateMap(mapped, country, active, column);
    return active;
  }

  function renderRanking() {
    const {exact, column} = readFilters();
    const firstRank = rankPage * PAGE_SIZE;
    rankPrev.parentElement.hidden = exact || rankedRows.length <= PAGE_SIZE;
    rankPrev.disabled = rankPage === 0;
    rankNext.disabled = firstRank + PAGE_SIZE >= rankedRows.length;
    ranking.replaceChildren();
    if (!exact) {
      for (const row of rankedRows.slice(firstRank, firstRank + PAGE_SIZE)) {
        const item = document.createElement('li');
        const button = document.createElement('button');
        button.type = 'button';
        button.setAttribute('aria-pressed', String(row === rankedActive));
        const label = document.createElement('span');
        label.textContent = name(row[0]) + ' → ' + name(row[1]);
        const value = document.createElement('strong');
        value.textContent = count(row[column]);
        button.append(label, value);
        button.addEventListener('click', () => {
          choose(row);
          ranking.querySelector('[aria-pressed="true"]')?.focus({preventScroll: true});
        });
        item.append(button);
        ranking.append(item);
      }
    }

  }

  const routeCanvas = document.createElement('canvas');
  routeCanvas.className = 'country-flow-canvas leaflet-zoom-hide';
  routeCanvas.setAttribute('aria-hidden', 'true');
  map.createPane('country-routes').append(routeCanvas);
  map.createPane('country-nodes').style.zIndex = '430';
  const context = routeCanvas.getContext('2d');
  const routeTooltip = L.tooltip({offset: [10, 0], direction: 'right'});
  const worldWidth = map.project([0, 360], 0).x - map.project([0, 0], 0).x;
  const geometryCache = new Map();
  let drawnRoutes = [];
  let routes = [];
  let activeRoute = null;
  let projection = null;
  let hovered = null;
  let drawFrame;

  function routeLabel(row) {
    return name(row[0]) + ' → ' + name(row[1]) + ' · ' + count(row[Number(definition.value)]) + ' estimated moves';
  }

  function routeGeometry(row, dense) {
    const id = key(row[0], row[1]);
    const cached = geometryCache.get(id);
    if (cached?.dense === dense) return cached;
    const coordinates = arc(point(row[0]), point(row[1]), lookup.has(key(row[1], row[0])), dense ? 20 : 64);
    const points = coordinates.map(coordinate => map.project(coordinate, 0));
    const bounds = L.bounds(points);
    const geometry = {dense, points, bounds};
    geometryCache.set(id, geometry);
    return geometry;
  }

  function scheduleRouteDraw() {
    if (drawFrame !== undefined) return;
    drawFrame = requestAnimationFrame(() => {
      drawFrame = undefined;
      drawRoutes();
    });
  }

  function drawRoutes() {
    if (get('flow-view').hidden) return;
    const size = map.getSize();
    const pixelRatio = devicePixelRatio || 1;
    const topLeft = map.project(map.containerPointToLatLng([0, 0]), 0);
    const scale = map.getZoomScale(map.getZoom(), 0);
    projection = {topLeft, scale};
    L.DomUtil.setPosition(routeCanvas, map.containerPointToLayerPoint([0, 0]));
    routeCanvas.width = Math.round(size.x * pixelRatio);
    routeCanvas.height = Math.round(size.y * pixelRatio);
    routeCanvas.style.width = size.x + 'px';
    routeCanvas.style.height = size.y + 'px';
    context.scale(pixelRatio, pixelRatio);
    context.lineJoin = 'round';
    context.lineCap = 'round';
    drawnRoutes = [];
    const dense = routes.length > 2000;
    const view = L.bounds(topLeft, topLeft.add(size.divideBy(scale))).pad(0.01);
    for (const route of routes) {
      const {row, weight, geometry: {points, bounds}} = route;
      if (bounds.max.y < view.min.y || bounds.min.y > view.max.y) continue;
      const firstCopy = Math.ceil((view.min.x - bounds.max.x) / worldWidth);
      const lastCopy = Math.floor((view.max.x - bounds.min.x) / worldWidth);
      for (let copy = firstCopy; copy <= lastCopy; copy++) {
        const shift = copy * worldWidth;
        const shiftX = shift - topLeft.x;
        const active = row === activeRoute;
        const color = active ? '#4f2582' : route.color;
        context.strokeStyle = color;
        context.fillStyle = color;
        context.lineWidth = active ? weight + 1 : weight;
        context.globalAlpha = active ? 0.95 : dense ? 0.045 + 0.35 * (weight - 1) / 5 : activeRoute ? 0.23 : 0.82;
        context.beginPath();
        context.moveTo((points[0].x + shiftX) * scale, (points[0].y - topLeft.y) * scale);
        for (let i = 1; i < points.length; i++) {
          context.lineTo((points[i].x + shiftX) * scale, (points[i].y - topLeft.y) * scale);
        }
        context.stroke();
        const index = Math.round((points.length - 1) * 0.73);
        const tip = points[index];
        const angle = Math.atan2(points[index + 1].y - points[index - 1].y, points[index + 1].x - points[index - 1].x);
        const x = (tip.x + shiftX) * scale;
        const y = (tip.y - topLeft.y) * scale;
        const length = 4 + weight * 0.65;
        context.beginPath();
        context.moveTo(x, y);
        context.lineTo(x - length * Math.cos(angle - 0.48), y - length * Math.sin(angle - 0.48));
        context.lineTo(x - length * Math.cos(angle + 0.48), y - length * Math.sin(angle + 0.48));
        context.closePath();
        context.fill();
        drawnRoutes.push({route, shift});
      }
    }
  }

  function routeAt(cursor) {
    if (!projection) return null;
    const {topLeft, scale} = projection;
    const worldPoint = cursor.divideBy(scale).add(topLeft);
    for (let i = drawnRoutes.length - 1; i >= 0; i--) {
      const {route: {row, weight, geometry: {points, bounds}}, shift} = drawnRoutes[i];
      const margin = (weight / 2 + 3) / scale;
      const x = worldPoint.x - shift;
      const {y} = worldPoint;
      if (x < bounds.min.x - margin || x > bounds.max.x + margin ||
          y < bounds.min.y - margin || y > bounds.max.y + margin) continue;
      const point = L.point(x, y);
      for (let j = 1; j < points.length; j++) {
        if (L.LineUtil.pointToSegmentDistance(point, points[j - 1], points[j]) <= margin) return row;
      }
    }
    return null;
  }

  function clearFlowHover() {
    hovered = null;
    map.closeTooltip(routeTooltip);
    map.getContainer().style.cursor = '';
  }

  map.on('mousemove', event => {
    if (event.originalEvent.target.closest('.country-node')) return clearFlowHover();
    const row = routeAt(event.containerPoint);
    if (!row) return clearFlowHover();
    if (hovered !== row) {
      const label = document.createElement('span');
      label.textContent = routeLabel(row);
      routeTooltip.setContent(label);
      hovered = row;
    }
    routeTooltip.setLatLng(event.latlng).openOn(map);
    map.getContainer().style.cursor = 'pointer';
  });
  map.on('click', event => {
    const row = routeAt(event.containerPoint);
    if (row) choose(row);
  });
  map.on('mouseout movestart', clearFlowHover);
  map.on('moveend resize', scheduleRouteDraw);

  function updateMap(visible, country, active, column) {
    clearFlowHover();
    activeRoute = active;
    const maximum = visible.length ? Math.max(1, ...visible.map(row => row[column])) : 1;
    routes = visible.toReversed().map(row => ({
      row, color: row[0] === country ? '#af4820' : '#086c77', weight: 1 + 5 * Math.sqrt(row[column] / maximum),
      geometry: routeGeometry(row, visible.length > 2000),
    }));
    if (active) {
      const index = routes.findIndex(route => route.row === active);
      if (index >= 0) routes.push(...routes.splice(index, 1));
    }
    scheduleRouteDraw();

    markers.clearLayers();
    const totals = new Map(countries.map((_, index) => [index, {incoming: 0, outgoing: 0}]));
    for (const row of visible) {
      totals.get(row[0]).outgoing += row[column];
      totals.get(row[1]).incoming += row[column];
    }
    for (const [index, {incoming, outgoing}] of totals) {
      const coordinates = point(index);
      if (!coordinates || (index !== country && !incoming && !outgoing)) continue;
      const [lat, lon] = coordinates;
      const label = name(index) + ' · ' + count(incoming) + ' arriving · ' + count(outgoing) + ' departing in these flows';
      for (const shift of [-360, 0, 360]) {
        const marker = L.circleMarker([lat, lon + shift], {
          pane: 'country-nodes', radius: index === country ? 6 : 4, color: '#fff', weight: 1,
          fillColor: index === country ? '#983d25' : '#166872', fillOpacity: 1,
          bubblingMouseEvents: false, className: 'country-node',
        }).addTo(markers);
        const tooltip = document.createElement('span');
        tooltip.textContent = label;
        marker.bindTooltip(tooltip, {direction: 'top', className: 'country-endpoint'})
          .on('mouseover', clearFlowHover)
          .on('click', () => chooseCountry(index));
        const element = marker.getElement();
        if (shift === 0) {
          element.setAttribute('tabindex', '0');
          element.setAttribute('role', 'button');
          element.setAttribute('aria-label', label);
          element.dataset.country = countries[index][0];
          element.addEventListener('keydown', event => {
            if (event.key !== 'Enter' && event.key !== ' ') return;
            event.preventDefault();
            chooseCountry(index);
            markers.getLayers().find(node => node.getElement().dataset.country === countries[index][0])
              ?.getElement().focus({preventScroll: true});
          });
        }
      }
    }
  }

  function choose(row) {
    selected = row;
    listToggle.closest('aside').scrollTop = 0;
    listToggle.setAttribute('aria-expanded', 'true');
    refresh();
    focusPair(row);
  }

  function chooseCountry(index) {
    countryField.value = name(index) + ' (' + countries[index][0] + ')';
    originField.value = '';
    destinationField.value = '';
    applyFilters();
  }

  function focusPair(row) {
    const a = point(row[0]);
    const b = point(row[1]);
    if (a && b) fit(L.latLngBounds(arc(a, b, false)).pad(0.04));
    else if (a || b) fit(L.latLngBounds(a || b, a || b).pad(0.04));
  }

  function applyFilters({keepView = false} = {}) {
    if (!minimumField.reportValidity()) return;
    minimum = minimumField.valueAsNumber || 0;
    if (!keepView || (selected && !meetsMinimum(selected, Number(definition.value)))) selected = null;
    if (!keepView) rankPage = 0;
    const active = refresh();
    if (!dataView.hidden) {
      dataRows = matchingFlows(readFilters());
      sortData();
    }
    if (keepView) return;
    const endpoint = [readCountry(originField), readCountry(destinationField)].find(i => i !== undefined);
    if (originField.value || destinationField.value || readFilters().invalid) {
      listToggle.setAttribute('aria-expanded', 'true');
    }
    if (active) {
      focusPair(active);
    } else if (endpoint !== undefined && point(endpoint)) {
      const [lat, lon] = point(endpoint);
      fit(L.latLngBounds([[lat - 36, lon - 72], [lat + 36, lon + 72]]));
    } else fit(world);
  }

  for (const field of [countryField, originField, destinationField]) {
    function commit() {
      if (field.value.trim()) {
        if (field === countryField) {
          originField.value = destinationField.value = '';
        } else {
          countryField.value = '';
          direction.value = 'both';
        }
      }
      if (!countryField.value.trim()) direction.value = 'both';
      applyFilters();
    }
    field.addEventListener('input', () => {
      if (!field.value || readCountry(field) !== undefined) commit();
    });
    field.addEventListener('change', commit);
    field.addEventListener('focus', () => field.select());
  }
  countryField.addEventListener('keydown', event => {
    if (event.key === 'Enter') {
      event.preventDefault();
      countryField.blur();
      applyFilters();
    }
  });
  get('flow-filters').addEventListener('submit', event => {
    event.preventDefault();
    applyFilters();
    if (!readFilters().invalid && !readFilters().same) panel.open = false;
  });
  direction.addEventListener('change', applyFilters);
  limit.addEventListener('change', applyFilters);
  get('overview').addEventListener('click', () => {
    selected = null;
    listToggle.setAttribute('aria-expanded', 'false');
    refresh();
    fit(world);
  });
  get('all-data').addEventListener('click', () => {
    countryField.value = originField.value = destinationField.value = '';
    direction.value = 'both';
    applyFilters();
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    if (panel.open) {
      panel.open = false;
      panel.querySelector('summary').focus();
    } else if (!get('flow-view').hidden) {
      get('overview').click();
    }
  });
  document.addEventListener('click', event => {
    if (!panel.contains(event.target)) panel.open = false;
  });
  definition.addEventListener('change', applyFilters);
  minimumField.addEventListener('change', () => applyFilters({keepView: true}));
  get('flow-reverse').addEventListener('click', () => {
    [originField.value, destinationField.value] = [destinationField.value, originField.value];
    applyFilters();
  });
  get('flow-reset').addEventListener('click', () => {
    get('flow-filters').reset();
    panel.open = false;
    listToggle.setAttribute('aria-expanded', 'false');
    applyFilters();
  });
  for (const [button, direction] of [[rankPrev, -1], [rankNext, 1]]) {
    button.addEventListener('click', () => {
      rankPage += direction;
      renderRanking();
      ranking.querySelector('button')?.focus({preventScroll: true});
      listToggle.closest('aside').scrollTop = 0;
    });
  }
  listToggle.addEventListener('click', () => {
    listToggle.setAttribute('aria-expanded', String(listToggle.getAttribute('aria-expanded') !== 'true'));
    if (fitted) fit(fitted);
  });
  map.on('moveend', () => {
    if (!fitting) fitted = null;
  });
  new ResizeObserver(() => {
    if (get('flow-view').hidden) return;
    const bounds = fitted;
    map.invalidateSize({pan: false});
    if (bounds) fit(bounds);
  }).observe(get('country-map'));

  for (const button of sortButtons) {
    button.addEventListener('click', () => {
      const column = button.dataset.flowSort;
      ascending = sortBy === column ? !ascending : column !== 'moves';
      sortBy = column;
      sortData();
    });
  }
  for (const [button, direction] of [[previousPage, -1], [nextPage, 1]]) {
    button.addEventListener('click', () => {
      page += direction;
      renderData();
      dataView.focus({preventScroll: true});
    });
  }

  const tabs = [...document.querySelectorAll('[role="tab"]')];

  function activateTab(tab) {
    clearFlowHover();
    for (const control of tabs) {
      const active = control === tab;
      get(control.getAttribute('aria-controls')).hidden = !active;
      control.setAttribute('aria-selected', String(active));
      control.tabIndex = active ? 0 : -1;
    }
    const filters = get('flow-filter-panel');
    filters.open = false;
    filters.hidden = tab.id === 'show-paths';
    if (tab.id === 'show-data') {
      dataRows = matchingFlows(readFilters());
      sortData();
    } else if (tab.id === 'show-flows') {
      map.invalidateSize({pan:false});
      if (fitted) fit(fitted);
      scheduleRouteDraw();
    }
  }

  for (const [index, tab] of tabs.entries()) {
    tab.addEventListener('click', () => activateTab(tab));
    tab.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const step = event.key === 'ArrowLeft' ? -1 : 1;
      const next = event.key === 'Home' ? tabs[0] : event.key === 'End' ? tabs.at(-1)
        : tabs[(index + step + tabs.length) % tabs.length];
      activateTab(next);
      next.focus();
    });
  }
  if (matchMedia('(max-width:720px) and (min-height:690px)').matches) {
    listToggle.setAttribute('aria-expanded','true');
  }
  fit(world);
  refresh();
  fit(world);
})();
