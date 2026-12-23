let intervalId = null;

self.onmessage = (event) => {
  if (event.data === 'start') {
    if (intervalId) clearInterval(intervalId);
    // 25ms high-precision tick so decimal intervals (e.g. 0.5s, 1.2s, 1.5s) fire accurately
    intervalId = setInterval(() => {
      self.postMessage('tick');
    }, 25);
  } else if (event.data === 'stop') {
    if (intervalId) {
      clearInterval(intervalId);
      intervalId = null;
    }
  }
};
