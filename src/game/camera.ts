import * as THREE from 'three';
import { clamp, damp, wrapAngle } from '../core/math';

/** What the camera follows: anything with a place, an attitude and a speed. */
export interface Followed {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  speed: number;
}

export interface CameraFocus {
  /** Chase from further back (2: twice as far). */
  dist?: number;
  /** Chase from higher up (2: twice as high), and look this much less far ahead: a boat is steered by the water in front of her bow. */
  high?: number;
  near?: number;
  /** An overview: the camera circles this point at radius `r` (the aeroplane parked at a strip). */
  orbit?: { x: number; y: number; z: number; r: number; t: number; a0: number };
}

/** Chase camera: communicates speed, height and bank without nausea. */
export class ChaseCamera {
  private pos = new THREE.Vector3();
  private look = new THREE.Vector3();
  private fov = 62;
  private initialised = false;
  /** The heading the chase sits behind: follows the vehicle's, a beat behind, so a turn never whips the view. */
  private yaw = 0;
  private prevYaw = 0;
  /** How fast the vehicle is turning (rad/s, smoothed): the view leads into the turn. */
  private turn = 0;

  update(cam: THREE.PerspectiveCamera, a: Followed, dt: number, terrainAt: (x: number, z: number) => number, focus: CameraFocus = {}): void {
    if (!this.initialised) {
      this.yaw = a.yaw;
      this.prevYaw = a.yaw;
      this.turn = 0;
    }
    if (dt > 0) this.turn = damp(this.turn, clamp(wrapAngle(a.yaw - this.prevYaw) / dt, -1.6, 1.6), 4, dt);
    this.prevYaw = a.yaw;
    // the chase heading trails the vehicle's, tighter at speed so fast flight stays locked behind
    this.yaw = wrapAngle(this.yaw + wrapAngle(a.yaw - this.yaw) * (1 - Math.exp(-dt * (2.6 + a.speed * 0.05))));
    const sy = Math.sin(this.yaw);
    const cy = Math.cos(this.yaw);
    // a tall, narrow phone screen sees less to the sides: sit further back so the vehicle stays a part of the view, not all of it
    const tall = cam.aspect < 1 ? Math.min(1.7, 1 / Math.max(0.45, cam.aspect)) : 1;
    const back = 21 * (focus.dist ?? 1) * tall;
    const height = 6.5 * (focus.dist ?? 1) * (focus.high ?? 1) * (0.6 + 0.4 * tall);
    const desired = new THREE.Vector3(a.x + sy * back, a.y + height, a.z + cy * back);
    if (focus.orbit) {
      const o = focus.orbit;
      const ang = o.a0 + o.t * 0.07;
      desired.set(o.x + Math.sin(ang) * o.r, o.y + o.r * 0.32, o.z + Math.cos(ang) * o.r);
    }
    const ground = terrainAt(desired.x, desired.z) + 2.5;
    if (desired.y < ground) desired.y = ground;
    // look ahead of the vehicle, and round the corner it is turning
    const lookAhead = (16 + a.speed * 0.35) * (focus.near ?? 1);
    const lead = clamp(this.turn * (0.35 + a.speed * 0.006), -0.45, 0.45);
    const ly = a.yaw + lead;
    const desiredLook = focus.orbit ? new THREE.Vector3(focus.orbit.x, focus.orbit.y, focus.orbit.z) : new THREE.Vector3(a.x - Math.sin(ly) * lookAhead, a.y - 2 + Math.sin(a.pitch) * 6, a.z - Math.cos(ly) * lookAhead);
    if (!this.initialised) {
      this.pos.copy(desired);
      this.look.copy(desiredLook);
      this.initialised = true;
    }
    this.pos.lerp(desired, 1 - Math.exp(-dt * (focus.orbit ? 1.4 : 5)));
    this.look.lerp(desiredLook, 1 - Math.exp(-dt * (focus.orbit ? 2 : 7)));
    // the camera leans a little with the bank
    const rollTilt = focus.orbit ? 0 : -a.roll * 0.26;
    cam.position.copy(this.pos);
    cam.up.set(Math.sin(rollTilt) * cy, Math.cos(rollTilt), -Math.sin(rollTilt) * sy);
    cam.lookAt(this.look);
    const targetFov = 60 + a.speed * 0.18;
    this.fov = damp(this.fov, targetFov, 3, dt);
    if (Math.abs(cam.fov - this.fov) > 0.05) {
      cam.fov = this.fov;
      cam.updateProjectionMatrix();
    }
  }

  reset(): void {
    this.initialised = false;
  }
}
