// PathFinding.js 0.4.18 (the latest release) assigns `lastValidCoord` in
// Util.smoothenPath without declaring it. Vite bundles dependencies in strict
// mode, where that throws unless the global already exists.
;(window as any).lastValidCoord = undefined
