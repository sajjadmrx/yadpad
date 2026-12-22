(() => {
  'use strict';

  const SOUND = { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true };

  // The browser lists "default" and "communications" as extra copies of a real device.
  function options(devices) {
    const inputs = devices.filter(
      d => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications',
    );

    return [{ id: '', label: null }, ...inputs.map(d => ({ id: d.deviceId, label: d.label || null }))];
  }

  // Opens the chosen microphone, or the system default when that one is no longer there.
  async function open(id, media = navigator.mediaDevices) {
    if (!id) return media.getUserMedia({ audio: SOUND });

    try {
      return await media.getUserMedia({ audio: { ...SOUND, deviceId: { exact: id } } });
    } catch (error) {
      if (error.name !== 'OverconstrainedError' && error.name !== 'NotFoundError') throw error;

      return media.getUserMedia({ audio: SOUND });
    }
  }

  const api = { options, open };

  if (typeof document === 'undefined') {
    module.exports = api;
    return;
  }

  const $ = id => document.getElementById(id);

  async function paintSettings() {
    const list = options(await navigator.mediaDevices.enumerateDevices());
    const select = $('voiceMic');
    const chosen = state.micId || '';

    select.replaceChildren(
      ...list.map(({ id, label }, i) => {
        const fallback = id ? tr('voice.mic.numbered', { n: yadNumber(i) }) : tr('voice.mic.default');

        return new Option(label || fallback, id);
      }),
    );

    // An unplugged choice stays saved, so it is used again once it is back.
    select.value = list.some(o => o.id === chosen) ? chosen : '';

    // Names are hidden until the microphone has been allowed once.
    $('voiceMicNames').hidden = list.length > 1 && list.slice(1).some(o => o.label);

    select.onchange = () => {
      window.yadVoice.stop();
      state.micId = select.value;
      save();
    };
  }

  async function showNames() {
    try {
      const stream = await open('');
      stream.getTracks().forEach(track => track.stop());
    } catch (error) {
      const reason = { NotAllowedError: 'blocked', NotFoundError: 'nomic' }[error.name];
      alert(tr('voice.err.' + (reason || 'failed'), { error: String(error) }));
    }

    paintSettings();
  }

  $('voiceMicNames').onclick = showNames;

  navigator.mediaDevices?.addEventListener('devicechange', () => {
    if ($('prefs').open && !$('voice').hidden) paintSettings();
  });

  window.yadMic = Object.assign(api, { paintSettings });
})();
