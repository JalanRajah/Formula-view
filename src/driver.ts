import { type Object3D, Vector3 } from 'three'

// The original GLBs have a grip in wheel coordinates, and separate sleeve
// meshes modelled along +Z. Solve both bones in the common chassis space.
// Using the authored elbow as the pole avoids flipping on steering reversal.
export function armSolver(root: Object3D, side: 'L' | 'R') {
  const upper = root.getObjectByName('upperarm_' + side)
  const lower = root.getObjectByName('forearm_' + side)
  const grip = root.getObjectByName('grip_' + side)
  const wheel = grip?.parent
  if (!upper || !lower || !grip || !wheel || !upper.userData.length || !lower.userData.length) return
  const shoulder = upper.position.clone()
  const pole = lower.position.clone().sub(shoulder)
  const a = Number(upper.userData.length),
    b = Number(lower.userData.length)
  const wrist = new Vector3(),
    axis = new Vector3(),
    elbow = new Vector3(),
    v = new Vector3()
  const forward = new Vector3(0, 0, 1)
  return () => {
    wrist.copy(grip.position).applyQuaternion(wheel.quaternion).add(wheel.position)
    axis.subVectors(wrist, shoulder)
    const length = Math.max(0.0001, axis.length())
    axis.multiplyScalar(1 / length)
    const d = Math.min(a + b - 1e-5, Math.max(Math.abs(a - b) + 1e-5, length))
    const along = (a * a - b * b + d * d) / (2 * d)
    const bend = Math.sqrt(Math.max(0, a * a - along * along))
    elbow
      .copy(pole)
      .addScaledVector(axis, -pole.dot(axis))
      .normalize()
      .multiplyScalar(bend)
      .addScaledVector(axis, along)
      .add(shoulder)
    upper.quaternion.setFromUnitVectors(forward, v.subVectors(elbow, shoulder).normalize())
    lower.position.copy(elbow)
    v.subVectors(wrist, elbow)
    lower.scale.z = v.length() / b
    lower.quaternion.setFromUnitVectors(forward, v.normalize())
  }
}

// Ackermann approximation from the front track and wheelbase of the car pack.
export function frontAngle(steer: number, left: boolean) {
  const k = Math.tan(steer) / 3.395
  return Math.atan2(k * 3.395, 1 - k * (left ? 0.77 : -0.77))
}
