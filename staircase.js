/* JARVIS Smart Staircase — Firebase v8, uses the existing authenticated app. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const panel = $('st-panel'), shortcut = $('jarvis-staircase-button');
  if (!panel || !shortcut) return;
  // Always scroll, even when the URL already contains #staircase.
  function goToSection(id) {
    const target = document.getElementById(id);
    if (!target) return;
    document.querySelectorAll('nav.nav-open').forEach(nav => nav.classList.remove('nav-open'));
    document.querySelectorAll('.menu-btn.active').forEach(btn => btn.classList.remove('active'));
    if (location.hash !== '#' + id) history.pushState(null, '', '#' + id);
    document.querySelectorAll('nav .links a').forEach(link => link.classList.toggle('active', link.hash === '#' + id));
    target.scrollIntoView({behavior: 'smooth', block: 'start'});
  }
  const tile = $('jarvis-staircase-tile');
  tile.addEventListener('click', () => goToSection('staircase'));
  tile.addEventListener('keydown', e => { if(e.key==='Enter'||e.key===' '){e.preventDefault();goToSection('staircase');} });
  document.querySelectorAll('nav .links a[href="#staircase"], #staircase .st-back').forEach(link => {
    link.addEventListener('click', event => {
      event.preventDefault();
      goToSection(link.hash.slice(1));
    });
  });
  if (!window.firebase || !firebase.apps.length) return;
  const db = firebase.database(), auth = firebase.auth();
  const settingsRef = db.ref('Staircase/Settings');
  const controls = [...panel.querySelectorAll('[data-key]')];
  const names = ['ОЖИДАНИЕ','ЗАПОЛНЕНИЕ','ПОДСВЕТКА ВКЛЮЧЕНА','ЗАДЕРЖКА','ЗАТУХАНИЕ'];
  let settings = null, status = null, controller = null, outside = null;
  let connected = false, offset = 0, unlocked = false, lockTimer, user = null, generation = 0;
  let pending = false, errorText = '', listeners = [], edits = new Set(), countDirty = false;
  const num = v => typeof v === 'number' && Number.isFinite(v) ? v : null;
  const isOn = v => v === 1 || v === true;
  const text = (id, value) => { $(id).textContent = value; };
  const online = () => connected && controller && num(controller.heartbeat) !== null && Math.abs(Date.now()+offset-controller.heartbeat) < 30000;
  // UI-only master switch: firmware already supports MANUAL + OFF.
  const masterOff = () => isOn(settings?.uiDisabled) && settings?.mode===1 && !isOn(settings?.manualOn);
  const ready = () => !!(user && connected && settings && !pending);
  function lock() { unlocked = false; clearTimeout(lockTimer); edits.clear(); countDirty=false; render(); }
  function bump() { clearTimeout(lockTimer); if (unlocked) lockTimer = setTimeout(lock, 30000); }
  function valueLabel(input, v) {
    if (v === null || v === undefined) return '—';
    switch (input.dataset.unit) {
      case 's': return (v/1000).toFixed(1)+' с';
      case 'ms': return v+' мс';
      case 'sec': return v+' с';
      default: return v+(input.dataset.unit || '');
    }
  }
  function preview(input, v) {
    text('st-out-'+input.dataset.key,valueLabel(input,v));
    if(v===null || v===undefined)return;
    const percent = 100*(Number(v)-Number(input.min))/(Number(input.max)-Number(input.min));
    input.parentElement.style.setProperty('--fill',Math.max(0,Math.min(100,percent))+'%');
    if(input.dataset.key==='hue') panel.style.setProperty('--lamp-color',`hsl(${v},100%,50%)`);
    if(input.dataset.key==='brightness') panel.style.setProperty('--lamp-bright',v/100);
  }
  function render() {
    const live = !!online(), canWrite = ready(), manual = settings && settings.mode===1;
    const actualOn = live && status && isOn(status.lightOn);
    const disabled = masterOff();
    tile.dataset.state = !live || !status ? 'offline' : actualOn ? 'on' : 'off';
    // Home tile follows the configured staircase hue while the light is on.
    const tileHue = num(settings?.hue);
    tile.style.setProperty('--st-tile-color', tileHue === null ? '#ffd435' : `hsl(${((tileHue % 360) + 360) % 360},100%,50%)`);
    shortcut.dataset.state = !live ? 'offline' : disabled ? 'off' : 'enabled';
    shortcut.disabled = !canWrite || !live;
    // Use the original Smart Home pressed-button style (same as sound/ventilation).
    const masterEnabled = !!(live && settings && !disabled);
    shortcut.classList.toggle('btn-pressed', masterEnabled);
    shortcut.setAttribute('aria-pressed',String(masterEnabled));
    shortcut.title = disabled ? 'Разрешить работу лестницы' : 'Отключить лестницу полностью';
    shortcut.setAttribute('aria-label',shortcut.title);
    text('st-online',live?'ONLINE':connected?'OFFLINE':'НЕТ СВЯЗИ');
    $('st-online').dataset.online=String(live);
    text('st-wifi',live && num(controller.Wifi_level)!==null?'Wi-Fi: '+controller.Wifi_level+'% / '+(controller.rssi ?? '—')+' dBm':'Wi-Fi: —');
    text('st-ip',live && typeof controller.ip==='string'?'IP: '+controller.ip:'IP: —');
    text('st-state',live && status?(disabled&&!actualOn?'СИСТЕМА ОТКЛЮЧЕНА':(names[status.state] || 'НЕИЗВЕСТНО')):'Нет актуальных данных ESP32');
    const direction = status?.direction===1?'↑ Снизу вверх':status?.direction===2?'↓ Сверху вниз':manual?'Ручной режим':'—';
    text('st-direction',live&&status?direction+(status.remainingTime>0?' · '+status.remainingTime+' с':''):'—');
    panel.querySelector('.st-visual').classList.toggle('is-on',!!actualOn);
    [['bottom','sensorBottom'],['top','sensorTop']].forEach(([id,key])=>{const active=live&&status&&isOn(status[key]);text('st-'+id,live&&status?(active?'АКТИВЕН':'ОЖИДАНИЕ'):'—');$('st-'+id+'-dot').dataset.active=String(!!active);});
    $('st-auto').disabled=$('st-manual').disabled=!canWrite||disabled;
    $('st-auto').setAttribute('aria-pressed',String(disabled ? settings?.uiResumeMode===0 : settings?.mode===0));
    $('st-manual').setAttribute('aria-pressed',String(disabled ? settings?.uiResumeMode===1 : !!manual));
    $('st-power').hidden=!manual||disabled; $('st-power').disabled=!canWrite||!manual||disabled;
    $('st-power').setAttribute('aria-pressed',String(isOn(settings?.manualOn)));
    $('st-power').querySelector('span').textContent=isOn(settings?.manualOn)?'Выключить подсветку':'Включить подсветку';
    $('st-lock').disabled=!canWrite;
    $('st-lock').setAttribute('aria-pressed',String(unlocked));
    $('st-lock').innerHTML=unlocked?'<i class="fas fa-lock-open"></i> Заблокировать':'<i class="fas fa-lock"></i> Разблокировать';
    controls.forEach(input=>{
      const v=settings?.[input.dataset.key];
      input.disabled=!canWrite||!unlocked||num(v)===null;
      if(input.type==='checkbox')input.checked=isOn(v);
      else if(!edits.has(input.dataset.key)){if(num(v)!==null)input.value=v;preview(input,num(v));}
    });
    $('st-ledCount').disabled=$('st-save-count').disabled=!canWrite||!unlocked||num(settings?.ledCount)===null;
    if(!countDirty && document.activeElement!==$('st-ledCount')) $('st-ledCount').value=settings?.ledCount??'';
    text('st-out-ledCount',num(settings?.ledCount)===null?'—':settings.ledCount+' LED');
    $('st-outside-fields').hidden=!isOn(settings?.useOutsideLight);
    text('st-outside','Улица: '+(connected&&num(outside)!==null?outside+'%':'—')+' · '+(live&&status&&isOn(status.outsideValid)?(isOn(status.isDark)?'темно':'светло'):'нет подтверждения ESP32'));
    text('st-message',errorText || (pending?'Сохранение…':!connected?'Нет связи с Firebase':!settings?'Ожидание настроек':!live?'Настройки доступны · ESP32 не в сети':disabled?'Лестница отключена общей кнопкой':unlocked?'Регулировки активны · 30 с':'Настройки заблокированы'));
    $('st-message').dataset.error=String(!!errorText);
  }
  async function write(values) {
    if(!ready())return;
    const id=generation;
    pending=true; errorText=''; render();
    try { await settingsRef.update(values); }
    catch(e){if(id===generation)errorText='Ошибка записи: '+(e.code||e.message);}
    finally {if(id===generation){pending=false;render();}}
  }
  shortcut.addEventListener('click',()=>{
    if(!ready()||!online())return;
    if(masterOff()) {
      const mode=settings.uiResumeMode===1?1:0;
      write({mode,manualOn:mode===1&&isOn(settings.uiResumeManualOn)?1:0,uiDisabled:0});
    } else {
      write({uiDisabled:1,uiResumeMode:settings.mode===1?1:0,uiResumeManualOn:isOn(settings.manualOn)?1:0,mode:1,manualOn:0});
    }
  });
  $('st-auto').addEventListener('click',()=>{if(!masterOff())write({mode:0,manualOn:0,uiDisabled:0});});
  $('st-manual').addEventListener('click',()=>{if(!masterOff()&&settings?.mode!==1)write({mode:1,manualOn:0,uiDisabled:0});});
  $('st-power').addEventListener('click',()=>{if(!masterOff()&&settings?.mode===1)write({manualOn:isOn(settings.manualOn)?0:1});});
  $('st-lock').addEventListener('click',()=>{if(!ready())return;if(unlocked)lock();else{unlocked=true;bump();render();}});
  controls.forEach(input=>{
    const key=input.dataset.key;
    if(input.type==='range'){
      input.addEventListener('input',()=>{if(!unlocked||!ready())return;edits.add(key);preview(input,Number(input.value));bump();});
      input.addEventListener('change',()=>{const v=Number(input.value);edits.delete(key);if(!unlocked||!ready()){render();return;}bump();write({[key]:v});});
      input.addEventListener('pointercancel',()=>{edits.delete(key);render();});
      input.addEventListener('blur',()=>{edits.delete(key);render();});
    }else input.addEventListener('change',()=>{if(unlocked&&ready()){bump();write({[key]:input.checked?1:0});}else render();});
  });
  $('st-ledCount').addEventListener('input',()=>{countDirty=true;bump();$('st-ledCount').setCustomValidity('');});
  $('st-save-count').addEventListener('click',()=>{if(!unlocked||!ready())return;const el=$('st-ledCount'),v=Number(el.value);if(!Number.isInteger(v)||v<1||v>300){el.setCustomValidity('Введите целое число 1–300');el.reportValidity();return;}el.setCustomValidity('');countDirty=false;el.blur();bump();write({ledCount:v});});
  panel.querySelector('.st-back').addEventListener('click', lock);
  window.addEventListener('hashchange',()=>{if(location.hash!=='#staircase')lock();});
  function listen(path, fn){const id=generation,ref=db.ref(path);const cb=s=>{if(id!==generation)return;fn(s.val());render();};ref.on('value',cb,e=>{if(id!==generation)return;errorText='Ошибка чтения: '+(e.code||e.message);render();});listeners.push([ref,cb]);}
  auth.onAuthStateChanged(u=>{
    generation++; listeners.forEach(([ref,cb])=>ref.off('value',cb));listeners=[];
    user=u;connected=false;pending=false;settings=status=controller=outside=null;offset=0;errorText='';lock();
    if(!u)return;
    listen('.info/connected',v=>{connected=v===true;if(!connected){unlocked=false;edits.clear();countDirty=false;clearTimeout(lockTimer);}});
    listen('.info/serverTimeOffset',v=>{offset=num(v)??0;});
    listen('Staircase/Settings',v=>{settings=v;});
    listen('Staircase/Status',v=>{status=v;});
    listen('Staircase/Controller',v=>{controller=v;});
    listen('Outside/bright',v=>{outside=typeof v==='string'&&v.trim()!==''?Number(v):v;});
  });
  setInterval(render,2000);
  render();
})();
