const $ = selector => document.querySelector(selector)
const dialog = $('#dialog'), canvas = $('#game'), loader = $('#loader'), screen = $('#stage')
const touch = matchMedia('(pointer:coarse)').matches
const labels = ['매그러스 호위 원정', '매그러스 프런티어', '카고 아레나']
let player, state, hand, pending, modal = '', audio, toastTimer, muted = false, inGame = false
let direction = 0, firing = 0, stickId = null, strikeId = null
const base = 'Build/Royale'
const revision = '?v=bd465afac2fc38cf'
const send = (method, value) => player?.SendMessage('RoyaleWebPlayer', method, value)
const button = (action, text, primary = false) => '<button class="big' + (primary ? ' primary' : '') + '" data-action="' + action + '">' + text + '</button>'

for (let i = 0; i < 25; i++) {
  const mote = document.createElement('i')
  mote.style.cssText = 'left:' + (i*37%98) + '%;top:' + (25+i*41%74) + '%;width:' + (i%3+2) + 'px;aspect-ratio:1;animation-delay:-' + i*.69 + 's;animation-duration:' + (4+i%5) + 's'
  $('#motes').append(mote)
}

function toast(text) {
  const node = $('#toast')
  node.textContent = text
  node.hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => node.hidden = true, 3200)
}

function clickSound() {
  if (muted || !window.AudioContext) return
  try {
    audio ??= new AudioContext()
    if (audio.state === 'suspended') audio.resume().catch(()=>{})
    const tone = audio.createOscillator(), gain = audio.createGain(), t = audio.currentTime
    tone.type = 'square'
    tone.frequency.setValueAtTime(587.33,t)
    tone.frequency.setValueAtTime(880,t+.042)
    gain.gain.setValueAtTime(.034,t)
    gain.gain.exponentialRampToValueAtTime(.0001,t+.13)
    tone.connect(gain).connect(audio.destination)
    tone.start(t)
    tone.stop(t+.14)
  } catch { /* A browser may block audio until the next gesture. */ }
}
function setIcon(action, id, name) {
  const btn = $('[data-action="'+action+'"]')
  btn.querySelector('use').setAttribute('href','#'+id)
  btn.title = name
  btn.setAttribute('aria-label',name)
}
function updateSound() {
  setIcon('sound', muted ? 'muted' : 'sound', muted ? '소리 켜기' : '소리 끄기')
  send('SetMuted',Number(muted))
}
try { muted = localStorage.getItem('retro-royale.muted') === '1' } catch {}
updateSound()

const full = () => document.fullscreenElement || document.webkitFullscreenElement
async function toggleScreen() {
  try {
    if (full()) await (document.exitFullscreen || document.webkitExitFullscreen).call(document)
    else await (document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen).call(document.documentElement)
  } catch { toast('이 브라우저에서는 전체 화면을 지원하지 않아요.') }
}
function screenChanged() {
  setIcon('fullscreen', full() ? 'contract' : 'expand',full() ? '전체 화면 종료' : '전체 화면')
}
for (const name of ['fullscreenchange','webkitfullscreenchange']) document.addEventListener(name,screenChanged)
if (!document.documentElement.requestFullscreen && !document.documentElement.webkitRequestFullscreen)
  $('[data-action=fullscreen]').hidden = true

