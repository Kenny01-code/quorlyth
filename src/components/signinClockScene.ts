import {
  AmbientLight,
  BoxGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Group,
  Mesh,
  MeshPhysicalMaterial,
  PerspectiveCamera,
  PointLight,
  Scene,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  TorusGeometry,
  WebGLRenderer,
  sRGBEncoding,
} from 'three'

/** A compact mechanical-style chronograph rendered into the circular dial only. */
export function mountSignInClock(canvas: HTMLCanvasElement, dialElement: HTMLElement): () => void {
  const lowPower = window.matchMedia('(max-width: 760px)').matches
    || Number((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) <= 4
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const renderer = new WebGLRenderer({
    canvas, alpha: true, antialias: !lowPower,
    powerPreference: lowPower ? 'low-power' : 'high-performance',
    stencil: false, depth: true,
  })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, lowPower ? 1 : 1.45))
  renderer.outputEncoding = sRGBEncoding
  renderer.setClearColor(0x000000, 0)

  const scene = new Scene()
  const camera = new PerspectiveCamera(32, 1, 0.1, 10)
  camera.position.set(0, 0, 3.1)
  camera.lookAt(0, 0, 0)

  scene.add(new AmbientLight(0xfff7ef, 1.15))
  const keyLight = new DirectionalLight(0xffffff, 2.0)
  keyLight.position.set(-2.2, 2.8, 3.4)
  scene.add(keyLight)
  const copperLight = new DirectionalLight(0xe27b52, 1.25)
  copperLight.position.set(2.5, -1.2, -2.2)
  scene.add(copperLight)
  const edgeLight = new PointLight(0xef9a70, 0.4, 4)
  edgeLight.position.set(0.1, -0.45, 1.7)
  scene.add(edgeLight)

  const watch = new Group()
  // A 0.81 scale fills the CSS 64px / 54px dial while leaving its existing circular backing visible.
  watch.scale.setScalar(0.81)
  scene.add(watch)

  const faceMaterial = new MeshPhysicalMaterial({
    color: new Color(0xf5eee5),
    roughness: 0.42,
    metalness: 0.08,
    clearcoat: 0.78,
    clearcoatRoughness: 0.2,
  })
  const face = new Mesh(new CircleGeometry(0.82, 128), faceMaterial)
  face.position.z = -0.018
  watch.add(face)

  // Concentric machined case, polished bezel and fine chapter ring.
  const caseRim = new Mesh(new TorusGeometry(0.875, 0.064, 18, 128), new MeshPhysicalMaterial({
    color: new Color(0xb65a39),
    metalness: 0.88,
    roughness: 0.24,
    clearcoat: 1,
    clearcoatRoughness: 0.12,
  }))
  caseRim.position.z = 0.006
  watch.add(caseRim)

  const outerLip = new Mesh(new TorusGeometry(0.927, 0.012, 10, 128), new MeshPhysicalMaterial({
    color: new Color(0x8d432d),
    metalness: 0.86,
    roughness: 0.28,
    clearcoat: 0.9,
  }))
  outerLip.position.z = 0.008
  watch.add(outerLip)

  const chapterRing = new Mesh(new TorusGeometry(0.748, 0.007, 8, 128), new MeshPhysicalMaterial({
    color: new Color(0xcf8867),
    metalness: 0.76,
    roughness: 0.32,
  }))
  chapterRing.position.z = 0.018
  watch.add(chapterRing)

  const minorMarkerMaterial = new MeshPhysicalMaterial({
    color: 0x79513d, metalness: 0.52, roughness: 0.35,
  })
  const majorMarkerMaterial = new MeshPhysicalMaterial({
    color: 0xc06442, metalness: 0.82, roughness: 0.22,
    clearcoat: 0.85,
  })
  const minorMarkerGeometry = new BoxGeometry(0.011, 0.032, 0.009)
  const majorMarkerGeometry = new BoxGeometry(0.022, 0.082, 0.014)

  // Sixty minute divisions with longer, applied hour batons at each five-minute position.
  for (let index = 0; index < 60; index += 1) {
    const major = index % 5 === 0
    const angle = (Math.PI * 2 * index) / 60
    const marker = new Mesh(
      major ? majorMarkerGeometry : minorMarkerGeometry,
      major ? majorMarkerMaterial : minorMarkerMaterial,
    )
    const radius = major ? 0.665 : 0.706
    marker.position.set(Math.sin(angle) * radius, Math.cos(angle) * radius, 0.032)
    marker.rotation.z = -angle
    watch.add(marker)
  }

  // Faceted dauphine-style hands, with a narrow counterbalanced seconds needle.
  function makeLeafHand(width: number, length: number, tail: number, material: MeshPhysicalMaterial, z: number) {
    const shape = new Shape()
    shape.moveTo(-width * 0.24, -tail)
    shape.lineTo(-width * 0.5, length * 0.62)
    shape.quadraticCurveTo(0, length, width * 0.5, length * 0.62)
    shape.lineTo(width * 0.24, -tail)
    shape.lineTo(0, -tail * 0.62)
    shape.closePath()
    const hand = new Group()
    hand.position.z = z
    const body = new Mesh(new ShapeGeometry(shape), material)
    body.position.z = 0.002
    hand.add(body)
    const spine = new Mesh(new BoxGeometry(0.003, length * 0.68, 0.003), new MeshPhysicalMaterial({
      color: 0xf5eee5, metalness: 0.55, roughness: 0.25,
      transparent: true, opacity: 0.68,
    }))
    spine.position.set(0, length * 0.3, 0.004)
    hand.add(spine)
    watch.add(hand)
    return hand
  }

  function makeSecondsHand() {
    const length = 0.7
    const tail = 0.12
    const shape = new Shape()
    shape.moveTo(-0.0045, -tail)
    shape.lineTo(-0.003, length * 0.92)
    shape.lineTo(0, length)
    shape.lineTo(0.003, length * 0.92)
    shape.lineTo(0.0045, -tail)
    shape.lineTo(0, -tail * 0.7)
    shape.closePath()
    const hand = new Group()
    hand.position.z = 0.106
    const body = new Mesh(new ShapeGeometry(shape), majorMarkerMaterial)
    body.position.z = 0.002
    hand.add(body)
    const counterweight = new Mesh(new CircleGeometry(0.018, 24), majorMarkerMaterial)
    counterweight.position.set(0, -0.07, 0.004)
    hand.add(counterweight)
    watch.add(hand)
    return hand
  }

  const hourHand = makeLeafHand(0.075, 0.39, 0.065, minorMarkerMaterial, 0.064)
  const minuteHand = makeLeafHand(0.052, 0.57, 0.055, minorMarkerMaterial, 0.083)
  const secondHand = makeSecondsHand()

  const pivotBase = new Mesh(new CylinderGeometry(0.042, 0.047, 0.018, 32), new MeshPhysicalMaterial({
    color: 0xa94d30, metalness: 0.9, roughness: 0.2, clearcoat: 1,
  }))
  pivotBase.rotation.x = Math.PI / 2
  pivotBase.position.z = 0.125
  watch.add(pivotBase)
  const pivot = new Mesh(new SphereGeometry(0.022, 24, 18), new MeshPhysicalMaterial({
    color: 0xe0a084, metalness: 0.88, roughness: 0.16, clearcoat: 1,
  }))
  pivot.position.z = 0.139
  watch.add(pivot)

  // A restrained crystal sheen sits above the hands without adding a decorative orbit.
  const crystal = new Mesh(new CircleGeometry(0.812, 96), new MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.12,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
    transparent: true,
    opacity: 0.075,
    depthWrite: false,
  }))
  crystal.position.z = 0.118
  watch.add(crystal)

  let alive = true
  let active = true
  let raf = 0
  let lastRender = 0
  const targetFps = lowPower ? 24 : 36
  const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null

  function updateHands(now: Date) {
    const hours = now.getHours() % 12
    const minutes = now.getMinutes()
    const seconds = now.getSeconds() + now.getMilliseconds() / 1000
    hourHand.rotation.z = -((hours + minutes / 60 + seconds / 3600) * Math.PI / 6)
    minuteHand.rotation.z = -((minutes + seconds / 60) * Math.PI / 30)
    secondHand.rotation.z = -(seconds * Math.PI / 30)
  }
  function resize() {
    if (!alive) return
    // Measure the square dial, never the wide watch-card container.
    const width = Math.max(1, dialElement.clientWidth || 64)
    const height = Math.max(1, dialElement.clientHeight || 64)
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.position.z = 3.1
    camera.updateProjectionMatrix()
    schedule()
  }
  function schedule() {
    if (!alive || !active || document.visibilityState === 'hidden' || raf) return
    raf = window.requestAnimationFrame(frame)
  }
  function frame(now: number) {
    raf = 0
    if (!alive || !active || document.visibilityState === 'hidden') return
    if (!reducedMotion && now - lastRender < 1000 / targetFps) {
      schedule()
      return
    }
    lastRender = now
    updateHands(new Date())
    renderer.render(scene, camera)
    if (!reducedMotion) schedule()
  }
  const onVisibility = () => {
    if (document.visibilityState === 'hidden') {
      if (raf) cancelAnimationFrame(raf)
      raf = 0
    } else {
      lastRender = 0
      schedule()
    }
  }
  let intersectionObserver: IntersectionObserver | null = null
  if (typeof IntersectionObserver !== 'undefined') {
    intersectionObserver = new IntersectionObserver(entries => {
      active = entries.some(entry => entry.isIntersecting)
      if (active) {
        lastRender = 0
        schedule()
      } else if (raf) {
        cancelAnimationFrame(raf)
        raf = 0
      }
    }, { rootMargin: '80px' })
    intersectionObserver.observe(dialElement)
  }
  resizeObserver?.observe(dialElement)
  document.addEventListener('visibilitychange', onVisibility)
  resize()
  updateHands(new Date())
  renderer.render(scene, camera)
  schedule()
  return () => {
    alive = false
    active = false
    if (raf) cancelAnimationFrame(raf)
    resizeObserver?.disconnect()
    intersectionObserver?.disconnect()
    document.removeEventListener('visibilitychange', onVisibility)
    scene.traverse(object => {
      const mesh = object as Mesh
      if (mesh.geometry?.dispose) mesh.geometry.dispose()
      const material = mesh.material
      if (Array.isArray(material)) material.forEach(item => item.dispose())
      else if (material) material.dispose()
    })
    renderer.dispose()
  }
}
