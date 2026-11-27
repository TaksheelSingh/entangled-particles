// Web Worker to guarantee uninterrupted coordinate broadcast during Windows OS titlebar drags
let tickInterval = null;
let heartbeatInterval = null;

self.onmessage = (e) => {
  if (e.data === 'start') {
    if (!tickInterval) {
      tickInterval = setInterval(() => {
        self.postMessage({ type: 'tick' });
      }, 16); // 60Hz tick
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
