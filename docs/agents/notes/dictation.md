# Dictation

Code: `src/features/dictation`, `src/features/usage/server/metered-transcription.ts`.

- **`microsoft/mai-transcribe-2.5` reads Ogg with Opus, but no WebM and no MP4,** and WebM is what Chromium records. `to-ogg.ts` copies the Opus packets into an Ogg file with mediabunny, without encoding anything again.
- **Measured on 31 December 2026:** 43 seconds of German with English technical terms, spoken by a synthetic voice and recorded by Chromium, came back without a wrong word in 1.6 s for $0.0012. Voxtral did the same for $0.0026. A real voice in a noisy room wasn't measured.
- **Who keeps nothing:** of the Gateway's transcription models only Microsoft's and Mistral's had zero data retention, which every call asks for.
- **A browser that can record Opus in neither WebM nor Ogg** gets a plain text field. By its documentation that is Safari before 18.4; no Safari or Firefox was tried.
- **Vercel refuses a request over 4.5 MB.** At 32 kbit/s ten minutes are 2.4 MB, so the button stops there.
- **mediabunny is in `serverExternalPackages`:** bundled into two chunks it warns that it may not work.
- **The recording is stored nowhere,** so it must not go through a workflow, whose steps keep their input.
- **Tests:** Chromium's `--use-fake-device-for-media-stream` beeps, which is enough for the mock; `--use-file-for-fake-audio-capture=<wav>` plays a file for a real call.
