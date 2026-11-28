import { useLayoutEffect, useRef } from 'react'
import { Object3D, type InstancedMesh } from 'three'

// A unit's body: a capsule this wide and this tall, standing on the track
const radius = 0.16
const height = 0.62
// The distance between neighbouring units, along a row and from one row to the next
const spacing = 0.42

// Each unit's matrix is made here in turn; one is enough, since the units are placed one at a time
const placer = new Object3D()

interface CrowdProps {
  count: number
  color: string
  // The middle of the crowd, on the track
  position: [number, number, number]
  // How many units stand in each row across the track; by default, as many as make the crowd square
  columns?: number
}

// A crowd of units, drawn as one instanced mesh, standing in rows across the track about its middle
export function Crowd({ count, color, position, columns = Math.ceil(Math.sqrt(count)) }: CrowdProps) {
  const mesh = useRef<InstancedMesh>(null)

  useLayoutEffect(() => {
    const crowd = mesh.current
    if (!crowd) return
    const rows = Math.ceil(count / columns)
    for (let i = 0; i < count; i++) {
      const column = i % columns
      const row = Math.floor(i / columns)
      placer.position.set((column - (columns - 1) / 2) * spacing, height / 2, (row - (rows - 1) / 2) * spacing)
      placer.updateMatrix()
      crowd.setMatrixAt(i, placer.matrix)
    }
    crowd.instanceMatrix.needsUpdate = true
    // The bounds the camera culls the crowd by, which depend on where its units stand
    crowd.computeBoundingSphere()
  }, [count, columns])

  return (
    // Keyed by its count, since an instanced mesh's buffers are made for the number of units it starts with
    <instancedMesh key={count} ref={mesh} args={[undefined, undefined, count]} position={position} castShadow receiveShadow>
      <capsuleGeometry args={[radius, height - 2 * radius, 4, 8]} />
      <meshStandardMaterial color={color} roughness={0.6} />
    </instancedMesh>
  )
}
