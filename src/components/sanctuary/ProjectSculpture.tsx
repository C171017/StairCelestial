"use client";

import { Mask, useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { fitProjectToDoor, type DoorAperture } from "@/lib/doorAperture";
import { setLocalMaterialOpacity } from "@/lib/materialReveal";
import type { SanctuaryProject } from "@/lib/sanctuaryContent";
import { advanceSculptureReveal, createSculptureReveal, sculptureRevealPose } from "@/lib/sculptureReveal";

// A camera-relative softbox stays on Ria through either side of the portal.
// Only the satin and polished eyes receive it, leaving the sky lighting intact.
function lightRia(material: THREE.Material) {
  const satin = material.name === "Ria white satin";
  if (!satin && material.name !== "Ria onyx") return;
  material.customProgramCacheKey = () => material.name;
  material.onBeforeCompile = shader => {
    const finish = satin ? `
      float key = max(dot(normal, normalize(vec3(-0.62, 0.76, 0.69))), 0.0);
      float rim = pow(1.0 - clamp(dot(normal, riaView), 0.0, 1.0), 4.0);
      outgoingLight *= mix(vec3(0.53, 0.60, 0.77), vec3(1.0), smoothstep(0.0, 0.54, key));
      outgoingLight += diffuseColor.rgb * (
        vec3(1.0, 0.965, 0.92) * 2.75 * key * key +
        vec3(0.65, 0.85, 1.15) * rim + vec3(2.8) * pow(glint, 46.0)
      );` : `
      outgoingLight += vec3(0.94, 0.97, 1.0) * (2.8 * pow(glint, 64.0) + 0.09 * pow(glint, 9.0));`;
    shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", `
      vec3 riaView = normalize(vViewPosition);
      vec3 riaHalf = normalize(riaView + normalize(vec3(-0.68, 0.74, 0.18)));
      float glint = max(dot(normal, riaHalf), 0.0);
      ${finish}
      #include <opaque_fragment>
    `);
  };
}

// Echo the violet crescent in the illustration on the rounded shells.
// Keeping it off the pupils and ivory preserves the glances at phone scale.
function lightSowatt(material: THREE.Material) {
  if (material.name !== "Sowatt ink") return;
  material.customProgramCacheKey = () => "sowatt-ink";
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", `
      vec3 viewDir = normalize(vViewPosition);
      float grazing = 1.0 - clamp(dot(normal, viewDir), 0.0, 1.0);
      float crescent = max(0.0, dot(normal, normalize(vec3(-0.8, 0.74, 0.14))));
      float softbox = max(0.0, dot(normal, normalize(viewDir + vec3(-0.8, 0.7, -0.36))));
      outgoingLight += vec3(0.11, 0.105, 0.24) * pow(crescent, 3.0)
                     + vec3(0.24, 0.24, 0.36) * pow(softbox, 43.0)
                     + vec3(0.035, 0.05, 0.115) * grazing * grazing;
      #include <opaque_fragment>
    `);
  };
}

/** The preserved project model lives wholly behind the door's local Z=0 leaf. */
export function ProjectSculpture({ doorScene, aperture, project, selected, maskId, focusSide = 1 }: {
  focusSide?: 1 | -1;
  doorScene: THREE.Object3D;
  aperture: DoorAperture;
  project: SanctuaryProject;
  selected: boolean;
  maskId: number;
}) {
  const { scene } = useGLTF(`/models/sanctuary/${project.model}.glb`);
  const maskGeometry = useMemo(() => {
    let geometry: THREE.BufferGeometry | undefined;
    doorScene.updateWorldMatrix(true, true);
    const inverse = doorScene.matrixWorld.clone().invert();
    doorScene.traverse(object => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh || !mesh.name.startsWith("Slab_Glass")) return;
      geometry = mesh.geometry.clone().applyMatrix4(inverse.clone().multiply(mesh.matrixWorld));
      const positions = geometry.getAttribute("position");
      for (let i = 0; i < positions.count; i++) positions.setZ(i, 0);
      geometry.computeBoundingSphere();
    });
    return geometry;
  }, [doorScene]);
  const group = useRef<THREE.Group>(null);
  const content = useRef<THREE.Group>(null);
  const facing = useRef<1 | -1>(1);
  const reveal = useRef(createSculptureReveal());
  const reduced = useRef(false);
  const turnTime = useRef(0);
  useEffect(() => {
    const query = matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => { reduced.current = query.matches; };
    update(); query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  const { model, materials } = useMemo(() => {
    const model = scene.clone(true);
    const materials: { material: THREE.Material; opacity: number }[] = [];
    const clones = new Map<THREE.Material, THREE.Material>();
    model.traverse(object => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      const clone = (source: THREE.Material) => {
        const existing = clones.get(source);
        if (existing) return existing;
        const material = source.clone();
        if (project.id === "ria") lightRia(material);
        if (project.model === "sowatt") lightSowatt(material);
        material.stencilWrite = true;
        material.stencilRef = maskId;
        material.stencilFunc = THREE.EqualStencilFunc;
        material.stencilFail = THREE.KeepStencilOp;
        material.stencilZFail = THREE.KeepStencilOp;
        material.stencilZPass = THREE.KeepStencilOp;
        materials.push({ material, opacity: material.opacity });
        setLocalMaterialOpacity(material, 0);
        clones.set(source, material);
        return material;
      };
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(clone) : clone(mesh.material);
    });
    const bounds = new THREE.Box3().setFromObject(model, true);
    const { scale, position } = fitProjectToDoor(bounds, aperture);
    model.scale.multiplyScalar(scale);
    // Animate around the fitted object's center, without moving the aperture
    // mask or scaling the object from the door's floor.
    model.position.copy(position).sub(new THREE.Vector3(aperture.center.x, aperture.center.y, -0.55));
    return { model, materials };
  }, [scene, aperture, maskId, project.id]);
  useEffect(() => () => materials.forEach(({ material }) => material.dispose()), [materials]);
  useEffect(() => () => maskGeometry?.dispose(), [maskGeometry]);
  useFrame((_, dt) => {
    if (!selected && reveal.current.value === 0 && reveal.current.velocity === 0) return;
    if (selected) facing.current = focusSide;
    advanceSculptureReveal(reveal.current, selected, dt, reduced.current);
    const opacityFactor = reveal.current.value;
    if (group.current) group.current.visible = opacityFactor > 0;
    if (content.current) {
      const pose = sculptureRevealPose(opacityFactor, reduced.current);
      content.current.scale.setScalar(pose.scale);
      // Present the sculpture through either face, retaining the last side
      // throughout its exit so closing never flips the visible artwork.
      content.current.position.z = (-0.55 + pose.depth) * facing.current;
      content.current.rotation.y = facing.current === -1 ? Math.PI : 0;
      if (project.id === "ria" && !reduced.current) {
        // Rotate around the fitted center, keeping the mask and the door still.
        turnTime.current = opacityFactor > 0 ? turnTime.current + Math.min(dt, 0.05) : 0;
        content.current.rotation.y += 0.075 * (1 - Math.cos(turnTime.current * 0.91));
      }
    }
    for (const { material, opacity } of materials) {
      setLocalMaterialOpacity(material, opacity * opacityFactor);
    }
  });
  return <group ref={group} visible={false}>
    {/* Clip to the doorway in screen space, including during focus turns. */}
    <Mask id={maskId} geometry={maskGeometry} raycast={() => null}>
      <meshBasicMaterial side={THREE.DoubleSide} />
    </Mask>
    <group ref={content} position={[aperture.center.x, aperture.center.y, -0.55]}>
      <primitive object={model} />
    </group>
  </group>;
}
