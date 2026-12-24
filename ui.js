'use strict';
const $ = selector => document.querySelector(selector);
const H = window.Harbor;
let state = H.fresh(),
  picked = null,
  number = 1,
  sound = false,
  audio, pulseTimer;
let clip, voiceDelay, soundEpoch = 0;
const statusText = $('#mode');
const waveform = $('#wave');
for (let i = 0; i < 42; ++i) {
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  const h = 1.7 + Math.abs(Math.sin(i * 0.41) * Math.cos(i * 2.87)) * 15;
  path.setAttribute('d', 'M' + (2 + i * 4) + ' ' + (20 - h) + 'v' + (h * 2));
  path.style.animationDelay = -(i * 0.17) + 's';
  waveform.append(path);
}
for (let i = 0; i < 47; i++) {
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  const h = 1 + Math.abs(Math.cos(i * .35) * Math.sin(i * 3.91)) * 17;
  p.setAttribute('d', 'M' + (1 + i * 3) + ' ' + (20 - h) + 'v' + (h * 2));
  $('#signal').append(p);
}
const localVoice = () => window.speechSynthesis?.getVoices().find(v => v.localService && /^en/i.test(v.lang));

function speak() {
  const epoch = ++soundEpoch;
  clearTimeout(voiceDelay);
  if (clip) {
    clip.stop();
    clip = null
  }
  waveform.classList.add('playing');
  clearTimeout(pulseTimer);
  pulseTimer = setTimeout(() => waveform.classList.remove('playing'), 1600);
  window.speechSynthesis?.cancel();
  if (!sound) return;
  let delay = 0;
  if (audio && (state.lastCue || state.lastEcho)) {
    const samples = state.lastEcho ? HarborTape.knocks(state.lastEcho) : HarborTape.samples(state.lastCue);
    const buffer = audio.createBuffer(1, samples.length, HarborTape.rate);
    buffer.copyToChannel(samples, 0);
    clip = audio.createBufferSource();
    clip.buffer = buffer;
    clip.connect(audio.destination);
    clip.start();
    delay = Math.round(buffer.duration * 1000);
  }
  const speakLine = () => {
    if (epoch !== soundEpoch || !sound) return;
    const voice = localVoice();
    if (!voice) return;
    const msg = new SpeechSynthesisUtterance(state.last);
    msg.voice = voice;
    msg.rate = .96;
    msg.onerror = e => {
      if (epoch === soundEpoch && e.error !== 'interrupted' && e.error !== 'canceled') statusText.textContent =
        'LOCAL VOICE UNAVAILABLE · TEXT MODE';
    };
    window.speechSynthesis.speak(msg);
  };
  if (delay) voiceDelay = setTimeout(speakLine, delay);
  else speakLine();
}

function enableSound(on) {
  sound = on;
  if (sound && !audio && window.AudioContext) {
    try { audio = new AudioContext() } catch { audio = null }
  }
  if (sound && audio?.state === 'suspended') audio.resume().catch(() => {
    statusText.textContent =
      'LOCAL AUDIO BLOCKED · TEXT MODE'
  });
  $('#sound').setAttribute('aria-pressed', sound);
  $('#sound span').textContent = sound ? 'Sound on' : 'Sound off';
  statusText.textContent = sound ? (localVoice() ? 'LOCAL VOICE · NO MICROPHONE' : audio ?
    'TAPE AUDIO ONLY · NO MICROPHONE' : 'LOCAL AUDIO UNAVAILABLE · TEXT MODE') : 'OFFLINE DEMO · NO MICROPHONE';
}
$('#sound').onclick = () => {
  enableSound(!sound);
  speak()
};
$('#recording').onclick = () => {
  enableSound(true);
  choose('Play Eli’s last transmission.', 'tape')
};
$('#to-chart').onclick = () => {
  $('#chart').focus({ preventScroll: true });
  $('#chart').scrollIntoView({ block: 'start' })
};
$('#to-line').onclick = () => {
  $('#quick button').focus({ preventScroll: true });
  $('#operator').scrollIntoView({ block: 'start' })
};
$('#sound').setAttribute('aria-label', 'Toggle local sound');

function entry(who, words) {
  const node = document.createElement('div'),
    tag = document.createElement('label'),
    line = document.createElement('p'),
    time = document.createElement('time');
  node.className = 'message ' + who;
  tag.textContent = who === 'you' ? 'YOU' : 'NORA VALE';
  const turn = state.turn + (who === 'you' ? 1 : 0);
  time.textContent = turn ? 'TURN ' + String(turn).padStart(2, '0') : 'OPEN CHANNEL';
  tag.append(time);
  line.textContent = words;
  node.append(tag, line);
  const feed = $('.history');
  feed.append(node);
  feed.scrollTop = feed.scrollHeight;
}

