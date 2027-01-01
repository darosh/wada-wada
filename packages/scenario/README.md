# @wada-wada/scenario

Parser and runner of scenarios, with no DOM: line scripts (`.wada`) that drive the agent API and assert what it
reports, such as `expect restart 0`. The files of the app are in `apps/web/tests/scenarios/`.

A scenario is a short script that makes a patch the way an agent does, and asserts what the app says
along the way. The files are `apps/web/tests/scenarios/*.wada`. They serve as tests, as the record of
which edits restart a running patch, and, later, as demos.

Run them: `vp test apps/web/tests/browser/scenarios-app.test.ts` runs every file in the whole app, as an agent
drives it through `window.wada` (the authority), and `scenarios.test.ts` runs the same files on a bare
workspace, faster, without the page (it skips those with `open editor`). Both are silent: nothing is heard.
When `expect restart` fails, the message says why the last run was made.

## The file

One command per line. `#` starts a comment, on its own line or after a command. Blank lines are
ignored. Start with a comment that says why the scenario exists. Mark an expectation that records a
shortcoming of the app, one that should get better, with a `# gap:` comment that says what it should be.
A scenario is never left red: it says what is true today, and changes when the behavior does.

```
# a number that the code has, changed while the patch runs: no restart
setSource
const ctx = new AudioContext();
const osc = new OscillatorNode(ctx, { frequency: 220 });
osc.connect(ctx.destination);
osc.start();
end
run
setParam osc frequency 330
expect restart 0
expect param osc frequency = 330
expect code contains "frequency: 330"
```

Words are separated by spaces. `"a b"` keeps a space. A value is a number, `true`, `false`, a quoted
string, or a bare word.

## Steps

A step is one step of `act` in [`AGENT_API.md`](../../AGENT_API.md), with the same names. A step that fails ends the
scenario, with the error code and the line; `try` before a step lets it fail, and `expect error <code>`
checks why.

| Line                                         | Step                                                                                          |
| -------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `add <nodeType> [as <alias>]`                | `add`. The app chooses the id; `as` binds it to the alias, which later lines use in its place |
| `connect <from> <to> [param]`                | `connect`                                                                                     |
| `disconnect <edge>`                          | `disconnect` (an edge is `from>to`)                                                           |
| `delete <node>`                              | `delete`                                                                                      |
| `setParam <node> <param> <number>`           | `setParam`                                                                                    |
| `setProp <node> <prop> <value>`              | `setProp`                                                                                     |
| `move <node> <q> <r> [floor]`                | `move`                                                                                        |
| `group <name> <member>...`, `ungroup <name>` | `group`, `ungroup`                                                                            |
| `mute\|bypass\|solo <node> on\|off`          | the step of that name                                                                         |
| `clip <node> start\|stop`                    | `clip`                                                                                        |
| `play <instrument> [note]`                   | `play`                                                                                        |
| `setSource`, then lines, then `end`          | `setSource` with the lines as the code                                                        |
| `setLines <from> <to>`, lines, `end`         | `setLines`; no lines deletes them. Lines are counted from 1                                   |
| `newFile`, `undo`, `run`, `stop`             | the step of that name                                                                         |

The lines of a `setSource` or `setLines` body are kept as they are: a `#` in them is code.

A `run` is started from a click, as a browser wants; it is silent.

## Other commands

