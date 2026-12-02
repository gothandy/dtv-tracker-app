<template>
  <footer class="bg-black">
    <div v-if="showChristmasTrees" class="footer-trees" aria-hidden="true">
      <span v-for="tree in 36" :key="tree" class="footer-tree"></span>
    </div>
    <div class="max-w-5xl mx-auto px-4 py-6">
      <div class="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs md:text-sm">
        <RouterLink to="/privacy" class="text-white hover:text-dtv-green transition-colors">Privacy Policy</RouterLink>
        <RouterLink to="/terms" class="text-white hover:text-dtv-green transition-colors">Terms of Use</RouterLink>
        <a href="https://register-of-charities.charitycommission.gov.uk/en/charity-search/-/charity-details/5243025"
           target="_blank" rel="noopener"
           class="text-white hover:text-dtv-green transition-colors">
          Charity 1208988
        </a>
        <span class="text-dtv-green font-bold">&copy; <a href="https://www.deantrailvolunteers.org.uk/"
           class="hover:text-dtv-green transition-colors">2026 Dean Trail Volunteers</a></span>
      </div>
    </div>
  </footer>
</template>

<script setup lang="ts">
import { ukToday } from '../../../types/uk-date'

const showChristmasTrees = ukToday().slice(5, 7) === '12'
</script>

<style scoped>
.footer-trees {
  display: flex;
  justify-content: center;
  align-items: flex-end;
  gap: clamp(1px, 0.35vw, 5px);
  min-height: 40px;
  padding-inline: 4px;
  background: var(--color-dtv-light);
  pointer-events: none;
}

.footer-tree {
  flex: 1 1 24px;
  min-width: 0;
  max-width: 24px;
  height: 28px;
  background: var(--color-dtv-green);
  clip-path: polygon(50% 0, 76% 39%, 65% 39%, 88% 68%, 76% 68%, 100% 91%, 61% 91%, 61% 100%, 39% 100%, 39% 91%, 0 91%, 24% 68%, 12% 68%, 35% 39%, 24% 39%);
}

.footer-tree:nth-child(4n + 2) {
  height: 35px;
  background: var(--color-dtv-green-dark);
}

.footer-tree:nth-child(4n + 3) {
  height: 22px;
}

.footer-tree:nth-child(4n + 4) {
  height: 32px;
}

@media (width < 36em) {
  .footer-tree:nth-child(n + 21) {
    display: none;
  }
}

footer :focus-visible {
  outline-color: white;
}
</style>
