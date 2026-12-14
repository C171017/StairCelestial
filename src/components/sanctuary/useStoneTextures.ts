"use client";

import { useMemo } from "react";
import { useLoader, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { compactMaps, fullMaps } from "@/lib/stoneTextureUrls";

/** An HTML image can finish downloading but still decode synchronously on
 * its first WebGL upload. Resolve each map only after bitmap decoding. */
class StoneLoader extends THREE.Loader<THREE.Texture> {
  load(
    url: string,
    loaded: (texture: THREE.Texture) => void,
    progress?: (event: ProgressEvent) => void,
    error?: (err: unknown) => void,
  ) {
    const fallback = () => new THREE.TextureLoader(this.manager).load(url, loaded, progress, error);
    if (typeof createImageBitmap !== "function") {
      fallback();
      return;
    }
    new THREE.ImageBitmapLoader(this.manager)
      .setOptions({ imageOrientation: "flipY", premultiplyAlpha: "none" })
      .load(url, bitmap => {
        const texture = new THREE.Texture(bitmap);
        // WebGL ignores UNPACK_FLIP_Y for bitmaps. Orientation is baked above.
        texture.flipY = false;
        loaded(texture);
      }, undefined, fallback);
  }
}

export function preloadStoneTextures(mobile: boolean) {
  useLoader.preload(StoneLoader, mobile ? compactMaps : fullMaps);
}

/** The preload and the ribbon share one loader cache, including on remount. */
export function useStoneTextures(mobile: boolean) {
  const textures = useLoader(StoneLoader, mobile ? compactMaps : fullMaps);
  const gl = useThree(state => state.gl);
  return useMemo(() => {
    textures.forEach((texture, index) => {
      texture.colorSpace = index === 0 ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
      texture.anisotropy = gl.capabilities.getMaxAnisotropy();
      texture.needsUpdate = true;
    });
    return { color: textures[0], roughness: textures[1], height: textures[2] };
  }, [textures, gl]);
}
