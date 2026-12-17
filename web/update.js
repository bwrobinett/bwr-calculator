// This page stays outside the offline cache so even the original app can upgrade.
async function refresh() {
  const sw = navigator.serviceWorker
  if (sw) {
    const registration = await sw.register('./sw.js', {updateViaCache:'none'})
    await registration.update()
    const worker = registration.installing || registration.waiting || registration.active
    if (!worker) throw new Error('No worker')
    await new Promise((resolve,reject)=>{
      const check=()=>{
        if(worker.state==='activated') resolve()
        if(worker.state==='redundant') reject(new Error('Install failed'))
      }
      worker.addEventListener('statechange',check)
      check()
    })
  }
  location.replace('./')
}
refresh().catch(()=>{
  document.querySelector('p').textContent='Update unavailable. Reconnect to the private network and reload this page.'
})
