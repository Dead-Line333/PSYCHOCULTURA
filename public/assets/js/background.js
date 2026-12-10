import { paintTrip } from './trip.js';

const PIXEL = 6;
const FPS = 18;
const FRAME_MS = 1000 / FPS;
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

/**
 * Mounts the preserved Quit Days canvas engine behind the archive.
 * The drawing itself is untouched: low-resolution, 18fps, 6px art pixels.
 */
export function mountTripBackground({ canvas, root }) {
  if (!canvas) return { running: false, setMotion() {}, destroy() {} };
  const ctx = canvas.getContext('2d');
  let frame = 0;
  let last = 0;
  let time = 0;
  let running = !reduceMotion.matches;
  let destroyed = false;

  const size = () => {
    const width = Math.max(48, Math.ceil(window.innerWidth / PIXEL));
    const height = Math.max(64, Math.ceil(window.innerHeight / PIXEL));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    return { width, height };
  };

  const draw = (now) => {
    if (destroyed) return;
    if (running && last && now - last < FRAME_MS) {
      frame = requestAnimationFrame(draw);
      return;
    }
    if (running) last = now;
    const { width, height } = size();
    if (running) time = now / 1000;
    paintTrip(ctx, width, height, time);
    if (running) frame = requestAnimationFrame(draw);
  };

  const setMotion = (next) => {
    running = Boolean(next);
    cancelAnimationFrame(frame);
    last = 0;
    if (running) draw(performance.now());
    else draw(performance.now());
  };

  const onVisibility = () => {
    if (document.hidden) {
      cancelAnimationFrame(frame);
      last = 0;
    } else if (running) {
      draw(performance.now());
    }
  };

  const onResize = () => {
    if (!running) draw(performance.now());
    else size();
  };

  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('resize', onResize);
  draw(performance.now());

  return {
    get running() { return running; },
    setMotion,
    destroy() {
      destroyed = true;
      cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('resize', onResize);
    },
  };
}
