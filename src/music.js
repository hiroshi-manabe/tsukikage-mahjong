const tracks = {
  japanese: { file: 'table.mp3', gain: 0.30 },
  piano: { file: 'aria.mp3', gain: 2.30 },
};

export function createTableMusic(context, master) {
  const mix = context.createGain();
  mix.gain.value = 0;
  mix.connect(master);
  let media;
  let track;
  let active = false;
  let volume = 0;
  let ducked = false;
  let retried = false;
  let retryTimer;
  let resumePosition = 0;

  function start() {
    // A blocked play() can be retried directly by the next table gesture.
    if (media.paused && !media.error) media.play().catch(() => {});
  }

  function reload(position = media.currentTime) {
    media.load();
    if (position > 0) media.currentTime = position;
    start();
  }

  function prepare() {
    media = new Audio();
    media.preload = 'none';
    media.loop = true;
    context.createMediaElementSource(media).connect(mix);
    media.addEventListener('playing', () => { retried = false; });
    media.addEventListener('error', () => {
      if (!active || !media.error || retried) return;
      retried = true;
      retryTimer = setTimeout(reload, 2500);
    });
  }

  function adjustLevel(fromSilence = false) {
    const now = context.currentTime;
    mix.gain.cancelScheduledValues(now);
    if (fromSilence) mix.gain.setValueAtTime(0, now);
    const level = volume * (track?.gain ?? 0) * (ducked ? 0.32 : 1);
    mix.gain.setTargetAtTime(level, now, ducked ? 0.025 : 0.12);
  }

  return {
    update(nextActive, nextVolume, atTable, selection) {
      const resumed = nextActive && !active;
      const nextTrack = selection === 'piano' ? tracks.piano : tracks.japanese;
      active = nextActive;
      if (volume !== nextVolume) {
        volume = nextVolume;
        adjustLevel();
      }
      if (!active || track !== nextTrack) clearTimeout(retryTimer);
      if (!active) {
        if (!media) return;
        if (!media.paused) {
          resumePosition = media.currentTime;
          media.pause();
        }
        if (!atTable || track !== nextTrack) {
          resumePosition = 0;
          if (media.currentTime > 0) media.currentTime = 0;
        }
        return;
      }
      if (!media) prepare();
      if (track !== nextTrack) {
        if (!media.paused) media.pause();
        track = nextTrack;
        adjustLevel(true);
        retried = false;
        resumePosition = 0;
        media.src = new URL('audio/music/' + track.file, document.baseURI).href;
        media.load();
      } else if (resumed && media.error) {
        retried = false;
        reload(resumePosition);
        return;
      } else if (resumed && resumePosition > 0) {
        // WebKit can roll its native clock back to the last seek when pausing an MP3.
        media.currentTime = resumePosition;
      }
      start();
    },
    duck(value) {
      if (value === ducked) return;
      ducked = value;
      adjustLevel();
    },
  };
}
