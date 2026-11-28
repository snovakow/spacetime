// The track's size: wide enough for a crowd sixteen abreast, and long enough to run off into the fog
const width = 8
const length = 120
// The track's near end, just short of the camera, and its middle along its length
const nearEnd = 12
const middle = nearEnd - length / 2

// The track the crowds stand on, its top at height 0, running away from the camera along -z between two low walls
export function Track() {
  return (
    <group>
      <mesh position={[0, -0.25, middle]} receiveShadow>
        <boxGeometry args={[width, 0.5, length]} />
        <meshStandardMaterial color="#b9bdc4" roughness={0.9} />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * (width / 2 + 0.1), 0.15, middle]} castShadow receiveShadow>
          <boxGeometry args={[0.2, 0.8, length]} />
          <meshStandardMaterial color="#596170" roughness={0.8} />
        </mesh>
      ))}
    </group>
  )
}
