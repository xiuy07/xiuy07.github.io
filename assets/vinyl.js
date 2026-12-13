// The turntable is a second view of the site player. It owns no media or volume state.
(() => {
  const room = document.querySelector('.vinyl-layout');
  const player = document.querySelector('[data-bgm-player]');
  const audio = player?.querySelector('[data-bgm-audio]');
  const mainButton = player?.querySelector('[data-bgm-toggle]');
  if (!room || !audio || !mainButton || !player.hasAttribute('data-ready')) return;

  const buttons = room.querySelectorAll('[data-record-play]');
  const wave = room.querySelector('.vinyl-wave');
  const slider = wave.querySelector('input');
  const [elapsed, total] = room.querySelectorAll('.vinyl-times span');
  const english = document.documentElement.lang === 'en';
  function syncButtons() {
    const playing = player.classList.contains('is-playing');
    room.classList.toggle('is-spinning', playing);
    for (const button of buttons) {
      for (const name of ['aria-label', 'aria-busy', 'aria-pressed']) {
        button.setAttribute(name, mainButton.getAttribute(name));
      }
    }
  }
  for (const button of buttons) {
    button.disabled = false;
    button.addEventListener('click', () => mainButton.click());
  }
  new MutationObserver(syncButtons).observe(player, {
    subtree:true, attributes:true, attributeFilter:['class','aria-pressed','aria-busy','aria-label']
  });
  syncButtons();

  // A seek before the first play sets a cue, without requesting or starting audio.
  let cue = null;
  const hasDuration = () => Number.isFinite(audio.duration) && audio.duration > 0;
  function clock(seconds) {
    return Math.floor(seconds/60) + ':' + String(Math.floor(seconds%60)).padStart(2,'0');
  }
  function displayPosition() {
    const length = hasDuration() ? audio.duration : Number(slider.max);
    const seconds = Math.min(length, cue ?? audio.currentTime);
    const actual = clock(seconds), duration = clock(length);
    wave.style.setProperty('--played', (seconds/length*100) + '%');
    if (slider.max !== String(Math.round(length))) slider.max = String(Math.round(length));
    if (Number(slider.value) !== Math.floor(seconds)) slider.value = Math.floor(seconds);
    if (elapsed.textContent !== actual) elapsed.textContent = actual;
    if (total.textContent !== duration) total.textContent = duration;
    const spoken = english ? actual + ' of ' + duration : '已到 ' + actual + '，共 ' + duration;
    if (slider.getAttribute('aria-valuetext') !== spoken) slider.setAttribute('aria-valuetext',spoken);
  }
  function seek() {
    if (cue !== null && audio.readyState >= 1 && hasDuration()) {
      audio.currentTime = Math.min(cue, audio.duration);
      cue = null;
    }
    displayPosition();
  }
  slider.addEventListener('input', () => {
    cue = Number(slider.value);
    seek();
  });
  for (const event of ['loadedmetadata','durationchange']) audio.addEventListener(event, seek);
  for (const event of ['timeupdate','seeked','pause']) audio.addEventListener(event, displayPosition);
  displayPosition();
  room.querySelector('.vinyl-controls').hidden = false;
})();
