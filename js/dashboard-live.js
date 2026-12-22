// Signals contain no records. Only an authorized RPC can replace the view.
export function liveUpdates(connect,refresh){
 let channel,topic,timer,revision=0;
 function stop(){
  revision++;clearTimeout(timer);timer=null;topic=null;
  const old=channel;channel=null;
  if(old)Promise.resolve(old.unsubscribe()).catch(()=>{});
 }
 async function listen(next){
  if(!/^sip-[a-f0-9]{64}$/.test(next)||next===topic)return;
  stop();topic=next;const stamp=revision;
  try{
   const client=await connect();if(stamp!==revision)return;
   channel=client.channel(next,{config:{private:true}});
   channel.on('broadcast',{event:'refresh'},()=>{
    if(stamp!==revision||timer)return;
    timer=setTimeout(()=>{timer=null;if(stamp===revision)refresh();},1500);
   }).subscribe(status=>{
    if(stamp===revision&&['CHANNEL_ERROR','TIMED_OUT','CLOSED'].includes(status))stop();
   });
  }catch{if(stamp===revision)stop();}
 }
 return {listen,stop};
}