- `open editor`, `close editor`: show or hide the code over the view, as Escape does. Only for the whole app (`apps/web/tests/browser/scenarios-app.test.ts`); the bare-workspace harness skips a scenario that has them.
- `theme <name>`: sets the theme of the app (the names of `t`). Only for the whole app.
- `camera <x> <y> <z> <reach> <tilt> <yaw> [over <ms>]`: puts the 3D camera at a pose, with no glide; with `over` it flies there in that many ms and the scenario goes on meanwhile: follow it with a `wait` to stay for it. Several `camera … over` one after the other make one smooth path through the poses, each in its time (the camera does not stop at the poses between, and comes to rest at the last); a plain `camera` ends the path and cuts. Only for the whole app. The recorder writes it for the hotkey `v`.
- `screenshot [name]`: lets the HUD fade, hides the notes and the name of the file, and takes the picture of the window through `window.__wadaCapture.shot(name)`, which a driver provides (`vp run banner`). The code is shown or hidden as the scenario has it: put `open editor` or `close editor` before. With no driver it does nothing. The recorder writes it for the hotkey `x`.
- `select <node>`, `select none`: selects a node, a cable (`a>b`) or a tip, which shows its signal in the pictures along the bottom (the scopes), or clears the selection. It is the same as a click, and a node that the scenario added can be named by its alias. The recorder writes it for a click on a node. Only for the whole app.
- `record audio`, `record video`, `record stop`: starts a recording of the sound (a FLAC file), or of the 3D view with the sound (video, in the shape of the menu), or ends the one that is on and saves it. With one that is armed (nothing played yet) it starts when the code runs. A take that is on when the run ends is ended. With no driver of the whole app it does nothing. The recorder writes them for the hotkeys `r` and Shift+`r`. Only for the whole app.
- `show hud`, `hide hud`: pins the HUD (the buttons and the frame rate) shown or hidden, whatever the user does or does not: the 4 seconds of idleness do not hide it, and a `screenshot` keeps it as it is. When the run ends the HUD goes back to coming and going with the user. Without a pin a shot hides it. Only for the whole app.
- `show info`, `hide info`: shows or hides the facts of the selected node (the top right corner), which are hidden unless asked for. It is the setting of the menu (Info, in the View menu), so it stays as set after the run. The recorder writes it when it is changed. Only for the whole app.
- `show flow`, `hide flow`: switches Flow FX, the signals that run along the links, as the menu (Run > Flow FX) and the key `x` do. The recorder does not write it yet. Only for the whole app.
- `show fps`, `hide fps`: shows or hides the frame rate meter (the View menu). The recorder does not write it yet. Only for the whole app.
- `show debug`, `hide debug`: shows or hides the debug view of the 3D view (the technical boxes in place of the discs), as the menu (Debug) and the key `d` do. It is not kept after a reload. The recorder writes it when it is changed. Only for the whole app.
- `load example <name>`: opens the example of that name (`examples/` without `.js`, as the `[` and `]` keys do). Only for the whole app.
- `wait <ms>`: waits. With `speed` it is shorter or longer.
- `speed <factor>`: from here on `wait` lasts `ms / factor`, on top of the speed that the player has. For a demo.
- `reset restart`: counts restarts from here.

## Expectations

| Line                                                      | Holds when                                                                        |
| --------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `expect restart <n>`                                      | the document was run again `n` times since the last `run` step or `reset restart` |
| `expect pending true\|false`                              | the text has a value that only the next run takes (`true`), or none (`false`)     |
| `expect node <id> [type <T>]`, `expect no node <id>`      | the node is there (of that type), or is not                                       |
| `expect edge <from>><to>`, `expect no edge <from>><to>`   | the cable is there, or is not                                                     |
| `expect muted\|soloed\|bypassed <node> on\|off`           | the node is muted, soloed or bypassed (`on`), or is not (`off`)                   |
| `expect param <node> <param> =\|<\|> <number>`            | the param says so: what plays while it plays, else what the code says             |
| `expect code contains <text>`, `expect code lacks <text>` | the text of the document has it, or has not                                       |
| `expect check clean`, `expect check <code>`               | `check()` found nothing, or a finding with that code                              |
| `expect peak\|rms <\|> <number>`                          | the output, as `observe()` measures it                                            |
| `expect error <code>`                                     | the last `try` step failed with that code                                         |

A `param` that does not hold is looked at again for up to a second, as what plays tells a moment after an edit.

An alias is replaced in every command, also in an edge id (`expect edge d>level`).

### Restarts

