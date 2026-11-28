import {
  AmbientLight,
  BoxGeometry,
  CanvasTexture,
  CircleGeometry,
  ExtrudeGeometry,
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

  // Fine porcelain guilloché dial texture, generated locally so there are no external assets.
  const dialTextureCanvas = document.createElement('canvas')
  dialTextureCanvas.width = 512
  dialTextureCanvas.height = 512
  const dialContext = dialTextureCanvas.getContext('2d')
  if (dialContext) {
    const base = dialContext.createRadialGradient(196, 160, 24, 256, 256, 270)
    base.addColorStop(0, '#fffdf8')
    base.addColorStop(0.58, '#f5eee5')
    base.addColorStop(1, '#e8d8c9')
    dialContext.fillStyle = base
    dialContext.fillRect(0, 0, 512, 512)
    dialContext.save()
    dialContext.translate(256, 256)
    dialContext.strokeStyle = 'rgba(151, 91, 62, 0.075)'
    dialContext.lineWidth = 1
    // Very fine radial brushing visible only as a soft satin finish.
    for (let index = 0; index < 180; index += 1) {
      const angle = (Math.PI * 2 * index) / 180
      dialContext.beginPath()
      dialContext.moveTo(Math.cos(angle) * 154, Math.sin(angle) * 154)
      dialContext.lineTo(Math.cos(angle) * 245, Math.sin(angle) * 245)
      dialContext.stroke()
    }
    // Subtle guilloché rosette rings keep the dial from reading as a flat disc.
    dialContext.strokeStyle = 'rgba(173, 111, 81, 0.055)'
    dialContext.lineWidth = 1.1
    for (let ring = 0; ring < 8; ring += 1) {
      dialContext.beginPath()
      for (let step = 0; step <= 720; step += 1) {
        const angle = (step / 720) * Math.PI * 2
        const radius = 112 + ring * 12 + Math.sin(angle * 12 + ring * 0.35) * 2.4
        const x = Math.cos(angle) * radius
        const y = Math.sin(angle) * radius
        if (step === 0) dialContext.moveTo(x, y)
        else dialContext.lineTo(x, y)
      }
      dialContext.stroke()
    }
    dialContext.restore()
  }
  const dialTexture = new CanvasTexture(dialTextureCanvas)
  dialTexture.encoding = sRGBEncoding
  dialTexture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 4)

  const faceMaterial = new MeshPhysicalMaterial({
    color: new Color(0xffffff),
    map: dialTexture,
    roughness: 0.48,
    metalness: 0.035,
    clearcoat: 0.88,
    clearcoatRoughness: 0.16,
  })
  const face = new Mesh(new CircleGeometry(0.82, 128), faceMaterial)
  face.position.z = -0.018
  watch.add(face)

  // Layered watch case: darkened underside, satin mid-case and polished copper bezel.
  const caseUnderlay = new Mesh(new TorusGeometry(0.888, 0.078, 18, 144), new MeshPhysicalMaterial({
    color: new Color(0x70402f),
    metalness: 0.78,
    roughness: 0.34,
    clearcoat: 0.72,
  }))
  caseUnderlay.position.z = -0.002
  watch.add(caseUnderlay)

  const caseRim = new Mesh(new TorusGeometry(0.875, 0.054, 20, 160), new MeshPhysicalMaterial({
    color: new Color(0xc07856),
    metalness: 0.92,
    roughness: 0.19,
    clearcoat: 1,
    clearcoatRoughness: 0.085,
  }))
  caseRim.position.z = 0.009
  watch.add(caseRim)

  const polishedBezel = new Mesh(new TorusGeometry(0.828, 0.018, 12, 160), new MeshPhysicalMaterial({
    color: new Color(0xe0aa87),
    metalness: 0.94,
    roughness: 0.14,
    clearcoat: 1,
    clearcoatRoughness: 0.055,
  }))
  polishedBezel.position.z = 0.014
  watch.add(polishedBezel)

  const outerLip = new Mesh(new TorusGeometry(0.944, 0.009, 10, 144), new MeshPhysicalMaterial({
    color: new Color(0x8d432d),
    metalness: 0.9,
    roughness: 0.24,
    clearcoat: 0.95,
  }))
  outerLip.position.z = 0.005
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
  const minorMarkerGeometry = new BoxGeometry(0.009, 0.026, 0.008)
  const lumeMaterial = new MeshPhysicalMaterial({
    color: 0xf7e6c9,
    emissive: new Color(0x7d5b3b),
    emissiveIntensity: 0.075,
    roughness: 0.3,
    metalness: 0.12,
  })

  function makeAppliedHourMarker(width: number, length: number) {
    const shape = new Shape()
    shape.moveTo(-width * 0.5, -length * 0.5)
    shape.lineTo(-width * 0.34, length * 0.5)
    shape.lineTo(width * 0.34, length * 0.5)
    shape.lineTo(width * 0.5, -length * 0.5)
    shape.closePath()
    return new ExtrudeGeometry(shape, {
      depth: 0.014,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.004,
      bevelThickness: 0.003,
      steps: 1,
    })
  }

  // Sixty printed minute divisions and twelve individually applied, bevelled hour indices.
  for (let index = 0; index < 60; index += 1) {
    const major = index % 5 === 0
    const angle = (Math.PI * 2 * index) / 60
    if (major) {
      const cardinal = index % 15 === 0
      const width = cardinal ? 0.034 : 0.024
      const length = cardinal ? 0.092 : 0.068
      const marker = new Mesh(makeAppliedHourMarker(width, length), majorMarkerMaterial)
      marker.position.set(Math.sin(angle) * 0.656, Math.cos(angle) * 0.656, 0.031)
      marker.rotation.z = -angle
      watch.add(marker)

      const lume = new Mesh(new BoxGeometry(width * 0.2, length * 0.56, 0.004), lumeMaterial)
      lume.position.set(Math.sin(angle) * 0.656, Math.cos(angle) * 0.656, 0.049)
      lume.rotation.z = -angle
      watch.add(lume)

      // A double index at twelve gives the dial a quiet, recognisable orientation.
      if (index === 0) {
        const secondMarker = new Mesh(makeAppliedHourMarker(width * 0.55, length * 0.72), majorMarkerMaterial)
        secondMarker.position.set(Math.sin(angle) * 0.656, Math.cos(angle) * 0.656 - 0.042, 0.031)
        secondMarker.rotation.z = -angle
        watch.add(secondMarker)
      }
    } else {
      const marker = new Mesh(minorMarkerGeometry, minorMarkerMaterial)
      marker.position.set(Math.sin(angle) * 0.713, Math.cos(angle) * 0.713, 0.028)
      marker.rotation.z = -angle
      watch.add(marker)
    }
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
    const body = new Mesh(new ExtrudeGeometry(shape, {
      depth: 0.012,
      bevelEnabled: true,
      bevelSegments: 3,
      bevelSize: 0.004,
      bevelThickness: 0.003,
      steps: 1,
    }), material)
    body.position.z = 0.002
    hand.add(body)
    const spine = new Mesh(new BoxGeometry(0.004, length * 0.58, 0.003), new MeshPhysicalMaterial({
      color: 0xf8e7d6,
      metalness: 0.72,
      roughness: 0.2,
      clearcoat: 0.9,
      transparent: true,
      opacity: 0.82,
    }))
    spine.position.set(0, length * 0.33, 0.018)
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
    const body = new Mesh(new ExtrudeGeometry(shape, {
      depth: 0.008,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.002,
      bevelThickness: 0.002,
      steps: 1,
    }), majorMarkerMaterial)
    body.position.z = 0.002
    hand.add(body)
    const counterweight = new Mesh(new TorusGeometry(0.014, 0.004, 8, 24), majorMarkerMaterial)
    counterweight.position.set(0, -0.07, 0.006)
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

  // Sapphire crystal: a barely-there clear layer with one restrained curved studio reflection.
  const crystal = new Mesh(new CircleGeometry(0.812, 128), new MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.1,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.035,
    transparent: true,
    opacity: 0.035,
    depthWrite: false,
  }))
  crystal.position.z = 0.153
  watch.add(crystal)

  const crystalReflection = new Mesh(new TorusGeometry(0.57, 0.006, 6, 88, Math.PI * 0.52), new MeshPhysicalMaterial({
    color: 0xfff8ed,
    roughness: 0.12,
    metalness: 0.08,
    transparent: true,
    opacity: 0.28,
    clearcoat: 1,
    depthWrite: false,
  }))
  crystalReflection.position.set(-0.055, 0.045, 0.156)
  crystalReflection.rotation.z = Math.PI * 0.22
  watch.add(crystalReflection)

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
      if (Array.isArray(material)) material.forEach(item => {
        (item as MeshPhysicalMaterial).map?.dispose()
        item.dispose()
      })
      else if (material) {
        (material as MeshPhysicalMaterial).map?.dispose()
        material.dispose()
      }
    })
    renderer.dispose()
  }
}
