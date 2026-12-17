const path=require('node:path')
require('node:child_process').execFileSync('zip',['-Xq',path.join(__dirname,'dist/cloudy-chrome.zip'),'manifest.json','popup.html','popup.css','icon.png'],{cwd:path.join(__dirname,'chrome')})
