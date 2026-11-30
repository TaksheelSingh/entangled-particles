// Web Worker to guarantee uninterrupted coordinate broadcast during Windows OS titlebar drags
let tickInterval = null;
let heartbeatInterval = null;

self.onmessage = (e) => {
  if (e.data === 'start') {
    if (!tickInterval) {
      // 4ms tick (~240Hz) for ultra-high refresh rate displays (144Hz, 240Hz, 360Hz)
      tickInterval = setInterval(() => {
        self.postMessage({ type: 'tick' });
      }, 4);
    }
    if (!heartbeatInterval) {
      heartbeatInterval = setInterval(() => {
        self.postMessage({ type: 'heartbeat' });
      }, 200); // 5Hz heartbeat
    }
  } else if (e.data === 'stop') {
    clearInterval(tickInterval);
    clearInterval(heartbeatInterval);
    tickInterval = null;
    heartbeatInterval = null;
  }
};
