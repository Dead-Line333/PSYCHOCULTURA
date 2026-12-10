// Runs synchronously before the stylesheets and the app module so the chosen
// theme is present before first paint and the no-JS/reveal styles are gated.
try {
  const savedTheme = localStorage.getItem('psychocultura-theme');
  document.documentElement.dataset.theme = savedTheme === 'light' ? 'light' : 'dark';
} catch {
  document.documentElement.dataset.theme = 'dark';
}
document.documentElement.classList.add('js');
const themeMeta = document.querySelector('meta[name="theme-color"]');
if (themeMeta) {
  themeMeta.content = document.documentElement.dataset.theme === 'light' ? '#e8ddc9' : '#12002a';
}
