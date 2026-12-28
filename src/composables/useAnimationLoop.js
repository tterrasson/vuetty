// src/composables/useAnimationLoop.js
import { ref, onUnmounted } from 'vue';

/**
 * Composable incrementing a frame counter on a timer, until the component is unmounted
 *
 * @param {Function} getInterval - Returns the delay between two frames (ms)
 * @returns {{ frame: import('vue').Ref<number>, isRunning: Function, start: Function, stop: Function, restart: Function }}
 */
export function useAnimationLoop(getInterval) {
  const frame = ref(0);
  let timerId = null;

  function advance() {
    const interval = getInterval();
    if (!(interval > 0)) {
      timerId = null;
      return;
    }
    frame.value++;
    timerId = setTimeout(advance, interval);
  }

  function isRunning() {
    return timerId !== null;
  }

  function start() {
    if (!isRunning()) advance();
  }

  function stop() {
    clearTimeout(timerId);
    timerId = null;
    frame.value = 0;
  }

  function restart() {
    stop();
    start();
  }

  onUnmounted(stop);

  return { frame, isRunning, start, stop, restart };
}
