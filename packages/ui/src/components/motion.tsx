import * as React from "react"
import {
  animate,
  AnimatePresence,
  motion,
  MotionConfig,
  useReducedMotion,
  useScroll,
  useTransform,
  type HTMLMotionProps,
} from "motion/react"

/**
 * The app's motion vocabulary. Everything uses one easing and stays under half a second,
 * and `MotionRoot` turns movement off for people who ask their system for less of it.
 */
const EASE = [0.22, 0.8, 0.28, 1] as const

function MotionRoot({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user" transition={{ duration: 0.36, ease: EASE }}>
      {children}
    </MotionConfig>
  )
}

/** A page arriving. Key it by route. Enter-only, so navigation is never held up by an exit. */
function PageTransition(props: HTMLMotionProps<"div">) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: EASE }}
      {...props}
    />
  )
}

/** Fades and slides up the first time it scrolls into view. */
function Reveal({
  delay = 0,
  y = 18,
  ...props
}: HTMLMotionProps<"div"> & { delay?: number; y?: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "0px 0px -40px 0px" }}
      transition={{ duration: 0.45, ease: EASE, delay }}
      {...props}
    />
  )
}

/** Reveals its `StaggerItem` children one after another as the group scrolls into view. */
function Stagger({ step = 0.045, ...props }: HTMLMotionProps<"div"> & { step?: number }) {
  return (
    <motion.div
      initial="hidden"
      whileInView="shown"
      viewport={{ once: true, amount: 0.05 }}
      variants={{ hidden: {}, shown: { transition: { staggerChildren: step } } }}
      {...props}
    />
  )
}

function StaggerItem(props: HTMLMotionProps<"div">) {
  return (
    <motion.div
      variants={{
        hidden: { opacity: 0, y: 14 },
        shown: { opacity: 1, y: 0, transition: { duration: 0.38, ease: EASE } },
      }}
      {...props}
    />
  )
}

/** Counts from the last value to the new one. Screen readers get only the final value. */
function CountUp({
  value,
  format = (n) => String(Math.round(n)),
  className,
}: {
  value: number
  format?: (n: number) => string
  className?: string
}) {
  const visible = React.useRef<HTMLSpanElement>(null)
  const last = React.useRef(0)
  const formatter = React.useRef(format)
  const reduced = useReducedMotion()

  React.useEffect(() => {
    formatter.current = format
  })

  React.useEffect(() => {
    const show = (n: number) => {
      last.current = n
      if (visible.current) visible.current.textContent = formatter.current(n)
    }
    if (reduced || last.current === value) {
      show(value)
      return
    }
    const controls = animate(last.current, value, {
      duration: 0.8,
      ease: EASE,
      onUpdate: show,
      onComplete: () => show(value),
    })
    return () => controls.stop()
  }, [value, reduced])

  return (
    <span className={className}>
      <span ref={visible} aria-hidden="true" />
      <span className="sr-only">{format(value)}</span>
    </span>
  )
}

/** Drifts its children slower than the page. For decoration only. */
function Parallax({
  distance = 60,
  ...props
}: HTMLMotionProps<"div"> & { distance?: number }) {
  const reduced = useReducedMotion()
  const { scrollY } = useScroll()
  const y = useTransform(scrollY, [0, 600], [0, reduced ? 0 : distance])
  return <motion.div aria-hidden="true" {...props} style={{ ...props.style, y }} />
}

export {
  AnimatePresence,
  CountUp,
  motion,
  MotionRoot,
  PageTransition,
  Parallax,
  Reveal,
  Stagger,
  StaggerItem,
  useReducedMotion,
}
