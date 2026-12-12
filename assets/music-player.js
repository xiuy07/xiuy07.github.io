/* Shared by the profile and the Butterfly journal. Load with defer. */
(() => {
  const musicGraphs=new Map();
  const musicControls=new Map();

  function enhanceMusic(player) {
    if(musicControls.has(player))return;
    player.dataset.ready='true';
    const english = (player.lang || document.documentElement.lang).toLowerCase().startsWith('en');
    const copy = english ? {
      mute: 'Mute', unmute: 'Unmute', idle: 'Listen', open: 'Loading…', pause: 'Pause music',
      opening: 'Loading music…', error: 'Music is unavailable right now.'
    } : {
      mute: '静音', unmute: '取消静音', idle: '听一会儿', open: '正在打开…', pause: '暂停音乐',
      opening: '正在打开背景音乐…', error: '音乐暂时无法播放。'
    };
    const audio=player.querySelector('[data-bgm-audio]');
    const toggle=player.querySelector('[data-bgm-toggle]');
    const label=player.querySelector('[data-bgm-label]');
    const status=player.querySelector('[data-bgm-status]');
    const title=toggle.dataset.bgmTitle;
    let playRequest=0,wantsPlay=false,loading=false;
    const volume=player.querySelector('[data-bgm-volume]');
    const mute=player.querySelector('[data-bgm-mute]');
    const level=player.querySelector('[data-bgm-level]');
    const settings=player.querySelector('[data-bgm-settings]');
    let lastAudible=.15,volumeLevel=.15,isMuted=false;
    audio.volume=.15;
    const nativeVolume=Math.abs(audio.volume-.15)<.001;
    const updateVolume=()=>{
      const percent=Math.round(volumeLevel*100),muted=isMuted||percent===0;
      volume.value=String(percent);volume.setAttribute('aria-valuetext',`${percent}%`);level.textContent=`${percent}%`;
      player.dataset.muted=String(muted);mute.setAttribute('aria-pressed',String(muted));
      mute.title=muted?copy.unmute:copy.mute;
      mute.setAttribute('aria-label',mute.title);
    };
    const applyVolume=()=>{
      audio.muted=isMuted;
      const graph=musicGraphs.get(player);
      if(graph)graph.gain.gain.setTargetAtTime(isMuted?0:volumeLevel,graph.context.currentTime,.015);
      else if(nativeVolume)audio.volume=volumeLevel;
      updateVolume();
    };
    const prepareAudio=()=>{
      // iOS may ignore HTMLMediaElement.volume. Route through GainNode when needed.
      if(nativeVolume)return Promise.resolve();
      let graph=musicGraphs.get(player);
      if(!graph){
        const AudioContext=window.AudioContext||window.webkitAudioContext;
        if(!AudioContext)throw new Error('Audio gain unavailable');
        const context=new AudioContext(),gain=context.createGain();
        gain.gain.value=isMuted?0:volumeLevel;
        try{const source=context.createMediaElementSource(audio);source.connect(gain);gain.connect(context.destination);}
        catch(error){context.close().catch(()=>{});throw error;}
        graph={context,gain};musicGraphs.set(player,graph);
      }
      applyVolume();
      return graph.context.state!=='running'?graph.context.resume():Promise.resolve();
    };
    audio.addEventListener('volumechange',updateVolume);
    volume.addEventListener('input',()=>{
      volumeLevel=Math.max(0,Math.min(1,Number(volume.value)/100));
      isMuted=volumeLevel===0;if(volumeLevel>0)lastAudible=volumeLevel;applyVolume();
    });
    mute.addEventListener('click',()=>{
      if(isMuted||volumeLevel===0){if(volumeLevel===0)volumeLevel=lastAudible;isMuted=false;}
      else isMuted=true;
      applyVolume();
    });
    settings.addEventListener('keydown',event=>{if(event.key==='Escape'){settings.open=false;settings.querySelector('summary').focus();}});
    updateVolume();
    const update=()=>{
      const playing=wantsPlay&&!audio.paused&&!loading;
      toggle.setAttribute('aria-pressed',String(wantsPlay));toggle.setAttribute('aria-busy',String(loading));
      toggle.setAttribute('aria-label',english
        ? `${loading?'Cancel loading':playing?'Pause':'Play'} ${title}`
        : `${loading?'取消加载':playing?'暂停':'播放'}背景音乐：${title}`);
      label.textContent=loading?copy.open:playing?copy.pause:copy.idle;
      player.dataset.loading=String(loading);
      player.classList.toggle('is-playing',playing);
    };
    const stop=(reset=false)=>{
      ++playRequest;wantsPlay=false;loading=false;audio.pause();status.textContent='';
      if(reset){try{audio.currentTime=0;}catch{}settings.open=false;}
      update();
    };
    musicControls.set(player,{stop});
    update();
    audio.addEventListener('play',()=>{if(!wantsPlay||!player.isConnected){stop();return;}update();});
    audio.addEventListener('playing',()=>{if(!wantsPlay||!player.isConnected){stop();return;}loading=false;status.textContent='';update();});
    audio.addEventListener('waiting',()=>{if(wantsPlay){loading=true;update();}});
    audio.addEventListener('pause',()=>{if(audio.paused&&(wantsPlay||loading))stop();else update();});
    audio.addEventListener('error',()=>{stop();status.textContent=copy.error;});
    toggle.addEventListener('click',async()=>{
      if(wantsPlay||!audio.paused){stop();return;}
      const request=++playRequest;wantsPlay=true;loading=true;status.textContent=copy.opening;update();
      try{
        await Promise.all([prepareAudio(),audio.play()]);
        if(request!==playRequest||!player.isConnected){if(!wantsPlay||!player.isConnected)audio.pause();return;}
        loading=false;status.textContent='';update();
      }catch{
        if(request!==playRequest)return;
        stop();status.textContent=copy.error;
      }
    });
  }

  function enhance() {
    for(const [player,control] of musicControls){if(!player.isConnected){control.stop();musicControls.delete(player);}}
    for(const [player,graph] of musicGraphs){if(!player.isConnected){graph.context.close().catch(()=>{});musicGraphs.delete(player);}}
    document.querySelectorAll('[data-bgm-player]').forEach(enhanceMusic);
  }

  document.addEventListener('pjax:send', () => {
    musicControls.forEach(control=>control.stop(true));
  });
  document.addEventListener('pjax:complete', enhance);
  window.addEventListener('pagehide',()=>musicControls.forEach(control=>control.stop()));
  document.addEventListener('click', event => {
    document.querySelectorAll('[data-bgm-settings][open]').forEach(settings=>{if(!settings.contains(event.target))settings.open=false;});
  });
  enhance();
})();
