/**
 * When this browser last changed the floor itself.
 *
 * A session action already answers with the re-rendered floor, so the realtime
 * echo of that same write would render it a second time straight away — on a
 * single-CPU server, in the way of the next tap. FloorLive counts an own write
 * as a refresh: the echo lands in the trailing throttle window instead, which
 * still picks up anything another phone wrote meanwhile.
 *
 * Module state on purpose: one browser tab, one floor, no React tree needed.
 */
let lastOwnWrite = 0;

export function markOwnWrite(): void {
  lastOwnWrite = Date.now();
}

export function ownWriteAt(): number {
  return lastOwnWrite;
}
