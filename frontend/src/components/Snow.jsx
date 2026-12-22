import React, { useEffect, useRef } from "react";
export default function Snow({ enabled }) {
  const canvas = useRef(null);
  useEffect(() => {
    const el = canvas.current,
      ctx = el.getContext("2d");
    let frame;
    const size = () => {
      el.width = innerWidth;
      el.height = innerHeight;
    };
    size();
    addEventListener("resize", size);
    const flakes = Array.from({ length: 45 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 1 + Math.random() * 2,
      v: 0.0003 + Math.random() * 0.0007,
    }));
    function draw(t) {
      ctx.clearRect(0, 0, el.width, el.height);
      ctx.fillStyle = "rgba(67,139,220,.82)";
      for (const f of flakes) {
        f.y = (f.y + f.v) % 1;
        ctx.beginPath();
        ctx.arc(
          f.x * el.width + Math.sin(t / 1500 + f.r * 5) * 12,
          f.y * el.height,
          f.r,
          0,
          7,
        );
        ctx.fill();
      }
      frame = requestAnimationFrame(draw);
    }
    if (enabled) frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener("resize", size);
      ctx.clearRect(0, 0, el.width, el.height);
    };
  }, [enabled]);
  return <canvas id="snow" ref={canvas} aria-hidden="true" />;
}
