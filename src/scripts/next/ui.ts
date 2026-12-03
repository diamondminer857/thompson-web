/** What the page does when it is touched: the nav, the menu, the episode cover, the gallery, the light wall. */
import { animate, createAnimatable, stagger, utils } from 'animejs';

const $ = <T extends HTMLElement>(selector: string, root: ParentNode = document) => [...root.querySelectorAll<T>(selector)];

export function initUi(motion: boolean) {
  // The nav leaves on the way down and comes back on the way up. Over the
  // hero's footage it has only a soft darkening behind it; from where type
  // would pass under it, it comes back on a band of black.
  const nav = document.querySelector<HTMLElement>('[data-nav]');
  const name = document.querySelector<HTMLElement>('.hero h1');
  let last = scrollY;
  const place = () => {
    const clear = name ? name.getBoundingClientRect().top + scrollY - (nav?.offsetHeight ?? 0) * 2 : 0;
    nav?.classList.toggle('is-solid', scrollY > Math.max(clear, 0));
  };
  place();
  addEventListener(
    'scroll',
    () => {
      place();
      if (Math.abs(scrollY - last) < 6) return;
      nav?.classList.toggle('is-away', scrollY > last && scrollY > 120);
      last = scrollY;
    },
    { passive: true },
  );

  // The phone menu is a modal dialog: the browser traps focus in it and closes it on Escape.
  const menu = document.querySelector<HTMLDialogElement>('[data-menu]');
  const opener = document.querySelector<HTMLElement>('[data-menu-open]');
  if (menu && opener) {
    opener.setAttribute('aria-expanded', 'false');
    opener.addEventListener('click', () => {
      menu.showModal();
      opener.setAttribute('aria-expanded', 'true');
      if (motion) {
        animate($('.menu-links span', menu), { translateY: ['110%', '0%'], duration: 900, ease: 'outExpo', delay: stagger(60) });
      }
    });
    menu.addEventListener('click', (event) => {
      if ((event.target as Element).closest('a, [data-menu-close]')) menu.close();
    });
    menu.addEventListener('close', () => opener.setAttribute('aria-expanded', 'false'));
  }

  // A page scrolling under a still pointer points at nothing: the browser still reports the row that slid under it
  // as hovered, which dimmed the rows one after another and opened the cover in a corner as he scrolled through the
  // episodes. Rows dim and the cover opens only once the pointer itself has moved.
  const root = document.documentElement;
  let at = [-1, -1];
  let placed = false;
  addEventListener(
    'scroll',
    () => {
      root.classList.add('is-scrolling');
      placed = false;
    },
    { passive: true },
  );
  addEventListener(
    'pointermove',
    ({ clientX, clientY }) => {
      if (clientX !== at[0] || clientY !== at[1]) root.classList.remove('is-scrolling');
      at = [clientX, clientY];
    },
    { passive: true, capture: true },
  );

  // The cover of the episode under the pointer eases after it and tilts with its speed.
  const cover = document.querySelector<HTMLElement>('[data-cover]');
  const haven = cover?.closest<HTMLElement>('section');
  if (cover && haven && motion && matchMedia('(hover: hover)').matches) {
    const follow = createAnimatable(cover, { x: 700, y: 700, rotate: 700, ease: 'outExpo' });
    const covers = $('img', cover);
    let lastX = 0;
    let settle = 0;
    let host: HTMLElement | null = null;
    haven.addEventListener('pointermove', ({ clientX, clientY, target }) => {
      if (root.classList.contains('is-scrolling')) return;
      const over = (target as Element).closest<HTMLElement>('[data-episode]');
      if (!over) return;
      // From the poster to a row or back it does not glide across the page: it opens where it belongs.
      const beside = 'beside' in over.dataset;
      if (over !== host && (beside || (host && 'beside' in host.dataset))) placed = false;
      host = over;
      let x = innerWidth * utils.mapRange(clientX, 0, innerWidth, 0.38, 0.52);
      let y = clientY;
      cover.style.removeProperty('--w');
      if (beside) {
        // The newest episode's number fills its row, so its cover cannot follow the pointer over it. It stands in the
        // black at the right of the number, between the name above and the links below, as large as that leaves
        // room for, and only drifts sideways.
        const name = over.previousElementSibling?.getBoundingClientRect();
        const number = over.querySelector('.grad')?.getBoundingClientRect();
        const links = over.querySelector('.links')?.getBoundingClientRect();
        if (name && number && links) {
          const room = links.top - 20 - (name.bottom + 12);
          const width = Math.min(cover.offsetWidth, room / 0.8, links.right - number.right - 48);
          cover.style.setProperty('--w', `${width}px`);
          const [left, right] = [number.right + 24 + width / 2, links.right - width / 2];
          x = utils.mapRange(clientX, 0, innerWidth, left, Math.max(left, right));
          y = (name.bottom + 12 + links.top - 20) / 2;
        }
      }
      // A row's cover goes up and down with the pointer; sideways it keeps to the black between the number and the
      // links, so it never covers what is clicked.
      // Where it opens it is put at once; it eases only while it is open.
      const glide = placed ? 700 : 0;
      if (!placed) lastX = clientX;
      placed = true;
      follow.x(x, glide);
      follow.y(y, glide);
      follow.rotate(utils.clamp((clientX - lastX) * 0.5, -7, 7));
      lastX = clientX;
      clearTimeout(settle);
      settle = window.setTimeout(() => follow.rotate(0), 120);
    });
    haven.addEventListener('pointerleave', () => (placed = false));
    for (const row of $('[data-episode]', haven)) {
      row.addEventListener('pointerenter', () => {
        covers.forEach((image, index) => image.classList.toggle('is-on', index === Number(row.dataset.episode)));
        cover.classList.add('is-open');
      });
      row.addEventListener('pointerleave', () => cover.classList.remove('is-open'));
    }
  }

  // The gallery scrolls natively; a mouse can also drag it.
  const strip = document.querySelector<HTMLElement>('[data-strip]');
  const lightbox = document.querySelector<HTMLDialogElement>('[data-lightbox]');
  if (strip && lightbox) {
    const shots = $('[data-shot]', strip);
    let from: { x: number; left: number } | null = null;
    let dragged = false;
    strip.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'mouse') from = { x: event.clientX, left: strip.scrollLeft };
      dragged = false;
    });
    addEventListener('pointermove', (event) => {
      if (!from) return;
      const moved = event.clientX - from.x;
      if (Math.abs(moved) > 5) dragged = true;
      if (dragged) {
        strip.classList.add('is-dragging');
        strip.scrollLeft = from.left - moved;
      }
    });
    addEventListener('pointerup', () => {
      from = null;
      strip.classList.remove('is-dragging');
    });

    // Where nothing hovers, the photo nearest the middle shows its own colours.
    if (matchMedia('(hover: none)').matches) {
      const middle = new IntersectionObserver(
        (entries) => entries.forEach((entry) => entry.target.classList.toggle('is-centre', entry.isIntersecting)),
        { root: strip, rootMargin: '0px -50% 0px -50%' },
      );
      shots.forEach((shot) => middle.observe(shot));
    }

    // A click opens the photo on plain black.
    const image = lightbox.querySelector('img')!;
    let current = 0;
    const show = (index: number) => {
      current = (index + shots.length) % shots.length;
      image.src = shots[current].dataset.full ?? '';
      image.alt = shots[current].querySelector('img')?.alt ?? '';
    };
    strip.addEventListener('click', (event) => {
      const shot = (event.target as Element).closest<HTMLElement>('[data-shot]');
      if (!shot || dragged) return;
      show(Number(shot.dataset.shot));
      lightbox.showModal();
    });
    lightbox.addEventListener('click', (event) => {
      const button = (event.target as Element).closest<HTMLElement>('button');
      if (button?.dataset.step) show(current + Number(button.dataset.step));
      else if (button || event.target === image) lightbox.close();
    });
    lightbox.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowLeft') show(current - 1);
      if (event.key === 'ArrowRight') show(current + 1);
    });
  }

  // The light wall is another agent's module. If it cannot be loaded, or
  // leaves the canvas empty, the still bars in the CSS stand behind it.
  const wall = document.querySelector<HTMLCanvasElement>('[data-wall]');
  if (wall) {
    import('./wall.ts').then(({ mountWall }) => mountWall(wall)).catch(() => {});
  }
}
