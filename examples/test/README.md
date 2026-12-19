# Fixtures

The documents of this folder are fixtures: the tests of `packages/sandbox` and `apps/web` run
them. They are written for the tests, each for a feature that a test needs, and are kept small.
They are not shipped with the app. In development they are in the menu as `test/<name>`.

Change one only together with the tests that use it: they count its nodes and edges. A test that
needs another feature gets a fixture of its own, and never an example of the folder above, which
changes as the examples do.

`benchmark-oscillators.js` is the exception: no test runs it. It adds oscillators until the audio
thread falls behind, to find the limits of the browser, and is in the menu with the others.
