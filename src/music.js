const tracks = {
  japanese: { file: 'table.mp3', bytes: 3389857, gain: 0.30 },
  lounge: { file: 'lounge.mp3', bytes: 4308591, gain: 0.74 },
};

async function download(track, url, request, retry, progress) {
  let idle;
  // A slow track can take minutes. Only a transfer that stops making progress times out.
  const watch = () => {
    clearTimeout(idle);
    idle = setTimeout(() => request.abort(), 45000);
  };
  watch();
  try {
    const response = await fetch(url, {
      signal: request.signal, priority: 'low', cache: retry ? 'reload' : 'default',
    });
    if (response.status !== 200 || !response.body) throw new Error('Incomplete music response');
    const reader = response.body.getReader();
    const chunks = [];
    let received = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      watch();
      received += value.byteLength;
      progress?.(Math.floor(received * 100 / track.bytes));
      if (received > track.bytes) {
        request.abort();
        throw new Error('Unexpected music file size');
      }
      chunks.push(value);
    }
    // MP3 decoders can play a truncated file as though it were a shorter track.
    if (received !== track.bytes) throw new Error('Incomplete music file');
    return new Blob(chunks, { type: 'audio/mpeg' });
  } finally { clearTimeout(idle); }
}

async function fullRecording(track, request, retry, progress) {
  const url = new URL('audio/music/' + track.file, document.baseURI);
  let cache;
  try {
    cache = await caches.open('tsukikage-music-v1');
    const saved = await cache.match(url);
    if (saved) {
      const blob = await saved.blob();
      if (blob.size === track.bytes) return blob;
    }
  } catch { /* Private browsing and full storage can disable the disk cache. */ }

  const recording = await download(track, url, request, retry, progress);
  if (cache) {
    try { await cache.put(url, new Response(recording)); } catch { /* Playback can use the in-memory copy. */ }
  }
  return recording;
}

const prepared = new Map();

export async function prepareTableMusic(selection, request, progress) {
  const track = tracks[selection] || tracks.japanese;
  if (prepared.has(track)) return;
  const blob = await fullRecording(track, request, false, progress);
  if (!request.signal.aborted) prepared.set(track, blob);
}

export function createTableMusic(context, master) {
  const mix = context.createGain();
  mix.gain.value = 0;
  mix.connect(master);
  // Keep the two compressed recordings, letting the media element decode just what it plays.
  const recordings = new Map();
  let media;
  let track;
  let active = false;
  let volume = 0;
  let ducked = false;
  let pending;
  let retryTimer;
  let failures = 0;
  let seekTo;

  function adjustLevel(fromSilence = false) {
    const now = context.currentTime;
    mix.gain.cancelScheduledValues(now);
    if (fromSilence) mix.gain.setValueAtTime(0, now);
    const level = volume * (track?.gain ?? 0) * (ducked ? 0.32 : 1);
    mix.gain.setTargetAtTime(level, now, ducked ? 0.025 : 0.12);
  }

  function clearRetry() {
    clearTimeout(retryTimer);
    retryTimer = undefined;
  }

  function retryLater() {
    if (!active || retryTimer) return;
    const delay = Math.min(30000, 1500 * 2 ** Math.min(failures++, 5));
    retryTimer = setTimeout(() => {
      clearRetry();
      play();
    }, delay);
  }

  function restorePosition() {
    if (seekTo != null && media.readyState >= 1) {
      media.currentTime = seekTo;
      seekTo = undefined;
    }
  }

  function preparePlayer() {
    media = new Audio();
    media.loop = true;
    context.createMediaElementSource(media).connect(mix);
    media.addEventListener('loadedmetadata', restorePosition);
    media.addEventListener('playing', () => {
      if (!active || media.src !== recordings.get(track)) media.pause();
      else failures = 0;
    });
    media.addEventListener('error', () => {
      if (!media.error || media.src !== recordings.get(track)) return;
      if (media.currentTime > 0) seekTo = media.currentTime;
      retryLater();
    });
  }

  function play() {
    if (!active || pending || retryTimer) return;
    const localURL = recordings.get(track);
    if (!localURL) {
      const selected = track;
      const request = new AbortController();
      pending = request;
      const recording = prepared.has(selected)
        ? Promise.resolve(prepared.get(selected))
        : fullRecording(selected, request, failures > 0);
      recording.then(blob => {
        if (pending !== request) return;
        pending = undefined;
        prepared.set(selected, blob);
        recordings.set(selected, URL.createObjectURL(blob));
        play();
      }).catch(() => {
        if (pending !== request) return;
        pending = undefined;
        retryLater();
      });
      return;
    }
    if (!media) preparePlayer();
    if (media.src !== localURL || media.error) {
      media.src = localURL;
      media.load();
      adjustLevel(true);
    }
    restorePosition();
    // A subsequent table gesture can unlock play() on a browser that requires one.
    if (media.paused) media.play().catch(error => {
      if (media.src === localURL && media.paused && error.name !== 'NotAllowedError') retryLater();
    });
  }

  window.addEventListener('online', () => {
    if (!retryTimer) return;
    clearRetry();
    play();
  });

  return {
    update(nextActive, nextVolume, atTable, selection) {
      const nextTrack = selection === 'lounge' ? tracks.lounge : tracks.japanese;
      const changed = nextTrack !== track;
      active = nextActive;
      if (!active || changed) clearRetry();
      if (changed || !atTable) {
        pending?.abort();
        pending = undefined;
        failures = 0;
      }
      if ((!active || changed) && media) {
        // Read before pausing: WebKit can roll its native clock back to its last seek.
        if (!media.paused) seekTo = media.currentTime;
        media.pause();
        if ((!atTable || changed) && media.hasAttribute('src')) {
          media.removeAttribute('src');
          media.load();
        }
      }
      if (!atTable || changed) seekTo = 0;
      track = nextTrack;
      if (volume !== nextVolume || changed) {
        volume = nextVolume;
        adjustLevel(changed);
      }
      play();
    },
    duck(value) {
      if (value === ducked) return;
      ducked = value;
      adjustLevel();
    },
  };
}
