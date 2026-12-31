import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { casterConfig } from "@logans-world/simulation";
import { createWindfall } from "../../../assets/environments/windfall/windfall.js";

export function detailFor(renderer: string, override: string | null) {
  if (override === "low" || override === "full") return override;
  return !renderer ||
    /swiftshader|llvmpipe|software|swift rasterizer/i.test(renderer)
    ? "low"
    : "full";
}

export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export async function landscape(renderer: T.WebGLRenderer) {
  const gl = renderer.getContext();
  const ext = gl.getExtension("WEBGL_debug_renderer_info");
  const name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "";
  const detail = detailFor(
    name,
    new URLSearchParams(location.search).get("detail"),
  );
  const reducedMotion = calm();
  try {
    const env = await createWindfall(T, GLTFLoader, {
      caster: casterConfig,
      detail,
      reducedMotion,
    });
    window.addEventListener("pagehide", (e) => {
      if (!e.persisted) env.dispose();
    });
    return { env, detail, reducedMotion };
  } catch (error) {
    console.warn("Windfall unavailable, using the practice field", error);
    return { env: null, detail: "fallback", reducedMotion };
  }
}
