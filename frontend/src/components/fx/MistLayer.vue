<template>
  <div class="mist-layer fixed inset-0 pointer-events-none" aria-hidden="true" />
</template>

<style scoped>
.mist-layer {
  background:
    radial-gradient(ellipse at 78% 39%, #492c64ab, transparent 47%),
    radial-gradient(ellipse at 20% 5%, #34234e77, transparent 44%),
    radial-gradient(ellipse at 50% 108%, #2a1c41a6, transparent 61%),
    #100d1c;
}
@media (max-width: 760px) {
  .mist-layer {
    background: radial-gradient(ellipse at 50% 16%, #392657, transparent 57%), #110e20;
  }
}
</style>