function choose(text, intent = H.parse(text)) {
  if (intent === 'reset') return restart();
  const refocus = document.activeElement === $('#recording') || document.activeElement?.parentElement === $(
    '#quick');
  entry('you', text);
  state = H.step(state, intent);
  if (state.pending !== null) picked = state.pending;
  if (intent === 'cancel' || state.echo !== null) picked = null;
  if (state.outcome) picked = state.pick;
  $('#recording').hidden = true;
  entry('nora', state.last);
  render();
  $('.history').scrollTop = $('.history').scrollHeight;
  speak();
  if (refocus) $('#quick button').focus({ preventScroll: true });
}

function newCase() {
  state = H.step(state, 'reset');
  number++;
  picked = null;
  $('#recording').hidden = false;
  $('.history').replaceChildren();
  $('#say').value = '';
  $('#folio').textContent = 'CASE ' + String(number).padStart(2, '0') + '  /  THE MISSING LINEMAN';
  entry('nora', state.last);
  render();
  speak();
  if (window.innerWidth <= 800) $('#operator').scrollIntoView({ block: 'start' });
}

function restart() {
  if (state.outcome || !state.turn) return newCase();
  $('#restart').showModal()
}
$('#reset').onclick = restart;
$('#keep').onclick = () => $('#restart').close();
$('#clear').onclick = () => {
  $('#restart').close();
  newCase()
};
$('form').onsubmit = e => {
  e.preventDefault();
  const text = $('#say').value.trim();
  if (text) {
    $('#say').value = '';
    choose(text)
  }
};

function action(title, intent, primary = false) {
  const button = document.createElement('button');
  button.dataset.intent = intent;
  button.textContent = title;
  if (primary) button.className = 'primary';
  button.onclick = () => choose(title, intent);
  $('#quick').append(button);
}

function selection() {
  const ready = state.pending !== null && state.pending === picked;
  const end = Boolean(state.outcome);
  $('#selection').textContent = end ? (state.outcome === 'rescued' ? 'Eli rescued at ' : 'Eli was at ') + H.sites[
    state.answer].name : picked !== null ? H.sites[picked].name : 'Select a station on the map';
  $('#decision-label').textContent = end ? 'CASE CLOSED' : ready ? 'CONFIRM DESTINATION' : 'RESCUE BOAT';
  $('#dispatch').disabled = picked === null;
  const station = picked === null ? null : [
    [121, 66],
    [389, 66],
    [121, 184],
    [389, 184]
  ][picked];
  $('#route').setAttribute('d', station ? 'M255 124 L' + station.join(' ') : '');
  $('#route').classList.toggle('sailing', Boolean(station) && !end);
  $('#dispatch').textContent = end ? 'New case' : ready ? 'Confirm →' : 'Dispatch →';
  $('#dispatch').onclick = () => {
    if (end) return newCase();
    if (ready) return choose('Confirm', 'confirm');
    choose('Send the boat to ' + H.sites[picked].name + '.', 'send' + picked);
    if (window.innerWidth <= 800) $('.line').scrollIntoView({ block: 'start' });
  };
  document.querySelectorAll('.site').forEach((el, i) => el.setAttribute('aria-pressed', i === picked));
}
H.sites.forEach((x, i) => {
  const b = document.createElement('button');
  b.className = 'site';
  const name = document.createElement('span'),
    sub = document.createElement('small');
  name.textContent = x.name;
  sub.textContent = H.stamp(x) + ' / ' + x.power;
  b.append(name, sub);
  b.onclick = () => {
    if (state.pending !== null && state.pending !== i) choose('Hold the boat.', 'cancel');
    picked = i;
    selection();
  };
  $('#sites').append(b);
});

