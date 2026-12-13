# Changelog

## [0.1.7](https://github.com/florianportscher/project-mastery/compare/project-mastery-v0.1.6...project-mastery-v0.1.7) (2026-12-12)


### Features

* **agent:** case trace prints a chat's model calls as text or an html page ([#523](https://github.com/florianportscher/project-mastery/issues/523)) ([9278dc3](https://github.com/florianportscher/project-mastery/commit/9278dc3287e4c6a21e57c89f788dc24699d25c39))
* answer forms, a task in parts with a field and a verdict per part ([#462](https://github.com/florianportscher/project-mastery/issues/462)) ([a173fc3](https://github.com/florianportscher/project-mastery/commit/a173fc397dfd6ef53278798861dce76cc732832a))
* Hint and Show the solution on each part of an open Question ([#464](https://github.com/florianportscher/project-mastery/issues/464)) ([186cd3d](https://github.com/florianportscher/project-mastery/commit/186cd3dfb84e8a198996e76b4c67f04a781a0ab3))
* observations close only when a later run shows them gone ([#491](https://github.com/florianportscher/project-mastery/issues/491)) ([b8e2773](https://github.com/florianportscher/project-mastery/commit/b8e27731271f13801d11f3d178286857b753bac4))
* read cases, replay their calls, and turn them into observations with /analyze ([#424](https://github.com/florianportscher/project-mastery/issues/424)) ([6fed0e8](https://github.com/florianportscher/project-mastery/commit/6fed0e8625c917628d6ae759426598e80053130d))
* remove the time estimates from the today card ([#456](https://github.com/florianportscher/project-mastery/issues/456)) ([fa14b6c](https://github.com/florianportscher/project-mastery/commit/fa14b6ca21da2fbac078df502d5844c819f39df0))
* reserve several old exams for the final Mock exams ([#461](https://github.com/florianportscher/project-mastery/issues/461)) ([d6c5898](https://github.com/florianportscher/project-mastery/commit/d6c5898632c8d5089876a5c81e404936a7598bee))
* rewrite tutor instruction lines to match good tutoring ([#454](https://github.com/florianportscher/project-mastery/issues/454)) ([2442252](https://github.com/florianportscher/project-mastery/commit/2442252d1c9cd3753278dda1c0b4f29da9daa8e5))
* tell the Student that working earns points in a Mock exam ([#463](https://github.com/florianportscher/project-mastery/issues/463)) ([4888ad1](https://github.com/florianportscher/project-mastery/commit/4888ad17dc1fe5a3e09d80ff6ea48ee5fc79dfb4)), closes [#460](https://github.com/florianportscher/project-mastery/issues/460)
* the shift runs analyses and routines as their own sessions, with agent test runs last ([#493](https://github.com/florianportscher/project-mastery/issues/493)) ([5642a30](https://github.com/florianportscher/project-mastery/commit/5642a30e2bec8a1aafa3968811dd22c209c6ae01))
* **tracing:** record reasoning tokens of model calls in langfuse ([#525](https://github.com/florianportscher/project-mastery/issues/525)) ([40404ff](https://github.com/florianportscher/project-mastery/commit/40404ff4144290ed8d1a246660c856488ed643f7))
* tutor Chats, title and grading in the Course language ([#457](https://github.com/florianportscher/project-mastery/issues/457)) ([3b40165](https://github.com/florianportscher/project-mastery/commit/3b401654f4fa483e06720534dd07e7576fe5702d))
* **tutoring:** each part asks one point, graded against an expected answer shown after Submit ([#540](https://github.com/florianportscher/project-mastery/issues/540)) ([261e7b5](https://github.com/florianportscher/project-mastery/commit/261e7b5767ea8b9b7087a0e6d3993ceeed0f20ad))
* **tutoring:** open wrong ideas are asked first in the next session, and Topic notes are no longer cut off ([#542](https://github.com/florianportscher/project-mastery/issues/542)) ([7adec74](https://github.com/florianportscher/project-mastery/commit/7adec746899c7f969b5ed96dc379770c24b86447))
* **tutoring:** Topics no Exercise tests are groundwork, the course's Exercises come first ([#547](https://github.com/florianportscher/project-mastery/issues/547)) ([53e4e1f](https://github.com/florianportscher/project-mastery/commit/53e4e1f35fac96983870813a0099eb54b63b42ac))
* UI rework with a Setup page, a focused Course home, Student words and a studyable Topic page ([#476](https://github.com/florianportscher/project-mastery/issues/476)) ([b0c702a](https://github.com/florianportscher/project-mastery/commit/b0c702a24980561a7c61e5275b8b56c180d6653e))


### Bug Fixes

* fail a parse that reads no page and re-read unreadable pages on retry ([#455](https://github.com/florianportscher/project-mastery/issues/455)) ([f36bc5a](https://github.com/florianportscher/project-mastery/commit/f36bc5a64ef85e29bc1dd69a08b0fd88b48402ec))
* keep a tutor reply from announcing a Question card it never creates ([#465](https://github.com/florianportscher/project-mastery/issues/465)) ([f306045](https://github.com/florianportscher/project-mastery/commit/f3060455f4578d12d4e42a93ea19988f20d1d1b3))
* polish the course, setup and chat pages ([#566](https://github.com/florianportscher/project-mastery/issues/566)) ([ffe8b7f](https://github.com/florianportscher/project-mastery/commit/ffe8b7f4132f0593b0e675e0f71cfd9ff52fc16c))
* render math with one katex version and lift a vulnerable zod copy ([#507](https://github.com/florianportscher/project-mastery/issues/507)) ([562a8eb](https://github.com/florianportscher/project-mastery/commit/562a8ebbe07a36a01f74cbecd0ee108091940044)), closes [#505](https://github.com/florianportscher/project-mastery/issues/505)
* ship the mathjs link so deployed builds can start the math runner ([#474](https://github.com/florianportscher/project-mastery/issues/474)) ([ab58e9d](https://github.com/florianportscher/project-mastery/commit/ab58e9dd824170de514dd80f6fd31e9078e9b5ad))
* study text boxes, dictation at the cursor, theme script, Chat case, vision wording ([#458](https://github.com/florianportscher/project-mastery/issues/458)) ([8b66e90](https://github.com/florianportscher/project-mastery/commit/8b66e90d9c6db4bf141a93780e49949aab90c7f6))

## [0.1.6](https://github.com/florianportscher/project-mastery/compare/project-mastery-v0.1.5...project-mastery-v0.1.6) (2026-11-23)


### Features

* an on-demand garden routine that simplifies, breaks and proves ([#392](https://github.com/florianportscher/project-mastery/issues/392)) ([e34cdc2](https://github.com/florianportscher/project-mastery/commit/e34cdc2e54f958e9ba3eff1220288910fe1f5523))
* case archive with run labels ([#402](https://github.com/florianportscher/project-mastery/issues/402)) ([58c2689](https://github.com/florianportscher/project-mastery/commit/58c268920591932afe10f9ce871bd8ae18f1ae45))
* commands list with completeness test, staging-reset-map ([#366](https://github.com/florianportscher/project-mastery/issues/366)) ([5496d50](https://github.com/florianportscher/project-mastery/commit/5496d505a8d8c97c6c16025b9ac903df5860ac74))
* developer view of a Course's map build, for the maintainer and agents ([#340](https://github.com/florianportscher/project-mastery/issues/340)) ([5a0a552](https://github.com/florianportscher/project-mastery/commit/5a0a552ab4b04b6e4145728de635b8aa4b560ee2))
* dictate messages in the Chat and the Brief ([#338](https://github.com/florianportscher/project-mastery/issues/338)) ([7b14f7b](https://github.com/florianportscher/project-mastery/commit/7b14f7bbf523a85f35b1fbdf9af755c8cb99988b))
* Exercises as whole tasks (Exercise groups) ([#361](https://github.com/florianportscher/project-mastery/issues/361)) ([345083d](https://github.com/florianportscher/project-mastery/commit/345083d6778621552ae5f9f04de67560b289cc67))
* make knowledge map building ui feedback more verbose ([#386](https://github.com/florianportscher/project-mastery/issues/386)) ([b6e338b](https://github.com/florianportscher/project-mastery/commit/b6e338bc6d1f6182f8f1a92a7a2041dfbcba20d7))
* send a Chat or map build to the developer ([#406](https://github.com/florianportscher/project-mastery/issues/406)) ([caef3d0](https://github.com/florianportscher/project-mastery/commit/caef3d09b904be620ef635a8b76ba0b6e5d458c1))
* Topic tree from KCs, parse without Outline ([#365](https://github.com/florianportscher/project-mastery/issues/365)) ([b1ce9d9](https://github.com/florianportscher/project-mastery/commit/b1ce9d9acc68570856d20fbd6fec11f4e9a49b62))


### Bug Fixes

* **brief:** ship the Brief prompt fixes left over from [#279](https://github.com/florianportscher/project-mastery/issues/279) ([#354](https://github.com/florianportscher/project-mastery/issues/354)) ([aeb307d](https://github.com/florianportscher/project-mastery/commit/aeb307d97427f7980d807547b934db7eea29757d))
* fault states of the tutor reply and the session close ([#404](https://github.com/florianportscher/project-mastery/issues/404)) ([90d6684](https://github.com/florianportscher/project-mastery/commit/90d6684a3422b5449cfbb82b9eee73663e432b81))
* KCs sized to what a Student masters, Exercise KCs with their subject ([#373](https://github.com/florianportscher/project-mastery/issues/373)) ([b9ce4aa](https://github.com/florianportscher/project-mastery/commit/b9ce4aa5b61e22584860e4c6a4f00e6588fbba52))
* keep an upload row until its material is listed ([#339](https://github.com/florianportscher/project-mastery/issues/339)) ([bc53266](https://github.com/florianportscher/project-mastery/commit/bc53266e5f56ff3504a9b8c11c98570f8da49d98))
* reuse a stored model answer only under the prompt it came from ([#387](https://github.com/florianportscher/project-mastery/issues/387)) ([2bb8685](https://github.com/florianportscher/project-mastery/commit/2bb8685b15f4b4da8b420178e10716f73b00602d))

## [0.1.5](https://github.com/florianportscher/project-mastery/compare/project-mastery-v0.1.4...project-mastery-v0.1.5) (2026-11-19)


### Bug Fixes

* **ci:** use a Vercel CLI that accepts supportsCancellation in vercel.json ([#333](https://github.com/florianportscher/project-mastery/issues/333)) ([ddceb74](https://github.com/florianportscher/project-mastery/commit/ddceb741bd9ff6dd584ec333b9cb06c6a662f7f7))

## [0.1.4](https://github.com/florianportscher/project-mastery/compare/project-mastery-v0.1.3...project-mastery-v0.1.4) (2026-11-18)


### Features

* a Study session with a goal, a plan and a final check ([#306](https://github.com/florianportscher/project-mastery/issues/306)) ([f371420](https://github.com/florianportscher/project-mastery/commit/f371420c3915e6e94be6f8f55372fee701196008))
* **knowledge-map:** build the map with the whole map in view ([#332](https://github.com/florianportscher/project-mastery/issues/332)) ([e623f39](https://github.com/florianportscher/project-mastery/commit/e623f39f69fb9ad2010d8bc0f3e7d8874a563f19))
* **study:** collapse the session summary card by default ([#331](https://github.com/florianportscher/project-mastery/issues/331)) ([d823bc5](https://github.com/florianportscher/project-mastery/commit/d823bc54d92c0a075672eec38fae7121a04ddb26))


### Bug Fixes

* **chat:** citations open reliably, and the source pane scrolls, zooms, resizes and goes full screen ([#305](https://github.com/florianportscher/project-mastery/issues/305)) ([c6ce8b2](https://github.com/florianportscher/project-mastery/commit/c6ce8b2f19a677fac710aafc7f2b076d9478fc67))
* count all usage toward the daily limit, time-limit the answer check and keep sign-in redirects on the site ([#319](https://github.com/florianportscher/project-mastery/issues/319)) ([88029a3](https://github.com/florianportscher/project-mastery/commit/88029a39e6a70b2d7bd91afd18d72a994562319a))
* make skippedPages required so strict providers accept the page schema ([#311](https://github.com/florianportscher/project-mastery/issues/311)) ([00ebcf9](https://github.com/florianportscher/project-mastery/commit/00ebcf95edcc5e7ab0884a293ef4fa01603f50cd))

## [0.1.3](https://github.com/florianportscher/project-mastery/compare/project-mastery-v0.1.2...project-mastery-v0.1.3) (2026-11-15)


### Features

* **evals:** brief scenario runner, a second Course and eight personas ([#294](https://github.com/florianportscher/project-mastery/issues/294)) ([1194e2d](https://github.com/florianportscher/project-mastery/commit/1194e2dde47884f5e65dcb9ad0fae3940d8801a2))
* explain the app to new visitors in the README and the demo ([#307](https://github.com/florianportscher/project-mastery/issues/307)) ([355cb36](https://github.com/florianportscher/project-mastery/commit/355cb36a2f8694f990b7d517d76a53c379e894f5))
* settings dialog with name, Daily limit and appearance; remove the usage page ([#283](https://github.com/florianportscher/project-mastery/issues/283)) ([82c156e](https://github.com/florianportscher/project-mastery/commit/82c156ebd31db19b008db82523480c8c1098e38c))


### Bug Fixes

* **brief:** show the reserved exam as a row of the exam facts ([#282](https://github.com/florianportscher/project-mastery/issues/282)) ([0079224](https://github.com/florianportscher/project-mastery/commit/0079224b050fb1ba0708b28f415e4571949908c7))
* keep brief replies to one per message and polish the readme ([#263](https://github.com/florianportscher/project-mastery/issues/263)) ([d270d34](https://github.com/florianportscher/project-mastery/commit/d270d34a2ef59ece2da9a6824d82989ab915aca8))
* **tutoring:** continue from a stored grade after an interrupted reply ([#293](https://github.com/florianportscher/project-mastery/issues/293)) ([c63e4d3](https://github.com/florianportscher/project-mastery/commit/c63e4d385acd7b598ff0908fae5c9d6a9beadb00))
* **ui:** responsive fixes across the phone breakpoint ([#295](https://github.com/florianportscher/project-mastery/issues/295)) ([d571e4f](https://github.com/florianportscher/project-mastery/commit/d571e4fb32f1f24f379663d75b86c18440626f58))

## [0.1.2](https://github.com/florianportscher/project-mastery/compare/project-mastery-v0.1.1...project-mastery-v0.1.2) (2026-11-10)


### Features

* add a demo link that signs into a shared demo account ([#259](https://github.com/florianportscher/project-mastery/issues/259)) ([06a55b7](https://github.com/florianportscher/project-mastery/commit/06a55b78a7496584bd3110e9cd486cc987113766))
* let agents read the staging database ([#247](https://github.com/florianportscher/project-mastery/issues/247)) ([5b09d82](https://github.com/florianportscher/project-mastery/commit/5b09d825db8ee3f6f631ff605000e22a82f586cd))
* reliable map build and lean tutoring ([#252](https://github.com/florianportscher/project-mastery/issues/252)) ([27e1e3e](https://github.com/florianportscher/project-mastery/commit/27e1e3e2b80a265868fd01412602a4de78e30537))
* shorten the brief, make its notes count and replace the estimate with progress ([#243](https://github.com/florianportscher/project-mastery/issues/243)) ([ff67ddb](https://github.com/florianportscher/project-mastery/commit/ff67ddb513feca9f5e1d582e9326eb9db67cf80c))


### Bug Fixes

* label course and exam information as admin when reading pages ([#245](https://github.com/florianportscher/project-mastery/issues/245)) ([453376a](https://github.com/florianportscher/project-mastery/commit/453376a1a5895a338e5c531106b06fef2772f8f5))

## [0.1.1](https://github.com/florianportscher/project-mastery/compare/project-mastery-v0.1.0...project-mastery-v0.1.1) (2026-11-04)

> The LLM-judged evals listed below were removed in [#218](https://github.com/florianportscher/project-mastery/issues/218) (tag `evals-v1`) until paid models run the app; AI quality is checked by hand on the gold course meanwhile.


### Features

* add AI SDK, Vercel Workflow, Langfuse tracing and evals ([#8](https://github.com/florianportscher/project-mastery/issues/8)) ([a5c78b6](https://github.com/florianportscher/project-mastery/commit/a5c78b6572a9810b904b5b4b7076a752c93bd881))
* add app foundation for validation, UI, math and documents ([#7](https://github.com/florianportscher/project-mastery/issues/7)) ([5402fc3](https://github.com/florianportscher/project-mastery/commit/5402fc3d6ab3c9aefe7c7065b722c55bb9e49774))
* add sign-in UI and signed-in area ([#14](https://github.com/florianportscher/project-mastery/issues/14)) ([68f9c72](https://github.com/florianportscher/project-mastery/commit/68f9c725561e37f8d91b8dbf9a057c87832a8524))
* add Supabase database, auth and storage ([#9](https://github.com/florianportscher/project-mastery/issues/9)) ([e907e1e](https://github.com/florianportscher/project-mastery/commit/e907e1e3f9fd02a2bbe7f26a594558138f4b6607))
* ask open Findings in the Brief ([#90](https://github.com/florianportscher/project-mastery/issues/90)) ([c8a003c](https://github.com/florianportscher/project-mastery/commit/c8a003cb855eaab6b23f55aeeb9757dfc1012f40))
* brief the AI about the exam ([#89](https://github.com/florianportscher/project-mastery/issues/89)) ([72e3799](https://github.com/florianportscher/project-mastery/commit/72e37999979caeb5d91e4a2fcea0fd1dd1f2cb77))
* build a knowledge map of a course from its chunks ([#71](https://github.com/florianportscher/project-mastery/issues/71)) ([abb1797](https://github.com/florianportscher/project-mastery/commit/abb17971d0d6f51055be68fc5e51753cb7be7186))
* chat with the AI ([#33](https://github.com/florianportscher/project-mastery/issues/33)) ([9556966](https://github.com/florianportscher/project-mastery/commit/9556966467af9e0f8010aa2004be12b8b67fe730))
* courses, materials and attaching materials in chats ([#45](https://github.com/florianportscher/project-mastery/issues/45)) ([4fae026](https://github.com/florianportscher/project-mastery/commit/4fae02627b4af83b187fc074d310b90bfdb91391))
* develop text tasks on the Gemini API free tier ([#91](https://github.com/florianportscher/project-mastery/issues/91)) ([795fee4](https://github.com/florianportscher/project-mastery/commit/795fee499cbde23fa60350bdca69c025efe7ad9d))
* export and seed gold course snapshots ([#215](https://github.com/florianportscher/project-mastery/issues/215)) ([6f886a8](https://github.com/florianportscher/project-mastery/commit/6f886a89c4feaa555d62046f62db3b675ec5549b))
* grade submitted mock exams, results session and readiness ([#212](https://github.com/florianportscher/project-mastery/issues/212)) ([a3f856f](https://github.com/florianportscher/project-mastery/commit/a3f856fea6d4f3398a48b9f962f5bffed3de2e7d))
* keep a memory per course for the AI tutor ([#109](https://github.com/florianportscher/project-mastery/issues/109)) ([cad43b7](https://github.com/florianportscher/project-mastery/commit/cad43b716a39f5feeed169a9ffb533688b993d10))
* keep what the Materials assume as KCs without sources ([#239](https://github.com/florianportscher/project-mastery/issues/239)) ([d58f04a](https://github.com/florianportscher/project-mastery/commit/d58f04acde3b79954f15a62207728d15780d7b65))
* learn session stages, rebuild and close card ([#205](https://github.com/florianportscher/project-mastery/issues/205)) ([8f9a32b](https://github.com/florianportscher/project-mastery/commit/8f9a32b7c581c8ef9d129979e4883401de1227d9))
* map exercises to KCs, check their solutions and record findings ([#78](https://github.com/florianportscher/project-mastery/issues/78)) ([6121a96](https://github.com/florianportscher/project-mastery/commit/6121a96912b61592d3b1d845200e635fd9e95477))
* pace gateway requests in evals and price MiniMax M3.1 Flash ([#216](https://github.com/florianportscher/project-mastery/issues/216)) ([e3c9038](https://github.com/florianportscher/project-mastery/commit/e3c903864b61a52931c59d48eb5e25e999d60569))
* parse Materials into labeled, page-referenced chunks ([#60](https://github.com/florianportscher/project-mastery/issues/60)) ([cdc0edb](https://github.com/florianportscher/project-mastery/commit/cdc0edba280f3230d9a0e70b534dc00788b034a4))
* plan phase and pacing from the exam date and weekly hours ([#108](https://github.com/florianportscher/project-mastery/issues/108)) ([353b194](https://github.com/florianportscher/project-mastery/commit/353b1945f5563ef09e058a37c34486baf604601f))
* polish the app's ui and lead the root into the app ([#159](https://github.com/florianportscher/project-mastery/issues/159)) ([c1b15c1](https://github.com/florianportscher/project-mastery/commit/c1b15c1af52aa6f643182661c6f65f934bc2ade3))
* prioritise KCs from exam data, the map and the Brief ([#93](https://github.com/florianportscher/project-mastery/issues/93)) ([b7fb5cf](https://github.com/florianportscher/project-mastery/commit/b7fb5cfc050edaea6b01896389edfe4eb52a564c))
* rebuild the knowledge map pipeline ([#227](https://github.com/florianportscher/project-mastery/issues/227)) ([2272f90](https://github.com/florianportscher/project-mastery/commit/2272f9056b4118a73704577738ba88617b413340))
* record attempts and schedule reviews on a ladder ([#105](https://github.com/florianportscher/project-mastery/issues/105)) ([b5eb8b7](https://github.com/florianportscher/project-mastery/commit/b5eb8b7673866b534ba1ae77b6db8bf9eab05349))
* reserve an old exam and take a timed mock exam ([#210](https://github.com/florianportscher/project-mastery/issues/210)) ([92e30a8](https://github.com/florianportscher/project-mastery/commit/92e30a894800a033f4fde0401ed9c3ed2169a810))
* run all AI through AI Gateway with MiMo V2.6 Flash and Cohere embeddings ([#79](https://github.com/florianportscher/project-mastery/issues/79)) ([e44a141](https://github.com/florianportscher/project-mastery/commit/e44a14140d73e5da3e69328234211e4c85cce45d))
* show Findings per chunk and drop figure images ([#119](https://github.com/florianportscher/project-mastery/issues/119)) ([044de98](https://github.com/florianportscher/project-mastery/commit/044de98508ea6e9ffbf4f550def4830c0e2e5247))
* show the AI's tool calls as step cards in a Chat ([#121](https://github.com/florianportscher/project-mastery/issues/121)) ([6893215](https://github.com/florianportscher/project-mastery/commit/68932158e551fc298708350619b8630e7c6cbcce))
* show the Brief's data in a side panel next to its conversation ([#120](https://github.com/florianportscher/project-mastery/issues/120)) ([ee7803f](https://github.com/florianportscher/project-mastery/commit/ee7803f115f21e83051610ddf82ffc54fc70a2f1))
* show the Knowledge map as an interactive graph ([#124](https://github.com/florianportscher/project-mastery/issues/124)) ([5aa7ee1](https://github.com/florianportscher/project-mastery/commit/5aa7ee13bd3a1d094a9fd547588ccaad0e43f8c9))
* start review and practice sessions from the Today card ([#209](https://github.com/florianportscher/project-mastery/issues/209)) ([540fe4e](https://github.com/florianportscher/project-mastery/commit/540fe4ecb68b9c2e5a72f4137afc7c887f0d36ad))
* topic notes, session notes and the close call ([#213](https://github.com/florianportscher/project-mastery/issues/213)) ([d950db2](https://github.com/florianportscher/project-mastery/commit/d950db21550de2f78c8548d49427fbc19e184f98))
* tutor checks sources when the map looks wrong ([#206](https://github.com/florianportscher/project-mastery/issues/206)) ([fa82acc](https://github.com/florianportscher/project-mastery/commit/fa82acc3a67ac0aa6b80a66c3d63aae5636fa07d))
* tutor finds Problems ranked to vary and step up ([#207](https://github.com/florianportscher/project-mastery/issues/207)) ([3415442](https://github.com/florianportscher/project-mastery/commit/3415442924f4b0dbac72593a8a66dee811ba044e))
* tutor from the knowledge map in every chat ([#104](https://github.com/florianportscher/project-mastery/issues/104)) ([3a1a49c](https://github.com/florianportscher/project-mastery/commit/3a1a49c3ae640932320ce8873f4c895e541d8f2c))
* tutoring M0 eval report, judge calibration and session metrics ([#189](https://github.com/florianportscher/project-mastery/issues/189)) ([23ee071](https://github.com/florianportscher/project-mastery/commit/23ee071b05fb9a4809aa93b76f4a6ac775f326fb))
* tutoring M1 study sessions, questions and graded attempts ([#191](https://github.com/florianportscher/project-mastery/issues/191)) ([e724d2f](https://github.com/florianportscher/project-mastery/commit/e724d2fb85aaa8907626e1c0c5e6a47ee30b2b1b))
* tutoring M2 fsrs replay and scheduling rules ([#193](https://github.com/florianportscher/project-mastery/issues/193)) ([42ac703](https://github.com/florianportscher/project-mastery/commit/42ac703c8f6f48fe82b033e0b6eb10780e00f2a4))
* tutoring M3a topics stage in the knowledge map pipeline ([#195](https://github.com/florianportscher/project-mastery/issues/195)) ([bae16ce](https://github.com/florianportscher/project-mastery/commit/bae16ce7316af019043c72b4362f25c00f991e9a))
* tutoring M3b course map at topic level ([#196](https://github.com/florianportscher/project-mastery/issues/196)) ([d05b42f](https://github.com/florianportscher/project-mastery/commit/d05b42f8eefb431dec7b5f97a052f0d4da41064a))
* tutoring M3c plan over topics, measured pacing and the Today card ([#197](https://github.com/florianportscher/project-mastery/issues/197)) ([f99784b](https://github.com/florianportscher/project-mastery/commit/f99784be6beea83a1f4524a4c27b8c1920c1ce02))
* tutoring M4a reading sections and reading modes ([#198](https://github.com/florianportscher/project-mastery/issues/198)) ([51dec7e](https://github.com/florianportscher/project-mastery/commit/51dec7e9ee31f31286f07878b495a93415b04e55))
* tutoring M4b source pane and guided reading ([#199](https://github.com/florianportscher/project-mastery/issues/199)) ([c3d4d32](https://github.com/florianportscher/project-mastery/commit/c3d4d32ea61ca47c5129e0851537a37842b560d9))
* update the knowledge map incrementally and merge duplicate KCs ([#88](https://github.com/florianportscher/project-mastery/issues/88)) ([2d112c6](https://github.com/florianportscher/project-mastery/commit/2d112c6bdda60b2c9d1d916181d77c6e54cebaee))
* use the Gemini API free tier for local development ([#12](https://github.com/florianportscher/project-mastery/issues/12)) ([1dbf8cc](https://github.com/florianportscher/project-mastery/commit/1dbf8cc4ea01c5289849551837f90537acc3cd3b))
* verified problem generation and the compute tool ([#208](https://github.com/florianportscher/project-mastery/issues/208)) ([cad5602](https://github.com/florianportscher/project-mastery/commit/cad5602acd4aecaa3adde9284348bcc90bf69097))


### Bug Fixes

* comment out round format template in grilling skill ([#21](https://github.com/florianportscher/project-mastery/issues/21)) ([b61c46a](https://github.com/florianportscher/project-mastery/commit/b61c46add1c24a8600f736612159a08b8a9ef58d))
* grant service_role access to the public tables ([#82](https://github.com/florianportscher/project-mastery/issues/82)) ([2ffc280](https://github.com/florianportscher/project-mastery/commit/2ffc280d5ca32787150e789c9115f01c790f66fd))
* keep a kept KC's big idea in step on a map update ([#144](https://github.com/florianportscher/project-mastery/issues/144)) ([825e3ee](https://github.com/florianportscher/project-mastery/commit/825e3ee8696dc3131ce2a7d90800b2caeaead3b4))
* let slow AI replies stream for up to 5 minutes ([#114](https://github.com/florianportscher/project-mastery/issues/114)) ([4ef4a9f](https://github.com/florianportscher/project-mastery/commit/4ef4a9f98764eea90c532732bee8ee3a3d9d82b9))
* make the sweep's own checks report accurately ([#149](https://github.com/florianportscher/project-mastery/issues/149)) ([5eb0b97](https://github.com/florianportscher/project-mastery/commit/5eb0b979f25adb46d1517666c35e3a89b5f6d385))
* parse pages on Vercel again ([#96](https://github.com/florianportscher/project-mastery/issues/96)) ([8c36296](https://github.com/florianportscher/project-mastery/commit/8c36296fc099c478cb99718628de959484aff6f3))
* raise the test timeout for cold imports ([#192](https://github.com/florianportscher/project-mastery/issues/192)) ([16cb6ec](https://github.com/florianportscher/project-mastery/commit/16cb6ecdd0ec0219e70b29c5ed687cd97f3be202))
* read whole tables past the 1,000-row limit and split long in filters ([#145](https://github.com/florianportscher/project-mastery/issues/145)) ([5737f22](https://github.com/florianportscher/project-mastery/commit/5737f22e498ef506371abfddedd84185255fc1b6))
* render PDF page text from pdf.js's bundled fonts ([#87](https://github.com/florianportscher/project-mastery/issues/87)) ([a0ce5b8](https://github.com/florianportscher/project-mastery/commit/a0ce5b87a0a6af0ce650e3c7fe78f24f13a706fa))
* scope privileged reads in db tests to the test course ([#200](https://github.com/florianportscher/project-mastery/issues/200)) ([2fbf453](https://github.com/florianportscher/project-mastery/commit/2fbf453460110d100f351ed7e950e1407b19a413))
* show message actions at once and make them subtler ([#113](https://github.com/florianportscher/project-mastery/issues/113)) ([6298086](https://github.com/florianportscher/project-mastery/commit/6298086ea7d6c7d86ec9612735fea32032a029f7)), closes [#110](https://github.com/florianportscher/project-mastery/issues/110)
* show what the AI is doing until its reply has text ([#111](https://github.com/florianportscher/project-mastery/issues/111)) ([56096d6](https://github.com/florianportscher/project-mastery/commit/56096d62dd0e77cc41815e50a13cf78b898b50c3)), closes [#110](https://github.com/florianportscher/project-mastery/issues/110)
* skip evals with a missing private fixture in the eval report ([#214](https://github.com/florianportscher/project-mastery/issues/214)) ([0046543](https://github.com/florianportscher/project-mastery/commit/0046543a3996431faf7070f4d173eb93902be632))
* stop a refused send from replacing the Chat's latest reply ([#146](https://github.com/florianportscher/project-mastery/issues/146)) ([88e88a0](https://github.com/florianportscher/project-mastery/commit/88e88a077c9af94f65b20bc3770e04575506b978))
* treat an empty LANGFUSE_BASE_URL as unset and show a failed map layout ([#147](https://github.com/florianportscher/project-mastery/issues/147)) ([af22cf5](https://github.com/florianportscher/project-mastery/commit/af22cf5be54f04b8fed0cc5a030516bd5b54c3fa))
* tune the grade call to its gate ([#203](https://github.com/florianportscher/project-mastery/issues/203)) ([5977607](https://github.com/florianportscher/project-mastery/commit/5977607609d607eb9cb9c19e1cc47a57a075441a))
* turn off MiMo reasoning on the exercise call ([#97](https://github.com/florianportscher/project-mastery/issues/97)) ([0626816](https://github.com/florianportscher/project-mastery/commit/0626816decec0ece7386d38ca43c39cb6bd0237e))
