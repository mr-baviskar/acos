"use client";

import { motion, useReducedMotion } from "motion/react";
import type { PointerEvent, ReactNode } from "react";

interface HeroMinimalProps {
  heading: ReactNode;
  description: ReactNode;
  actions: ReactNode;
  visual: ReactNode;
}

export function HeroMinimal({
  heading,
  description,
  actions,
  visual,
}: HeroMinimalProps) {
  const shouldReduceMotion = useReducedMotion();

  const handlePointerMove = (event: PointerEvent<HTMLElement>) => {
    if (shouldReduceMotion || event.pointerType !== "mouse") return;
    const bounds = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty(
      "--hero-pointer-x",
      `${event.clientX - bounds.left}px`,
    );
    event.currentTarget.style.setProperty(
      "--hero-pointer-y",
      `${event.clientY - bounds.top}px`,
    );
  };

  return (
    <section
      aria-labelledby="hero-minimal-heading"
      className="relative isolate overflow-hidden"
      onPointerMove={handlePointerMove}
      style={{
        background:
          "radial-gradient(460px circle at var(--hero-pointer-x, 50%) var(--hero-pointer-y, 0%), rgb(198 146 59 / 0.12), transparent 70%)",
      }}
    >
      <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 py-16 sm:px-6 sm:py-20 lg:grid-cols-2 lg:gap-16 lg:px-8 lg:py-24">
        <motion.div
          className="relative z-10 text-center lg:text-left"
          initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0 }}
          transition={
            shouldReduceMotion
              ? { duration: 0 }
              : { duration: 0.4, ease: [0.23, 1, 0.32, 1] }
          }
          viewport={{ once: true }}
          whileInView={shouldReduceMotion ? { opacity: 1 } : { opacity: 1 }}
        >
          <motion.h1
            className="font-bold text-4xl tracking-tight text-slate-950 dark:text-white sm:text-5xl lg:text-6xl"
            id="hero-minimal-heading"
            initial={
              shouldReduceMotion ? undefined : { letterSpacing: "0.05em" }
            }
            transition={
              shouldReduceMotion
                ? { duration: 0 }
                : { duration: 0.6, ease: [0.23, 1, 0.32, 1] }
            }
            viewport={{ once: true }}
            whileInView={
              shouldReduceMotion ? undefined : { letterSpacing: "0em" }
            }
          >
            {heading}
          </motion.h1>
          <p className="mx-auto mt-6 max-w-xl text-base leading-relaxed text-slate-600 dark:text-slate-300 sm:text-lg lg:mx-0">
            {description}
          </p>
          <div className="mt-8">{actions}</div>
        </motion.div>
        <motion.div
          initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 12 }}
          transition={
            shouldReduceMotion
              ? { duration: 0 }
              : { duration: 0.45, delay: 0.12, ease: [0.23, 1, 0.32, 1] }
          }
          viewport={{ once: true }}
          whileInView={shouldReduceMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
        >
          {visual}
        </motion.div>
      </div>
    </section>
  );
}

export default HeroMinimal;
