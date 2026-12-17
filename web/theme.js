// Apply the chosen skin before the first paint, including on offline launches.
function applyTheme(classic) {
  document.documentElement.classList.toggle('classic',classic)
  document.querySelector('meta[name="theme-color"]').content=classic?'#ffffff':'#0c0c0c'
}
function themeLabel() {
  return document.documentElement.classList.contains('classic')?'Use dark theme':'Use classic theme'
}
try {applyTheme(localStorage.getItem('cloudy-theme')==='classic')} catch {applyTheme(false)}
