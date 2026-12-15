<template>
  <div class="reading-sky" aria-hidden="true">
    <svg viewBox="-250 -250 500 500" fill="none">
      <defs>
        <linearGradient id="dial-gold" x2="1" y2="1">
          <stop stop-color="#f8cc93" />
          <stop offset=".34" stop-color="#b9807a" />
          <stop offset=".62" stop-color="#ffdfaa" />
          <stop offset="1" stop-color="#9366a4" />
        </linearGradient>
        <path id="dial-star" d="M0-13Q1-1 9 0Q1 1 0 13Q-1 1-9 0Q-1-1 0-13" />
      </defs>
      <g class="orbit" stroke="url(#dial-gold)" stroke-width=".85">
        <circle r="219" opacity=".58" />
        <circle r="210" stroke-dasharray="1 6" stroke-width="2" opacity=".7" />
        <circle r="181" opacity=".48" />
        <ellipse rx="239" ry="134" transform="rotate(32)" opacity=".42" />
        <ellipse rx="239" ry="134" transform="rotate(-32)" opacity=".42" />
        <g v-for="i in 12" :key="i" :transform="'rotate(' + i * 30 + ')'" stroke="currentColor">
          <path d="M0-232V-202M-5-218 0-225 5-218 0-211Z" opacity=".68" />
          <circle cy="-181" r="2" fill="currentColor" />
        </g>
      </g>
      <g class="stars" fill="#ffdb9c">
        <g v-for="i in 8" :key="i" :transform="'rotate(' + i * 45 + ')'">
          <use href="#dial-star" y="-219" :opacity="i % 2 ? .6 : 1" />
          <circle cx="73" cy="-180" r="2.2" />
          <circle cx="89" cy="-171" r="1.2" />
          <circle cx="94" cy="-187" r="1" />
        </g>
      </g>
    </svg>
  </div>
</template>

<style scoped>
.reading-sky {
  position: absolute;
  pointer-events: none;
  width: min(94%, var(--dial-size), 35rem);
  aspect-ratio: 1;
  top: var(--deck-center);
  left: 50%;
  translate: -50% -50%;
  color: #f2bf88;
  background: radial-gradient(closest-side, #e89a6a55, #9259d949 53%, transparent);
  animation: draw-sky 1.05s cubic-bezier(.18,.7,.25,1);
}
svg { width: 100%; height: 100%; overflow: visible; }
.orbit, .stars { transform-box: fill-box; transform-origin: center; }
.orbit { animation: turn 54s linear infinite; }
.stars { animation: turn 28s linear infinite reverse; filter: drop-shadow(0 0 5px #ffb84c); }
@keyframes turn { to { transform: rotate(1turn); } }
@keyframes draw-sky {
  from { opacity: 0; transform: scale(.64) rotate(-18deg); }
  60% { opacity: 1; }
  to { transform: scale(1); }
}
@media (prefers-reduced-motion: reduce) {
  .reading-sky { display: none; }
}
</style>
