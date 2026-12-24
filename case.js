// Shared by the offline chart and the phone relay. Only this module owns the solution.
(function(root, factory) {
  if (typeof module === 'object') module.exports = factory();
  else root.Harbor = factory();
})(globalThis, () => {
  'use strict';
  const sites = [
    { name: 'North Light', bell: 1, power: 'battery', match: /\b(north|light|lighthouse|light house)\b/ },
    { name: 'Salt Mill', bell: 1, power: 'steam', match: /\b(salt|mill|mills)\b/ },
    { name: 'Dry Dock', bell: 2, power: 'steam', match: /\b(dry|dock|drydock|docks)\b/ },
    { name: 'Ferry Gate', bell: 2, power: 'battery', match: /\b(ferry|fairy|gate)\b/ }
  ];
  const intro =
    'Greyhaven Radio. Nora here. My brother Eli is missing. Four call boxes, one rescue boat. His last tape or the power log first?';
  // Eli's family signal is independent of the station. Hearing or matching
  // it cannot reveal a location, place an order or confirm a dispatch.
  const patterns = Object.freeze(['121', '212', '112', '221', '211', '122']);
  const rhythm = code => [...code].map(c => c === '1' ? 'short' : 'long').join(', ');
  const shore = i => i % 2 === 0 ? 'west' : 'east';
  const intents = ['tape', 'log', 'map', 'eli', 'echo', 'west', 'east', 'shore', 'repeat', 'help', 'hint', 'compare', 'reset', 'confirm', 'cancel', 'other',
    ...sites.flatMap((_, i) => ['inspect' + i, 'send' + i])
  ];
  const fresh = (answer = 2, pattern = patterns[0]) => ({
    answer,
    pattern,
    echo: null,
    composing: false,
    signature: null,
    contact: false,
    bank: null,
    question: null,
    lastEcho: null,
    attempts: 0,
    tape: false,
    log: false,
    story: 0,
    pending: null,
    outcome: null,
    turn: 0,
    last: intro,
    lastCue: 0
  });
  const candidates = s => sites.map((_, i) => i).filter(i =>
    (!s.tape || sites[i].bell === sites[s.answer].bell) && (!s.log || sites[i].power === sites[s.answer].power) &&
    (!s.bank || s.bank === shore(i))
  );
  const stamp = x => x.bell === 1 ? 'one bell' : 'two bells';
  const describe = x => x.name + ', ' + stamp(x) + ', ' + x.power + '.';

  function parse(text) {
    const t = text.toLowerCase().replace(/['’]/g, "'").replace(/[^a-z0-9 ']/g, ' ').replace(/\s+/g, ' ').trim();
    if (/^(start over|play again|try again|reset|new case|restart)( please)?$/.test(t)) return 'reset';
    if (/^(no|stop|don't|dont|cancel|hold|wait|abort|negative|never mind|nevermind|not yet)\b/.test(t))
      return 'cancel';
    if (
      /^(yes|yes please|yes send it|yes go ahead|confirm|confirmed|confirm it|send it|do it|go ahead|affirmative)$/
      .test(t)) return 'confirm';
    if (/^(?:my signal|our signal|my knocks|make a signal|teach him my signal)( please)?$/.test(t)) return 'signature';
    if (t === 'skip') return 'cancel';
    const taps = t.replace(/^(?:i hear|tap|try|it was|the pattern is) /, '')
      .replace(/\b(?:one|short)\b/g, '1').replace(/\b(?:two|long)\b/g, '2').replaceAll(' ', '');
    if (/^[12]{1,3}$/.test(taps)) return 'tap' + taps;
    if (/^(?:please )?(?:knock back|knock|tap back|echo|play (?:the )?knocks|call him back|tap the line)( please)?$/.test(t))
      return 'echo';
    const matches = sites.map((_, i) => i).filter(i => sites[i].match.test(t));
    if (!matches.length) {
      const west = /\b(west|western|westside)\b/.test(t);
      const east = /\b(east|eastern|eastside)\b/.test(t);
      if (west || east || /\b(shore|bank|which side)\b/.test(t)) {
        if (west === east || /\b(not|never|isn't|isnt|aren't|arent|send|boat|dispatch)\b/.test(t)) return 'shore';
        return west ? 'west' : 'east';
      }
    }
    if (matches.length === 2 && !/\b(send|dispatch|launch|choose|pick|boat to)\b/.test(t))
      return 'compare' + matches.join('');
    if (matches.length > 1) return 'map';
    if (matches.length) {
      const sending =
        /\b(send|dispatch|choose|pick|rescue|boat to|head to|go to|sail|try|launch|take the boat to)\b/.test(
          t) &&
        !/\b(don't|dont|not|never|should|could|would|cancel|wait|hold|stop|what if|why|did|maybe|unsure|uncertain)\b/.test(t);
      return (sending ? 'send' : 'inspect') + matches[0];
    }
    if (/\b(repeat|again|pardon|what did you say)\b/.test(t) && !/tape|record|log|bell|power/.test(t))
      return 'repeat';
    if (/\b(tape|listen|bell|bells|audio|recording|heard|hear|sound|message|replay|record|signal|chimes?)\b/
      .test(t)) return 'tape';
    if (
      /\b(log|ledger|power|energy|grid|blackout|battery|batteries|steam|electricity|outage|generator|voltage|lights)\b/
      .test(t)) return 'log';
    if (/\b(compare|difference|different|distinguish|tell them apart|which of the two)\b/.test(t))
      return 'compare';
    if (/\b(hint|deduce|clue|clues|narrow|left|think|solution|solve|where|summary|recap)\b/.test(t))
      return 'hint';
    if (/\b(chart|map|location|locations|options|stations|list|boxes|sites|places|harbor|harbour)\b/.test(t))
      return 'map';
    if (/\b(eli|brother|missing|happened|nora|who|when|why|story|tell me more)\b/.test(t)) return 'eli';
    if (/\b(help|how|hello|hi|rules)\b/.test(t)) return 'help';
    return 'other';
  }

  function step(state, intent, tone = 'neutral') {
    if (intent === 'reset') return fresh((state.answer + 1) % 4,
      patterns[(patterns.indexOf(state.pattern) + 1) % patterns.length]);
    if (intent === 'repeat') return { ...state, turn: state.turn + 1 };
    if (state.outcome) return state;
    const s = { ...state, turn: state.turn + 1, pending: null, lastCue: 0, echo: null, composing: false, lastEcho: null };
    const x = sites[s.answer],
      where = Number(intent.slice(-1)),
      target = sites[where];
    const next = () => candidates(s).length === 1 ? 'Where should I send the boat?' :
      !s.tape ? 'Ask me to play the tape.' : !s.log ? 'Ask me to check the power log.' :
      'Where should I send the boat?';
    const say = last => ({ ...s, last });
    const lead = tone === 'kind' ? 'Thanks. My hands are shaking. ' : tone === 'urgent' ? 'Copy. ' : '';
    const invite = !s.contact ? ' Say knock back to answer him.' : '';
    const ask = 'Ask him, are you on the west shore? Or press four for west, six for east.';
    // Caller chooses an optional return signal. No clue or station is
    // inferred from it. Only explicit speech or keys can enter this mode.
    if (intent === 'signature') {
      if (!s.contact) return say('Let me reach Eli first. Say knock back.');
      if (state.pending !== null) return say('Holding the boat. Say my signal again to teach Eli a rhythm.');
      s.composing = true;
      s.echo = '';
      return say('Give him a signal he can send you from the boat. Any three knocks. One for short, two for long, or say them out loud.');
    }
    if (state.composing && /^tap[12]{1,3}$/.test(intent)) {
      const code = state.echo + intent.slice(3);
      if (code.length !== 3) {
        s.echo = code.length > 3 ? '' : code;
        s.composing = true;
        return say(code.length > 3 ? 'Start again with three knocks.' : code.length===1 ? 'Two more.' : 'One more.');
      }
      s.signature = code;
      return say('He has your signal. Listen for it on the rail. ' + next());
    }
    if (state.composing && intent === 'cancel') return say('Leaving the signal as it was. ' + next());
    if (['west', 'east', 'shore'].includes(intent)) {
      if (!s.contact) return say('I need him on the wire first. Say knock back, then copy his rhythm.');
      if (intent === 'shore') return say(s.bank ? 'He signalled the ' + s.bank + ' shore. ' + next() : ask);
      s.bank = shore(s.answer);
      s.question = intent;
      const yes = s.bank === intent;
      s.lastEcho = yes ? '11' : '2';
      const names = candidates(s).map(i => sites[i].name);
      const reply = yes ? 'Two quick taps. Yes.' : 'One long tap. No.';
      const match = names.length === 1 ? 'That leaves ' + names[0] + '. ' : names.join(' or ') + '. ';
      return say(reply + ' He’s on the ' + s.bank + ' shore. ' + match + next() + (s.signature ? '' : ' Or say my signal or press seven to teach him your own knocks.'));
    }
    if (intent === 'echo' || /^tap[12]{1,3}$/.test(intent)) {
      if (s.contact) return say('I can still hear him tapping. He knows we heard him. ' + next());
      if (intent === 'echo' || state.echo === null) {
        s.echo = '';
        s.lastEcho = s.pattern;
        return say('Our childhood code. Tap it back. One for short, two for long. I heard ' +
          rhythm(s.pattern) + '. Use the keys or say the rhythm.');
      }
      const attempt = state.echo + intent.slice(3);
      if (attempt.length < 3) {
        s.echo = attempt;
        return say(attempt.length === 1 ? 'Two more.' : 'One more.');
      }
      s.attempts++;
      if (attempt !== s.pattern) {
        s.echo = '';
        s.lastEcho = s.pattern;
        return say('Only static. Try again. ' + rhythm(s.pattern) + '. One is short. Two is long.');
      }
      s.contact = true;
      s.lastEcho = '11';
      return say('Two quick taps! That means "I hear you." He can answer us. ' + ask);
    }
    if (intent === 'cancel' && state.echo !== null) return say('I’ll leave his line open. ' + next());
    if (intent === 'tape') {
      s.tape = true;
      s.lastCue = x.bell;
      const count = x.bell === 2 ? 'Two bells.' : 'Just one bell.';
      const boxes = x.bell === 1 ? 'North Light or Salt Mill.' : 'Dry Dock or Ferry Gate.';
      return say(lead + count + ' That’s the call box opening. ' + boxes + invite + ' ' + next());
    }
    if (intent === 'log') {
      s.log = true;
      const live = x.power === 'steam' ?
        'the batteries died. Only the steam lines at Salt Mill and Dry Dock were live.' :
        'the steam lines failed. Only North Light and Ferry Gate had battery power.';
      return say(lead + 'At eleven forty-seven, ' + live + ' ' + next());
    }
    if (intent === 'eli') {
      s.story++;
      const memory = s.story === 1 ?
        'Eli fixes the harbor phones. At eleven forty-seven he whispered, “The water’s coming in.” Then the line went dead.' :
        'He wears a yellow coat. Says I could spot it through a mile of fog. I’m counting on that tonight.';
      return say(lead + memory + ' ' + next());
    }
    if (intent === 'map') return say(sites.map(describe).join(' ') + ' ' + next());
    if (/^compare(?:[0-3][0-3])?$/.test(intent)) {
      // Disclose station properties freely but compare them only with evidence
      // the caller has actually obtained. A comparison never queues the boat.
      const remaining = candidates(s);
      const pair = intent === 'compare' ? remaining : intent.slice(-2).split('').map(Number);
      if (pair.length !== 2) return say('Name two stations for me to compare. ' + next());
      const [a, b] = pair.map(i => sites[i]);
      const possible = pair.filter(i => remaining.includes(i));
      if (!possible.length) return say('Neither fits. ' + remaining.map(i => sites[i].name).join(' or ') +
        ' still fits the evidence. ' + next());
      if (possible.length === 1) {
        const other = pair.find(i => i !== possible[0]);
        const reason = s.bank && shore(other) !== s.bank ?
          'Eli tapped out the ' + s.bank + ' shore. ' + sites[other].name + ' is on the ' + shore(other) + ' shore.' :
          s.tape && sites[other].bell !== x.bell ?
          'We heard ' + stamp(x) + '. ' + sites[other].name + ' has ' + stamp(sites[other]) + '.' :
          'The ' + sites[other].power + ' line at ' + sites[other].name + ' was down.';
        return say(sites[possible[0]].name + ' fits better. ' + reason + ' ' + next());
      }
      if (a.bell === b.bell) return say('Both have ' + stamp(a) + '. ' +
        a.name + ' runs on ' + a.power + ', ' + b.name + ' on ' + b.power + '. Ask me to check the power log.');
      if (a.power === b.power) return say('Both run on ' + a.power + '. ' +
        a.name + ' has ' + stamp(a) + ', ' + b.name + ' has ' + stamp(b) + '. Ask me to play the tape.');
      return say(describe(a) + ' ' + describe(b) + ' Either clue can tell them apart. ' + next());
    }
    if (intent === 'hint') {
      const choices = candidates(s).map(i => sites[i].name);
      return say(choices.length === 1 ? 'Only ' + choices[0] + ' fits the evidence. Say send to ' + choices[0] +
        ' to choose it.' :
        'I still have ' + choices.join(' or ') + '. ' + next());
    }
    if (intent.startsWith('inspect') && target) {
      const fits = candidates(s).includes(where);
      const conflict = s.bank && shore(where) !== s.bank ? 'Wrong shore. Eli signalled ' + s.bank + '.' :
        s.tape && target.bell !== x.bell ? 'The bell count rules it out.' :
        'It had no power when Eli called.';
      return say(describe(target) + ' ' + (fits ? 'Still possible. Say send to ' + target.name +
        ' to choose it.' : conflict + ' ' + next()));
    }
    if (intent.startsWith('send') && target) {
      s.pending = where;
      const warning = !candidates(s).includes(where) ? 'That goes against our evidence. ' :
        candidates(s).length > 1 ? 'We haven’t checked both clues. ' : '';
      return say('Send our only boat to ' + target.name + '? ' + warning + 'Say confirm or cancel.');
    }
    if (intent === 'confirm' && state.pending !== null) {
      const win = state.pending === s.answer;
      s.outcome = win ? 'rescued' : 'missed';
      s.pick = state.pending;
      const sighting = s.story > 1 ? 'You remember the yellow coat? There it is!' :
        'There! I see his yellow coat.';
      if (win && s.signature) s.lastEcho = s.signature;
      const acknowledgment = s.signature ? 'Hear that on the rail? Your signal. He kept it all the way home. ' : s.contact ? 'He’s tapping twice on the rail. That’s for you. ' : '';
      const ending = win ? sighting + ' Eli’s aboard. ' + acknowledgment + 'Thank you for bringing him home. ' :
        'No sign of him there. Another crew found Eli at ' + x.name + ' just before high tide. ';
      const trail = s.bank && (s.tape || s.log) ? 'the ' + s.bank + ' shore and ' +
        (s.tape ? stamp(x) : x.power + ' power') : stamp(x) + ' and ' + x.power + ' power';
      return say(ending + x.name + ' was the only match for ' + trail + '. Say new case to play again.');
    }
    if (intent === 'cancel') return say('Holding the boat. ' + next());
    if (intent === 'confirm') return say(
      'I need a destination first. Say send to a station by name, or ask for the map.');
    return say((intent === 'help' ? 'Ask about Eli, the tape, the power log or the map. ' :
        'I didn’t catch that. ') +
      (s.tape && s.log ? 'Say send to a station by name, or ask for a hint.' : next()));
  }
  return { sites, intro, intents, fresh, candidates, parse, step, stamp, patterns, rhythm, shore };
});
