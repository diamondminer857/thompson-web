/**
 * All of the page's motion that is tied to the load or to the scroll.
 * Restrained and exact: outExpo, 700 to 1100 ms, nothing bounces. Not run
 * under `prefers-reduced-motion`, where everything is simply there.
 */
import { animate, createTimeline, onScroll, splitText, stagger, utils } from 'animejs';

const OUT = 'outExpo';
const $ = <T extends HTMLElement>(selector: string, root: ParentNode = document) => [...root.querySelectorAll<T>(selector)];

/**
 * A line split into letters. Split letters are boxes and lose the font's
 * kerning (HAVEN grows by 3 %, off its margin), so each is put back where it
 * stood as text.
 */
function letters(line: HTMLElement) {
  // Where each letter stands before the split, in em from the line's left edge.
  const size = parseFloat(getComputedStyle(line).fontSize);
  const node = line.firstChild;
  const range = document.createRange();
  const stood: number[] = [];
  if (node instanceof Text) {
    const from = line.getBoundingClientRect().left;
    [...node.data].forEach((char, index) => {
      if (!char.trim()) return;
      range.setStart(node, index);
      range.setEnd(node, index + 1);
      stood.push((range.getBoundingClientRect().left - from) / size);
    });
  }

  const split = splitText(line, { words: true, chars: true });
  // It would split again on a resize and drop what is set here; nothing here wraps, so once is enough.
  split.resizeObserver.disconnect();
  const chars = split.chars as HTMLElement[];
  if (stood.length === chars.length) {
    const from = line.getBoundingClientRect().left;
    chars.forEach((char, index) => {
      const off = stood[index] - (char.getBoundingClientRect().left - from) / size;
      if (Math.abs(off) > 0.0005) char.style.marginLeft = `${off.toFixed(4)}em`;
    });
  }
  return { chars, words: split.words as HTMLElement[] };
}

/**
 * Plays once, when its target is a little way into view. At the very foot of
 * the page that point can never be scrolled to, so there it is the moment the
 * target shows.
 */
function inView(target: HTMLElement) {
  const top = target.getBoundingClientRect().top + scrollY;
  const reachable = top < document.documentElement.scrollHeight - innerHeight * 0.12;
  return onScroll({ target, enter: reachable ? 'end-=8% start' : 'end start', repeat: false });
}

/** Letters rise from behind the line's foot. */
function rise(line: HTMLElement) {
  const { chars, words } = letters(line);
  line.classList.add('is-rising');
  utils.set(chars, { translateY: '115%' });
  return {
    words,
    targets: chars,
    params: {
      translateY: ['115%', '0%'],
      duration: 1000,
      ease: OUT,
      // 55 ms a letter; a long line (the address) is kept to the same length overall.
      delay: stagger(Math.min(55, 660 / chars.length)),
      onComplete: () => line.classList.remove('is-rising'),
    },
  };
}

/**
 * A gradient number rolls to its value like an odometer. Each digit becomes a
 * window onto a column of ten, placed where the digit sat as text and carrying
 * its own slice of the gradient; when the roll is done the text is put back.
 */
function odometer(number: HTMLElement) {
  const text = number.textContent ?? '';
  const node = number.firstChild;
  if (!(node instanceof Text) || !/\d/.test(text)) return;

  const size = parseFloat(getComputedStyle(number).fontSize);
  const box = number.getBoundingClientRect();
  const range = document.createRange();
  const lefts = [...text].map((_, index) => {
    range.setStart(node, index);
    range.setEnd(node, index + 1);
    return (range.getBoundingClientRect().left - box.left) / size;
  });
  const total = box.width / size;

  const original = number.innerHTML;
  // While it rolls the number paints nothing itself: its gradient would also come through the copy for screen readers.
  number.classList.add('is-rolling');
  number.innerHTML =
    `<span class="sr-only">${text}</span>` +
    [...text]
      .map((char, index) => {
        const slice = `--x:${lefts[index].toFixed(4)};--w:${total.toFixed(4)}`;
        if (!/\d/.test(char)) return `<span class="roll-still" aria-hidden="true" style="${slice}">${char}</span>`;
        const width = (lefts[index + 1] ?? total) - lefts[index];
        const column = Array.from({ length: 10 }, (_, step) => `<span>${(+char + step + 1) % 10}</span>`).join('');
        return `<span class="roll" aria-hidden="true" style="width:${width.toFixed(4)}em"><span class="roll-column" style="${slice}">${column}</span></span>`;
      })
      .join('');

  animate($('.roll-column', number), {
    translateY: ['0%', '-90%'],
    duration: 1100,
    ease: OUT,
    delay: stagger(90),
    autoplay: inView(number),
    onComplete: () => {
      number.innerHTML = original;
      number.classList.remove('is-rolling');
    },
  });
}

/**
 * `intro` is false when the page gave up waiting (a font or this script took
 * over four seconds) and has already shown the hero: it is then left as it is
 * instead of being taken away and brought in again.
 */
export function initMotion(intro: boolean) {
  // Load: black, the video fades up, THOMPSON's letters rise, then the row under it.
  const hero = document.querySelector<HTMLElement>('.hero');
  const title = intro ? hero?.querySelector<HTMLElement>('[data-reveal]') : null;
  if (hero && title) {
    const media = $('.poster-media', hero);
    const late = [...$('[data-hero-row]', hero), ...$('[data-nav]')];
    const { targets, params } = rise(title);
    utils.set([...media, ...late], { opacity: 0 });
    createTimeline()
      .add(media, { opacity: [0, 1], duration: 1200, ease: 'outQuad' })
      .add(targets, params, 400)
      .add(late, { opacity: [0, 1], duration: 800, ease: 'outQuad' }, '-=500');
  }

  // Every other headline the same way, once, when it comes into view.
  const statement = document.querySelector<HTMLElement>('[data-statement]');
  const said: HTMLElement[] = [];
  for (const line of $('[data-reveal]')) {
    if (line === title || (!intro && hero?.contains(line))) continue;
    const { targets, params, words } = rise(line);
    animate(targets, { ...params, autoplay: inView(line) });
    if (statement?.contains(line)) said.push(...words);
  }

  // Only the two numbers set at display size roll (the newest episode, the date of the next show): a list of
  // small ones rolling at once as it scrolled by read as a glitch.
  $('[data-roll]').forEach(odometer);

  // Poster backgrounds settle from 1.12 and drift 6 % against the scroll.
  for (const frame of $('[data-parallax]')) {
    const picture = frame.firstElementChild;
    if (!picture) continue;
    animate(picture, {
      scale: [1.12, 1],
      translateY: ['-6%', '6%'],
      ease: 'linear',
      autoplay: onScroll({ target: frame, sync: true }),
    });
  }

  // The statement's words come up from 22 % white one after another with the scroll.
  if (statement) {
    animate(said, {
      opacity: [0.22, 1],
      ease: 'linear',
      duration: 300,
      delay: stagger(220),
      // From the first line coming up into view until the last one is past the middle.
      autoplay: onScroll({ target: statement, enter: '85% start', leave: '58% end', sync: true }),
    });
  }

  // The video only runs where motion is welcome and data is not being saved; otherwise its poster stands.
  const video = document.querySelector<HTMLVideoElement>('[data-hero-video]');
  const saving = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
  if (video && !saving) video.play().catch(() => {});
}
