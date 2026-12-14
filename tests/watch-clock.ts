// Counts reads of the current time: `new Date()` with no arguments and
// `Date.now()`, the two calls Next.js flags while prerendering. Dates built
// from a value aren't counted, and real Dates still pass `instanceof Date`.

export function watchClock() {
  const RealDate = globalThis.Date;
  let reads = 0;
  const Watched = new Proxy(RealDate, {
    construct(target, args, newTarget) {
      if (args.length === 0) reads++;
      return Reflect.construct(target, args, newTarget);
    },
    get(target, key, receiver) {
      if (key === "now") {
        return () => {
          reads++;
          return target.now();
        };
      }
      return Reflect.get(target, key, receiver);
    },
  });
  return {
    start() {
      reads = 0;
      globalThis.Date = Watched;
    },
    stop() {
      globalThis.Date = RealDate;
    },
    reads: () => reads,
  };
}
