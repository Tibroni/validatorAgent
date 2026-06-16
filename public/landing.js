// Header scroll state
window.addEventListener('scroll', () => {
  document.querySelector('.landing-header')?.classList.toggle('scrolled', window.scrollY > 8);
}, { passive: true });
