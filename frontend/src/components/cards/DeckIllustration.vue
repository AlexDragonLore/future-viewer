<template>
  <div class="deck-art" aria-hidden="true">
    <svg viewBox="0 0 600 540" fill="none" class="sky">
      <g stroke="currentColor">
        <circle cx="300" cy="270" r="248" opacity=".3" stroke-width=".8" />
        <circle cx="300" cy="270" r="232" opacity=".46" stroke-dasharray="1 6" stroke-width="2" />
        <circle cx="300" cy="270" r="205" opacity=".32" />
        <ellipse cx="300" cy="270" rx="295" ry="152" transform="rotate(-27 300 270)" opacity=".42" />
        <ellipse cx="300" cy="270" rx="295" ry="152" transform="rotate(27 300 270)" opacity=".28" />
        <path opacity=".6" d="M300 4v68m0 397v67M22 270h50m456 0h50" />
        <path opacity=".5" stroke-dasharray="2 4" d="M300 4v68m0 397v67M22 270h50m456 0h50" />
      </g>
      <g fill="currentColor">
        <circle v-for="([x,y], i) in [[129,90], [208,40], [360,44], [500,122], [570,181], [26,210], [545,306], [161,475], [410,492], [221,508], [94,405], [538,388]]" :key="i" :cx="x" :cy="y" :r="i % 3 + 1.2" />
        <path v-for="([x,y,s], i) in [[300,23,1], [184,69,.65], [43,177,.6], [442,66,.72], [555,153,1], [50,355,.85], [300,517,.65], [470,451,.9], [114,464,.5]]"
          :key="i" d="M0-19Q1-1 13 0Q1 1 0 19Q-1 1-13 0Q-1-1 0-19" :transform="`translate(${x} ${y}) scale(${s})`" />
      </g>
    </svg>
    <div class="art-cards">
      <img class="left-card" src="@/assets/tarot/back.svg" alt="" width="240" height="400" draggable="false" />
      <img class="right-card" src="@/assets/tarot/back.svg" alt="" width="240" height="400" draggable="false" />
      <img class="moon-card" src="@/assets/tarot/moon.svg" alt="" width="240" height="400" draggable="false" fetchpriority="high" />
    </div>
  </div>
</template>

<style scoped>
.deck-art {
  position: relative;
  width: 100%;
  aspect-ratio: 10 / 9;
  color: #efbe83;
  pointer-events: none;
  user-select: none;
  background: radial-gradient(ellipse, #9f61905c 0%, #8459cc42 42%, transparent 70%);
}
.sky, .art-cards {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
.art-cards img {
  width: 34.7%;
  height: auto;
  position: absolute;
  top: 15%;
  left: 32.65%;
  filter: drop-shadow(0 10px 12px #08041988);
  transform-origin: center 85%;
}
.left-card { transform: translate(-43%, 10%) rotate(-21deg); }
.right-card { transform: translate(43%, 10%) rotate(21deg); }
.moon-card { transform: scale(1.035); }
@media (prefers-reduced-motion: no-preference) {
  .art-cards { animation: lift 7s ease-in-out infinite alternate; }
  @keyframes lift { to { transform: translateY(-1.3%); } }
}
</style>
