'use strict'
const $ = id => document.getElementById(id)
const input = $('expression'), errorMessage = $('errorMessage'), dialog = document.querySelector('dialog')
const tape = $('tape')
let saved = {history:[],snapshot:null}, serial = 0, worker, timeout, toastTimer
function notify(text) {
  clearTimeout(toastTimer)
  $('toast').textContent = text
  $('toast').hidden = false
  toastTimer = setTimeout(()=>$('toast').hidden=true,3200)
}
let ready = false
CloudyStorage.load().then(data=>{
  saved=data
}).catch(()=>notify('Storage unavailable. Calculations may be temporary.')).finally(()=>{
  ready=true
  last()
  if(input.value) changed()
  if(matchMedia('(pointer:fine)').matches) input.focus()
})
function persist(task) {
  task.catch(()=>notify('Could not save. Keep this window open and copy your result.'))
}
let visible=60, hiddenCount=0
$('clear').onclick=()=>{hiddenCount=saved.history.length;replace('');last();input.focus()}
function entry(parent,{source,answer}) {
  const el=document.createElement('div')
  el.className='entry'
  const use=text=>{
    if(dialog.open) dialog.close()
    if($('pad').hidden) input.focus({preventScroll:true})
    insert(text,true)
  }
  button(el,source,()=>use(source))
  button(el,answer,()=>use(answer))
  parent.append(el)
}
function last() {
  tape.replaceChildren()
  const shown=saved.history.length-hiddenCount
  if(shown>visible) {
    const more=button(tape,'Show earlier calculations',()=>{
      const before=tape.scrollHeight
      visible+=100
      last()
      tape.scrollTop=tape.scrollHeight-before
      rememberPosition()
    })
    more.id='older'
  }
  for(const item of saved.history.slice(0,Math.min(shown,visible)).reverse()) entry(tape,item)
  latest()
}
function show(text,error=false) {
  errorMessage.textContent = text
  errorMessage.classList.toggle('error',error)
  errorMessage.scrollLeft = error ? 0 : errorMessage.scrollWidth
}
function run(inspect=false) {
  clearTimeout(timeout)
  const source = input.value.trim(), id = ++serial
  if ((!inspect && !source) || !ready) return
  if(!inspect && source==='clear'){$('clear').click();return}
  if (!worker) worker = new Worker('./worker.js')
  function fail(message) {
    if (id!==serial) return
    clearTimeout(timeout)
    serial++
    worker.terminate()
    worker=null
    show(message,true)
  }
  worker.onerror=()=>fail('Calculator unavailable. Try reloading.')
  worker.onmessage=({data})=>{
    if (data.id!==serial || id!==serial) return
    clearTimeout(timeout)
    if (data.error) {
      show(data.error,true)
      return
    }
    if(inspect) {
      showDefinitions(data)
      return
    }
    saved.snapshot=data.state
    const row={source,answer:data.answer,createdAt:Date.now()}
    saved.history.unshift(row)
    persist(CloudyStorage.append(row,data.state))
    input.value=''
    cursor=0
    draft=''
    show('')
    last()
  }
  timeout=setTimeout(()=>fail('Calculation took too long'),4000)
  worker.postMessage({id,source,snapshot:saved.snapshot,inspect})
}
let cursor = 0, draft=''
function changed() {
  cursor=0
  serial++
  show('')
  clearTimeout(timeout)
}
function replace(value) {
  input.value=value
  input.setSelectionRange(value.length,value.length)
  changed()
  input.scrollLeft=input.scrollWidth
}
function insert(text,literal=false) {
  if (!literal && !input.value && saved.snapshot && JSON.parse(saved.snapshot).values.some(([key])=>key==='ans') && /^[+×÷^%]/.test(text)) text='ans'+text
  if (input.value.length+text.length>8000) return notify('Expression too long')
  input.setRangeText(text,input.selectionStart,input.selectionEnd,'end')
  changed()
  input.scrollLeft=input.scrollWidth
}
function erase() {
  const start=input.selectionStart,end=input.selectionEnd
  input.setRangeText('',start===end?Math.max(0,start-1):start,end,'end')
  changed()
}
function recall(direction) {
  if (!cursor) draft=input.value
  const next=Math.min(saved.history.length,Math.max(0,cursor+direction))
  replace(next?saved.history[next-1].source:draft)
  cursor=next
}
input.oninput=changed
input.onkeydown=e=>{
  if(e.key==='Enter'){ e.preventDefault();run() }
  if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();recall(e.key==='ArrowUp'?1:-1)}
  if(e.key==='Escape'){replace('');input.blur()}
}
// Remember the reader's position before a viewport change alters clientHeight.
let followLatest=true, tapeHeight=tape.clientHeight
function latest(){
  followLatest=true
  tape.scrollTop=tape.scrollHeight
}
function rememberPosition(){
  followLatest=tape.scrollHeight-tape.scrollTop-tape.clientHeight<=8
}
tape.addEventListener('scroll',()=>{
  if(tape.clientHeight===tapeHeight) rememberPosition()
},{passive:true})
new ResizeObserver(()=>{
  tapeHeight=tape.clientHeight
  if(followLatest) latest()
}).observe(tape)

