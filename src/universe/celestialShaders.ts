/**
 * Procedural 3D Shaders & Multi-Part Celestial Phenomenon Builders (Stage 5)
 *
 * Constructs distinct, gallery-grade multi-part THREE.Group visuals for
 * White Holes (radiant outward buoyancy & luminous emission waves) and
 * Black Holes (obsidian event horizon, photon ring, warped accretion disk,
 * gravitational lensing halo, and infalling spiral motes).
 */
import * as THREE from 'three';
import { CelestialEntity } from './celestialPhysics';

export interface CelestialEntityVisual {
  id: string;
  kind: CelestialEntity['kind'];
  name: string;
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  targetPosition: THREE.Vector3;
  influenceRadius: number;
  eventHorizonRadius: number;
  update: (
    elapsed: number,
    dt: number,
    camera: THREE.Camera,
    modeFade: number,
    glowIntensity: number,
    isHovered: boolean,
    isSelected: boolean,
    reducedMotion: boolean
  ) => void;
}

const WHITE_HOLE_CORE_VERTEX = `
  varying vec3 vNormal;
  varying vec3 vWorldPos;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vNormal = normalize(normalMatrix * normal);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const WHITE_HOLE_CORE_FRAGMENT = `
  uniform float uTime;
  uniform float uOpacity;
  varying vec3 vNormal;
  varying vec3 vWorldPos;
  varying vec2 vUv;

  void main() {
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float ndotv = clamp(dot(normalize(vNormal), viewDir), 0.0, 1.0);
    float fresnel = pow(1.0 - ndotv, 2.2);
    float ripple = 0.5 + 0.5 * sin(vUv.y * 18.0 - uTime * 2.6 + sin(vUv.x * 12.0 + uTime));
    vec3 coreCol = vec3(1.0, 0.985, 0.94);
    vec3 rimCol = vec3(0.76, 0.88, 1.0);
    vec3 goldCol = vec3(0.96, 0.87, 0.69);
    vec3 col = mix(coreCol, mix(rimCol, goldCol, ripple * 0.45), fresnel * 0.85);
    col *= (1.08 + 0.14 * sin(uTime * 1.8));
    gl_FragColor = vec4(col, uOpacity);
  }
