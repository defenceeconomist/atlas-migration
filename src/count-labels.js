// Count cards share screen space with the map controls and evidence drawer.
// Leaders keep each displaced card attached to its geographic observation.
function createCountLabels(map, container, getItems, activate) {
  const svg = container.querySelector('svg');
  const cards = new Map();
  const svgNS = 'http://www.w3.org/2000/svg';
  let pending = 0;

  function makeCard(item) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'count-card';
    button.dataset.count = item.id;
    button.style.setProperty('--count-color', item.color);
    const title = document.createElement('span');
    title.className = 'count-place';
    title.textContent = item.place;
    button.append(title);
    for (const [amount, unit] of item.rows) {
      const row = document.createElement('span');
      row.className = 'count-row';
      const strong = document.createElement('strong');
      strong.textContent = amount;
      row.append(strong, ' ' + unit);
      button.append(row);
    }
    if (item.more) title.append(' ›');
    button.addEventListener('click', () => activate(item));
    container.append(button);

    const line = document.createElementNS(svgNS, 'line');
    const dot = document.createElementNS(svgNS, 'circle');
    line.setAttribute('stroke', item.color);
    dot.setAttribute('fill', item.color);
    dot.setAttribute('r', 3.5);
    svg.append(line, dot);
    return {button, line, dot};
  }

  function render() {
    pending = 0;
    const size = map.getSize();
    const occupied = [];
    const origin = container.getBoundingClientRect();
    for (const control of container.parentElement.querySelectorAll('.drawer:not([hidden]), .leaflet-control-zoom')) {
      const rect = control.getBoundingClientRect();
      occupied.push(L.bounds([rect.left - origin.left - 3, rect.top - origin.top - 3],
        [rect.right - origin.left + 3, rect.bottom - origin.top + 3]));
    }
    const visible = new Set();
    const items = getItems();
    const anchors = items.map(item => map.latLngToContainerPoint(item.anchor));
    const northEdge = map.latLngToContainerPoint([77,0]).y;
    const southEdge = map.latLngToContainerPoint([-50,0]).y;
    for (const item of items) {
      const anchor = map.latLngToContainerPoint(item.anchor);
      if (anchor.x < 0 || anchor.y < 0 || anchor.x >= size.x || anchor.y >= size.y) continue;
      let card = cards.get(item.id);
      if (card && card.corner !== item.corner) {
        card.button.remove();
        card.line.remove();
        card.dot.remove();
        card = null;
      }
      if (!card) {
        card = makeCard(item);
        card.corner = item.corner;
        card.button.classList.toggle('count-compact', Boolean(item.corner));
        cards.set(item.id, card);
      }
      const width = card.button.offsetWidth;
      const height = card.button.offsetHeight;
      let best;
      for (let ring = 0; ring <= 9; ring++) {
        const gap = 9 + ring * 28;
        const offsets = [[0,-gap-height],[gap,-height/2],[-gap-width,-height/2],[0,gap],
          [-width/2,-gap-height],[-width/2,gap],[-gap-width,-gap-height],[gap,gap]];
        if (item.corner && ring === 0) {
          const left = item.corner.endsWith('w') ? 7 : size.x - width - 7;
          const top = item.corner.startsWith('n') ? northEdge - height - 14 : southEdge + 14;
          offsets.splice(0, offsets.length, [left-anchor.x,top-anchor.y]);
        }
        for (const [dx,dy] of offsets) {
          const x = Math.round(Math.max(5, Math.min(size.x-width-5, anchor.x+dx)));
          const y = Math.round(Math.max(5, Math.min(size.y-height-5, anchor.y+dy)));
          const box = L.bounds([x-3,y-3],[x+width+3,y+height+3]);
          if (occupied.some(other => box.intersects(other)) || anchors.some(point => box.contains(point))) continue;
          const endX = Math.max(x,Math.min(anchor.x,x+width));
          const endY = Math.max(y,Math.min(anchor.y,y+height));
          const distance = Math.hypot(endX-anchor.x,endY-anchor.y);
          if (distance < 4 || (best && best.distance <= distance)) continue;
          best = {x,y,box,endX,endY,distance};
        }
        if (best) break;
      }
      if (!best) continue;
      visible.add(item.id);
      occupied.push(best.box);
      card.button.style.transform = 'translate(' + best.x + 'px,' + best.y + 'px)';
      for (const [key,value] of Object.entries({x1:anchor.x,y1:anchor.y,x2:best.endX,y2:best.endY})) {
        card.line.setAttribute(key,value);
      }
      card.dot.setAttribute('cx',anchor.x);
      card.dot.setAttribute('cy',anchor.y);
    }
    for (const [id,card] of cards) {
      if (visible.has(id)) continue;
      card.button.remove();
      card.line.remove();
      card.dot.remove();
      cards.delete(id);
    }
  }

  function redraw() {
    if (!pending) pending = requestAnimationFrame(render);
  }
  map.on('move zoom resize', redraw);
  return redraw;
}
