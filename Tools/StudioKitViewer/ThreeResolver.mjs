//==========================================================================================================================================
//                                                        THREERESOLVER.MJS
//==========================================================================================================================================
// 🧩 Teaches Node the same bare specifiers the page's <script type="importmap"> provides, so SmokeTest.mjs can
//    exercise the exact vendored three.js build the browser loads.

import path from 'node:path';
import { pathToFileURL } from 'node:url';

const Vendor = path.join(import.meta.dirname, 'vendor', 'three');
const AddonPrefix = 'three/addons/';

export async function resolve(Specifier, Context, NextResolve) {
  if (Specifier === 'three') {
    return { url: pathToFileURL(path.join(Vendor, 'three.module.js')).href, shortCircuit: true };
  }
  if (Specifier.startsWith(AddonPrefix)) {
    const Tail = Specifier.slice(AddonPrefix.length);
    return { url: pathToFileURL(path.join(Vendor, 'examples', 'jsm', Tail)).href, shortCircuit: true };
  }
  return NextResolve(Specifier, Context);
}
