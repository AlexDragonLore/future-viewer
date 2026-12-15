import gsap from 'gsap'

export interface DealTarget {
  el: HTMLElement
  initialScale: number
  headroom: number
  to: { x: number; y: number }
  from: { x: number; y: number }
}

export function dealCards(targets: DealTarget[], onComplete?: () => void): gsap.core.Timeline {
  const tl = gsap.timeline({
    onComplete: () => {
      targets.forEach((t) => gsap.set(t.el, { clearProps: 'willChange' }))
      onComplete?.()
    },
    defaults: { force3D: true, overwrite: 'auto' },
  })

  targets.forEach(({ el, from, to, initialScale, headroom }, i) => {
    const at = i * .135
    const dx = to.x - from.x
    const dy = to.y - from.y
    const side = Math.sign(dx) || (i % 2 ? -1 : 1)
    // Keep the arc inside the board even for a short landscape viewport.
    const lift = Math.min(72, Math.max(0, headroom) * .72)
    const flight = el.querySelector<HTMLElement>('.card-flight')
    const dust = el.querySelector<SVGElement>('.stardust')

    gsap.set(el, { ...from, scale: initialScale, zIndex: targets.length - i, opacity: 0, willChange: 'transform' })
    tl.set(el, { opacity: 1 }, Math.max(0, at - .135))
      .to(el, { ...to, scale: 1, duration: .76, ease: 'sine.inOut' }, at)

    // The slot travels to its exact destination while the card banks and settles.
    if (flight) {
      tl.to(flight, {
        x: side * Math.min(16, lift * .3), y: -lift,
        rotation: side * 7, scale: 1.055,
        duration: .38, ease: 'power1.out', yoyo: true, repeat: 1,
      }, at)
    }
    if (dust) {
      tl.to(dust, { opacity: 1, duration: .15 }, at)
        .to(dust, {
          x: -dx * .38 - side * 10, y: -dy * .33 + lift * .62,
          scale: 1.15, rotation: -side * 12, duration: .62, ease: 'sine.inOut',
        }, at)
        .to(dust, { opacity: 0, duration: .29 }, at + .45)
    }
  })

  return tl
}

export function shuffleDeck(el: HTMLElement, onComplete?: () => void): gsap.core.Timeline {
  gsap.set(el, { force3D: true, willChange: 'transform', transformOrigin: '50% 50%' })
  const tl = gsap.timeline({
    onComplete: () => {
      gsap.set(el, { clearProps: 'willChange' })
      onComplete?.()
    },
    defaults: { force3D: true, overwrite: 'auto' },
  })
  const left = el.querySelector<HTMLElement>('.deck-card-3')
  const right = el.querySelector<HTMLElement>('.deck-card-2')
  const reach = el.clientWidth * .6

  // Fan the pack about its lower edge, then gather it at the deal origin.
  tl.to(el, { y: -9, scale: 1.045, duration: .52, repeat: 1, yoyo: true, ease: 'sine.inOut' }, 0)
  for (const [card, sign] of [[left, -1], [right, 1]] as const) {
    if (!card) continue
    gsap.set(card, { transformOrigin: '50% 85%' })
    tl.to(card, {
      x: sign * reach, y: 7, rotation: sign * 21, opacity: 1,
      duration: .58, ease: 'power2.out',
    }, 0).to(card, {
      x: 0, y: 0, rotation: 0, duration: .43, ease: 'power2.inOut',
    }, .61)
  }
  return tl
}
