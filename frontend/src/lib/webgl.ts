/** Cached hardware WebGL capability probe with immediate context disposal. */

let cachedHasWebGL: boolean | null = null;
let cachedHardwareWebGL: boolean | null = null;

function probeWebGL(): void {
  if (cachedHasWebGL !== null) {
    return;
  }
  if (typeof document === 'undefined') {
    cachedHasWebGL = false;
    cachedHardwareWebGL = false;
    return;
  }

  try {
    const canvas = document.createElement('canvas');
    const context =
      canvas.getContext('webgl2') ??
      canvas.getContext('webgl') ??
      canvas.getContext('experimental-webgl');

    if (context === null) {
      cachedHasWebGL = false;
      cachedHardwareWebGL = false;
      return;
    }

    const gl = context as WebGLRenderingContext;
    cachedHasWebGL = true;

    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    const unmasked =
      debugInfo !== null ? String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) ?? '') : '';
    const renderer = `${String(gl.getParameter(gl.RENDERER) ?? '')} ${unmasked}`;
    cachedHardwareWebGL = !/swiftshader|llvmpipe|software|mesa offscreen/i.test(renderer);

    // Immediately release probe context so we never exhaust browser WebGL context limits
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    cachedHasWebGL = false;
    cachedHardwareWebGL = false;
  }
}

export function isWebGLAvailable(): boolean {
  probeWebGL();
  return cachedHasWebGL === true;
}

export function isHardwareWebGLAvailable(): boolean {
  probeWebGL();
  return cachedHardwareWebGL === true;
}