`;

const WHITE_HOLE_DISK_VERTEX = `
  varying vec2 vUv;
  varying vec3 vPos;
  void main() {
    vUv = uv;
    vPos = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const WHITE_HOLE_DISK_FRAGMENT = `
  uniform float uTime;
  uniform float uOpacity;
  uniform float uInnerR;
  uniform float uOuterR;
  varying vec2 vUv;
  varying vec3 vPos;

  void main() {
    float r = length(vPos.xy);
    float normR = clamp((r - uInnerR) / max(0.001, uOuterR - uInnerR), 0.0, 1.0);
    float angle = atan(vPos.y, vPos.x);

    // Outward-traveling concentric waves + luminous filaments
    float wave1 = 0.5 + 0.5 * sin(normR * 22.0 - uTime * 2.4 + angle * 2.0);
    float wave2 = 0.5 + 0.5 * sin(normR * 12.0 - uTime * 1.4 - angle * 3.0);
    float rays = 0.5 + 0.5 * cos(angle * 7.0 + normR * 5.5 - uTime * 0.9);

    float radialFade = smoothstep(0.0, 0.12, normR) * pow(1.0 - normR, 1.75);
    float alpha = radialFade * (0.28 + 0.42 * wave1 + 0.3 * wave2 * rays) * uOpacity;
    if (alpha < 0.01) discard;

    vec3 innerCol = vec3(1.0, 0.96, 0.86);
    vec3 outerCol = vec3(0.64, 0.82, 1.0);
    vec3 col = mix(innerCol, outerCol, smoothstep(0.05, 0.85, normR));
    gl_FragColor = vec4(col, alpha);
  }
`;

const BLACK_HOLE_CORE_VERTEX = `
  varying vec3 vNormal;
  varying vec3 vWorldPos;
  void main() {
    vNormal = normalize(normalMatrix * normal);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const BLACK_HOLE_CORE_FRAGMENT = `
  uniform float uTime;
  uniform float uOpacity;
  varying vec3 vNormal;
  varying vec3 vWorldPos;

  void main() {
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float ndotv = clamp(dot(normalize(vNormal), viewDir), 0.0, 1.0);
    // Razor-thin gravitational photon sphere at silhouette edge, pure obsidian void inside
    float photonRing = pow(1.0 - ndotv, 4.2);
    float shimmer = 0.88 + 0.12 * sin(uTime * 2.1 + vWorldPos.x * 2.0);
    vec3 voidCol = vec3(0.008, 0.010, 0.020);
    vec3 ringViolet = vec3(0.64, 0.52, 0.92);
    vec3 ringEmber = vec3(0.92, 0.74, 0.58);
    vec3 rimCol = mix(ringViolet, ringEmber, pow(1.0 - ndotv, 8.0)) * shimmer;
    vec3 col = mix(voidCol, rimCol * 1.45, photonRing);
    gl_FragColor = vec4(col, uOpacity);
  }
`;

const BLACK_HOLE_DISK_VERTEX = `
  varying vec3 vPos;
  void main() {
    vPos = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const BLACK_HOLE_DISK_FRAGMENT = `
  uniform float uTime;
  uniform float uOpacity;
  uniform float uInnerR;
  uniform float uOuterR;
  varying vec3 vPos;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  void main() {
    float r = length(vPos.xy);
    float normR = clamp((r - uInnerR) / max(0.001, uOuterR - uInnerR), 0.0, 1.0);
    float angle = atan(vPos.y, vPos.x);

    // Differential Keplerian shear spiral
    float swirlAngle = angle + 4.8 / (normR + 0.28) - uTime * (0.95 + (1.0 - normR) * 1.25);
    float n1 = vnoise(vec2(cos(swirlAngle) * 2.2 + normR * 5.0, sin(swirlAngle) * 2.2 + uTime * 0.25));
    float n2 = vnoise(vec2(normR * 11.0 - uTime * 0.65, swirlAngle * 1.4));
    float bands = 0.5 + 0.5 * sin(normR * 26.0 + swirlAngle * 2.0 + n1 * 4.2);

    // Subtle relativistic Doppler brightening on approaching side
    float doppler = 0.78 + 0.34 * cos(angle + 0.65);

    float innerPeak = smoothstep(0.0, 0.09, normR) * exp(-normR * 2.65);
    float outerTail = smoothstep(0.0, 0.14, normR) * pow(1.0 - normR, 1.45);
    float density = (innerPeak * 1.15 + outerTail * (0.35 + 0.65 * n2) * (0.45 + 0.55 * bands));

    float alpha = clamp(density * doppler * uOpacity, 0.0, 0.96);
    if (alpha < 0.01) discard;

    vec3 hotInner = vec3(0.95, 0.82, 0.68);
    vec3 midViolet = vec3(0.58, 0.45, 0.86);
    vec3 outerIndigo = vec3(0.24, 0.30, 0.58);
    vec3 col = mix(hotInner, midViolet, smoothstep(0.04, 0.46, normR));
    col = mix(col, outerIndigo, smoothstep(0.42, 0.95, normR));
    col *= doppler * (0.85 + 0.35 * n1);

    gl_FragColor = vec4(col, alpha);
  }
`;

const FIELD_SHELL_VERTEX = `
  varying vec3 vNormal;
  varying vec3 vWorldPos;
  void main() {
    vNormal = normalize(normalMatrix * normal);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const FIELD_SHELL_FRAGMENT = `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec3 vNormal;
  varying vec3 vWorldPos;
  void main() {
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float rim = pow(1.0 - abs(dot(normalize(vNormal), viewDir)), 3.2);
    float alpha = rim * uOpacity;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

export function createWhiteHoleVisual(
  entity: CelestialEntity,
  glowDiscTex: THREE.CanvasTexture
): CelestialEntityVisual {
  const group = new THREE.Group();
  group.position.set(...entity.position);

  const coreR = Math.max(0.95, entity.eventHorizonRadius * 0.56);
  const innerDiskR = coreR * 1.15;
  const outerDiskR = entity.eventHorizonRadius * 3.55;

  // Part 1: Radiant singularity core
  const coreGeo = new THREE.SphereGeometry(coreR, 28, 20);
  const coreMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.98 },
    },
    vertexShader: WHITE_HOLE_CORE_VERTEX,
    fragmentShader: WHITE_HOLE_CORE_FRAGMENT,
    transparent: true,
    depthWrite: true,
  });
  const coreMesh = new THREE.Mesh(coreGeo, coreMat);
  group.add(coreMesh);

  // Part 2: Primary & secondary tilted emission wave rings
  const diskGeo = new THREE.RingGeometry(innerDiskR, outerDiskR, 64, 6);
  const diskMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.62 },
      uInnerR: { value: innerDiskR },
      uOuterR: { value: outerDiskR },
    },
    vertexShader: WHITE_HOLE_DISK_VERTEX,
    fragmentShader: WHITE_HOLE_DISK_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const primaryDisk = new THREE.Mesh(diskGeo, diskMat);
  primaryDisk.rotation.x = Math.PI * 0.42;
  primaryDisk.rotation.y = 0.24;
  group.add(primaryDisk);

  const secondaryDiskMat = diskMat.clone();
  secondaryDiskMat.uniforms = {
    uTime: { value: 0 },
    uOpacity: { value: 0.34 },
    uInnerR: { value: innerDiskR },
    uOuterR: { value: outerDiskR },
  };
  const secondaryDisk = new THREE.Mesh(diskGeo.clone(), secondaryDiskMat);
  secondaryDisk.rotation.x = -Math.PI * 0.35;
  secondaryDisk.rotation.z = 0.55;
  secondaryDisk.scale.setScalar(0.84);
  group.add(secondaryDisk);

  // Part 3: Radiant corona halo sprite
  const coronaMat = new THREE.SpriteMaterial({
    map: glowDiscTex,
    color: new THREE.Color('#f2e4c4'),
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const coronaSprite = new THREE.Sprite(coronaMat);
  const baseCoronaScale = entity.eventHorizonRadius * 4.8;
  coronaSprite.scale.set(baseCoronaScale, baseCoronaScale, 1);
  group.add(coronaSprite);

  // Part 4: Outward helical radiant stardust stream
  const pCount = 64;
  const pPos = new Float32Array(pCount * 3);
  const pSeeds = new Float32Array(pCount * 4);
  for (let i = 0; i < pCount; i++) {
    pSeeds[i * 4] = (i / pCount) * Math.PI * 2;
    pSeeds[i * 4 + 1] = ((i * 37) % 100) / 100; // phase
    pSeeds[i * 4 + 2] = (((i * 53) % 100) / 100 - 0.5) * 2.0; // elevation bias
    pSeeds[i * 4 + 3] = 0.16 + ((i * 29) % 100) / 360; // speed
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  const pMat = new THREE.PointsMaterial({
    map: glowDiscTex,
    color: new THREE.Color('#f7edd6'),
    size: 0.52,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const streamPoints = new THREE.Points(pGeo, pMat);
  group.add(streamPoints);

  // Part 5: Restrained outer influence rim shell
  const fieldGeo = new THREE.SphereGeometry(
    entity.influenceRadius * 0.46,
    24,
    18
  );
  const fieldMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color('#cfe2fa') },
      uOpacity: { value: 0.08 },
    },
    vertexShader: FIELD_SHELL_VERTEX,
    fragmentShader: FIELD_SHELL_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
  });
  const fieldMesh = new THREE.Mesh(fieldGeo, fieldMat);
  group.add(fieldMesh);

  // Invisible hit sphere on Layer 1 for click/hover
  const hitGeo = new THREE.SphereGeometry(
    Math.max(3.6, entity.eventHorizonRadius * 1.9),
    12,
    10
  );
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const hitMesh = new THREE.Mesh(hitGeo, hitMat);
  hitMesh.layers.set(1);
  hitMesh.userData.entityId = entity.id;
  group.add(hitMesh);

  const targetPosition = new THREE.Vector3(...entity.position);

  return {
    id: entity.id,
    kind: entity.kind,
    name: entity.name,
    group,
    hitMesh,
    targetPosition,
    influenceRadius: entity.influenceRadius,
    eventHorizonRadius: entity.eventHorizonRadius,
    update: (
      elapsed,
      dt,
      _camera,
      modeFade,
      glowIntensity,
      isHovered,
      isSelected,
      reducedMotion
    ) => {
      const t = reducedMotion ? 0 : elapsed;
      const damp = reducedMotion ? 20 : 3.4;
      group.position.x = THREE.MathUtils.damp(
        group.position.x,
        targetPosition.x,
        damp,
        dt
      );
      group.position.y = THREE.MathUtils.damp(
        group.position.y,
        targetPosition.y,
        damp,
        dt
      );
      group.position.z = THREE.MathUtils.damp(
        group.position.z,
        targetPosition.z,
        damp,
        dt
      );

      const emphasis = isSelected ? 1.28 : isHovered ? 1.15 : 1.0;
      coreMat.uniforms.uTime.value = t;
      coreMat.uniforms.uOpacity.value = 0.98 * modeFade;
      diskMat.uniforms.uTime.value = t;
      diskMat.uniforms.uOpacity.value = 0.62 * glowIntensity * emphasis * modeFade;
      secondaryDiskMat.uniforms.uTime.value = t * 0.82;
      secondaryDiskMat.uniforms.uOpacity.value =
        0.34 * glowIntensity * emphasis * modeFade;

      if (!reducedMotion) {
        primaryDisk.rotation.z = elapsed * 0.22;
        secondaryDisk.rotation.z = 0.55 - elapsed * 0.16;
      }

      const breath = reducedMotion ? 1 : 0.95 + 0.08 * Math.sin(elapsed * 1.45);
      const cScale = baseCoronaScale * breath * (isSelected ? 1.15 : 1);
      coronaSprite.scale.set(cScale, cScale, 1);
      coronaMat.opacity = 0.54 * glowIntensity * emphasis * modeFade;

      fieldMat.uniforms.uOpacity.value =
        (isSelected ? 0.24 : isHovered ? 0.16 : 0.07) * modeFade;

      // Update outward helical emission particles (zero allocation)
      const maxR = entity.influenceRadius * 0.54;
      for (let i = 0; i < pCount; i++) {
        const baseA = pSeeds[i * 4];
        const phase = pSeeds[i * 4 + 1];
        const elev = pSeeds[i * 4 + 2];
        const spd = pSeeds[i * 4 + 3];
        const cycle = (phase + t * spd) % 1;
        const r = coreR * 1.2 + cycle * maxR;
        const ang = baseA + cycle * 2.8 + t * 0.24;
        pPos[i * 3] = Math.cos(ang) * r;
        pPos[i * 3 + 1] = elev * r * 0.36;
        pPos[i * 3 + 2] = Math.sin(ang) * r;
      }
      (pGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      pMat.opacity = 0.52 * glowIntensity * emphasis * modeFade;
    },
  };
}

export function createBlackHoleVisual(
  entity: CelestialEntity,
  glowDiscTex: THREE.CanvasTexture
): CelestialEntityVisual {
  const group = new THREE.Group();
  group.position.set(...entity.position);

  const horizonR = Math.max(1.2, entity.eventHorizonRadius * 0.78);
  const innerDiskR = horizonR * 1.12;
  const outerDiskR = entity.eventHorizonRadius * 3.85;

  // Part 1: Event horizon obsidian sphere with razor-thin photon ring
  const coreGeo = new THREE.SphereGeometry(horizonR, 32, 24);
  const coreMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 1.0 },
    },
    vertexShader: BLACK_HOLE_CORE_VERTEX,
    fragmentShader: BLACK_HOLE_CORE_FRAGMENT,
    transparent: true,
    depthWrite: true,
  });
  const coreMesh = new THREE.Mesh(coreGeo, coreMat);
  group.add(coreMesh);

  // Part 2: Warped swirling accretion disk
  const diskGeo = new THREE.RingGeometry(innerDiskR, outerDiskR, 72, 8);
  const diskMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.82 },
      uInnerR: { value: innerDiskR },
      uOuterR: { value: outerDiskR },
    },
    vertexShader: BLACK_HOLE_DISK_VERTEX,
    fragmentShader: BLACK_HOLE_DISK_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const accretionDisk = new THREE.Mesh(diskGeo, diskMat);
  accretionDisk.rotation.x = Math.PI * 0.44;
  accretionDisk.rotation.y = -0.22;
  group.add(accretionDisk);

  // Part 3: Gravitational lensing Einstein halo (camera-aligned lensing bend)
  const lensGeo = new THREE.RingGeometry(horizonR * 1.02, horizonR * 2.15, 64, 4);
  const lensMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.42 },
      uInnerR: { value: horizonR * 1.02 },
      uOuterR: { value: horizonR * 2.15 },
    },
    vertexShader: BLACK_HOLE_DISK_VERTEX,
    fragmentShader: BLACK_HOLE_DISK_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const lensingRing = new THREE.Mesh(lensGeo, lensMat);
  group.add(lensingRing);

  // Part 4: Infalling accretion stardust spiral motes
  const pCount = 72;
  const pPos = new Float32Array(pCount * 3);
  const pSeeds = new Float32Array(pCount * 4);
  for (let i = 0; i < pCount; i++) {
    pSeeds[i * 4] = (i / pCount) * Math.PI * 2;
    pSeeds[i * 4 + 1] = ((i * 41) % 100) / 100;
    pSeeds[i * 4 + 2] = (((i * 67) % 100) / 100 - 0.5) * 1.4;
    pSeeds[i * 4 + 3] = 0.14 + ((i * 23) % 100) / 340;
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  const pMat = new THREE.PointsMaterial({
    map: glowDiscTex,
    color: new THREE.Color('#b69ee8'),
    size: 0.48,
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const infallingPoints = new THREE.Points(pGeo, pMat);
  group.add(infallingPoints);

  // Part 5: Subtle gravitational distortion boundary shell
  const fieldGeo = new THREE.SphereGeometry(
    entity.influenceRadius * 0.46,
    24,
    18
  );
  const fieldMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color('#7f69c2') },
      uOpacity: { value: 0.09 },
    },
    vertexShader: FIELD_SHELL_VERTEX,
    fragmentShader: FIELD_SHELL_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
  });
  const fieldMesh = new THREE.Mesh(fieldGeo, fieldMat);
  group.add(fieldMesh);

  // Invisible hit sphere on Layer 1
  const hitGeo = new THREE.SphereGeometry(
    Math.max(4.0, entity.eventHorizonRadius * 1.9),
    12,
    10
  );
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const hitMesh = new THREE.Mesh(hitGeo, hitMat);
  hitMesh.layers.set(1);
  hitMesh.userData.entityId = entity.id;
  group.add(hitMesh);

  const targetPosition = new THREE.Vector3(...entity.position);

  return {
    id: entity.id,
    kind: entity.kind,
    name: entity.name,
    group,
    hitMesh,
    targetPosition,
    influenceRadius: entity.influenceRadius,
    eventHorizonRadius: entity.eventHorizonRadius,
    update: (
      elapsed,
      dt,
      camera,
      modeFade,
      glowIntensity,
      isHovered,
      isSelected,
      reducedMotion
    ) => {
      const t = reducedMotion ? 0 : elapsed;
      const damp = reducedMotion ? 20 : 3.4;
      group.position.x = THREE.MathUtils.damp(
        group.position.x,
        targetPosition.x,
        damp,
        dt
      );
      group.position.y = THREE.MathUtils.damp(
        group.position.y,
        targetPosition.y,
        damp,
        dt
      );
      group.position.z = THREE.MathUtils.damp(
        group.position.z,
        targetPosition.z,
        damp,
        dt
      );

      const emphasis = isSelected ? 1.28 : isHovered ? 1.15 : 1.0;
      coreMat.uniforms.uTime.value = t;
      coreMat.uniforms.uOpacity.value = modeFade;

      diskMat.uniforms.uTime.value = t;
      diskMat.uniforms.uOpacity.value =
        0.78 * glowIntensity * emphasis * modeFade;

      lensMat.uniforms.uTime.value = t * 0.72;
      lensMat.uniforms.uOpacity.value =
        0.4 * glowIntensity * emphasis * modeFade;
      lensingRing.quaternion.copy(camera.quaternion);

      fieldMat.uniforms.uOpacity.value =
        (isSelected ? 0.28 : isHovered ? 0.18 : 0.08) * modeFade;

      // Update inward-spiraling accretion particles (zero allocation)
      const maxR = entity.influenceRadius * 0.56;
      for (let i = 0; i < pCount; i++) {
        const baseA = pSeeds[i * 4];
        const phase = pSeeds[i * 4 + 1];
        const elev = pSeeds[i * 4 + 2];
        const spd = pSeeds[i * 4 + 3];
        const cycle = (phase + t * spd) % 1;
        const inv = 1 - cycle;
        const r = horizonR * 1.18 + inv * inv * maxR;
        const ang = baseA - t * (0.45 + cycle * 1.45) - cycle * 3.8;
        pPos[i * 3] = Math.cos(ang) * r;
        pPos[i * 3 + 1] = elev * r * 0.24;
        pPos[i * 3 + 2] = Math.sin(ang) * r;
      }
      (pGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      pMat.opacity = 0.5 * glowIntensity * emphasis * modeFade;
    },
  };
}
