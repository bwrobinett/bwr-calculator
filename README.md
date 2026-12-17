# BWR Calculator

[Open Cloudy Calculator](https://bwrobinett.github.io/bwr-calculator/) · [Chrome toolbar download](https://bwrobinett.github.io/bwr-calculator/cloudy-chrome.zip)

Unzip the toolbar archive into a permanent folder. In Chrome, open Extensions → Manage Extensions, enable Developer mode and select Load unpacked. Choose that folder and pin Cloudy. Use Help → Check for updates after a release. Your browser stores history and definitions locally. Different profiles and sites have separate storage.

Run `npm ci`, `npm run build`, `npx playwright install webkit` and `npm test`. Publishing a GitHub release builds and tests the tagged version and deploys only dist to Pages. Ordinary pushes leave the hosted version unchanged. Use the manual workflow to redeploy a selected tag.
