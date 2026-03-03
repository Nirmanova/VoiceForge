"use strict";
const { contextBridge: pillCtx, ipcRenderer: pillIpc } = require("electron");
pillCtx.exposeInMainWorld("pillAPI", {
    onShow: (cb) => {
        pillIpc.on("pill:show", cb);
    },
    onState: (cb) => {
        pillIpc.on("pill:state", (_e, state) => cb(state));
    },
    onHideRequest: (cb) => {
        pillIpc.on("pill:hide-request", cb);
    },
    closeRequested: () => {
        pillIpc.send("pill:close-requested");
    },
});