const view=window.visualViewport
function placeViewport(){
  document.body.style.setProperty('--top',Math.max(0,view?.offsetTop||0)+'px')
}
// iOS may shrink innerHeight along with the visual viewport after focus.
// Keep the open-keyboard decision stable when the keypad toggle runs again.
let layoutWidth=0, fullHeight=0
function keyboardLayout(){
  if(view && view.scale!==1) return
  const height=Math.round(view?.height||window.innerHeight)
  document.body.style.setProperty('--vh',height+'px')
  if(layoutWidth!==window.innerWidth){
    layoutWidth=window.innerWidth
    fullHeight=0
  }
  fullHeight=Math.max(fullHeight,window.innerHeight,height)
  document.body.classList.toggle('typing',height<fullHeight-100)
  placeViewport()
}
view?.addEventListener('resize',keyboardLayout)
view?.addEventListener('scroll',placeViewport)
window.addEventListener('resize',keyboardLayout)
window.addEventListener('pageshow',keyboardLayout)
// Some phone browsers only report the final height after the keyboard animation.
let settle
function settleKeyboard(){
  clearTimeout(settle)
  settle=setTimeout(keyboardLayout,400)
}
input.addEventListener('focus',settleKeyboard)
input.addEventListener('blur',settleKeyboard)
keyboardLayout()
function setPad(open) {
  keyboardLayout()
  $('pad').hidden=!open
  document.querySelector('main').classList.toggle('keys',open)
  $('type').setAttribute('aria-expanded',String(open))
}
$('type').onclick=()=>setPad($('pad').hidden)
for (const el of [tape,$('type'),$('pad'),$('ans'),$('back')]) el.addEventListener('mousedown',e=>{
  if(document.activeElement===input && e.target.closest('button')) e.preventDefault()
})
$('back').onclick=erase
$('ans').onclick=()=>insert('ans')
function button(parent,label,fn,cls='') {
  const el=document.createElement('button')
  el.type='button'
  el.className=cls
  el.textContent=label
  el.onclick=fn
  parent.append(el)
  return el
}
for(const k of ['AC','(',')','÷','7','8','9','×','4','5','6','−','1','2','3','+','0','.','%','=']){
  const cls=k==='AC'?'clear':k==='='?'equals':'÷×−+'.includes(k)?'op':'()'.includes(k)?'secondary':''
  button($('pad'),k,()=>k==='AC'?replace(''):k==='='?run():insert(k),cls)
}
document.addEventListener('keydown',e=>{
  if(dialog.open||document.activeElement===input||e.ctrlKey||e.metaKey||e.altKey) return
  if(e.key==='Enter' && document.activeElement.tagName==='BUTTON') return
  if(e.key==='Enter'||e.key==='=') run()
  else if(e.key==='Backspace') erase()
  else if(e.key==='Escape') replace('')
  else if(e.key==='ArrowUp'||e.key==='ArrowDown') recall(e.key==='ArrowUp'?1:-1)
  else if(e.key.length===1 && /[\w+*/.()^%\-,\[\]]/.test(e.key)) {input.focus();insert(e.key)}
  else return
  e.preventDefault()
})
const sheet=$('sheet')
function openSheet(title) {
  document.querySelector('h2').textContent=title
  sheet.replaceChildren()
  dialog.showModal()
  dialog.scrollTop=0
}
function note(text) {
  const el=document.createElement('p')
  el.textContent=text
  sheet.append(el)
}
function row(label,detail,fn) {
  const b=button(sheet,label,fn,'row')
  const span=document.createElement('span')
  span.textContent=detail
  b.append(span)
}
$('close').onclick=()=>dialog.close()
dialog.onclick=e=>{if(e.target===dialog && (e.clientY<dialog.getBoundingClientRect().top || e.clientY>dialog.getBoundingClientRect().bottom))dialog.close()}
$('guide').onclick=()=>{
  openSheet('Try an expression')
  note('Cloudy Calculator · Build __BUILD__')
  const themeButton=button(sheet,themeLabel(),()=>{
    const classic=!document.documentElement.classList.contains('classic')
    applyTheme(classic)
    themeButton.textContent=themeLabel()
    try {localStorage.setItem('cloudy-theme',classic?'classic':'dark')} catch {}
  })
  button(sheet,'Check for updates',()=>{
    if(!input.value || confirm('Reload Cloudy? Your unfinished expression will be cleared.')) location.assign('./update.html')
  })
  button(sheet,'Variables and functions',()=>run(true))
  note('Type directly or tap Keypad. Tap the prompt to use both keyboards together. Press Return or the keypad’s = to calculate and save. Ans inserts your previous result as ans.')
  for (const [a,b] of [['6 ft + 10 in to m','Length'],['200 + 15%','Percent'],['sin(90 deg)','Angles'],['tempo = 120','Variable'],['60 s / 120 to ms','Beat length'],['f(x) = x^2 + 1','Function'],['derivative("x^3", "x")','Calculus'],['[1,2] * [3,4]','Vectors']]) {
    row(a,b,()=>{dialog.close();replace(a)})
  }
  note('After saving a variable or function, type tempo / 2 or f(3). Use ↑ and ↓ for history. Tap any earlier expression or answer to insert it at the cursor. Type clear to hide the tape without deleting history.')
  note('Your calculations and your variables stay in this browser on this device. Clearing site data removes them. Cloudy works offline after its first complete load.')
  button(sheet,'Delete all history',()=>{
    if(confirm('Permanently delete all saved calculations? Variables will stay.')) {
      hiddenCount=0;saved.history=[];persist(CloudyStorage.clearHistory());last();dialog.close()
    }
  },'danger')
}
function confirmScopeChange(control,label,getNext,done) {
  const previous=control.textContent
  if(control.dataset.confirming!=='true') {
    control.dataset.confirming='true'
    control.textContent=label
    control.onblur=()=>{
      control.textContent=previous
      delete control.dataset.confirming
    }
    return
  }
  const next=getNext()
  saved.snapshot=next
  for(const b of sheet.querySelectorAll('button')) b.disabled=true
  CloudyStorage.saveScope(next).then(()=>{
    if(!control.isConnected) return
    for(const b of sheet.querySelectorAll('button')) b.disabled=false
    done()
  }).catch(()=>{
    dialog.close()
    notify('Only changed in this window. Could not save.')
  })
}
function showDefinitions({values,functions}) {
  openSheet('Variables and functions')
  if (!values.length && !functions.length) {
    note('Nothing saved yet. Try tempo = 120 or f(x) = x^2.')
    return
  }
  note('Tap a name to insert it. Removing a definition keeps your history.')
  for(const [group,items] of [['values',values],['functions',functions]]) {
    for(const [name,text] of items) {
      const item=document.createElement('div')
      item.className='definition'
      sheet.append(item)
      button(item,group==='values'?name+' = '+text:text,()=>{
        dialog.close()
        input.focus({preventScroll:true})
        insert(name+(group==='functions'?'(' : ''),true)
      })
      const remove=button(item,'Remove',()=>confirmScopeChange(remove,'Confirm',()=>{
        const scope=JSON.parse(saved.snapshot)
        scope[group]=scope[group].filter(([key])=>key!==name)
        return scope.values.length || scope.functions.length ? JSON.stringify(scope) : null
      },()=>{
        item.remove()
        if(!saved.snapshot) dialog.close()
      }),'danger')
      remove.setAttribute('aria-label','Remove '+name)
    }
  }
  const reset=button(sheet,'Reset variables, functions and Ans',()=>{
    confirmScopeChange(reset,'Confirm reset',()=>null,()=>dialog.close())
  },'danger')
}
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(()=>notify('Offline installation unavailable'))
}