function resetPad() {
  direction = firing = 0
  stickId = strikeId = null
  $('#stick b').style.transform = ''
  $('#strike').classList.remove('down')
  send('SetPad',0)
}
function pause(value) {
  resetPad()
  if (value) canvas.blur()
  send('SetPaused',Number(value))
  if (!value) canvas.focus({preventScroll:true})
}
function openPanel(kind, title, html) {
  if (!dialog.open && inGame) pause(true)
  modal = kind
  $('#heading').textContent = title
  $('#content').innerHTML = html
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
  dialog.querySelector('button').focus({preventScroll:true})
}
function dismiss() {
  if (modal === 'error') { location.reload(); return }
  dialog.close()
  modal = ''
  if (inGame) pause(false)
}
function help(mode) {
  const escort = mode === 0, online = mode === -1
  const rows = online
    ? (touch ? [['왼쪽 패드 · 땅 터치','한 칸씩 이동'],['민트 방패 터치','엄폐 위치로 이동'],['검 길게','가까운 적 공격'],['카드 · 파동','소환과 회복'],['원정대','친구 초대와 월드 이동'],['마차로','마차 곁으로 돌아가기']] :
      [['WASD / 우클릭','한 칸씩 이동 · 목적지 선택'],['민트 방패 우클릭','엄폐 위치로 이동'],['J / 왼쪽 클릭 유지','가까운 적 공격'],['1 / 2 / 3 · Space','호위대 소환 · 파동'],['F / R','동행 전환 · 마차로 복귀'],['P / E / M','원정대 · 감정 표현 · 지도']])
    : escort
    ? (touch ? [['왼쪽 패드','상하좌우 이동'],['공격 길게','가까운 적 공격'],['카드 터치','호위대 소환'],['광역 파동','회복과 밀치기']] :
      [['WASD / 방향키','한 칸 이동 · 길게 누르면 연속'],['왼쪽 클릭 유지','가까운 적 공격'],['1 / 2 / 3','손패의 호위대 소환'],['Space','광역 파동으로 회복과 밀치기'],['Enter','시작 · 재도전']])
    : (touch ? [['왼쪽 스틱','이동'],['오른쪽 스틱','밀어서 조준과 공격'],['화면 버튼','구르기 · 달리기 · 재장전 · 교체']] :
      [['WASD','이동'],['마우스','조준 · 왼쪽 클릭으로 공격'],['Shift / Space','달리기 · 구르기'],['R / Q · E','재장전 · 장비 교체'],['Enter','재도전']])
  openPanel('help','조작법','<div class="tabs">' + (inGame?'':'<button data-action="guide-online" aria-pressed="'+online+'">온라인</button>')+'<button data-action="guide-escort" aria-pressed="'+escort+'">혼자 원정</button><button data-action="guide-survival" aria-pressed="'+(!escort&&!online)+'">생존전</button></div><p>' +
    (online ? '친구와 같은 월드에서 성배마차를 지키세요. 민트색 방패가 있는 엄폐물 뒤에서는 슬라임의 조준 공격과 보스의 충격파를 피할 수 있어요. 메뉴를 열어도 원정은 계속됩니다.' : escort ? '성배마차가 귀환문에 닿으면 승리합니다. 적이 가까워지면 마차가 멈춰요. 금화 3개로 동료 한 명을 부르고, 위급할 때 마차 곁에서 파동을 쓰세요.' : '봇 9명과 최대 180초 동안 겨룹니다. 마지막까지 살아남거나, 보급 상자 7개를 모은 뒤 귀환문 안에서 3초간 움직이지 않고 탈출하세요.') +
    '</p><div class="guide">'+rows.map(row => '<span>'+row[0]+'</span><span>'+row[1]+'</span>').join('')+'</div>'+button('close',inGame?'계속하기':'확인',true))
}
function pauseMenu() {
  openPanel('pause','일시정지',button('close','계속하기',true)+button('help','조작법')+button('leave','타이틀로 돌아가기'))
}
function home() {
  pause(true)
  inGame = false
  dialog.close()
  modal = ''
  document.body.dataset.screen = 'home'
  screen.hidden = $('#playingLabel').hidden = true
  $('#pads').hidden = true
  $('[data-action=escort]').focus({preventScroll:true})
}
function displayState() {
  if (!state || !inGame) return
  const escort = state.scene === 0
  $('#modeName').textContent = escort ? '호위 원정  ·  '+(state.stage+1)+' / 3' : labels[state.scene]
  $('#pads').hidden = !touch || !escort || state.phase !== 1
  if ($('#pads').hidden && (direction || firing)) resetPad()
  if (touch) showDeck()
}
const deck = $('#touchDeck')
const names = ['숲의 첫 불빛','물안개 다리','오래된 귀환문']
const roles = ['전사','궁수','치유사']
function showDeck() {
  const {phase,scene,stage,score,unlocked} = state
  deck.hidden = false
  deck.classList.toggle('playing',phase === 1)
  if (scene) {
    deck.innerHTML = '<strong>'+labels[scene]+'</strong><p>왼쪽 스틱으로 이동하고 오른쪽 스틱으로 조준하세요. 보급 상자 7개를 모아 탈출하거나 마지막까지 살아남으세요.</p>'
  } else if (phase === 0) {
    const options = names.map((name,n)=>'<button data-press="'+(10+n)+'" aria-pressed="'+(n===stage)+'" '+(n>unlocked?'disabled':'')+'>'+(n+1)+'구간'+(n>unlocked?' · 잠김':'')+'</button>')
    deck.innerHTML = '<strong>'+names[stage]+'</strong><div>'+options.join('')+'</div><button class="big primary" data-press="5">호위 시작하기</button><small>보유 원정 점수 '+score+'</small>'
  } else if (phase === 1) {
    deck.innerHTML = '<small></small><div><button data-press="1"></button><button data-press="2"></button><button data-press="3"></button></div><button class="big primary" data-press="4">광역 파동</button>'
    updateCards()
  } else {
    const next = stage < 2 ? '<button class="big primary" data-press="7">다음 원정 준비</button>' : '<button class="big primary" data-press="10">첫 원정으로</button>'
    deck.innerHTML = '<strong>'+(phase===2?'호위 성공':'호위 실패')+' · '+score+'점</strong>'+(phase===2?next:'')+'<button class="big" data-press="6">다시 호위하기</button>'
  }
}
function updateCards() {
  if (!hand || !deck.classList.contains('playing')) return
  const {gold,allies,cards,cooldown,cost,limit} = hand
  deck.querySelector('small').textContent = '금화 '+gold+'  ·  호위대 '+allies+' / '+limit
  deck.querySelectorAll('div button').forEach((btn,i)=>{
    btn.textContent = roles[cards[i]]+' '+cost+'G'
    btn.disabled = gold < cost || allies >= limit
  })
  const wave = deck.querySelector('.primary')
  wave.disabled = cooldown !== 0
  wave.textContent = cooldown < 0 ? '영웅 복귀 중' : '광역 파동'+(cooldown?' · '+cooldown+'초':'')
}
window.addEventListener('royale-hand',e=>{hand=e.detail;updateCards()})
deck.addEventListener('click',e=>{
  const btn=e.target.closest('[data-press]')
  if (btn && !btn.disabled && inGame && !dialog.open) send('Press',Number(btn.dataset.press))
})
window.addEventListener('royale-state',e=>{
  state = e.detail
  if (pending && pending.scene === state.scene) pending.resolve()
  displayState()
})
function waitForScene(scene) {
  return new Promise((resolve,reject)=>{
    const timer = setTimeout(()=>reject(new Error('Scene load timeout')),45000)
    pending = {scene,resolve:()=>{clearTimeout(timer);pending=null;resolve()}}
  })
}
function progress(value) {
  $('progress').value = value
  $('#percent').textContent = Math.floor(value)+'%'
}
function loadUnity() {
  return new Promise((resolve,reject)=>{
    const timeout = setTimeout(()=>reject(new Error('Unity download timeout')),150000)
    const script = document.createElement('script')
    script.src = base+'.loader.js'+revision
    script.onerror = () => reject(new Error('Loader download failed'))
    script.onload = () => {
      const config = {
        dataUrl:base+'.data.unityweb'+revision,
        frameworkUrl:base+'.framework.js.unityweb'+revision,
        codeUrl:base+'.wasm.unityweb'+revision,
        streamingAssetsUrl:'StreamingAssets',
        companyName:'GGHF', productName:'RETRO ROYALE', productVersion:'1.0.0',
        autoSyncPersistentDataPath:true,
        devicePixelRatio:Math.min(devicePixelRatio || 1, touch ? 1.6 : 1.5),
        showBanner:(message, type)=>{
          if (type === 'error') reject(new Error(message))
          else if (type === 'warning') console.warn(message)
        }
      }
      createUnityInstance(canvas,config,amount=>progress(3+94*amount)).then(resolve,reject).finally(()=>clearTimeout(timeout))
    }
    document.head.append(script)
  })
}
async function start(scene) {
  if (!loader.hidden || inGame) return
  if (dialog.open) dialog.close()
  modal = ''
  document.body.dataset.screen = 'loading'
  loader.hidden = screen.hidden = false
  $('#pads').hidden = true
  $('#loadingTitle').textContent = scene ? '생존전을 준비하고 있어요' : '원정을 준비하고 있어요'
  progress(1)
  try {
    if (!player) {
      if (!window.WebAssembly || !document.createElement('canvas').getContext('webgl2'))
        throw new Error('WebGL 2 unavailable')
      player = await loadUnity()
      if (!state) await waitForScene(0)
      updateSound()
      if (scene !== 0) {
        const ready = waitForScene(scene)
        send('ChooseScene',scene)
        await ready
      }
    } else {
      progress(88)
      const ready = waitForScene(scene)
      send('ChooseScene',scene)
      await ready
    }
    progress(100)
    inGame = true
    loader.hidden = true
    $('#playingLabel').hidden = false
    document.body.dataset.screen = 'game'
    displayState()
    pause(false)
    if (document.hidden) pauseMenu()
  } catch (error) {
    console.error('RETRO ROYALE',error)
    loader.hidden = true
    openPanel('error','게임을 열 수 없어요','<p>인터넷 연결과 브라우저의 그래픽 가속을 확인해 주세요. WebGL 2를 지원하는 최신 브라우저가 필요합니다.</p>'+button('reload','다시 불러오기',true))
  }
}