`restart` counts how often the app ran the whole document again to take an edit (`snapshot().run.restarts`
for an agent). A restart builds the patch anew: what played stops, state is lost. An edit that reaches what
plays without it counts none. The aim is that every edit of a running patch counts none, so a scenario
written today with `expect restart 1` after an `add` carries a `# gap:` comment, and the line becomes
`expect restart 0` when the edit is live.

The first `run` step is not a restart. Counting starts after it.

No restart does not say that an edit is heard: a value that other code reads, such as a `const` of a timer, is
only in the text until the next `run`. `expect pending` tells the two apart. It stays `true` until that run,
and it turns a moment after the edit, so put `wait 1000` before `expect pending false`.

## Rendering a video

In the app, `Render` before Run in the panel plays the scenario of the panel as the timeline of a video, offline: `run`, then `wait`s, then `stop`, and the video is as long as the waits between them. The waits are on the time of the render, so the same scenario gives the same frames. After `run` only the view changes: `camera … over`, `select`, `theme`, `flow`, `hud`, `info`, `debug` and `fps` are done; another step, `load example`, `record` and `screenshot` are refused with their line before a frame is made. Without a `run` and a wait the video has the default length of `Settings > Recording`.

```
run
camera 0 0 0 12 0.5 0
wait 2000
camera 3 0 0 8 0.3 1.2 over 6000
wait 10000
stop
```

## Making a banner

`vp run banner` plays `apps/web/scripts/banner.wada` in the whole app, in the installed Chrome (set
`CHROME` if it is not in the macOS place), and makes `assets/banner.webp` or, with `--format gif`, `assets/banner.gif` of its
`screenshot` steps. It needs `ffmpeg` (the scaling and the GIF) and, for WebP, `img2webp` (`brew install webp`). It starts a dev server of its own and stops it. Flags after the command replace those of the script:

| Flag                                 | Default           |                                                                                                   |
| ------------------------------------ | ----------------- | ------------------------------------------------------------------------------------------------- |
| `--size WxH`                         | `1600x1200`       | the window                                                                                        |
| `--scale`                            | `0.5`             | the size of the output, as a part of the window                                                   |
| `--frame`                            | `350`             | ms that each shot is shown                                                                        |
| `--format`                           | `webp`            | `webp` or `gif`: one file per run                                                                 |
| `--compression`                      | `50`              | 0 to 100: WebP quality is `100 - n`; the GIF has `256 - n * 2.24` colors, and less dither from 70 |
| `--out`                              | `./assets/banner` | the path of the files, without the extension                                                      |
| `--scenario`                         | `banner.wada`     | the scenario to play                                                                              |
| `--shots`                            |                   | fail unless the scenario takes this many shots                                                    |
| `--headed`, `--url`, `--keep-frames` |                   | show the window; use an app that runs; keep the PNG files                                         |

The shots are kept for you to look at: `apps/web/scripts/banner-work/frames/01_synth-flat.png` and on, named by the shot's number and its name in the scenario (full size; `small/` has
the scaled ones). The folder is made anew by each run and is not in git.

To make the scenario by hand in the app: Record in the panel (`n` opens it), do the edits, turn the camera and press `v` for
its line, press `x` for a shot. A theme change is written by itself.

## Writing one from a patch

To turn an existing patch into a scenario, start with its smallest working form:

1. `setSource` with the patch's code, `end`, then `run`.
2. Make each edit that you want to show as a step: `add ... as`, `connect`, `setParam`.
3. After each step, assert what must be true: `expect restart` (after a `reset restart` if you want
   the step alone), the node, edge or param it touched, a line of `code`.
4. Run it, and set each `expect restart` to what the app does. Do not guess.

Keep ids from the patch as they are, and use `as` only for nodes that the scenario adds.

## The package

`parse(text)` gives the commands, or every error with its line. `run(scenario, target, options)` runs them against
a `Target`, which is anything shaped like the agent API plus `restarts()` and `code()` (and, when it is the
whole app, `ui()` and `restartReason()`). `apps/web/tests/browser/support/` has the two targets of the app: one
over a bare workspace and one over the page.
