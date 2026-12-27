# @wada-wada/plugins-gui

The windows of the plugins of [`@wada-wada/plugins`](../plugins/README.md): what the skin and the editor of a Jig draw (`createJigGui(node)`), the controls that are made of its ports where no skin draws them, what it says of itself (`aboutRows`, the table of Info), and the same panel for the parameters of a Web Audio Module (`wamGui(params, set, scope, own?)`: its parameters and its own GUI, one shown at a time). How a parameter looks is said in one place, `createPanel`.

A script does not import it: a host that shows windows loads it beside the plugins. As it loads it tells the host how, with `__w.guiHandler(handler)`: `handler.window(node, host)` is the window of a node, or nothing for one that is not for it, and `handler.info(node)` what the node says of itself. In wada-wada the sandbox loads it whenever a window is opened, see `packages/sandbox`.

It needs of a node only what `@wada-wada/plugins` gives (`node.profile`, `node.parameters`, `node.gui`), so a window can be made by another host, or by none.
