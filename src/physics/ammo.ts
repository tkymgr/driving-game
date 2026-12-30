import type AmmoFactory from 'ammojs3';
import loaderUrl from 'ammojs3/dist/ammo.wasm.js?url';
import wasmUrl from 'ammojs3/dist/ammo.wasm.wasm?url';

// The generated declarations omit the enum constants exported by the Wasm module.
export type AmmoRuntime = typeof AmmoFactory & { readonly PHY_FLOAT: AmmoFactory.PHY_ScalarType };
let pending: Promise<AmmoRuntime> | undefined;

async function initializeAmmo(): Promise<AmmoRuntime> {
  // The classic Emscripten script publishes a factory. PlayCanvas expects its resolved module.
  await new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = loaderUrl;
    script.onload = () => resolve();
    script.onerror = reject;
    document.head.append(script);
  });
  const host = globalThis as typeof globalThis & {
    Ammo: (options: { locateFile: () => string }) => Promise<AmmoRuntime>;
  };
  const ammo = await host.Ammo({ locateFile: () => wasmUrl });
  Object.assign(globalThis, { Ammo: ammo });
  return ammo;
}

export function loadAmmo() {
  return pending ??= initializeAmmo().catch((cause) => {
    pending = undefined;
    throw new Error('くるまの じゅんびが できませんでした。', { cause });
  });
}
