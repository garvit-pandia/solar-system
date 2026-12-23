import * as THREE from "three";

/** The Sun's radius, in km. */
const SUN_RADIUS_KM = 695700;

/**
 * Real eclipse shadows on Earth and the Moon.
 *
 * The scene squeezes sizes and distances, so ordinary shadows would show an
 * eclipse at almost every new Moon. Directions are real in both scales, though.
 * This shader works in true kilometres around the receiving body and asks, for
 * each point of its surface, how much of the Sun the other body covers. The
 * shadow therefore appears only during a real eclipse, in the right place.
 */
export class EclipseShadow {
  private readonly uniforms = {
    uEclipseSun: { value: new THREE.Vector3(0, 0, 1e6) },
    uEclipseSunRadius: { value: 1 },
    uEclipseBody: { value: new THREE.Vector3(0, 0, -1e6) },
    uEclipseBodyRadius: { value: 0 },
    uEclipseTint: { value: new THREE.Color() },
  };

  constructor(
    private readonly radiusKm: number,
    bodyRadiusKm: number,
    /** What is left of the light in full shadow. */
    tint: THREE.Color
  ) {
    this.uniforms.uEclipseSunRadius.value = SUN_RADIUS_KM / radiusKm;
    this.uniforms.uEclipseBodyRadius.value = bodyRadiusKm / radiusKm;
    this.uniforms.uEclipseTint.value.copy(tint);
  }

  /** Both vectors start at the receiving body's centre, in km, scene axes. */
  update(sunKm: THREE.Vector3, bodyKm: THREE.Vector3): void {
    this.uniforms.uEclipseSun.value.copy(sunKm).divideScalar(this.radiusKm);
    this.uniforms.uEclipseBody.value.copy(bodyKm).divideScalar(this.radiusKm);
  }

  /** Add the shadow to a sphere's material. */
  applyTo(material: THREE.Material): void {
    const previous = material.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer) => {
      previous.call(material, shader, renderer);
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vEclipseNormal;")
        .replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\nvEclipseNormal = mat3(modelMatrix) * objectNormal;"
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          /* glsl */ `#include <common>
          varying vec3 vEclipseNormal;
          uniform vec3 uEclipseSun;
          uniform float uEclipseSunRadius;
          uniform vec3 uEclipseBody;
          uniform float uEclipseBodyRadius;
          uniform vec3 uEclipseTint;

          // Share of the Sun's disc hidden from this point, 0 to 1.
          float eclipseCover() {
            vec3 here = normalize(vEclipseNormal);
            vec3 toSun = uEclipseSun - here;
            vec3 toBody = uEclipseBody - here;
            float sunDistance = length(toSun);
            float bodyDistance = length(toBody);
            if (dot(toSun, toBody) <= 0.0) return 0.0;
            float sunSize = uEclipseSunRadius / sunDistance;
            float bodySize = uEclipseBodyRadius / bodyDistance;
            float gap = length(cross(toSun / sunDistance, toBody / bodyDistance));
            float cover = 1.0 - smoothstep(abs(sunSize - bodySize), sunSize + bodySize, gap);
            cover *= min(1.0, (bodySize * bodySize) / (sunSize * sunSize));
            // Only the side that faces the Sun.
            return cover * smoothstep(-0.02, 0.05, dot(here, toSun / sunDistance));
          }`
        )
        .replace(
          "#include <opaque_fragment>",
          "#include <opaque_fragment>\ngl_FragColor.rgb *= mix(vec3(1.0), uEclipseTint, eclipseCover());"
        );
    };
  }
}