function act(action) {
  switch (action) {
    case 'online': return location.assign('online/')
    case 'escort': return start(0)
    case 'survival':
      return openPanel('survival','생존전','<p>마지막 한 명이 되거나 보급 상자 7개를 모아 탈출하세요. 전장을 선택하면 곧바로 시작합니다.</p>' +
        '<button class="choice" data-action="frontier"><img src="frontier.webp" alt=""><span>매그러스 프런티어<small>숲과 유적의 전장</small></span></button>' +
        '<button class="choice" data-action="cargo"><img src="cargo.webp" alt=""><span>카고 아레나<small>컨테이너 야적장</small></span></button>')
    case 'frontier': return start(1)
    case 'cargo': return start(2)
    case 'pause': return pauseMenu()
    case 'leave':
      if (state.phase === 0 || state.phase === 2 || state.phase === 3 || state.phase === 12) return home()
      return openPanel('leave','이번 판을 마칠까요?', '<p>이번 판의 진행은 사라집니다. 이미 획득한 보상과 해금한 원정은 유지됩니다.</p>'+button('close','계속하기',true)+button('home','타이틀로 돌아가기'))
    case 'home': return home()
    case 'close': return dismiss()
    case 'reload': return location.reload()
    case 'help': return help(inGame ? state.scene : -1)
    case 'guide-online': return help(-1)
    case 'guide-escort': return help(0)
    case 'guide-survival': return help(1)
    case 'sound':
      muted = !muted
      try { localStorage.setItem('retro-royale.muted',muted?'1':'0') } catch {}
      updateSound()
      break
    case 'fullscreen': toggleScreen(); break
    case 'credits':
      return openPanel('credits','제작 정보','<strong>RETRO ROYALE · GGHF</strong><p>실시간 온라인 원정과 혼자 하는 Unity 원정, 두 생존 전장을 담았습니다.</p><p>온라인 별명과 외형, 명예와 승리는 서버에, 익명 접속 키와 혼자 한 기록은 이 브라우저에 저장합니다. 사이트 데이터를 지우면 기록을 이어갈 수 없습니다.</p><p>타이틀 일러스트는 게임 캐릭터를 바탕으로 AI를 활용해 제작했습니다.</p><p><a href="online/THREE-LICENSE.txt" target="_blank" rel="noopener">Three.js</a>　<a href="Galmuri-OFL.txt" target="_blank" rel="noopener">Galmuri</a>　<a href="Pretendard-OFL.txt" target="_blank" rel="noopener">Pretendard</a></p>'+button('close','확인',true))
  }
  if (inGame && !dialog.open) canvas.focus({preventScroll:true})
}
document.addEventListener('click',e=>{
  const action = e.target.closest('[data-action]')?.dataset.action
  if (!action) return
  if (action !== 'sound') clickSound()
  act(action)
  if (action === 'sound') clickSound()
})
dialog.addEventListener('cancel',e=>{e.preventDefault();dismiss()})
dialog.addEventListener('click',e=>{if(e.target === dialog) dismiss()})
document.addEventListener('keydown',e=>{
  if (e.repeat || dialog.open || !loader.hidden) return
  if (inGame && e.key === 'Escape') { e.preventDefault();pauseMenu() }
  else if (!inGame && e.key === 'Enter' && !e.target.closest('button')) { e.preventDefault();clickSound();act('online') }
})
document.addEventListener('visibilitychange',()=>{
  if (document.hidden && inGame && !dialog.open) pauseMenu()
})
window.addEventListener('blur',()=>{if(inGame) resetPad()})
const stick = $('#stick'), strike = $('#strike')
function padMove(e) {
  if (stickId !== e.pointerId) return
  const r = stick.getBoundingClientRect()
  const x = e.clientX - r.left - r.width/2, y = e.clientY - r.top - r.height/2
  const d = Math.hypot(x,y), s = Math.min(1, r.width*.28 / (d || 1))
  $('#stick b').style.transform = 'translate('+x*s+'px,'+y*s+'px)'
  const next = d < r.width*.1 ? 0 : Math.abs(y)>=Math.abs(x) ? (y<0 ? 1:2) : (x<0 ? 4:8)
  if (next !== direction) {direction = next; send('SetPad',direction|firing)}
}
stick.addEventListener('pointerdown',e=>{
  if (stickId !== null) return
  stickId = e.pointerId
  stick.setPointerCapture(stickId)
  padMove(e)
})
stick.addEventListener('pointermove',padMove)
strike.addEventListener('pointerdown',e=>{
  if (strikeId !== null) return
  strikeId = e.pointerId
  strike.setPointerCapture(strikeId)
  strike.classList.add('down')
  firing = 16
  send('SetPad',direction|firing)
})
for (const end of ['pointerup','pointercancel','lostpointercapture']) {
  stick.addEventListener(end,e=>{
    if (stickId !== e.pointerId) return
    stickId = null
    direction = 0
    $('#stick b').style.transform = ''
    send('SetPad',firing)
  })
  strike.addEventListener(end,e=>{
    if (strikeId !== e.pointerId) return
    strikeId = null
    firing = 0
    strike.classList.remove('down')
    send('SetPad',direction)
  })
}

