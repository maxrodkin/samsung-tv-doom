/*
 * MaxDoom 001 - offline data preloader.
 *
 * The Freedoom IWAD and the engine data are embedded as base64 chunks in
 * local <script> files.  This avoids XMLHttpRequest/fetch entirely, which is
 * required because a Tizen widget is loaded from file:// and Chromium blocks
 * file:// XHR/fetch as cross-origin.  Script tags are allowed.
 */
(function (global) {
  'use strict';

  var buffer = null;
  var total = 0;
  var chunkSize = 0;
  var chunkNames = [];
  var nextIndex = 0;
  var received = 0;
  var progressCb = null;
  var doneCb = null;
  var errorCb = null;
  var finished = false;

  function fail(error) {
    if (finished) {
      return;
    }
    finished = true;
    var message = error && error.message ? error.message : String(error);
    if (typeof errorCb === 'function') {
      errorCb(new Error(message));
    }
    if (global.console && console.error) {
      console.error('[MaxDoom preload] ' + message);
    }
  }

  function finish() {
    if (finished) {
      return;
    }
    finished = true;
    global.__MAXDOOM_DATA_BUFFER = buffer.buffer;
    if (typeof progressCb === 'function') {
      progressCb(100, 'Game data ready');
    }
    if (typeof doneCb === 'function') {
      doneCb();
    }
  }

  function loadWasm() {
    var script = document.createElement('script');
    script.src = 'data/wasm.js';
    script.async = false;
    script.onerror = function () {
      fail(new Error('Failed to load local engine wasm chunk'));
    };
    document.head.appendChild(script);
  }

  function loadNext() {
    if (finished) {
      return;
    }
    if (nextIndex >= chunkNames.length) {
      loadWasm();
      return;
    }
    var script = document.createElement('script');
    script.src = 'data/' + chunkNames[nextIndex];
    script.async = false;
    script.onerror = function () {
      fail(new Error('Failed to load local data chunk: ' + script.src));
    };
    document.head.appendChild(script);
  }

  global.MaxDoomData = {
    /*
     * Called by each generated data/chunk-NNN.js file.
     * index must arrive in order so the offset is unambiguous.
     */
    add: function (index, base64) {
      if (finished) {
        return;
      }
      try {
        if (index !== nextIndex) {
          throw new Error('Unexpected data chunk ' + index + ' (expected ' + nextIndex + ')');
        }
        if (!buffer) {
          throw new Error('Data buffer is not initialised');
        }
        var binary = global.atob(base64);
        var offset = index * chunkSize;
        if (offset + binary.length > total) {
          throw new Error('Data chunk ' + index + ' overflows the buffer');
        }
        for (var i = 0; i < binary.length; i += 1) {
          buffer[offset + i] = binary.charCodeAt(i);
        }
        received += binary.length;
        nextIndex += 1;

        if (typeof progressCb === 'function') {
          progressCb(Math.min(96, (received / total) * 96), 'Loading local game data');
        }
        /* Let the current script finish before appending the next one. */
        global.setTimeout(loadNext, 0);
      } catch (error) {
        fail(error);
      }
    },

    /* Called by data/wasm.js. */
    setWasm: function (base64) {
      if (finished) {
        return;
      }
      try {
        var binary = global.atob(base64);
        var wasm = new Uint8Array(binary.length);
        for (var i = 0; i < binary.length; i += 1) {
          wasm[i] = binary.charCodeAt(i);
        }
        global.__MAXDOOM_WASM_BINARY = wasm.buffer;
        if (typeof progressCb === 'function') {
          progressCb(98, 'Preparing game engine');
        }
        finish();
      } catch (error) {
        fail(error);
      }
    },

    start: function (onProgress, onDone, onError) {
      progressCb = onProgress;
      doneCb = onDone;
      errorCb = onError;

      try {
        var manifest = global.MaxDoomManifest;
        if (!manifest) {
          throw new Error('Missing data/manifest.js');
        }
        if (!(manifest.total > 0) || !(manifest.chunkSize > 0) || !manifest.chunks || !manifest.chunks.length) {
          throw new Error('Invalid data manifest');
        }
        total = manifest.total;
        chunkSize = manifest.chunkSize;
        chunkNames = manifest.chunks.slice();
        buffer = new Uint8Array(total);
        nextIndex = 0;
        received = 0;
        finished = false;
        if (typeof progressCb === 'function') {
          progressCb(0, 'Loading local game data');
        }
        loadNext();
      } catch (error) {
        fail(error);
      }
    }
  };
})(window);
