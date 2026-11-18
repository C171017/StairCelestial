import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { spiralControlAnchor } from "./spiralControlAnchor";
import { createRibbonFocus, advanceRibbonFocus } from "./ribbonFocus";
import { createRibbonGeometry, RIBBON_PITCH, RIBBON_RADIUS, RIBBON_TURNS, RIBBON_WIDTH } from "./ribbonGeometry";
import { getPhoneFraming, getRibbonCameraZoom, ORBIT_FOV, ribbonOrbitPosition } from "./ribbonOrbit";

test("the control stays on the transformed spiral axis at camera height throughout focus and return", () => {
  const point = new THREE.Vector3();
  const frame = new THREE.Object3D();
  for (const viewYaw of [0, 0.7, Math.PI, 5.8]) {
    const focus = createRibbonFocus();
    for (let tick = 0; tick < 360; tick++) {
      const anchor = tick < 120 ? { x: 5, y: -3, z: 2 }
        : tick < 240 ? { x: -4, y: 6, z: -3 } : null;
      advanceRibbonFocus(focus, anchor, 1 / 60, {
        doorYaw: tick < 120 ? -0.4 : 2.1,
        viewYaw, cameraPosition: { x: 0, y: 2.8, z: 24 },
        focusPosition: { x: 0, y: 2.3, z: 4.2 },
      });
      frame.position.set(focus.x, focus.y, focus.z);
      frame.scale.setScalar(focus.scale);
      frame.rotation.set(focus.pitch, focus.yaw, 0);
      frame.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), focus.viewYaw));
      frame.updateMatrixWorld();
      for (const cameraHeight of [0, 2.8, 8]) {
        spiralControlAnchor(frame.matrixWorld, cameraHeight, point);
        assert.equal(point.y, cameraHeight);
        const local = frame.worldToLocal(point.clone());
        assert.ok(Math.abs(local.x) < 1e-10);
        assert.ok(Math.abs(local.z) < 1e-10);
      }
    }
  }
});

test("camera orbit and vertical pool recycling do not detach the axis anchor", () => {
  for (const turns of [-1, -0.25, 0, 0.2, 0.5, 1.001]) {
    for (const offset of [-100, -5, 0, 11, 100]) {
      const scrollingFrame = new THREE.Matrix4().makeTranslation(0, offset, 0);
      const camera = ribbonOrbitPosition(turns);
      for (const anchorHeight of [camera.y, 2.8]) {
        const expected = new THREE.Vector3(0, anchorHeight, 0);
        assert.ok(spiralControlAnchor(scrollingFrame, anchorHeight, new THREE.Vector3()).distanceTo(expected) < 1e-10);
      }
    }
  }
});

test("a focused spiral moves the control off the viewport center naturally", () => {
  const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 650);
  camera.position.set(0, 2.8, 24);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const frame = new THREE.Matrix4().makeTranslation(-6, 1, 3);
  const control = spiralControlAnchor(frame, camera.position.y, new THREE.Vector3());
  const screen = control.clone().project(camera);
  assert.ok(Math.abs(screen.x) > 0.3);
  assert.equal(control.x, -6);
  assert.equal(control.y, camera.position.y);
  assert.equal(control.z, 3);
});

test("the ribbon camera preserves projected proportions across live resize and rotation", () => {
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 650);
  camera.position.copy(ribbonOrbitPosition(0));
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const points = [new THREE.Vector3(0.8, 2.8, 0), new THREE.Vector3(5.7, 0, 0)];
  const projectedWidth = (point: THREE.Vector3) => point.clone().project(camera).x;
  const sizes = [
    [1440, 900, 0], [2560, 1080, 0], [1920, 1080, 0],
    [649, 900, 0], [650, 900, 0], [767, 900, 0], [768, 900, 0],
    [744, 1133, 200], [1133, 744, 200], [1024, 1366, 200], [1366, 1024, 200],
    [390, 844, 200], [844, 390, 200], [320, 568, 200], [900, 250, 0],
  ];
  const reference = points.map(projectedWidth);
  for (const [width, height, overdraw] of sizes) {
    const canvasHeight = height + overdraw;
    camera.aspect = width / canvasHeight;
    camera.zoom = getRibbonCameraZoom(width, height, canvasHeight);
    camera.updateProjectionMatrix();
    const shortSide = Math.min(width, height);
    points.forEach((point, index) => {
      const fraction = projectedWidth(point) * width / shortSide;
      assert.ok(Math.abs(fraction - reference[index]) < 1e-10, `${width}x${height}`);
    });
  }
});

test("closer phone framing follows the short side and blends into tablet framing", () => {
  for (const [width, height] of [[320, 568], [360, 800], [402, 874], [420, 912], [440, 1000]]) {
    const amount = getPhoneFraming(width, height, true);
    assert.equal(amount, 1);
    assert.equal(getPhoneFraming(height, width, true), amount);
    assert.equal(getPhoneFraming(width, height, false), 0);
    const portrait = getRibbonCameraZoom(width, height, height + 200, amount) * (height + 200);
    const landscape = getRibbonCameraZoom(height, width, width + 200, amount) * (width + 200);
    assert.ok(Math.abs(portrait - landscape) < 1e-9);
    assert.ok(Math.abs(portrait / width - 1.10) < 1e-9);
  }
  assert.equal(getPhoneFraming(590, 950, true), 0.5);
  assert.equal(getPhoneFraming(740, 950, true), 0);
  assert.equal(getPhoneFraming(744, 1133, true), 0);
  let lastZoom = 0;
  for (let width = 440; width <= 740; width++) {
    const zoom = getRibbonCameraZoom(width, 1133, 1333, getPhoneFraming(width, 1133, true));
    assert.ok(zoom >= lastZoom, `widening at ${width}px should not shrink the scene`);
    lastZoom = zoom;
  }
});

test("the visible spiral fits between the phone's side edges while orbiting and scrolling", () => {
  const ribbon = createRibbonGeometry(RIBBON_RADIUS, RIBBON_WIDTH, RIBBON_TURNS);
  const positions = ribbon.getAttribute("position");
  const camera = new THREE.PerspectiveCamera(ORBIT_FOV, 1, 0.1, 2400);
  const worldToClip = new THREE.Matrix4();
  const point = new THREE.Vector3();

  try {
    for (const [width, height] of [[320, 568], [390, 844], [420, 912], [440, 1100], [912, 420]]) {
      const canvasHeight = height + 200;
      const visibleHalfHeight = height / canvasHeight;
      camera.aspect = width / canvasHeight;
      camera.zoom = getRibbonCameraZoom(width, height, canvasHeight, getPhoneFraming(width, height, true));
      camera.updateProjectionMatrix();

      let widest = 0;
      for (let step = 0; step < 24; step++) {
        camera.position.copy(ribbonOrbitPosition(step / 24));
        camera.lookAt(0, 0, 0);
        camera.updateMatrixWorld();
        worldToClip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        for (const phase of [0, 0.25, 0.5, 0.75]) {
          for (let vertex = 0; vertex < positions.count; vertex++) {
            point.fromBufferAttribute(positions, vertex);
            point.y -= phase * RIBBON_PITCH;
            point.applyMatrix4(worldToClip);
            if (Math.abs(point.y) <= visibleHalfHeight && Math.abs(point.z) < 1) {
              widest = Math.max(widest, Math.abs(point.x));
            }
          }
        }
      }
      const sideMarginPx = (1 - widest) * width / 2;
      assert.ok(sideMarginPx >= 2, `${width}x${height} has a ${sideMarginPx.toFixed(1)}px side margin`);
    }
  } finally {
    ribbon.dispose();
  }
});
