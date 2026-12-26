"use client";

import { useEffect, useRef, useState } from "react";
import Lenis from "lenis";

export const SCENE_STOPS = [0, 0.38, 0.65, 0.92];
const CUTS = [0.21, 0.54, 0.79];

function sceneAt(progress: number, current: number) {
  // Small dead band so a trackpad resting on a cut can't replay the transition.
  const margin = 0.008;
  while (current < CUTS.length && progress > CUTS[current] + margin) current++;
  while (current > 0 && progress < CUTS[current - 1] - margin) current--;
  return current;
}

export function useStoryMotion() {
  const storyRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const jump = useRef<(index: number) => void>(() => {});
  const [activeBeat, setActiveBeat] = useState(0);
  const [pastStory, setPastStory] = useState(false);

  useEffect(() => {
    const story = storyRef.current!;
    const stage = stageRef.current!;
    const plates = stage.querySelectorAll<HTMLElement>(".story-plate");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let scroller: Lenis | undefined;
    let start = 0;
    let travel = 1;
    let end = 0;
    let current = 0;
    let past = false;
    let lastProgress = -1;

    function update() {
      const y = window.scrollY;
      const progress = Math.min(1, Math.max(0, (y - start) / travel));
      // A jump from 1 to 4 should dissolve directly to 4, without flashing 2 and 3.
      const target = scroller?.isScrolling === "smooth" ? scroller.userData.scene : undefined;
      const next = typeof target === "number" ? target : sceneAt(progress, current);
      if (next !== current) {
        current = next;
        setActiveBeat(next);
      }
      if (past !== (y >= end)) {
        past = y >= end;
        setPastStory(past);
      }
      if (progress === lastProgress || reduced.matches) return;
      lastProgress = progress;
      // Continuous, reversible camera drift only. CSS owns the timed dissolves.
      plates.forEach((plate, i) => {
        const local = Math.max(0, Math.min(1, (progress - (CUTS[i - 1] ?? 0)) / 0.32));
        const zoom = 1 + 0.038 * (i % 2 ? 1 - local : local);
        const transform = `scale(${zoom.toFixed(5)})`;
        if (plate.style.transform !== transform) plate.style.transform = transform;
      });
    }

    function measure() {
      const { top, height } = story.getBoundingClientRect();
      start = top + window.scrollY;
      travel = Math.max(1, height - stage.clientHeight);
      end = start + height - 84;
      update();
    }

    function configure() {
      scroller?.destroy();
      scroller = undefined;
      window.removeEventListener("scroll", update);
      lastProgress = -1;
      if (reduced.matches) {
        plates.forEach((plate) => plate.style.removeProperty("transform"));
        window.addEventListener("scroll", update, { passive: true });
      } else {
        scroller = new Lenis({
          autoRaf: true,
          duration: 0.54,
          easing: (t) => 1 - (1 - t) ** 5,
          stopInertiaOnNavigate: true,
        });
        scroller.on("scroll", update);
      }
      measure();
    }

    jump.current = (index) => {
      const top = start + travel * SCENE_STOPS[index];
      if (!scroller) {
        window.scrollTo({ top, behavior: "instant" });
        return;
      }
      scroller.scrollTo(top, {
        duration: 0.68,
        easing: (t) => t * t * (3 - 2 * t),
        userData: { scene: index },
      });
    };

    configure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(story);
    sizes.observe(stage);
    reduced.addEventListener("change", configure);
    window.addEventListener("pageshow", measure);
    return () => {
      sizes.disconnect();
      reduced.removeEventListener("change", configure);
      window.removeEventListener("scroll", update);
      window.removeEventListener("pageshow", measure);
      scroller?.destroy();
    };
  }, []);

  return {
    storyRef,
    stageRef,
    activeBeat,
    pastStory,
    goToScene: (i: number) => jump.current(i),
  };
}
