# Greyhaven Radio · What has been tested

## Browser game, 24 December 2026

The [public game](https://greyhaven.ababiltechnology.com/) reached **Back on deck** on the hosted site. That playthrough followed the tape, echoed the signal, proposed Dry Dock, gave two pieces of evidence and stopped the engine before pulling Eli up.

The downloadable source and standalone build have separate automated browser checks. Chrome loaded the game offline at 320, 390, 768, 1024 and 1440 pixels. The test reached **Signal returned** with a custom rhythm, forgot that saved rhythm on request and reached **Against the tide** in the next case. No microphone access is required.

[Run 51481105730](https://github.com/theihtishaam/greyhaven/actions/runs/51481105730) passed 65 project checks, then rebuilt the standalone game and passed both browser checks. The token tests used a local test key and the official Twilio package. No provider call was placed.

## Talk to Nora checks

The browser tests use simulated local recognition and Twilio device events. They cover reviewing a transcript, editing and typing after permission denial, showing the keypad, muting and disconnecting. Server checks cover short-lived grants, signed requests and one-time use. No live conversation, microphone accuracy or provider round trip is established by these checks.

## Clean installation on GitHub Actions

[Run 1 on commit 8660304](https://github.com/theihtishaam/greyhaven/actions/runs/51469046662) passed all 59 checks with no skips, then rebuilt the standalone game and passed its browser check. The Linux runner installed the official Twilio SDK and ws from npm. The tests exercised the SDK's signature validation on synthetic requests, simultaneous calls, interruptions, keypad input, replay and disconnection over loopback. The run needed no phone number, private provider credentials or live model.

## Telephone simulation

The combined local run passed 59 tests. One test explored 768 synthetic paths across four stations, six starting signals, eight player rhythms, two shore questions and two interruption states. Other tests cover all five endings, two simultaneous callers, a delayed model reply, a cut-off read-back, opt-in memory and a chart viewer losing access at hangup.

The local run used HTTP and WebSocket traffic on loopback, synthetic call identifiers, a test signature validator, a bundled WebSocket transport and a scripted model. A [separate hosting check](docs/hosting.md) exchanged four fixed messages over a 68-second secure WebSocket connection. Neither test placed a call or measured speech quality.

## Repeat the checks

Follow [Run and test](README.md#run-and-test). With the listed dependencies installed, the default wire tests exercise the Twilio SDK's validator and the ws package with synthetic requests. To include the paired browser, set `GREYHAVEN_SCREEN=1`. To repeat the standalone browser check, build the site, set `DRAMA_ENTRY=dist/index.html` and run `node --test experience.cjs`. Keep provider credentials out of test environments.

## Live acceptance checks still open

- Call from an authorized handset, play the clue, speak an indirect question and verify that the configured model responded. Check turn-taking and whether each voice remains distinct.
- Interrupt a destination read-back and verify that it repeats before launch. Interrupt Reed at the cable and listen for the player's rhythm.
- Complete a rescue by phone alone. Try keypad entry, silence, a wrong clue and a second caller. Verify the optional chart disconnects and a one-use return code works exactly once.
- Measure audible reply delay from the end of speech. Server queue timing excludes speech recognition, synthesis and the phone network.

Record only consented material. Keep phone numbers, codes, voice data and account details out of public test reports.
