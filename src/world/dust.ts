import * as THREE from 'three';

interface Puff {
  mesh: THREE.Mesh;
  life: number;
  span: number;
  grow: number;
  alpha: number;
  vx: number;
  vy: number;
  vz: number;
}

/** Dust and smoke: what the wheels kick up when they meet the ground, and what a wreck leaves. */
export class Dust {
  readonly group = new THREE.Group();
  private readonly puffs: Puff[] = [];
  private next = 0;

  constructor(count = 20) {
    const geo = new THREE.SphereGeometry(1, 7, 5);
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }));
      mesh.visible = false;
      this.group.add(mesh);
      this.puffs.push({ mesh, life: 0, span: 1, grow: 1, alpha: 0.55, vx: 0, vy: 0, vz: 0 });
    }
  }

  puff(x: number, y: number, z: number, color: number, size: number, span: number, drift: { x: number; z: number } = { x: 0, z: 0 }, alpha = 0.55): void {
    const p = this.puffs[this.next];
    this.next = (this.next + 1) % this.puffs.length;
    p.mesh.position.set(x + (Math.random() - 0.5) * size, y, z + (Math.random() - 0.5) * size);
    p.mesh.scale.setScalar(size);
    (p.mesh.material as THREE.MeshLambertMaterial).color.setHex(color);
    p.mesh.visible = true;
    p.life = p.span = span;
    p.grow = size * 1.6;
    p.alpha = alpha;
    p.vx = drift.x * 0.5 + (Math.random() - 0.5) * 1.5;
    p.vz = drift.z * 0.5 + (Math.random() - 0.5) * 1.5;
    p.vy = 0.6 + Math.random() * 0.8;
  }

  update(dt: number): void {
    for (const p of this.puffs) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
        continue;
      }
      const k = p.life / p.span;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.scale.addScalar(p.grow * dt);
      (p.mesh.material as THREE.MeshLambertMaterial).opacity = p.alpha * k;
    }
  }
}
