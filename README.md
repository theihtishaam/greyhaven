# Greyhaven Radio · The Last Transmission

**[Play the browser edition](https://greyhaven.ababiltechnology.com/) · [How the phone service works](#telephone-design) · [Test results](VERIFICATION.md)**

You taught a missing man three knocks. Now you hear them through the cable a rescue captain is about to cut. How fast can you get him to stop?

An interactive radio mystery by Ihtisham Ahmad for the Twilio Voice AI Hackathon, Track 2, The Voice-First NPC. Turn on sound for the bells and knocks, or follow the captions. No sign-in or microphone is needed.

![The four possible stations on the Greyhaven chart](docs/opening.png)

**What is live?** The browser game runs locally with written dialogue and a phrase parser. The telephone server is included here. Its protocol tests use simulated calls and model replies. Real Twilio calls, speech quality, model inference and latency still need a live test.

## Try it in a browser

For the latest tested standalone game, open a successful **main** run in [Greyhaven checks](https://github.com/theihtishaam/greyhaven/actions/workflows/test.yml). Sign in to GitHub, download **greyhaven-browser** under Artifacts, unzip it and open `index.html`. The artifact contains just the game. It does not include the phone server.

Choose **Talk to Nora**, type “play tape” and press **Send**, or use the **Play tape** button. Count the bells, listen for Eli's knocks and answer him. If you prefer to play offline, open `index.html` from a local copy. English device speech is optional. The original two-knock mystery remains in `classic.html`.

<details>
<summary>Stuck? Reveal a walkthrough for the first case</summary>

1. Choose **Hear Eli**. Type “Stay with me” to reassure Nora. Ask “Why that radio?” twice. Try “Tell him the kettle is on.”
2. Play the tape. Listen for the number of bells. Select **Knock back** and repeat the three sounds with 1 for short and 2 for long. For the first browser case use **1 2 1**.
3. Ask about either shore. Two quick taps mean yes, a long knock means no. Choose **My signal** or press 7 and invent a three-beat signature. Try **2 1 2**.
4. Propose the station. Defend the choice with two independent facts. The first browser case accepts “two bells and west shore.” The captain reads back the destination. You can still cancel.
5. Confirm, then choose. Cut the cable for a lifeboat rescue or stop the engine and follow the signal. Listen to Eli’s answer.
6. Try saving a rhythm and returning. The location and code can change. For a different route, use the power log and one other clue instead of asking about the shore.

</details>

![The rescue sequence on the Greyhaven chart](docs/rescue.png)

[See the mobile layout](docs/mobile.png) · [Reveal one ending](docs/ending.png)

## What the caller controls

| Moment | Choice | Effect |
| --- | --- | --- |
| Nora loses her composure | Offer support, admit fear or ask about home | Nora’s reply and the ending can acknowledge the conversation. |
| Eli can only tap | Repeat his pattern by speech or keypad, then give him a new one | His reply carries the caller’s own three beats. |
| The boat needs a destination | State two clues and confirm the read-back, or cancel | The captain warns about a contradictory destination. Confirming it sends the crew to an empty station. |
| The propeller snags | Speak over Reed with “Stop!” or let him finish | A genuine interrupt event followed by a stop changes the rescue. A caller who waits still has a way to save Eli. |
| The crew returns | Choose whether to keep the rhythm | A one-use code can bring the signal back on a subsequent call. |

Five written conclusions include an interrupted rescue, a personal signal returned, a standard recovery, a lifeboat recovery and a diversion. There is no real dispatch.

## Talk to Nora

Select **Talk to Nora** in the header to type one message or dictate it on a supported device. Try “play tape”. The game waits for **Send** before applying the command. On-device dictation requires local US English recognition and its installed language pack. It never switches to a cloud speech recognizer. The standalone edition makes no API calls. Device speech is optional.

### Live browser calling

The server version adds a separate **Start voice call** control when configured. A new call starts a separate case. Mute, the 12-key pad and End call are available during a call. Closing the panel disconnects, leaving the local case in place. Browser calls are disabled by default. The hosted static game has no token endpoint.

1. Install the pinned dependencies, including the Voice JavaScript SDK. Use the [managed Node instructions](docs/hosting.md) to serve this project through a single HTTPS origin, including WebSocket upgrades. Serve the Node homepage instead of the static build for this mode.
2. Configure a dedicated TwiML App with Voice Request URL set to the public origin plus `/browser/voice` using POST. Set a separate incoming phone number webhook to `/voice`. Both paths use the same signed Conversation Relay session. Do not configure any forwarding or dialing behavior in the app.
3. Supply a US1 API key and secret for the same account and the dedicated app SID in the private environment. Set `ENABLE_BROWSER_CALLS=1` only when Conversation Relay access, an AI backend, the number and a usage budget have been confirmed. No secret belongs in client HTML.
4. Set provider spending alerts and access controls at the proxy before enabling. Each same-origin POST issues a 90-second, outgoing-only token with a random identity. The signed app webhook consumes that identity once. Default limits are three grants per minute and twenty per hour across this process. These limits reset on restart and are not a spending cap.
5. Test a consenting caller’s microphone, cancellation during setup, interruptions, keypad, mute, recovery and hang-up. A successful simulated run does not verify provider routing. To turn off browser access, unset the flag and restart.

## Telephone design

```mermaid
flowchart TD
  P["Caller"] <--> T["Twilio Voice and Conversation Relay"]
  T <-->|"Signed HTTPS and WSS"| S["Node call session"]
  S -->|"Ambiguous utterance and limited context"| M["Structured AI interpreter"]
  M -->|"Intent and tone"| D["Case rules and authored dialogue"]
  S -->|"Commands, digits and interruptions"| D
  D -->|"Voice token and optional WAV"| T
  D -->|"Public clues only"| C["Optional paired chart"]
  D -->|"Opt-in rhythm only"| R["One-use return code"]
```

- `server.js` handles authenticated webhooks, issues a single-use WebSocket path, checks the account and call during setup, serves the interface from an allowlist and supplies 12 original WAV cues.
- `operator.js` owns an independent session per call. It cancels stale inferences on barge-in. A shortened destination read-back forces another confirmation. Direct controls and DTMF stay local. The session has a six-minute cap, a 60-turn input limit and one reminder per silence.
- `relay.js` classifies ambiguous speech through an OpenAI model with strict structured output. The model can infer an indirect shore question, a family topic or an emotional cue. It cannot invent the location, supply keypad input or authorize a launch. A timeout at 1.8 seconds falls back to local handling. After two failures the operator pauses inference for eight seconds.
- `case.js` defines the geography, matching and two-way taps. `story.js` controls voices, evidence, case history and the endings. `tape.js` produces the same original bell and knock cues in the browser and on the telephone.
- `console.js`, `map.js` and `coast.css` provide the local rehearsal and optional read-only chart. A browser session never needs to hear the call. The browser and phone have separate memory.

## Run and test

Use Node.js 22.14 or newer. The following commands need no dependencies or credentials. The build writes a self-contained browser game to `dist/index.html`. Only this file goes on a static website.

```sh
npm test
npm run build:web
```

To test the phone protocol and browser UI, install dependencies on a networked machine and review the generated lockfile before release.

```sh
npm install --ignore-scripts
npm run test:wire
npm install --no-save --ignore-scripts playwright@1.62.1
npm run test:browser
```

The browser checks require local Google Chrome. Set the environment variable `GREYHAVEN_SCREEN=1` when running the wire suite to include browser-to-call pairing. The bundled transport switch in the test files is for offline testing only. Do not set `TEST_WS_BUNDLE` on a server. Production uses the installed Twilio request validator and ws. The legacy `npm run rehearse` command tests the original episode.

## Private deployment checklist

For a managed Node application use [the hosted startup and rollback instructions](docs/hosting.md). The public connection test ran a separate temporary service. The game and its provider keys were never part of that test.

1. Confirm the account has paid or promotional access to Conversation Relay, a dedicated voice number, an approved AI backend, and an agreed spending limit. Complete [Twilio onboarding](https://www.twilio.com/docs/voice/conversationrelay/onboarding). Review terms and provider settings before using any credits.
2. Supply `PUBLIC_ORIGIN`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `OPENAI_API_KEY` and `OPENAI_MODEL` through private server configuration. Use a model compatible with Chat Completions and strict JSON schemas. See `.env.example`. A local `.env` must stay private.
3. Run `node --env-file=.env readiness.cjs`, then `node --env-file=.env server.js`. If the host injects environment variables, use `npm run preflight` and `npm start`. Preflight checks local configuration and dependencies only.
4. Use one Node process on loopback port 8080 by default behind public HTTPS with WebSocket upgrades. The state is in memory. A static site alone cannot run the phone service. Retain methods, paths and signing headers. Set proxy timeouts above six minutes. Apply edge rate limits, redact relay paths and disable request-body logging.
5. Point the number’s incoming voice webhook at the public HTTPS origin plus `/voice` via POST. Proxy `/relay/<id>` as WSS. Route `/audio/*.wav`, the UI and the two same-origin POST routes `/bridge/join` and `/bridge/chart` through this server. Never expose the working directory.
6. Test with an authorized handset. Check all people sound distinct, particularly after switching between Nora, Reed and Eli. Verify no speech overlaps a clue. Test barge-in, pauses, name recognition, indirect questions, both forms of rhythm entry, secrets, pairing, two simultaneous calls, graceful hangup and reset. Use the [release record](VERIFICATION.md) for acceptance checks.

## Privacy and limits

The server does not request recordings or keep an application transcript. Twilio and its configured providers process speech. Selected bounded utterances and limited case context go to the model with `store: false`. Providers have their own policies. Keep personal information and real emergencies off this fictional line. The browser rehearsal keeps the transcript in page memory.

Say **show chart** to request a single-use eight-digit code valid for 90 seconds. A new invitation invalidates the previous viewer. A paired screen receives the stage, speaker, turn count, clues, candidate stations, route and outcome. It receives no dialogue, caller identifiers or precise signature. Viewing ends on disconnect or after at most six minutes. The browser uses an in-memory viewing key.

After finishing with a personal rhythm, **save signal** opts into up to 24 hours of in-process retention behind a single-use code. Say **restore signal** in a fresh case and use the keypad. **Forget signal** revokes the code issued on that call. Expiry, redemption and a process restart can remove access. The browser equivalent saves just the rhythm and expiry locally, expires it on access and permits deletion.

[MIT license](LICENSE) · [Twilio message formats](https://www.twilio.com/docs/voice/conversationrelay/websocket-messages) · [TwiML settings](https://www.twilio.com/docs/voice/twiml/connect/conversationrelay) · [Official challenge](https://twilio.devpost.com/)