function render() {
  const x = H.sites[state.answer],
    end = Boolean(state.outcome);
  const tapping = state.echo !== null;
  const returned = state.outcome === 'rescued' && state.signature;
  $('#status').textContent = end ? 'CASE CLOSED' : state.composing ? 'YOUR RETURN SIGNAL' : tapping ? 'ELI  /  LISTENING' :
    state.contact ? 'ELI  /  SIGNAL RETURNED' : 'OPERATOR  /  ON THE LINE';
  $('#taps').hidden = !tapping;
  const beats = (selector, code) => {
    const row = $(selector);
    row.replaceChildren();
    row.setAttribute('aria-label', code ? H.rhythm(code) : 'Waiting for your taps');
    for (const c of code.padEnd(3, '_')) {
      const beat = document.createElement('i');
      beat.dataset.length = c;
      row.append(beat);
    }
  };
  if (tapping) {
    $('#origin-label').textContent = state.composing ? 'NEW' : 'ELI';
    beats('#target-beats', state.composing ? '' : state.pattern);
    beats('#your-beats', state.echo);
  } else {
    for (const el of document.querySelectorAll('#taps strong')) {
      el.replaceChildren();
      el.removeAttribute('aria-label');
    }
  }
  $('#tape').textContent = state.tape || end ? x.bell === 1 ? 'One bell' : 'Two bells' : 'Unheard';
  $('#log').textContent = state.log || end ? x.power === 'steam' ? 'Steam only' : 'Battery only' : 'Unchecked';
  $('#tape').classList.toggle('found', state.tape || end);
  $('#log').classList.toggle('found', state.log || end);
  const candidates = end ? [state.answer] : H.candidates(state);
  const possible = candidates.length + (candidates.length === 1 ? ' match' : ' possible');
  $('#remaining').textContent = 'HARBOUR CHART  /  ' + (end ? 'CASE CLOSED' : possible.toUpperCase());
  $('#directions').textContent = 'View chart · ' + (end ? 'Case closed' : possible);
  $('#chart').dataset.outcome = state.outcome || 'open';
  $('#operator').dataset.outcome = state.outcome || 'open';
  const bankPanel = $('#wire-reply');
  bankPanel.hidden = $('.banks').hidden = !state.contact;
  $('.map').dataset.bank = state.bank || '';
  bankPanel.querySelector('b').textContent = !state.bank ? 'ELI ON THE WIRE' : state.bank.toUpperCase() + ' SHORE';
  bankPanel.querySelector('span').textContent = state.bank ?
    (state.bank === state.question ? 'Two short knocks · Yes' : 'One long knock · No') :
    (end ? 'Signal returned' : '4 · Ask west   /   6 · Ask east');
  if (returned) {
    bankPanel.querySelector('b').textContent='YOUR SIGNAL';
    bankPanel.querySelector('span').textContent=H.rhythm(state.signature);
  }
  document.querySelectorAll('.site').forEach((b, i) => {
    b.classList.toggle('out', !candidates.includes(i));
    b.classList.toggle('match', end && i === state.answer);
    b.disabled = end;
    b.setAttribute('aria-label', H.sites[i].name + ', ' + H.stamp(H.sites[i]) + ', ' + H.sites[i].power +
      (state.contact ? ', ' + H.shore(i) + ' shore' : '') +
      (candidates.includes(i) ? (end ? ', location of Eli' : ', possible') : ', ruled out'));
  });
  $('#quick').replaceChildren();
  if (end) {
    action('New case', 'reset', true);
    if (returned) action('Hear my signal', 'repeat');
  }
  else if (state.pending !== null) {
    action('Confirm', 'confirm', true);
    action('Cancel', 'cancel')
  } else if (tapping) {
    action('1 · Short', 'tap1', true);
    action('2 · Long', 'tap2', true);
    if (state.composing) action('Start again', 'signature');
    else action('Replay', 'echo');
    action('Skip', 'cancel');
  } else {
    if (state.contact && !state.bank) {
      action('4 · Ask west', 'west', true);
      action('6 · Ask east', 'east', true);
    }
    if (!state.tape) action('Play tape', 'tape');
    if (!state.log) action('Check power log', 'log');
    if (candidates.length === 1) action('Send to ' + H.sites[candidates[0]].name, 'send' + candidates[0], true);
    if (candidates.length > 1 && !state.contact) action(state.story ? 'Tell me more' : 'About Eli', 'eli');
    if (candidates.length === 2) action('Compare', 'compare');
    if ((state.tape || state.log) && !state.contact) action('Knock back', 'echo');
    if (state.contact) action(state.signature ? 'Change signal' : '7 · My signal', 'signature');
    if (state.bank) action('Replay knocks', state.question);
    if (state.tape && state.log && !state.bank) action('Hint', 'hint');
    if (state.tape && state.log) action('Replay tape', 'tape');
  }
  $('#say').disabled = end;
  $('form button').disabled = end;
  selection();
}
document.addEventListener('keydown', e => {
  if (state.contact && e.key==='7' && !state.outcome && state.pending===null && !$('#restart').open &&
      e.target!==$('#say') && !e.defaultPrevented && !e.repeat && !e.altKey && !e.ctrlKey && !e.metaKey) {
    e.preventDefault();
    $('#quick [data-intent="signature"]')?.click();
    return;
  }
  if (state.contact && !state.bank && !state.outcome && state.pending === null && !$('#restart').open &&
      e.target !== $('#say') && !e.defaultPrevented && !e.repeat && !e.altKey && !e.ctrlKey && !e.metaKey &&
      ['4','6'].includes(e.key)) {
    e.preventDefault();
    $('#quick [data-intent="' + (e.key === '4' ? 'west' : 'east') + '"]')?.click();
    return;
  }
  if (state.echo === null || $('#restart').open || e.target === $('#say') ||
    e.defaultPrevented || e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
  const action = new Map([['1', 'tap1'], ['2', 'tap2'], ['0', state.composing ? 'signature' : 'echo'], ['Escape', 'cancel']]).get(e.key);
  if (!action) return;
  e.preventDefault();
  $('#quick [data-intent="' + action + '"]')?.click();
});
entry('nora', state.last);
render();
