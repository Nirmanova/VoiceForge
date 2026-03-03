"use strict";
const { contextBridge: vadCtx, ipcRenderer: vadIpc } = require("electron");
vadCtx.exposeInMainWorld("vadAPI", {
    send: (channel, ...args) => {
        const allowed = ["vad:speech-start", "vad:speech-end", "vad:error"];
        if (allowed.includes(channel)) {
            vadIpc.send(channel, ...args);
        }
    },
});
