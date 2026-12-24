# Managed Node deployment

## What the December 24 test established

A separate temporary Node.js 24.24.0 application on the intended hosting plan served HTTPS and accepted a browser WSS connection. Four fixed test replies arrived at 1.4, 23.6, 45.9 and 68.1 seconds after the browser began the test. The connection closed normally with code 1000. The placeholder was restored, the app stopped and the test path returned 404. This was a single active connection with periodic traffic. It says nothing about speech latency, a six-minute call, idle connections, provider authentication or the number of application workers.

## Before a real call

1. Use a dedicated private application directory outside the web root. Keep the stopped check separate. Deploy only runtime code and the reviewed package manifest and lockfile. Exclude recordings, test data, notes, logs and all environment files. Use Node 24 in production mode.
2. Set the startup file to `app.cjs`. The host may import that file and take over its first HTTP listener. For a normal local process, `npm start` still works. Keep the default loopback binding.
3. Install the packages with a networked npm client, review the lockfile, then use `npm ci --ignore-scripts` for subsequent installs. Run the tests in a private staging copy with the installed dependencies. Never set `TEST_WS_BUNDLE` in production.
4. Supply the private environment values listed in the README. The public origin must exactly match the signed HTTPS endpoint without a path or trailing slash. Keep both Twilio and model credentials outside the web root. Run the preflight before routing a number.
5. Confirm a single worker for this release. Webhook tickets, one-use codes and chart pairing live in memory. Separate workers cannot consume each other's tickets. Confirm the proxy permits a full call, including idle periods and the signature header. Avoid logging the path after `/relay/`.
6. Save the host's default index before enabling the game. It overrides the application home page when present. Check that GET and HEAD on `/healthz` return 204, the home page is the game, and a WAV clue plays. The empty 204 response only confirms that the HTTP server is up.
7. Only after budget and caller approval, route a test number to POST `/voice`. Verify that the actual caller hears the story, can interrupt, can use the keypad, can play a clue and can complete the rescue. Test a second caller, chart pairing and a clean disconnect. Record timings without phone numbers or speech.

## Rollback

Restore the number's prior routing first. End test sessions, stop the managed application, put the saved placeholder back and check that the liveness URL no longer returns 204. Remove the deployment's private environment values if the service is retired.
