/** Cocos Creator engine global (any version). May be undefined until the engine script has loaded. */
export const cc = (): any => (window as any)['cc'];

/** `window.temp1`, `temp2`... — drop a node/component into the console for ad-hoc poking. */
export const outputToConsole = (target: any): void => {
  let i = 1;
  while ((window as any)['temp' + i] !== undefined) i++;
  (window as any)['temp' + i] = target;
  console.log('temp' + i, target);
};
