class AtlasNavigation extends HTMLElement {
  connectedCallback() {
    if (this.shadowRoot) return;
    const atlasRoot = new URL('/atlas/', document.baseURI);
    const modules = [
      ['spending', 'Defence spending'],
      ['arms-trade', 'Arms trade'],
      ['conflict', 'Conflict'],
      ['migration', 'Migration flows'],
      ['terrorism', 'Terrorist events'],
      ['deployment', 'Deployment'],
    ];
    const style = document.createElement('style');
    style.textContent = `
      :host { display: block; flex: none; position: relative; z-index: 1100; }
      nav {
        box-sizing: border-box; height: var(--atlas-navigation-height, 3rem);
        display: flex; align-items: center; gap: .35rem;
        padding: 0 .5rem; background: #142b35; color: #f0f7f6;
        border-bottom: 1px solid #42616a; font: 650 .875rem/1.35 system-ui, sans-serif;
      }
      a, summary, button {
        display: inline-flex; align-items: center; gap: .3rem; min-height: 2.25rem; padding: 0 .5rem;
        border-radius: .25rem; color: inherit; text-decoration: none; white-space: nowrap;
      }
      .brand { font-weight: 800; }
      .links { display: flex; align-items: center; gap: .2rem; }
      details { position: relative; display: none; }
      summary, button { cursor: pointer; }
      summary::-webkit-details-marker { display: none; }
      summary::after { content: ''; width: .35rem; height: .35rem; border: solid currentColor; border-width: 0 1px 1px 0; transform: rotate(45deg); margin: -.2rem .1rem 0; }
      .menu {
        position: absolute; top: calc(100% + .35rem); left: 0; display: grid; width: max-content;
        max-width: min(15rem, calc(100vw - 8rem)); padding: .3rem; background: #142b35;
        border: 1px solid #42616a; border-radius: .35rem; box-shadow: 0 .35rem 1rem #071d2966;
      }
      .menu a { white-space: normal; }
      button { margin-inline-start: auto; border: 1px solid #719098; background: transparent; font: inherit; }
      button[hidden] { display: none; }
      a:hover, summary:hover, button:hover { background: #244854; }
      a:focus-visible, summary:focus-visible, button:focus-visible { outline: 2px solid #a9e3de; outline-offset: 1px; }
      [aria-current="page"], [aria-current="page"]:hover { background: #d9eeeb; color: #142b35; }
      @media (max-width: 74rem) { .links { display: none; } details { display: block; } }
      @media (max-width: 24rem) { nav { gap: .15rem; font-size: .75rem; } a, summary, button { padding-inline: .25rem; } }
    `;
    const link = (name, href) => {
      const anchor = document.createElement('a');
      anchor.textContent = name;
      anchor.href = href;
      return anchor;
    };
    const nav = document.createElement('nav');
    nav.setAttribute('aria-label', 'Defence Atlas modules');
    const brand = link('← Defence Atlas', this.querySelector('a')?.getAttribute('href') === '../atlas/' ? '../atlas/' : atlasRoot);
    brand.className = 'brand';

    const links = document.createElement('div');
    links.className = 'links';
    const menu = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = 'Maps';
    const menuLinks = document.createElement('div');
    menuLinks.className = 'menu';
    for (const [slug, name] of modules) {
      const anchor = link(name, new URL(`../atlas-${slug}/`, atlasRoot));
      if (slug === this.dataset.current) anchor.setAttribute('aria-current', 'page');
      links.append(anchor);
      menuLinks.append(anchor.cloneNode(true));
    }
    const observatory = link('Observatory', '/observatory/');
    links.append(observatory);
    menuLinks.append(observatory.cloneNode(true));
    menu.append(summary, menuLinks);
    document.addEventListener('click', e => {
      if (!e.composedPath().includes(menu)) menu.open = false;
    });
    menu.addEventListener('keydown', event => {
      if (event.key === 'Escape' && menu.open) {
        menu.open = false;
        summary.focus();
        event.stopPropagation();
      }
    });

    const fullscreen = document.createElement('button');
    fullscreen.type = 'button';
    fullscreen.hidden = !document.fullscreenEnabled;
    const updateFullscreen = () => {
      const active = Boolean(document.fullscreenElement);
      fullscreen.textContent = active ? 'Exit full screen' : 'Full screen';
      fullscreen.removeAttribute('aria-label');
    };
    updateFullscreen();
    fullscreen.addEventListener('click', async () => {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await document.documentElement.requestFullscreen();
      } catch {
        fullscreen.textContent = 'Unavailable';
        fullscreen.setAttribute('aria-label', 'Browser full screen unavailable');
      }
    });
    document.addEventListener('fullscreenchange', updateFullscreen);
    nav.append(brand, links, menu, fullscreen);
    this.attachShadow({ mode: 'open' }).append(style, nav);
  }
}

customElements.define('atlas-navigation', AtlasNavigation);
